import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import axios from 'axios';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import app from '../src/app.js';
import CheckLog from '../src/models/CheckLog.js';
import Heartbeat from '../src/models/Heartbeat.js';
import Incident from '../src/models/Incident.js';
import Monitor from '../src/models/Monitor.js';
import StatusPage from '../src/models/StatusPage.js';
import WebhookDelivery from '../src/models/WebhookDelivery.js';
import WorkspaceApiKey from '../src/models/WorkspaceApiKey.js';
import WorkspaceWebhook from '../src/models/WorkspaceWebhook.js';
import { decryptSecret } from '../src/services/crypto.service.js';
import {
  MAX_CLIENTS_PER_WORKSPACE,
  getActiveStreamCount,
  publishWorkspaceEvent,
  subscribeWorkspaceEvents
} from '../src/services/events.service.js';
import { pingMonitor } from '../src/services/pinger/check.js';
import { isMonitorInMaintenance } from '../src/utils/maintenance.js';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

beforeAll(connectTestDB);
afterEach(async () => {
  jest.restoreAllMocks();
  await clearTestDB();
});
afterAll(closeTestDB);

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

async function createMonitor(token, workspaceId, overrides = {}) {
  const response = await request(app)
    .post('/api/monitors')
    .set(auth(token, workspaceId))
    .send({ name: 'API Monitor', url: 'https://api.example.com/health', ...overrides });
  expect(response.status).toBe(201);
  return response.body.data;
}

function createMockReq() {
  return new EventEmitter();
}

function createMockRes() {
  const res = new EventEmitter();
  res.headers = {};
  res.chunks = [];
  res.writableEnded = false;
  res.destroyed = false;
  res.setHeader = (name, value) => {
    res.headers[name] = value;
  };
  res.flushHeaders = jest.fn();
  res.write = (chunk) => {
    res.chunks.push(String(chunk));
    return true;
  };
  return res;
}

describe('isMonitorInMaintenance', () => {
  const baseNow = new Date('2026-01-10T12:00:00.000Z'); // Saturday UTC

  it('returns false when monitor is missing or has no maintenance config', () => {
    expect(isMonitorInMaintenance(null, baseNow)).toBe(false);
    expect(isMonitorInMaintenance(undefined, baseNow)).toBe(false);
    expect(isMonitorInMaintenance({}, baseNow)).toBe(false);
    expect(
      isMonitorInMaintenance({ maintenanceUntil: null, maintenanceWindows: [] }, baseNow)
    ).toBe(false);
  });

  it('respects maintenanceUntil in the future vs past', () => {
    expect(
      isMonitorInMaintenance({ maintenanceUntil: new Date(baseNow.getTime() + 60_000) }, baseNow)
    ).toBe(true);
    expect(
      isMonitorInMaintenance({ maintenanceUntil: new Date(baseNow.getTime() - 60_000) }, baseNow)
    ).toBe(false);
  });

  it('evaluates one-off maintenance windows accurately', () => {
    const window = {
      startAt: '2026-01-10T11:00:00.000Z',
      endAt: '2026-01-10T13:00:00.000Z',
      recurringWeekly: false
    };
    const subject = { maintenanceWindows: [window] };
    expect(isMonitorInMaintenance(subject, new Date('2026-01-10T11:00:00.000Z'))).toBe(true);
    expect(isMonitorInMaintenance(subject, baseNow)).toBe(true);
    expect(isMonitorInMaintenance(subject, new Date('2026-01-10T13:00:00.000Z'))).toBe(true);
    expect(isMonitorInMaintenance(subject, new Date('2026-01-10T10:59:59.000Z'))).toBe(false);
    expect(isMonitorInMaintenance(subject, new Date('2026-01-10T13:00:01.000Z'))).toBe(false);
    expect(isMonitorInMaintenance(subject, new Date('2026-01-17T12:00:00.000Z'))).toBe(false);
  });

  it('evaluates recurringWeekly windows including Saturday-to-Sunday UTC wrap-around', () => {
    const sameDay = {
      maintenanceWindows: [
        {
          startAt: '2026-01-03T10:00:00.000Z', // Saturday 10:00 UTC
          endAt: '2026-01-03T12:00:00.000Z', // Saturday 12:00 UTC
          recurringWeekly: true
        }
      ]
    };
    expect(isMonitorInMaintenance(sameDay, new Date('2026-01-17T11:00:00.000Z'))).toBe(true);
    expect(isMonitorInMaintenance(sameDay, new Date('2026-01-17T12:00:01.000Z'))).toBe(false);

    // Saturday 23:00 UTC -> Sunday 02:00 UTC across the UTC week boundary.
    const wrapAround = {
      maintenanceWindows: [
        {
          startAt: '2026-01-03T23:00:00.000Z', // Saturday
          endAt: '2026-01-04T02:00:00.000Z', // Sunday
          recurringWeekly: true
        }
      ]
    };
    expect(isMonitorInMaintenance(wrapAround, new Date('2026-01-10T22:59:59.000Z'))).toBe(false);
    expect(isMonitorInMaintenance(wrapAround, new Date('2026-01-10T23:30:00.000Z'))).toBe(true);
    expect(isMonitorInMaintenance(wrapAround, new Date('2026-01-11T01:30:00.000Z'))).toBe(true);
    expect(isMonitorInMaintenance(wrapAround, new Date('2026-01-11T02:00:01.000Z'))).toBe(false);
    // Earlier week Sunday 01:00 UTC also matches via positive modulo wrap.
    expect(isMonitorInMaintenance(wrapAround, new Date('2025-12-28T01:00:00.000Z'))).toBe(true);
  });
});

