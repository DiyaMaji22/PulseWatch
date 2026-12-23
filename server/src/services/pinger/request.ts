// Timeout and header helpers for outgoing checks.
import { decryptSecret } from '../crypto.service.js';

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' })),
      timeoutMs
    );
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

interface MonitorWithHeaders {
  requestHeadersEncrypted?: string | null;
  requestHeaders?: Map<string, string> | Record<string, string> | null;
}

export function monitorHeaders(monitor: MonitorWithHeaders): Record<string, string> {
  try {
    const encrypted = monitor.requestHeadersEncrypted;
    if (encrypted) return JSON.parse(decryptSecret(encrypted) || '{}') as Record<string, string>;
  } catch {
    throw new Error('Stored request header configuration could not be decrypted');
  }
  // Compatibility path for monitor documents created before header encryption was introduced.
  if (monitor.requestHeaders instanceof Map) {
    return Object.fromEntries(monitor.requestHeaders.entries());
  }
  return monitor.requestHeaders || {};
}
