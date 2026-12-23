import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { getMonitorQueue } from '../jobs/monitor.queue.js';

const INCREMENT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
return { count, ttl }
`;

interface LocalBucket {
  count: number;
  expiresAt: number;
}

interface RedisEvalClient {
  eval: (
    script: string,
    numKeys: number,
    key: string,
    windowMs: string
  ) => Promise<[number | string, number | string] | unknown>;
}

export interface DistributedRateLimitOptions {
  windowMs: number;
  limit: number;
  keyPrefix: string;
  keyGenerator?: (req: Request) => string;
  message?: string;
  memoryFallback?: boolean;
  redisClientProvider?: () => Promise<RedisEvalClient>;
}

const MAX_LOCAL_BUCKETS = 10_000;
const localBuckets = new Map<string, LocalBucket>();
let lastSweep = 0;

function normalizeIdentity(value: unknown): string {
  const raw = String(value || 'unknown').slice(0, 200);
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function localIncrement(key: string, windowMs: number, now: number): LocalBucket {
  const current = localBuckets.get(key);
  if (!current || current.expiresAt <= now) {
    if (localBuckets.size >= MAX_LOCAL_BUCKETS) {
      const oldestKey = localBuckets.keys().next().value;
      if (oldestKey !== undefined) localBuckets.delete(oldestKey);
    }
    const bucket: LocalBucket = { count: 1, expiresAt: now + windowMs };
    localBuckets.set(key, bucket);
    return bucket;
  }
  current.count += 1;
  return current;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    Promise.resolve(promise),
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            Object.assign(new Error('Redis rate-limit request timed out'), {
              code: 'REDIS_RATE_LIMIT_TIMEOUT'
            })
          ),
        timeoutMs
      );
      timer.unref?.();
    })
  ]).finally(() => clearTimeout(timer));
}

function maybeSweep(now: number, force = false): void {
  if (!force && now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, value] of localBuckets) {
    if (value.expiresAt <= now) localBuckets.delete(key);
  }
}

/** Redis-backed fixed-window limiter shared by all API replicas. */
export function distributedRateLimit({
  windowMs,
  limit,
  keyPrefix,
  keyGenerator = (req: Request) => req.ip || 'unknown',
  message = 'Too many requests. Please try again later.',
  memoryFallback = env.NODE_ENV === 'test' || env.RATE_LIMIT_MEMORY_FALLBACK,
  redisClientProvider = async () => (await getMonitorQueue().client) as unknown as RedisEvalClient
}: DistributedRateLimitOptions) {
  if (!Number.isInteger(windowMs) || windowMs < 1000 || !Number.isInteger(limit) || limit < 1) {
    throw new TypeError(
      'Rate limiter requires a window of at least 1000ms and a positive integer limit'
    );
  }
  if (!/^[a-zA-Z0-9:_-]{1,80}$/.test(keyPrefix)) {
    throw new TypeError('Invalid rate-limit key prefix');
  }

  return async function redisRateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<Response | void> {
    const now = Date.now();
    const windowId = Math.floor(now / windowMs);
    const identity = normalizeIdentity(keyGenerator(req));
    const redisKey = `pulsewatch:rl:${keyPrefix}:${identity}:${windowId}`;
    let count: number;
    let ttl: number;

    try {
      if (memoryFallback) {
        throw Object.assign(new Error('Use local test/development limiter'), {
          code: 'LOCAL_LIMITER'
        });
      }
      const client = await withTimeout(redisClientProvider(), env.READINESS_TIMEOUT_MS);
      const result = await withTimeout(
        client.eval(INCREMENT_SCRIPT, 1, redisKey, String(windowMs)),
        env.READINESS_TIMEOUT_MS
      );
      if (!Array.isArray(result)) throw new Error('Unexpected Redis rate-limit response');
      count = Number(result[0]);
      ttl = Math.max(0, Number(result[1]));
      if (!Number.isFinite(count) || !Number.isFinite(ttl)) {
        throw new Error('Unexpected Redis rate-limit response');
      }
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code !== 'LOCAL_LIMITER' && !memoryFallback) {
        return res
          .status(503)
          .json({ success: false, message: 'Rate-limit service is temporarily unavailable' });
      }
      maybeSweep(now, localBuckets.size >= MAX_LOCAL_BUCKETS);
      const localKey = `${keyPrefix}:${identity}:${windowId}`;
      const local = localIncrement(localKey, windowMs, now);
      count = local.count;
      ttl = Math.max(0, local.expiresAt - now);
    }

    const remaining = Math.max(0, limit - count);
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil((now + ttl) / 1000)));
    if (count > limit) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(ttl / 1000))));
      return res.status(429).json({ success: false, message });
    }
    return next();
  };
}

export function clearLocalRateLimitBucketsForTests(): void {
  localBuckets.clear();
  lastSweep = 0;
}