describe('Wave 1 monitor features', () => {
  it('supports bulk pause, resume, and maintenance scoped to the caller workspace', async () => {
    const ownerA = await register('Bulk Owner A', 'bulk-a@example.com');
    const ownerB = await register('Bulk Owner B', 'bulk-b@example.com');
    const wsA = String(ownerA.workspace.id);
    const wsB = String(ownerB.workspace.id);

    const m1 = await createMonitor(ownerA.token, wsA, { name: 'Service One' });
    const m2 = await createMonitor(ownerA.token, wsA, { name: 'Service Two' });
    const other = await createMonitor(ownerB.token, wsB, { name: 'Other Workspace Service' });

    const ids = [String(m1._id), String(m2._id), String(other._id)];

    const pauseRes = await request(app)
      .post('/api/monitors/bulk')
      .set(auth(ownerA.token, wsA))
      .send({ ids, action: 'pause' });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.data).toEqual({ action: 'pause', count: 2 });

    const [a1Paused, a2Paused, bPaused] = await Promise.all([
      Monitor.findById(m1._id).lean(),
      Monitor.findById(m2._id).lean(),
      Monitor.findById(other._id).lean()
    ]);
    expect(a1Paused.isPaused).toBe(true);
    expect(a2Paused.isPaused).toBe(true);
    expect(bPaused.isPaused).toBe(false);

    const resumeRes = await request(app)
      .post('/api/monitors/bulk')
      .set(auth(ownerA.token, wsA))
      .send({ ids, action: 'resume' });
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.data).toEqual({ action: 'resume', count: 2 });
    expect((await Monitor.findById(m1._id).lean()).isPaused).toBe(false);

    const missingMinutes = await request(app)
      .post('/api/monitors/bulk')
      .set(auth(ownerA.token, wsA))
      .send({ ids: [String(m1._id)], action: 'maintenance' });
    expect(missingMinutes.status).toBe(400);

    const maintRes = await request(app)
      .post('/api/monitors/bulk')
      .set(auth(ownerA.token, wsA))
      .send({ ids, action: 'maintenance', minutes: 45 });
    expect(maintRes.status).toBe(200);
    expect(maintRes.body.data).toEqual({ action: 'maintenance', count: 2 });
    const [a1Maint, bMaint] = await Promise.all([
      Monitor.findById(m1._id).lean(),
      Monitor.findById(other._id).lean()
    ]);
    expect(new Date(a1Maint.maintenanceUntil).getTime()).toBeGreaterThan(Date.now());
    expect(bMaint.maintenanceUntil).toBeNull();
  });

  it('allows owner bulk delete with cascade cleanup and denies member and viewer', async () => {
    const owner = await register('Bulk Del Owner', 'bulk-del-owner@example.com');
    const wsId = String(owner.workspace.id);
    const member = await inviteAndAccept(
      owner.token,
      wsId,
      'bulk-del-member@example.com',
      'member',
      'Bulk Member'
    );
    const viewer = await inviteAndAccept(
      owner.token,
      wsId,
      'bulk-del-viewer@example.com',
      'viewer',
      'Bulk Viewer'
    );

    const monitor = await createMonitor(owner.token, wsId, { name: 'Disposable' });
    const storedMonitor = await Monitor.findById(monitor._id).lean();
    await CheckLog.create({
      monitorId: monitor._id,
      region: 'global',
      responseTimeMs: 120,
      isUp: true
    });
    await Incident.create({
      monitorId: monitor._id,
      region: 'global',
      status: 'OPEN',
      cause: 'Test outage'
    });
    const statusPage = await StatusPage.create({
      userId: storedMonitor.userId,
      workspaceId: wsId,
      slug: 'bulk-delete-page',
      title: 'Bulk Delete Page',
      monitorIds: [monitor._id]
    });

    const memberDelete = await request(app)
      .post('/api/monitors/bulk')
      .set(auth(member.token, wsId))
      .send({ ids: [String(monitor._id)], action: 'delete' });
    const viewerDelete = await request(app)
      .post('/api/monitors/bulk')
      .set(auth(viewer.token, wsId))
      .send({ ids: [String(monitor._id)], action: 'delete' });
    expect(memberDelete.status).toBe(403);
    expect(viewerDelete.status).toBe(403);

    const ownerDelete = await request(app)
      .post('/api/monitors/bulk')
      .set(auth(owner.token, wsId))
      .send({ ids: [String(monitor._id)], action: 'delete' });
    expect(ownerDelete.status).toBe(200);
    expect(ownerDelete.body.data).toEqual({ action: 'delete', count: 1 });

    expect(await Monitor.findById(monitor._id).lean()).toBeNull();
    expect(await CheckLog.countDocuments({ monitorId: monitor._id })).toBe(0);
    expect(await Incident.countDocuments({ monitorId: monitor._id })).toBe(0);
    const updatedPage = await StatusPage.findById(statusPage._id).lean();
    expect(updatedPage.monitorIds).toHaveLength(0);
  });

  it('validates tags, failureThreshold, maintenanceWindows, and supports tag filtering and sorting', async () => {
    const owner = await register('Tags Owner', 'tags-owner@example.com');
    const wsId = String(owner.workspace.id);

    const first = await createMonitor(owner.token, wsId, {
      name: 'Zulu Monitor',
      tags: ['Prod', 'API-1'],
      failureThreshold: 3,
      maintenanceWindows: [
        {
          startAt: '2026-06-01T00:00:00.000Z',
          endAt: '2026-06-01T02:00:00.000Z',
          label: 'Weekly deploy',
          recurringWeekly: true
        }
      ]
    });
    expect(first.tags).toEqual(['prod', 'api-1']);
    expect(first.failureThreshold).toBe(3);
    expect(first.maintenanceWindows).toHaveLength(1);

    await createMonitor(owner.token, wsId, {
      name: 'Alpha Monitor',
      tags: ['prod']
    });

    const bothTags = await request(app)
      .get('/api/monitors?tags=prod,api-1')
      .set(auth(owner.token, wsId));
    expect(bothTags.status).toBe(200);
    expect(bothTags.body.data.map((item) => item.name)).toEqual(['Zulu Monitor']);

    const sorted = await request(app)
      .get('/api/monitors?tags=prod&sort=name&order=asc')
      .set(auth(owner.token, wsId));
    expect(sorted.status).toBe(200);
    expect(sorted.body.data.map((item) => item.name)).toEqual(['Alpha Monitor', 'Zulu Monitor']);

    const invalidTag = await request(app)
      .post('/api/monitors')
      .set(auth(owner.token, wsId))
      .send({ name: 'Bad Tag', url: 'https://api.example.com/health', tags: ['bad tag!'] });
    expect(invalidTag.status).toBe(400);

    const invalidWindow = await request(app)
      .post('/api/monitors')
      .set(auth(owner.token, wsId))
      .send({
        name: 'Bad Window',
        url: 'https://api.example.com/health',
        maintenanceWindows: [
          {
            startAt: '2026-06-01T02:00:00.000Z',
            endAt: '2026-06-01T02:00:00.000Z'
          }
        ]
      });
    expect(invalidWindow.status).toBe(400);

    const invalidThreshold = await request(app)
      .post('/api/monitors')
      .set(auth(owner.token, wsId))
      .send({
        name: 'Bad Threshold',
        url: 'https://api.example.com/health',
        failureThreshold: 11
      });
    expect(invalidThreshold.status).toBe(400);
  });

  it('returns clamped UTC uptime history buckets scoped to workspace', async () => {
    const owner = await register('Uptime Owner', 'uptime-owner@example.com');
    const other = await register('Uptime Other', 'uptime-other@example.com');
    const wsId = String(owner.workspace.id);
    const otherWsId = String(other.workspace.id);

    const monitor = await createMonitor(owner.token, wsId, { name: 'History Monitor' });
    const now = new Date();
    const todayNoon = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12, 0, 0);
    const dayDate = (daysAgo) => new Date(todayNoon - daysAgo * DAY_MS);
    const dayKey = (daysAgo) => dayDate(daysAgo).toISOString().slice(0, 10);

    await CheckLog.insertMany([
      // Today: 100% UP (maintenance DOWN check excluded)
      {
        monitorId: monitor._id,
        region: 'global',
        responseTimeMs: 50,
        isUp: true,
        checkedAt: dayDate(0)
      },
      {
        monitorId: monitor._id,
        region: 'global',
        responseTimeMs: 60,
        isUp: true,
        checkedAt: dayDate(0)
      },
      {
        monitorId: monitor._id,
        region: 'global',
        responseTimeMs: 80,
        isUp: false,
        inMaintenance: true,
        checkedAt: dayDate(0)
      },
      // 1 day ago: 9/10 UP -> 90% -> DEGRADED
      ...Array.from({ length: 9 }, () => ({
        monitorId: monitor._id,
        region: 'global',
        responseTimeMs: 90,
        isUp: true,
        checkedAt: dayDate(1)
      })),
      {
        monitorId: monitor._id,
        region: 'global',
        responseTimeMs: 250,
        isUp: false,
        checkedAt: dayDate(1)
      },
      // 2 days ago: 1/2 UP -> 50% -> DOWN
      {
        monitorId: monitor._id,
        region: 'global',
        responseTimeMs: 70,
        isUp: true,
        checkedAt: dayDate(2)
      },
      {
        monitorId: monitor._id,
        region: 'global',
        responseTimeMs: 300,
        isUp: false,
        checkedAt: dayDate(2)
      }
      // 3 days ago: no logs -> NO_DATA
    ]);

    const defaultHistory = await request(app)
      .get(`/api/monitors/${monitor._id}/uptime-history`)
      .set(auth(owner.token, wsId));
    expect(defaultHistory.status).toBe(200);
    expect(defaultHistory.body.data).toHaveLength(30);

    const minClamped = await request(app)
      .get(`/api/monitors/${monitor._id}/uptime-history?days=3`)
      .set(auth(owner.token, wsId));
    expect(minClamped.status).toBe(200);
    expect(minClamped.body.data).toHaveLength(7);

    const maxClamped = await request(app)
      .get(`/api/monitors/${monitor._id}/uptime-history?days=120`)
      .set(auth(owner.token, wsId));
    expect(maxClamped.status).toBe(200);
    expect(maxClamped.body.data).toHaveLength(90);

    const byDate = new Map(minClamped.body.data.map((bucket) => [bucket.date, bucket]));
    expect(byDate.get(dayKey(0))).toEqual({
      date: dayKey(0),
      totalChecks: 2,
      upChecks: 2,
      uptimePercentage: 100,
      status: 'UP'
    });
    expect(byDate.get(dayKey(1))).toEqual({
      date: dayKey(1),
      totalChecks: 10,
      upChecks: 9,
      uptimePercentage: 90,
      status: 'DEGRADED'
    });
    expect(byDate.get(dayKey(2))).toEqual({
      date: dayKey(2),
      totalChecks: 2,
      upChecks: 1,
      uptimePercentage: 50,
      status: 'DOWN'
    });
    expect(byDate.get(dayKey(3))).toEqual({
      date: dayKey(3),
      totalChecks: 0,
      upChecks: 0,
      uptimePercentage: null,
      status: 'NO_DATA'
    });

    const crossWorkspace = await request(app)
      .get(`/api/monitors/${monitor._id}/uptime-history`)
      .set(auth(other.token, otherWsId));
    expect(crossWorkspace.status).toBe(404);
  });

  it('supports incident notes, resolve, reopen, and 409 conflict on duplicate open incident', async () => {
    const owner = await register('Incident Owner', 'incident-owner@example.com');
    const wsId = String(owner.workspace.id);
    const monitor = await createMonitor(owner.token, wsId, { name: 'Incident Service' });

    const incident = await Incident.create({
      monitorId: monitor._id,
      region: 'global',
      status: 'OPEN',
      cause: '502 Bad Gateway'
    });

    const blankNote = await request(app)
      .post(`/api/monitors/${monitor._id}/incidents/${incident._id}/notes`)
      .set(auth(owner.token, wsId))
      .send({ text: '   ' });
    expect(blankNote.status).toBe(400);

    const addedNote = await request(app)
      .post(`/api/monitors/${monitor._id}/incidents/${incident._id}/notes`)
      .set(auth(owner.token, wsId))
      .send({ text: 'Restarted upstream pod' });
    expect(addedNote.status).toBe(201);
    expect(addedNote.body.data.notes).toHaveLength(1);
    expect(addedNote.body.data.notes[0]).toEqual(
      expect.objectContaining({
        authorName: 'Incident Owner',
        text: 'Restarted upstream pod'
      })
    );

    const resolved = await request(app)
      .post(`/api/monitors/${monitor._id}/incidents/${incident._id}/resolve`)
      .set(auth(owner.token, wsId));
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe('RESOLVED');
    expect(resolved.body.data.resolvedAt).toBeTruthy();

    const reopened = await request(app)
      .post(`/api/monitors/${monitor._id}/incidents/${incident._id}/reopen`)
      .set(auth(owner.token, wsId));
    expect(reopened.status).toBe(200);
    expect(reopened.body.data.status).toBe('OPEN');
    expect(reopened.body.data.resolvedAt).toBeNull();

    const olderResolved = await Incident.create({
      monitorId: monitor._id,
      region: 'global',
      status: 'RESOLVED',
      cause: 'Earlier outage',
      resolvedAt: new Date(Date.now() - 60_000)
    });

    const conflict = await request(app)
      .post(`/api/monitors/${monitor._id}/incidents/${olderResolved._id}/reopen`)
      .set(auth(owner.token, wsId));
    expect(conflict.status).toBe(409);
  });
});

