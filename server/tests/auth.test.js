import request from 'supertest';
import app from '../src/app.js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(closeTestDB);

describe('Authentication API', () => {
  it('registers a user and returns a JWT', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Ada Lovelace', email: 'ada@example.com', password: 'strong-password-123' });
    expect(response.status).toBe(201);
    expect(response.body.data.token).toEqual(expect.any(String));
    expect(response.body.data.user.email).toBe('ada@example.com');
    expect(response.body.data.user.passwordHash).toBeUndefined();
  });

  it('logs a user in with valid credentials', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Ada Lovelace', email: 'ada@example.com', password: 'strong-password-123' });
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: 'strong-password-123' });
    expect(response.status).toBe(200);
    expect(response.body.data.token).toEqual(expect.any(String));
  });

  it('returns 409 for duplicate email', async () => {
    const payload = {
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'strong-password-123'
    };
    await request(app).post('/api/auth/register').send(payload);
    const response = await request(app).post('/api/auth/register').send(payload);
    expect(response.status).toBe(409);
  });

  it('returns 401 for a wrong password', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Ada Lovelace', email: 'ada@example.com', password: 'strong-password-123' });
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: 'incorrect-password' });
    expect(response.status).toBe(401);
  });
});
