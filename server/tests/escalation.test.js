import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';
import User from '../src/models/User.js';
import Workspace from '../src/models/Workspace.js';
import WorkspaceMember from '../src/models/WorkspaceMember.js';
import Monitor from '../src/models/Monitor.js';
import Incident from '../src/models/Incident.js';

const sendMonitorAlert = jest.fn();
const dispatchWorkspaceWebhook = jest.fn();
jest.unstable_mockModule('../src/services/alert.service.js', () => ({ sendMonitorAlert }));
jest.unstable_mockModule('../src/services/webhook.service.js', () => ({
  dispatchWorkspaceWebhook
}));
const { escalateUnacknowledgedIncidents } = await import('../src/jobs/escalation.scheduler.js');

beforeAll(connectTestDB);
afterEach(async () => {
  sendMonitorAlert.mockClear();
  dispatchWorkspaceWebhook.mockClear();
  await clearTestDB();
});
afterAll(closeTestDB);

describe('incident escalation policy', () => {
  it('escalates old unacknowledged incidents once per configured interval', async () => {
    const user = await User.create({
      name: 'Escalation User',
      email: 'escalation@example.com',
      passwordHash: 'unused'
    });
    const workspace = await Workspace.create({
      name: 'Escalation',
      slug: 'escalation-workspace',
      ownerId: user._id,
      settings: { escalationMinutes: 10 }
    });
    await WorkspaceMember.create({ workspaceId: workspace._id, userId: user._id, role: 'owner' });
    const monitor = await Monitor.create({
      userId: user._id,
      workspaceId: workspace._id,
      name: 'API',
      url: 'https://api.example.com/health'
    });
    const incident = await Incident.create({
      monitorId: monitor._id,
      region: 'eu-west-1',
      cause: 'timeout',
      startedAt: new Date(Date.now() - 20 * 60_000)
    });
    const first = await escalateUnacknowledgedIncidents(new Date());
    expect(first.escalated).toBe(1);
    expect(sendMonitorAlert).toHaveBeenCalledWith(monitor._id, 'ESCALATED', expect.any(String));
    expect(dispatchWorkspaceWebhook).toHaveBeenCalledWith(
      workspace._id,
      'incident.escalated',
      expect.objectContaining({ incidentId: String(incident._id), region: 'eu-west-1' })
    );
    const second = await escalateUnacknowledgedIncidents(new Date());
    expect(second.escalated).toBe(0);
  });

  it('does not escalate acknowledged incidents', async () => {
    const user = await User.create({
      name: 'Ack User',
      email: 'ack@example.com',
      passwordHash: 'unused'
    });
    const workspace = await Workspace.create({
      name: 'Ack',
      slug: 'ack-workspace',
      ownerId: user._id
    });
    const monitor = await Monitor.create({
      userId: user._id,
      workspaceId: workspace._id,
      name: 'API',
      url: 'https://api.example.com/health'
    });
    await Incident.create({
      monitorId: monitor._id,
      cause: 'timeout',
      startedAt: new Date(Date.now() - 60 * 60_000),
      acknowledgedAt: new Date(),
      acknowledgedBy: user._id
    });
    const result = await escalateUnacknowledgedIncidents(new Date());
    expect(result.escalated).toBe(0);
    expect(sendMonitorAlert).not.toHaveBeenCalled();
  });
});
