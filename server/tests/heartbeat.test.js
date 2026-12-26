import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';

const dispatchWorkspaceWebhook = jest.fn(async () => ({ delivered: 0, failed: 0 }));
const sendTestWebhook = jest.fn(async () => null);
jest.unstable_mockModule('../src/services/webhook.service.js', () => ({
  dispatchWorkspaceWebhook,
  sendTestWebhook
}));

const { default: app } = await import('../src/app.js');
const { default: Heartbeat } = await import('../src/models/Heartbeat.js');
const { flagMissedHeartbeats } = await import('../src/jobs/heartbeat.scheduler.js');
const { redactLogPath } = await import('../src/middlewares/request-logging.middleware.js');

beforeAll(connectTestDB);
afterEach(async () => {
  jest.clearAllMocks();
  await clearTestDB();
});
afterAll(closeTestDB);

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

async function register(name, email) {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: 'strong-password-123' });
  expect(response.status).toBe(201);
  return response.body.data;
}

const auth = (token, workspaceId) => {
  const headers = { Authorization: `Bearer ${token}` };
  if (workspaceId) headers['x-workspace-id'] = workspaceId;
  return headers;
};

async function inviteAndAccept(ownerToken, workspaceId, email, role, name) {
  const invite = await request(app)
    .post('/api/workspace/invitations')
    .set(auth(ownerToken, workspaceId))
    .send({ email, role });
  expect(invite.status).toBe(201);
  const user = await register(name, email);
  const accepted = await request(app)
    .post('/api/workspace/invitations/accept')
    .set(auth(user.token))
    .send({ token: invite.body.data.invitationToken });
  expect(accepted.status).toBe(200);
  return user;
}

async function createHeartbeat(token, workspaceId, overrides = {}) {
  const response = await request(app)
    .post('/api/heartbeats')
    .set(auth(token, workspaceId))
    .send({ name: 'Nightly backup', periodMinutes: 5, graceMinutes: 2, ...overrides });
  expect(response.status).toBe(201);
  return response.body.data;
}

