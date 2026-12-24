import request from 'supertest';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import app from '../src/app.js';
import { getReadinessSnapshot } from '../src/controllers/health.controller.js';

afterEach(() => jest.restoreAllMocks());

describe('health endpoints', () => {
  it('keeps liveness independent of MongoDB and Redis', async () => {
    const response = await request(app).get('/api/health/live');
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('alive');
  });

  it('returns ready when MongoDB and Redis checks both succeed', async () => {
    const result = await getReadinessSnapshot({
      mongoCheck: async () => true,
      redisCheck: async () => 'PONG',
      timeoutMs: 100
    });
    expect(result.statusCode).toBe(200);
    expect(result.data.dependencies).toEqual({
      mongodb: { status: 'ok' },
      redis: { status: 'ok' }
    });
  });

  it('returns not-ready when either dependency fails without leaking errors', async () => {
    const result = await getReadinessSnapshot({
      mongoCheck: async () => {
        throw new Error('mongodb://user:secret@db.internal');
      },
      redisCheck: async () => 'PONG',
      timeoutMs: 100
    });
    expect(result.statusCode).toBe(503);
    expect(JSON.stringify(result.data)).not.toContain('secret');
    expect(result.data.dependencies.mongodb.status).toBe('unavailable');
    expect(result.data.dependencies.redis.status).toBe('ok');
  });

  it('correlates requests without logging or reflecting query strings', async () => {
    const response = await request(app)
      .get('/api/route-that-does-not-exist?token=do-not-log')
      .set('X-Request-Id', 'test-request-0001');
    expect(response.headers['x-request-id']).toBe('test-request-0001');
    expect(response.body.message).not.toContain('do-not-log');
  });
});
