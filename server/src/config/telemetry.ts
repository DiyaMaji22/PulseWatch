import { env } from './env.js';

type SentryModule = typeof import('@sentry/node');

let sdk: SentryModule | null = null;
let initialized = false;

function redactText(value: unknown): string {
  return String(value)
    .replace(/https?:\/\/[^\s"'<>]+/gi, (rawUrl) => {
      try {
        const url = new URL(rawUrl.replace(/[),.;]+$/, ''));
        url.username = '';
        url.password = '';
        url.pathname = '/';
        url.search = '';
        url.hash = '';
        return url.origin;
      } catch {
        return '[URL redacted]';
      }
    })
    .replace(
      /\b(password|passwd|token|secret|authorization|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi,
      '$1=[REDACTED]'
    );
}

export function sanitizeTelemetryEvent<T>(event: T): T {
  if (!event || typeof event !== 'object') return event;
  const record = event as Record<string, unknown>;
  const seen = new WeakSet<object>();
  const sensitiveKey =
    /authorization|cookie|password|passwd|token|secret|api[-_]?key|credential|session|email|ip[_-]?address|client[_-]?ip/i;
  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    const obj = value as Record<string, unknown>;
    for (const [key, child] of Object.entries(obj)) {
      if (sensitiveKey.test(key)) {
        delete obj[key];
      } else if (typeof child === 'string') {
        obj[key] = redactText(child);
      } else {
        visit(child);
      }
    }
  };
  delete record.user;
  if (record.request && typeof record.request === 'object') {
    const request = record.request as Record<string, unknown>;
    delete request.headers;
    delete request.cookies;
    delete request.data;
    delete request.env;
    delete request.query_string;
    delete request.ip_address;
  }
  visit(record);
  return event;
}

export async function initializeTelemetry(): Promise<void> {
  if (initialized || !env.SENTRY_DSN) {
    initialized = true;
    return;
  }
  try {
    sdk = await import('@sentry/node');
    sdk.init({
      dsn: env.SENTRY_DSN,
      environment: env.NODE_ENV,
      tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        graphQL: { document: false, variables: false },
        genAI: { inputs: false, outputs: false },
        mcp: { inputs: false, outputs: false },
        databaseQueryData: false,
        queues: false,
        stackFrameVariables: false
      },
      beforeSend: sanitizeTelemetryEvent,
      beforeSendTransaction: sanitizeTelemetryEvent,
      beforeBreadcrumb: (breadcrumb) => sanitizeTelemetryEvent(breadcrumb)
    });
  } catch (error) {
    const details = error as { code?: unknown; name?: unknown } | null | undefined;
    console.error(
      'Sentry initialization failed:',
      details?.code || details?.name || 'unknown error'
    );
    if (env.NODE_ENV === 'production') {
      throw new Error('Sentry is configured but @sentry/node could not be loaded');
    }
  } finally {
    initialized = true;
  }
}

export function captureException(error: unknown, context: Record<string, unknown> = {}): void {
  if (!sdk?.captureException) return;
  sdk.captureException(error, { extra: context });
}

export async function flushTelemetry(timeoutMs = 1500): Promise<void> {
  if (sdk?.flush) await sdk.flush(timeoutMs);
}