describe('Scoped workspace API keys', () => {
  it('stores only SHA-256 keyHash, enforces scopes and member role, and rejects revoked keys', async () => {
    const owner = await register('Key Owner', 'key-owner@example.com');
    const wsId = String(owner.workspace.id);
    const monitor = await createMonitor(owner.token, wsId, { name: 'Protected Monitor' });
    const incident = await Incident.create({
      monitorId: monitor._id,
      region: 'global',
      status: 'OPEN',
      cause: 'Outage'
    });

    const createdRead = await request(app)
      .post('/api/workspace/api-keys')
      .set(auth(owner.token, wsId))
      .send({ name: 'Readonly Key', scopes: ['monitors:read'] });
    expect(createdRead.status).toBe(201);
    const readKey = createdRead.body.data.key;
    const readKeyId = String(createdRead.body.data._id);
    expect(readKey).toMatch(/^pw_live_[a-f0-9]{48}$/);
    expect(createdRead.body.data.keyPrefix).toBe(readKey.slice(0, 16));

    const stored = await WorkspaceApiKey.findById(readKeyId).select('+keyHash').lean();
    expect(stored.keyHash).toBe(sha256(readKey));
    expect(stored.keyHash).not.toBe(readKey);
    expect(stored).not.toHaveProperty('key');

    const listed = await request(app).get('/api/workspace/api-keys').set(auth(owner.token, wsId));
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0]).not.toHaveProperty('key');
    expect(listed.body.data[0]).not.toHaveProperty('keyHash');

    const viaHeader = await request(app).get('/api/monitors').set({ 'x-api-key': readKey });
    const viaBearer = await request(app)
      .get('/api/monitors')
      .set({ Authorization: `Bearer ${readKey}` });
    expect(viaHeader.status).toBe(200);
    expect(viaBearer.status).toBe(200);

    const deniedCreate = await request(app)
      .post('/api/monitors')
      .set({ 'x-api-key': readKey })
      .send({ name: 'Denied', url: 'https://api.example.com/health' });
    const deniedNote = await request(app)
      .post(`/api/monitors/${monitor._id}/incidents/${incident._id}/notes`)
      .set({ 'x-api-key': readKey })
      .send({ text: 'Unauthorized note' });
    const deniedResolve = await request(app)
      .post(`/api/monitors/${monitor._id}/incidents/${incident._id}/resolve`)
      .set({ 'x-api-key': readKey });
    expect(deniedCreate.status).toBe(403);
    expect(deniedNote.status).toBe(403);
    expect(deniedResolve.status).toBe(403);

    const createdWrite = await request(app)
      .post('/api/workspace/api-keys')
      .set(auth(owner.token, wsId))
      .send({ name: 'Writer Key', scopes: ['monitors:read', 'monitors:write'] });
    expect(createdWrite.status).toBe(201);
    const writeKey = createdWrite.body.data.key;

    const deniedDelete = await request(app)
      .delete(`/api/monitors/${monitor._id}`)
      .set({ 'x-api-key': writeKey });
    expect(deniedDelete.status).toBe(403);

    const revoked = await request(app)
      .delete(`/api/workspace/api-keys/${readKeyId}`)
      .set(auth(owner.token, wsId));
    expect(revoked.status).toBe(200);

    const afterRevokeHeader = await request(app).get('/api/monitors').set({ 'x-api-key': readKey });
    const afterRevokeBearer = await request(app)
      .get('/api/monitors')
      .set({ Authorization: `Bearer ${readKey}` });
    expect(afterRevokeHeader.status).toBe(401);
    expect(afterRevokeBearer.status).toBe(401);
  });
});

