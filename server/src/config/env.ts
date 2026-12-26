import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/pulsewatch'),
  REDIS_URL: z
    .string()
    .url()
    .refine(
      (value) => ['redis:', 'rediss:'].includes(new URL(value).protocol),
      'REDIS_URL must use redis:// or rediss://'
    )
    .refine(
      (value) => /^(?:\/\d*)?$/.test(new URL(value).pathname),
      'REDIS_URL path must be / or a numeric Redis database path'
    )
    .default('redis://127.0.0.1:6379'),
  JWT_SECRET: z
    .string()
    .min(32)
    .default('development-only-secret-change-this-before-production-0001'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  PUBLIC_APP_URL: z
    .string()
    .url()
    .default('http://localhost:5173')
    .transform((value) => value.replace(/\/+$/, '')),
  PING_USER_AGENT: z
    .string()
    .min(3)
    .max(200)
    .default('PulseWatch/2.3.0 (+https://pulsewatch.local/monitoring)'),
  ALERT_ENCRYPTION_KEY: z.string().default('development-alert-key-change-me-32-bytes-minimum'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('PulseWatch <alerts@example.com>'),
  ALERT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(15000).default(8000),
  MAX_MONITORS_PER_USER: z.coerce.number().int().min(1).max(10000).default(100),
  MAX_PUBLIC_STATUS_PAGES_PER_USER: z.coerce.number().int().min(1).max(100).default(10),
  MONITOR_REGION: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,31}$/)
    .default('global'),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(10),
  INCIDENT_ESCALATION_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  WORKER_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10000).default(600),
  REDIS_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
  READINESS_TIMEOUT_MS: z.coerce.number().int().min(250).max(10000).default(2500),
  RATE_LIMIT_MEMORY_FALLBACK: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  ALLOW_LOCALHOST_TARGETS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  OPS_API_KEY: z.string().default(''),
  SENTRY_DSN: z
    .string()
    .default('')
    .refine((value) => {
      if (!value) return true;
      try {
        return ['https:', 'http:'].includes(new URL(value).protocol);
      } catch {
        return false;
      }
    }, 'SENTRY_DSN must be a valid HTTP(S) URL'),
  DEAD_LETTER_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.05)
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}
if (parsed.data.NODE_ENV === 'production') {
  const clientOrigins = parsed.data.CLIENT_URL.split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const isHttpsOrigin = (value: string): boolean => {
    try {
      const url = new URL(value);
      return (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        url.pathname === '/' &&
        !url.search &&
        !url.hash
      );
    } catch {
      return false;
    }
  };
  if (!clientOrigins.length || clientOrigins.some((value) => !isHttpsOrigin(value))) {
    throw new Error(
      'CLIENT_URL must contain only HTTPS origins (no paths or credentials) in production'
    );
  }
  if (!isHttpsOrigin(parsed.data.PUBLIC_APP_URL)) {
    throw new Error(
      'PUBLIC_APP_URL must be an HTTPS origin without a path or credentials in production'
    );
  }
  if (
    !process.env.JWT_SECRET ||
    /replace|change-me|development|example/i.test(parsed.data.JWT_SECRET)
  )
    throw new Error('JWT_SECRET must be a unique, non-placeholder value in production');
  if (parsed.data.RATE_LIMIT_MEMORY_FALLBACK)
    throw new Error('RATE_LIMIT_MEMORY_FALLBACK must be false in production');
  if (parsed.data.ALLOW_LOCALHOST_TARGETS)
    throw new Error('ALLOW_LOCALHOST_TARGETS must be false in production');
  if (
    !process.env.OPS_API_KEY ||
    Buffer.byteLength(parsed.data.OPS_API_KEY) < 32 ||
    /replace|change-me|development|example/i.test(parsed.data.OPS_API_KEY)
  )
    throw new Error(
      'OPS_API_KEY must be a unique, non-placeholder value of at least 32 bytes in production'
    );
  if (
    !process.env.ALERT_ENCRYPTION_KEY ||
    Buffer.byteLength(process.env.ALERT_ENCRYPTION_KEY) < 32 ||
    /replace|change-me|development|example/i.test(parsed.data.ALERT_ENCRYPTION_KEY)
  ) {
    throw new Error(
      'ALERT_ENCRYPTION_KEY must be a unique, non-placeholder value of at least 32 bytes in production'
    );
  }
  if (new URL(parsed.data.REDIS_URL).protocol !== 'rediss:')
    throw new Error('REDIS_URL must use rediss:// in production');
  if (parsed.data.SENTRY_DSN && new URL(parsed.data.SENTRY_DSN).protocol !== 'https:')
    throw new Error('SENTRY_DSN must use HTTPS in production');
}
export const env = Object.freeze(parsed.data);
