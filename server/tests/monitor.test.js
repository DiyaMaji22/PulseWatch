import request from 'supertest';
import app from '../src/app.js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import Monitor from '../src/models/Monitor.js';
import CheckLog from '../src/models/CheckLog.js';
import Incident from '../src/models/Incident.js';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';

let token;
beforeAll(async () => {
  await connectTestDB();
});
afterEach(clearTestDB);
afterAll(closeTestDB);
async function createAccount() {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Monitor Owner', email: 'owner@example.com', password: 'strong-password-123' });
  token = response.body.data.token;
}
const auth = () => ({ Authorization: `Bearer ${token}` });

describe('Monitor API', () => {
  it('rejects unauthenticated monitor access', async () => {
    const response = await request(app).get('/api/monitors');
    expect(response.status).toBe(401);
  });

  it('rejects URLs outside HTTP and HTTPS and blocks localhost/private IPs', async () => {
    await createAccount();
    const ftp = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({ name: 'FTP', url: 'ftp://localhost/file' });
    expect(ftp.status).toBe(400);
    const privateIp = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({ name: 'Private', url: 'http://127.0.0.1/health' });
    expect(privateIp.status).toBe(400);
  });

  it('creates a valid monitor with advanced response validation and alert settings', async () => {
    await createAccount();
    const response = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({
        name: 'Public API',
        url: 'https://api.example.com/health',
        method: 'GET',
        intervalMinutes: 5,
        expectedStatus: 200,
        timeoutMs: 5000,
        isPaused: false,
        responseValidation: { type: 'json', path: 'status', operator: 'equals', value: 'ok' },
        requestHeaders: { 'X-Environment': 'production' },
        notifications: { emailEnabled: true }
      });
    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe('PENDING');
    expect(response.body.data.name).toBe('Public API');
    expect(response.body.data.responseValidation.type).toBe('json');
    expect(response.body.data.notifications.emailEnabled).toBe(true);
    expect(response.body.data.notifications).not.toHaveProperty('discordWebhookEncrypted');
    expect(response.body.data.hasCustomHeaders).toBe(true);
    expect(response.body.data).not.toHaveProperty('requestHeadersEncrypted');
  });

  it('removes encrypted alert credentials when the user clears them', async () => {
    await createAccount();
    const created = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({
        name: 'Alert cleanup',
        url: 'https://api.example.com/health',
        notifications: {
          discordWebhook: 'https://discord.com/api/webhooks/123/secret',
          telegramBotToken: '123:token',
          telegramChatId: '987654'
        }
      });
    expect(created.status).toBe(201);
    expect(created.body.data.notifications.hasDiscordWebhook).toBe(true);
    expect(created.body.data.notifications.hasTelegram).toBe(true);

    const updated = await request(app)
      .patch(`/api/monitors/${created.body.data._id}`)
      .set(auth())
      .send({
        notifications: { discordWebhook: '', telegramBotToken: '', telegramChatId: '' }
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.notifications.hasDiscordWebhook).toBe(false);
    expect(updated.body.data.notifications.hasTelegram).toBe(false);
  });

  it('rejects an empty response assertion', async () => {
    await createAccount();
    const response = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({
        name: 'Empty assertion',
        url: 'https://api.example.com/health',
        responseValidation: { type: 'contains', text: '' }
      });
    expect(response.status).toBe(400);
    expect(response.body.errors.some((issue) => issue.field === 'responseValidation.text')).toBe(
      true
    );
  });

  it('rejects insecure Discord webhook URLs', async () => {
    await createAccount();
    const response = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({
        name: 'Insecure alert config',
        url: 'https://api.example.com/health',
        notifications: { discordWebhook: 'http://discord.com/api/webhooks/123/secret' }
      });
    expect(response.status).toBe(400);
  });

  it('rejects unsafe request header names', async () => {
    await createAccount();
    const response = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({
        name: 'Unsafe headers',
        url: 'https://api.example.com/health',
        requestHeaders: { Host: '127.0.0.1' }
      });
    expect(response.status).toBe(400);
  });

  it('returns 30-day uptime and P95 latency without NaN when no logs exist', async () => {
    await createAccount();
    const created = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({ name: 'Analytics', url: 'https://api.example.com/health' });
    const id = created.body.data._id;
    const empty = await request(app).get(`/api/monitors/${id}/stats?range=30d`).set(auth());
    expect(empty.status).toBe(200);
    expect(empty.body.data.uptimePercentage).toBe(0);
    expect(empty.body.data.p95ResponseTimeMs).toBe(0);
    expect(Number.isFinite(empty.body.data.uptimePercentage)).toBe(true);

    const monitor = await Monitor.findById(id);
    await CheckLog.insertMany(
      [100, 200, 300, 400, 1000].map((responseTimeMs, index) => ({
        monitorId: monitor._id,
        statusCode: 200,
        responseTimeMs,
        isUp: index !== 1,
        checkedAt: new Date(Date.now() - index * 60000)
      }))
    );
    const stats = await request(app).get(`/api/monitors/${id}/stats?range=30d`).set(auth());
    expect(stats.status).toBe(200);
    expect(stats.body.data.totalChecks).toBe(5);
    expect(stats.body.data.p95ResponseTimeMs).toBeGreaterThan(400);
    expect(stats.body.data.uptimePercentage).toBe(80);
  });

  it('filters analytics by a configured region and rejects unknown regions', async () => {
    await createAccount();
    const created = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({
        name: 'Regional analytics',
        url: 'https://api.example.com/health',
        targetRegions: ['us-east-1', 'eu-west-1']
      });
    expect(created.status).toBe(201);
    const monitorId = created.body.data._id;
    await CheckLog.insertMany([
      { monitorId, region: 'us-east-1', responseTimeMs: 100, isUp: true },
      { monitorId, region: 'eu-west-1', responseTimeMs: 300, isUp: false }
    ]);
    const regional = await request(app)
      .get(`/api/monitors/${monitorId}/stats?range=30d&region=us-east-1`)
      .set(auth());
    expect(regional.status).toBe(200);
    expect(regional.body.data.region).toBe('us-east-1');
    expect(regional.body.data.totalChecks).toBe(1);
    const unknown = await request(app)
      .get(`/api/monitors/${monitorId}/stats?range=30d&region=ap-south-1`)
      .set(auth());
    expect(unknown.status).toBe(400);
  });

  it('returns batched workspace monitor stats and single monitor details', async () => {
    await createAccount();
    const first = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({ name: 'API A', url: 'https://a.example.com/health' });
    const second = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({ name: 'API B', url: 'https://b.example.com/health' });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const detail = await request(app).get(`/api/monitors/${first.body.data._id}`).set(auth());
    expect(detail.status).toBe(200);
    expect(detail.body.data.name).toBe('API A');
    expect(detail.body.data).not.toHaveProperty('requestHeadersEncrypted');

    await CheckLog.insertMany([
      { monitorId: first.body.data._id, statusCode: 200, responseTimeMs: 100, isUp: true },
      { monitorId: first.body.data._id, statusCode: 500, responseTimeMs: 200, isUp: false }
    ]);

    const batch = await request(app).get('/api/monitors/stats?range=24h').set(auth());
    expect(batch.status).toBe(200);
    expect(batch.body.data[first.body.data._id]).toEqual({
      totalChecks: 2,
      uptimePercentage: 50,
      avgResponseTimeMs: 150
    });
    expect(batch.body.data[second.body.data._id]).toEqual({
      totalChecks: 0,
      uptimePercentage: 0,
      avgResponseTimeMs: 0
    });
  });

  it('creates a public status page and serves its services without authentication', async () => {
    await createAccount();
    const monitor = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({ name: 'Public API', url: 'https://api.example.com/health' });
    const created = await request(app)
      .post('/api/status-pages')
      .set(auth())
      .send({
        title: 'Acme status',
        slug: 'acme-status',
        description: 'Service health',
        monitorIds: [monitor.body.data._id],
        isPublic: true
      });
    expect(created.status).toBe(201);
    await CheckLog.insertMany([
      { monitorId: monitor.body.data._id, statusCode: 200, responseTimeMs: 100, isUp: true },
      { monitorId: monitor.body.data._id, statusCode: 503, responseTimeMs: 150, isUp: false }
    ]);
    const publicPage = await request(app).get('/api/public/status/acme-status');
    expect(publicPage.status).toBe(200);
    expect(publicPage.body.data.title).toBe('Acme status');
    expect(publicPage.body.data.services).toHaveLength(1);
    expect(publicPage.body.data.services[0].name).toBe('Public API');
    expect(publicPage.body.data.services[0].uptimePercentage).toBe(50);
    expect(publicPage.body.data.services[0]).not.toHaveProperty('url');
    await Incident.create({
      monitorId: monitor.body.data._id,
      region: 'us-east-1',
      cause: 'US outage',
      status: 'OPEN'
    });
    await Incident.create({
      monitorId: monitor.body.data._id,
      region: 'eu-west-1',
      cause: 'EU outage',
      status: 'OPEN'
    });
    const regionalIncidents = await request(app).get('/api/public/status/acme-status');
    expect(
      regionalIncidents.body.data.services[0].currentIncidents.map((item) => item.region).sort()
    ).toEqual(['eu-west-1', 'us-east-1']);
  });

  it('rejects duplicate monitor IDs on a public status page', async () => {
    await createAccount();
    const monitor = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({ name: 'Only once', url: 'https://api.example.com/health' });
    const response = await request(app)
      .post('/api/status-pages')
      .set(auth())
      .send({
        title: 'Duplicate services',
        monitorIds: [monitor.body.data._id, monitor.body.data._id]
      });
    expect(response.status).toBe(400);
    expect(response.body.errors.some((issue) => issue.field === 'monitorIds')).toBe(true);
  });

  it('rate limits on-demand pings per authenticated account', async () => {
    await createAccount();
    const responses = await Promise.all(
      Array.from({ length: 11 }, () =>
        request(app).post('/api/monitors/not-an-object-id/ping').set(auth())
      )
    );
    expect(responses.filter((response) => response.status === 429)).toHaveLength(1);
    expect(responses.every((response) => [400, 429].includes(response.status))).toBe(true);
  });

  it('rejects status pages that reference another users monitor', async () => {
    await createAccount();
    const firstMonitor = await request(app)
      .post('/api/monitors')
      .set(auth())
      .send({ name: 'Owned', url: 'https://api.example.com/health' });
    const firstToken = token;
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Other Owner', email: 'other@example.com', password: 'strong-password-123' });
    token = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'other@example.com', password: 'strong-password-123' })
    ).body.data.token;
    const response = await request(app)
      .post('/api/status-pages')
      .set(auth())
      .send({ title: 'Leaked', monitorIds: [firstMonitor.body.data._id] });
    expect(response.status).toBe(400);
    token = firstToken;
  });
});