describe('Webhook delivery log and test event', () => {
  it('records test deliveries with signaturePrefix and durationMs without exposing signing secrets', async () => {
    const owner = await register('Webhook Owner', 'webhook-owner@example.com');
    const wsId = String(owner.workspace.id);

    const lookupSpy = jest
      .spyOn(dns, 'lookup')
      .mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ status: 200, data: 'ok' });

    try {
      const created = await request(app)
        .post('/api/workspace/webhooks')
        .set(auth(owner.token, wsId))
        .send({
          name: 'Ops webhook',
          url: 'https://hooks.example.com/pulsewatch',
          events: ['incident.opened']
        });
      expect(created.status).toBe(201);
      const webhookId = String(created.body.data.id);
      const signingSecret = created.body.data.signingSecret;
      expect(signingSecret).toEqual(expect.any(String));

      const testRes = await request(app)
        .post(`/api/workspace/webhooks/${webhookId}/test`)
        .set(auth(owner.token, wsId));
      expect(testRes.status).toBe(200);
      expect(testRes.body.data).toEqual(
        expect.objectContaining({
          event: 'webhook.test',
          statusCode: 200,
          success: true,
          errorCode: null,
          isTest: true
        })
      );
      expect(testRes.body.data.durationMs).toBeGreaterThanOrEqual(0);
      expect(testRes.body.data.signaturePrefix).toMatch(/^sha256=[a-f0-9]{12}$/);
      expect(JSON.stringify(testRes.body)).not.toContain(signingSecret);
      expect(testRes.body.data).not.toHaveProperty('secretEncrypted');

      expect(postSpy).toHaveBeenCalledTimes(1);
      const [, postedBody, postedConfig] = postSpy.mock.calls[0];
      const timestamp = postedConfig.headers['X-PulseWatch-Timestamp'];
      const expectedSig = `sha256=${crypto
        .createHmac('sha256', signingSecret)
        .update(`${timestamp}.${postedBody}`)
        .digest('hex')}`;
      expect(postedConfig.headers['X-PulseWatch-Event']).toBe('webhook.test');
      expect(postedConfig.headers['X-PulseWatch-Signature']).toBe(expectedSig);
      expect(testRes.body.data.signaturePrefix).toBe(expectedSig.slice(0, 19));

      const deliveriesRes = await request(app)
        .get(`/api/workspace/webhooks/${webhookId}/deliveries`)
        .set(auth(owner.token, wsId));
      expect(deliveriesRes.status).toBe(200);
      expect(deliveriesRes.body.data).toHaveLength(1);
      expect(deliveriesRes.body.data[0]).toEqual(
        expect.objectContaining({
          event: 'webhook.test',
          statusCode: 200,
          success: true,
          isTest: true,
          signaturePrefix: expectedSig.slice(0, 19)
        })
      );
      expect(JSON.stringify(deliveriesRes.body)).not.toContain(signingSecret);

      const savedDelivery = await WebhookDelivery.findOne({ webhookId }).lean();
      expect(savedDelivery.isTest).toBe(true);
      const updatedWebhook = await WorkspaceWebhook.findById(webhookId).lean();
      expect(updatedWebhook.lastDeliveredAt).toBeTruthy();
      expect(updatedWebhook.lastFailureAt).toBeNull();
    } finally {
      lookupSpy.mockRestore();
      postSpy.mockRestore();
    }
  });
});

