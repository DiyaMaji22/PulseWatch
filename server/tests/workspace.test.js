import request from 'supertest';
import app from '../src/app.js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import Monitor from '../src/models/Monitor.js';
import CheckLog from '../src/models/CheckLog.js';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(closeTestDB);

async function register(name, email) {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: 'strong-password-123' });
  expect(response.status).toBe(201);
  return response.body.data;
}
const auth = (token, workspaceId) => {
  const builder = { Authorization: `Bearer ${token}` };
  if (workspaceId) builder['x-workspace-id'] = workspaceId;
  return builder;
};

describe('Workspace collaboration and SLO', () => {
  it('creates a personal workspace when a user registers', async () => {
    const account = await register('Workspace Owner', 'workspace-owner@example.com');
    expect(account.workspace.name).toBe("Workspace Owner's workspace");
    const details = await request(app).get('/api/workspace').set(auth(account.token));
    expect(details.status).toBe(200);
    expect(details.body.data.currentRole).toBe('owner');
    expect(details.body.data.members).toHaveLength(1);
  });

  it('requires invited email match and applies viewer permissions in a joined workspace', async () => {
    const owner = await register('Workspace Owner', 'owner@example.com');
    const workspace = await request(app).get('/api/workspace').set(auth(owner.token));
    const invite = await request(app)
      .post('/api/workspace/invitations')
      .set(auth(owner.token))
      .send({ email: 'viewer@example.com', role: 'viewer' });
    expect(invite.status).toBe(201);
    expect(invite.body.data.invitationToken).toEqual(expect.any(String));

    const viewer = await register('Viewer Member', 'viewer@example.com');
    const accepted = await request(app)
      .post('/api/workspace/invitations/accept')
      .set(auth(viewer.token))
      .send({ token: invite.body.data.invitationToken });
    expect(accepted.status).toBe(200);
    const sharedWorkspaceId = String(workspace.body.data.workspace._id);
    const details = await request(app)
      .get('/api/workspace')
      .set(auth(viewer.token, sharedWorkspaceId));
    expect(details.status).toBe(200);
    expect(details.body.data.currentRole).toBe('viewer');
    const denied = await request(app)
      .post('/api/monitors')
      .set(auth(viewer.token, sharedWorkspaceId))
      .send({ name: 'Not allowed', url: 'https://api.example.com/health' });
    expect(denied.status).toBe(403);
  });

  it('rejects accepting an invitation with a different authenticated email', async () => {
    const owner = await register('Workspace Owner', 'owner2@example.com');
    const invite = await request(app)
      .post('/api/workspace/invitations')
      .set(auth(owner.token))
      .send({ email: 'intended@example.com', role: 'member' });
    const other = await register('Other User', 'other@example.com');
    const accepted = await request(app)
      .post('/api/workspace/invitations/accept')
      .set(auth(other.token))
      .send({ token: invite.body.data.invitationToken });
    expect(accepted.status).toBe(403);
  });

  it('reports SLO and remaining error budget from check history', async () => {
    const account = await register('SLO Owner', 'slo@example.com');
    const monitorResponse = await request(app)
      .post('/api/monitors')
      .set(auth(account.token))
      .send({ name: 'Payments', url: 'https://payments.example.com/health' });
    const monitor = await Monitor.findById(monitorResponse.body.data._id);
    await CheckLog.insertMany([
      { monitorId: monitor._id, region: 'global', responseTimeMs: 100, isUp: true },
      { monitorId: monitor._id, region: 'global', responseTimeMs: 140, isUp: true },
      { monitorId: monitor._id, region: 'global', responseTimeMs: 200, isUp: false }
    ]);
    await request(app)
      .patch('/api/workspace')
      .set(auth(account.token))
      .send({ sloTargetPercentage: 99 })
      .expect(200);
    const report = await request(app).get('/api/workspace/slo?range=30d').set(auth(account.token));
    expect(report.status).toBe(200);
    expect(report.body.data.totalChecks).toBe(3);
    expect(report.body.data.uptimePercentage).toBeCloseTo(66.67, 2);
    expect(report.body.data.allowedFailedChecks).toBeCloseTo(0.03, 2);
    expect(report.body.data.remainingErrorBudget).toBeCloseTo(-0.97, 2);
    expect(report.body.data.monitors[0].regions).toEqual([
      expect.objectContaining({
        region: 'global',
        checks: 3,
        failedChecks: 1,
        uptimePercentage: 66.67
      })
    ]);
  });

  it('rejects a private-network workspace webhook destination', async () => {
    const account = await register('Webhook Owner', 'hook@example.com');
    const response = await request(app)
      .post('/api/workspace/webhooks')
      .set(auth(account.token))
      .send({
        name: 'Private callback',
        url: 'https://127.0.0.1/hook',
        events: ['incident.opened']
      });
    expect(response.status).toBe(400);
  });
});