describe('Heartbeats API, scheduler, and log redaction', () => {
  it('rejects unauthenticated access to heartbeat management endpoints', async () => {
    const fakeId = '507f1f77bcf86cd799439011';
    const [list, create, rotate, remove] = await Promise.all([
      request(app).get('/api/heartbeats'),
      request(app).post('/api/heartbeats').send({ name: 'Job', periodMinutes: 5, graceMinutes: 1 }),
      request(app).post(`/api/heartbeats/${fakeId}/rotate`),
      request(app).delete(`/api/heartbeats/${fakeId}`)
    ]);
    expect(list.status).toBe(401);
    expect(create.status).toBe(401);
    expect(rotate.status).toBe(401);
    expect(remove.status).toBe(401);
  });

  it('never returns token or tokenHash from GET and stores only the SHA-256 hash', async () => {
    const owner = await register('HB Owner', 'hb-owner@example.com');
    const workspaceId = String(owner.workspace.id);
    const viewer = await inviteAndAccept(
      owner.token,
      workspaceId,
      'hb-viewer-read@example.com',
      'viewer',
      'HB Viewer'
    );

    const created = await createHeartbeat(owner.token, workspaceId);
    expect(created.token).toMatch(/^[a-f0-9]{48}$/);
    expect(created).not.toHaveProperty('tokenHash');

    const stored = await Heartbeat.findById(created._id).select('+tokenHash').lean();
    expect(stored.tokenHash).toBe(sha256(created.token));
    expect(stored.tokenHash).not.toBe(created.token);
    expect(stored).not.toHaveProperty('token');

    for (const token of [owner.token, viewer.token]) {
      const list = await request(app).get('/api/heartbeats').set(auth(token, workspaceId));
      expect(list.status).toBe(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).not.toHaveProperty('token');
      expect(list.body.data[0]).not.toHaveProperty('tokenHash');
    }
  });

  it('prevents viewers from creating, rotating, or deleting heartbeats', async () => {
    const owner = await register('HB Owner', 'hb-owner-v@example.com');
    const workspaceId = String(owner.workspace.id);
    const created = await createHeartbeat(owner.token, workspaceId);
    const viewer = await inviteAndAccept(
      owner.token,
      workspaceId,
      'hb-viewer@example.com',
      'viewer',
      'Viewer'
    );

    const createRes = await request(app)
      .post('/api/heartbeats')
      .set(auth(viewer.token, workspaceId))
      .send({ name: 'Denied', periodMinutes: 5, graceMinutes: 1 });
    const rotateRes = await request(app)
      .post(`/api/heartbeats/${created._id}/rotate`)
      .set(auth(viewer.token, workspaceId));
    const deleteRes = await request(app)
      .delete(`/api/heartbeats/${created._id}`)
      .set(auth(viewer.token, workspaceId));

    expect(createRes.status).toBe(403);
    expect(rotateRes.status).toBe(403);
    expect(deleteRes.status).toBe(403);
  });

  it('allows members to create and rotate heartbeats but not delete them', async () => {
    const owner = await register('HB Owner', 'hb-owner-m@example.com');
    const workspaceId = String(owner.workspace.id);
    const member = await inviteAndAccept(
      owner.token,
      workspaceId,
      'hb-member@example.com',
      'member',
      'Member'
    );

    const created = await createHeartbeat(member.token, workspaceId, { name: 'Member job' });
    const rotated = await request(app)
      .post(`/api/heartbeats/${created._id}/rotate`)
      .set(auth(member.token, workspaceId));
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.token).toMatch(/^[a-f0-9]{48}$/);
    expect(rotated.body.data.token).not.toBe(created.token);

    const deleted = await request(app)
      .delete(`/api/heartbeats/${created._id}`)
      .set(auth(member.token, workspaceId));
    expect(deleted.status).toBe(403);
  });

  it('allows owners and admins to delete and isolates heartbeats across workspaces', async () => {
    const ownerA = await register('Owner A', 'hb-owner-a@example.com');
    const workspaceA = String(ownerA.workspace.id);
    const adminA = await inviteAndAccept(
      ownerA.token,
      workspaceA,
      'hb-admin-a@example.com',
      'admin',
      'Admin A'
    );
    const ownerB = await register('Owner B', 'hb-owner-b@example.com');
    const workspaceB = String(ownerB.workspace.id);

    const first = await createHeartbeat(ownerA.token, workspaceA, { name: 'First job' });
    const second = await createHeartbeat(ownerA.token, workspaceA, { name: 'Second job' });

    const crossRotate = await request(app)
      .post(`/api/heartbeats/${first._id}/rotate`)
      .set(auth(ownerB.token, workspaceB));
    const crossDelete = await request(app)
      .delete(`/api/heartbeats/${first._id}`)
      .set(auth(ownerB.token, workspaceB));
    expect(crossRotate.status).toBe(404);
    expect(crossDelete.status).toBe(404);

    const adminDelete = await request(app)
      .delete(`/api/heartbeats/${first._id}`)
      .set(auth(adminA.token, workspaceA));
    const ownerDelete = await request(app)
      .delete(`/api/heartbeats/${second._id}`)
      .set(auth(ownerA.token, workspaceA));
    expect(adminDelete.status).toBe(200);
    expect(adminDelete.body).toEqual({ success: true });
    expect(ownerDelete.status).toBe(200);
    expect(ownerDelete.body).toEqual({ success: true });
  });

  it('accepts GET and POST public pings with no-store, transitions PENDING to UP, and rejects invalid tokens', async () => {
    const owner = await register('Ping Owner', 'hb-ping@example.com');
    const created = await createHeartbeat(owner.token, String(owner.workspace.id));

    const getPing = await request(app).get(`/api/public/heartbeat/${created.token}`);
    expect(getPing.status).toBe(200);
    expect(getPing.headers['cache-control']).toBe('no-store');
    expect(getPing.body).toEqual({ success: true });

    const afterGet = await Heartbeat.findById(created._id).lean();
    expect(afterGet.status).toBe('UP');
    expect(afterGet.lastPingAt).toBeTruthy();
    expect(afterGet.dueAt).toBeTruthy();

    const postPing = await request(app).post(`/api/public/heartbeat/${created.token}`);
    expect(postPing.status).toBe(200);
    expect(postPing.headers['cache-control']).toBe('no-store');
    expect(postPing.body).toEqual({ success: true });

    const unknown = await request(app).get(`/api/public/heartbeat/${'a'.repeat(48)}`);
    const malformed = await request(app).post('/api/public/heartbeat/not-a-valid-token');
    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
  });

  it('invalidates the previous token and activates the new token on rotate', async () => {
    const owner = await register('Rotate Owner', 'hb-rotate@example.com');
    const workspaceId = String(owner.workspace.id);
    const created = await createHeartbeat(owner.token, workspaceId);

    const rotated = await request(app)
      .post(`/api/heartbeats/${created._id}/rotate`)
      .set(auth(owner.token, workspaceId));
    expect(rotated.status).toBe(200);
    const newToken = rotated.body.data.token;
    expect(newToken).toMatch(/^[a-f0-9]{48}$/);
    expect(newToken).not.toBe(created.token);
    expect(rotated.body.data).not.toHaveProperty('tokenHash');

    const stored = await Heartbeat.findById(created._id).select('+tokenHash').lean();
    expect(stored.tokenHash).toBe(sha256(newToken));

    const oldPing = await request(app).get(`/api/public/heartbeat/${created.token}`);
    const newPing = await request(app).get(`/api/public/heartbeat/${newToken}`);
    expect(oldPing.status).toBe(404);
    expect(newPing.status).toBe(200);
  });

  it('flags overdue UP heartbeats once, spares PENDING ones, and emits recovery on check-in', async () => {
    const owner = await register('Sched Owner', 'hb-sched@example.com');
    const workspaceId = String(owner.workspace.id);
    const overdue = await createHeartbeat(owner.token, workspaceId, { name: 'Overdue job' });
    const future = await createHeartbeat(owner.token, workspaceId, { name: 'Healthy job' });
    const pending = await createHeartbeat(owner.token, workspaceId, { name: 'Pending job' });

    const now = new Date('2026-06-01T12:00:00.000Z');
    await Heartbeat.findByIdAndUpdate(overdue._id, {
      $set: { status: 'UP', dueAt: new Date(now.getTime() - 60_000) }
    });
    await Heartbeat.findByIdAndUpdate(future._id, {
      $set: { status: 'UP', dueAt: new Date(now.getTime() + 60_000) }
    });
    await Heartbeat.findByIdAndUpdate(pending._id, {
      $set: { status: 'PENDING', dueAt: new Date(now.getTime() - 60_000) }
    });

    await Promise.all([flagMissedHeartbeats(now), flagMissedHeartbeats(now)]);
    await flagMissedHeartbeats(now);

    const [overdueAfter, futureAfter, pendingAfter] = await Promise.all([
      Heartbeat.findById(overdue._id).lean(),
      Heartbeat.findById(future._id).lean(),
      Heartbeat.findById(pending._id).lean()
    ]);
    expect(overdueAfter.status).toBe('DOWN');
    expect(futureAfter.status).toBe('UP');
    expect(pendingAfter.status).toBe('PENDING');

    expect(dispatchWorkspaceWebhook).toHaveBeenCalledTimes(1);
    expect(dispatchWorkspaceWebhook).toHaveBeenCalledWith(
      expect.anything(),
      'heartbeat.missed',
      expect.objectContaining({ heartbeatId: String(overdue._id) })
    );
    expect(String(dispatchWorkspaceWebhook.mock.calls[0][0])).toBe(workspaceId);

    const recovery = await request(app).post(`/api/public/heartbeat/${overdue.token}`);
    expect(recovery.status).toBe(200);
    const recovered = await Heartbeat.findById(overdue._id).lean();
    expect(recovered.status).toBe('UP');

    expect(dispatchWorkspaceWebhook).toHaveBeenCalledTimes(2);
    expect(dispatchWorkspaceWebhook).toHaveBeenLastCalledWith(
      expect.anything(),
      'heartbeat.recovered',
      expect.objectContaining({ heartbeatId: String(overdue._id) })
    );
    expect(String(dispatchWorkspaceWebhook.mock.calls[1][0])).toBe(workspaceId);
  });

  it('redacts lowercase and uppercase 48-hex tokens in log paths without altering other paths', () => {
    const lowerToken = '0123456789abcdef'.repeat(3);
    const upperToken = lowerToken.toUpperCase();
    const longerHex = 'a'.repeat(64);

    expect(redactLogPath(`/api/public/heartbeat/${lowerToken}`)).toBe(
      '/api/public/heartbeat/:token'
    );
    expect(redactLogPath(`/api/public/heartbeat/${upperToken}`)).toBe(
      '/api/public/heartbeat/:token'
    );
    expect(redactLogPath(`/api/items/${longerHex}`)).toBe(`/api/items/${longerHex}`);
    expect(redactLogPath('/api/heartbeats')).toBe('/api/heartbeats');
    expect(redactLogPath('/api/monitors/507f1f77bcf86cd799439011')).toBe(
      '/api/monitors/507f1f77bcf86cd799439011'
    );
  });
});