describe('SSE events service', () => {
  it('routes sanitized events per workspace, cleans up on close, and enforces MAX_CLIENTS_PER_WORKSPACE', () => {
    const wsA = 'sse-test-workspace-a';
    const wsB = 'sse-test-workspace-b';
    const wsCap = 'sse-test-workspace-cap';
    const cleanupPairs = [];

    const subscribe = (workspaceId) => {
      const req = createMockReq();
      const res = createMockRes();
      const ok = subscribeWorkspaceEvents(workspaceId, req, res);
      if (ok) cleanupPairs.push({ req, res });
      return { req, res, ok };
    };

    try {
      const clientA = subscribe(wsA);
      const clientB = subscribe(wsB);
      expect(clientA.ok).toBe(true);
      expect(clientB.ok).toBe(true);
      expect(getActiveStreamCount(wsA)).toBe(1);
      expect(getActiveStreamCount(wsB)).toBe(1);
      expect(getActiveStreamCount()).toBeGreaterThanOrEqual(2);
      expect(clientA.res.headers['Content-Type']).toBe('text/event-stream');
      expect(clientA.res.flushHeaders).toHaveBeenCalledTimes(1);
      expect(clientA.res.chunks[0]).toBe(': connected\n\n');

      publishWorkspaceEvent(wsA, 'monitor\r\n.checked\n', { status: 'UP' });
      expect(clientA.res.chunks).toHaveLength(2);
      expect(clientA.res.chunks[1]).toMatch(/^event: monitor\.checked\ndata: /);
      const dataLine = clientA.res.chunks[1].split('\n')[1].replace(/^data: /, '');
      expect(JSON.parse(dataLine)).toEqual(
        expect.objectContaining({
          event: 'monitor.checked',
          data: { status: 'UP' }
        })
      );
      expect(clientB.res.chunks).toHaveLength(1);

      clientA.req.emit('close');
      expect(getActiveStreamCount(wsA)).toBe(0);
      expect(getActiveStreamCount(wsB)).toBe(1);

      for (let i = 0; i < MAX_CLIENTS_PER_WORKSPACE; i += 1) {
        expect(subscribe(wsCap).ok).toBe(true);
      }
      expect(getActiveStreamCount(wsCap)).toBe(MAX_CLIENTS_PER_WORKSPACE);
      expect(subscribe(wsCap).ok).toBe(false);
      expect(getActiveStreamCount(wsCap)).toBe(MAX_CLIENTS_PER_WORKSPACE);
    } finally {
      for (const { req } of cleanupPairs) {
        req.emit('close');
      }
    }

    expect(getActiveStreamCount(wsA)).toBe(0);
    expect(getActiveStreamCount(wsB)).toBe(0);
    expect(getActiveStreamCount(wsCap)).toBe(0);
  });
});

