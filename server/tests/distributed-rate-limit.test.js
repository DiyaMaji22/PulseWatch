import { afterEach, describe, expect, it } from '@jest/globals';
import {
  clearLocalRateLimitBucketsForTests,
  distributedRateLimit
} from '../src/middlewares/distributed-rate-limit.middleware.js';

afterEach(() => clearLocalRateLimitBucketsForTests());

function responseRecorder() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

describe('distributed rate-limit middleware', () => {
  it('allows requests under the fixed-window limit and blocks the next request', async () => {
    const middleware = distributedRateLimit({ windowMs: 60_000, limit: 1, keyPrefix: 'test-ip' });
    const req = { ip: '192.0.2.25' };
    const first = responseRecorder();
    let nextCalls = 0;
    await middleware(req, first, () => {
      nextCalls += 1;
    });
    expect(nextCalls).toBe(1);
    expect(first.headers['RateLimit-Remaining']).toBe('0');

    const second = responseRecorder();
    await middleware(req, second, () => {
      nextCalls += 1;
    });
    expect(second.statusCode).toBe(429);
    expect(second.body.message).toMatch(/Too many requests/);
    expect(nextCalls).toBe(1);
  });

  it('uses the supplied identity function for per-account limits', async () => {
    const middleware = distributedRateLimit({
      windowMs: 60_000,
      limit: 1,
      keyPrefix: 'test-user',
      keyGenerator: (req) => req.user.id
    });
    const first = responseRecorder();
    const second = responseRecorder();
    const reqA = { ip: '192.0.2.1', user: { id: 'account-a' } };
    const reqB = { ip: '192.0.2.1', user: { id: 'account-b' } };
    await middleware(reqA, first, () => {});
    await middleware(reqB, second, () => {});
    expect(second.statusCode).toBe(200);
  });

  it('fails closed when Redis is unavailable and memory fallback is disabled', async () => {
    const middleware = distributedRateLimit({
      windowMs: 60_000,
      limit: 1,
      keyPrefix: 'test-fail-closed',
      memoryFallback: false,
      redisClientProvider: async () => {
        throw new Error('redis unavailable');
      }
    });
    const response = responseRecorder();
    await middleware({ ip: '192.0.2.50' }, response, () => {});
    expect(response.statusCode).toBe(503);
    expect(response.body.message).toMatch(/Rate-limit service/);
  });
});
