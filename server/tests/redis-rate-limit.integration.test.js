import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from '@jest/globals';
import { closeMonitorQueue } from '../src/jobs/monitor.queue.js';
import { distributedRateLimit } from '../src/middlewares/distributed-rate-limit.middleware.js';

const integrationSuite = process.env.REDIS_INTEGRATION_TESTS === 'true' ? describe : describe.skip;
const keyPrefix = `redis-ci-${randomUUID().replaceAll('-', '')}`;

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

afterAll(async () => {
  if (process.env.REDIS_INTEGRATION_TESTS === 'true') await closeMonitorQueue();
});

integrationSuite('Redis-backed distributed rate limiting', () => {
  it('shares a fixed-window quota across separate middleware instances', async () => {
    const config = {
      windowMs: 60_000,
      limit: 1,
      keyPrefix,
      memoryFallback: false,
      keyGenerator: () => 'same-account'
    };
    const firstMiddleware = distributedRateLimit(config);
    const secondMiddleware = distributedRateLimit(config);
    const first = responseRecorder();
    const second = responseRecorder();
    let nextCalls = 0;

    await firstMiddleware({ ip: '127.0.0.1' }, first, () => {
      nextCalls += 1;
    });
    await secondMiddleware({ ip: '127.0.0.1' }, second, () => {
      nextCalls += 1;
    });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(429);
    expect(nextCalls).toBe(1);
  });
});