describe('Heartbeat recentPings', () => {
  it('caps recentPings at 20 ok entries and sets dueAt after 25 pings', async () => {
    const owner = await register('Heartbeat Owner', 'hb-recent@example.com');
    const wsId = String(owner.workspace.id);
    const created = await request(app)
      .post('/api/heartbeats')
      .set(auth(owner.token, wsId))
      .send({ name: 'Frequent job', periodMinutes: 10, graceMinutes: 5 });
    expect(created.status).toBe(201);
    const { _id, token } = created.body.data;

    for (let i = 0; i < 25; i += 1) {
      const pingRes = await request(app).get(`/api/public/heartbeat/${token}`);
      expect(pingRes.status).toBe(200);
    }

    const stored = await Heartbeat.findById(_id).lean();
    expect(stored.status).toBe('UP');
    expect(stored.lastPingAt).toBeTruthy();
    expect(stored.dueAt).toBeTruthy();
    expect(new Date(stored.dueAt).getTime()).toBeGreaterThan(Date.now());
    expect(stored.recentPings).toHaveLength(20);
    expect(stored.recentPings.every((entry) => entry.ok === true && Boolean(entry.at))).toBe(true);
  });
});

describe('Rich checks SSRF safety and encrypted POST body', () => {
  it('blocks private TCP and DNS targets without connecting and honors failureThreshold', async () => {
    const owner = await register('Check Owner', 'check-owner@example.com');
    const wsId = String(owner.workspace.id);
    const existingMonitor = await createMonitor(owner.token, wsId, { name: 'Seed User' });
    const seedDoc = await Monitor.findById(existingMonitor._id).lean();

    const tcpMonitor = await Monitor.create({
      userId: seedDoc.userId,
      workspaceId: wsId,
      name: 'Blocked TCP',
      url: 'http://127.0.0.1:9999',
      checkType: 'tcp',
      tcpPort: 9999,
      failureThreshold: 3
    });
    const dnsMonitor = await Monitor.create({
      userId: seedDoc.userId,
      workspaceId: wsId,
      name: 'Blocked DNS',
      url: 'http://localhost',
      checkType: 'dns',
      dnsRecordType: 'A'
    });

    const connectSpy = jest.spyOn(net, 'createConnection');
    const resolveSpy = jest.spyOn(dns, 'resolve');

    try {
      const firstTcp = await pingMonitor(tcpMonitor, { region: 'global' });
      expect(firstTcp.log.isUp).toBe(false);
      expect(firstTcp.log.errorMessage).toMatch(/Target blocked:/i);
      expect(firstTcp.monitor.status).toBe('DOWN');
      expect(firstTcp.monitor.consecutiveFailures).toBe(1);
      expect(await Incident.countDocuments({ monitorId: tcpMonitor._id, status: 'OPEN' })).toBe(0);

      await pingMonitor(tcpMonitor, { region: 'global' });
      expect(await Incident.countDocuments({ monitorId: tcpMonitor._id, status: 'OPEN' })).toBe(0);

      const thirdTcp = await pingMonitor(tcpMonitor, { region: 'global' });
      expect(thirdTcp.monitor.consecutiveFailures).toBe(3);
      expect(await Incident.countDocuments({ monitorId: tcpMonitor._id, status: 'OPEN' })).toBe(1);
      expect(connectSpy).not.toHaveBeenCalled();

      const dnsResult = await pingMonitor(dnsMonitor, { region: 'global' });
      expect(dnsResult.log.isUp).toBe(false);
      expect(dnsResult.log.errorMessage).toMatch(/Target blocked:/i);
      expect(dnsResult.monitor.status).toBe('DOWN');
      expect(resolveSpy).not.toHaveBeenCalled();
    } finally {
      connectSpy.mockRestore();
      resolveSpy.mockRestore();
    }

    const secretBody = '{"token":"super-secret-body"}';
    const postMonitor = await createMonitor(owner.token, wsId, {
      name: 'POST Monitor',
      url: 'https://api.example.com/ingest',
      method: 'POST',
      requestBody: secretBody
    });
    expect(postMonitor.hasRequestBody).toBe(true);
    expect(postMonitor).not.toHaveProperty('requestBody');
    expect(postMonitor).not.toHaveProperty('requestBodyEncrypted');
    expect(JSON.stringify(postMonitor)).not.toContain('super-secret-body');

    const storedPost = await Monitor.findById(postMonitor._id)
      .select('+requestBodyEncrypted')
      .lean();
    expect(storedPost.requestBodyEncrypted).toEqual(expect.any(String));
    expect(storedPost.requestBodyEncrypted).not.toContain('super-secret-body');
    expect(decryptSecret(storedPost.requestBodyEncrypted)).toBe(secretBody);

    const fetched = await request(app)
      .get(`/api/monitors/${postMonitor._id}`)
      .set(auth(owner.token, wsId));
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.hasRequestBody).toBe(true);
    expect(fetched.body.data).not.toHaveProperty('requestBody');
    expect(fetched.body.data).not.toHaveProperty('requestBodyEncrypted');
  });
});
