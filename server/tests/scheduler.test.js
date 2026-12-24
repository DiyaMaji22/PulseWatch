import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';
import User from '../src/models/User.js';
import Monitor from '../src/models/Monitor.js';

const queue = { getJob: jest.fn(), add: jest.fn() };
const getMonitorQueue = jest.fn(() => queue);
jest.unstable_mockModule('../src/jobs/monitor.queue.js', () => ({ getMonitorQueue }));
const { enqueueScheduledChecks } = await import('../src/jobs/scheduler.js');

beforeAll(connectTestDB);
afterEach(async () => {
  jest.clearAllMocks();
  await clearTestDB();
});
afterAll(closeTestDB);

describe('BullMQ scheduler enqueueing', () => {
  it('enqueues due monitors with a stable monitor-specific job ID', async () => {
    const user = await User.create({
      name: 'Queue User',
      email: 'queue@example.com',
      passwordHash: 'unused'
    });
    const monitor = await Monitor.create({
      userId: user._id,
      name: 'Queue target',
      url: 'https://api.example.com'
    });
    queue.getJob.mockResolvedValue(null);
    queue.add.mockResolvedValue({ id: `monitor_${monitor._id}_global` });
    const result = await enqueueScheduledChecks(new Date());
    expect(result.queued).toBe(1);
    expect(queue.add).toHaveBeenCalledWith(
      'check-monitor',
      expect.objectContaining({ monitorId: String(monitor._id) }),
      expect.objectContaining({ jobId: `monitor_${monitor._id}_global` })
    );
  });

  it('enqueues independent jobs for every selected region', async () => {
    const user = await User.create({
      name: 'Multi-region User',
      email: 'regions@example.com',
      passwordHash: 'unused'
    });
    const monitor = await Monitor.create({
      userId: user._id,
      name: 'Regional target',
      url: 'https://api.example.com',
      targetRegions: ['us-east-1', 'eu-west-1']
    });
    queue.getJob.mockResolvedValue(null);
    queue.add.mockResolvedValue({ id: 'regional-job' });
    const result = await enqueueScheduledChecks(new Date());
    expect(result.queued).toBe(2);
    expect(getMonitorQueue).toHaveBeenCalledWith('us-east-1');
    expect(getMonitorQueue).toHaveBeenCalledWith('eu-west-1');
    expect(queue.add).toHaveBeenCalledWith(
      'check-monitor',
      expect.objectContaining({ monitorId: String(monitor._id), region: 'us-east-1' }),
      expect.objectContaining({ jobId: `monitor_${monitor._id}_us-east-1` })
    );
    expect(queue.add).toHaveBeenCalledWith(
      'check-monitor',
      expect.objectContaining({ monitorId: String(monitor._id), region: 'eu-west-1' }),
      expect.objectContaining({ jobId: `monitor_${monitor._id}_eu-west-1` })
    );
  });

  it('does not enqueue a second job while a monitor check is waiting or active', async () => {
    const user = await User.create({
      name: 'Queue User',
      email: 'queue@example.com',
      passwordHash: 'unused'
    });
    await Monitor.create({
      userId: user._id,
      name: 'Queue target',
      url: 'https://api.example.com'
    });
    queue.getJob.mockResolvedValue({ getState: async () => 'active' });
    const result = await enqueueScheduledChecks(new Date());
    expect(result.queued).toBe(0);
    expect(result.skipped).toBe(1);
    expect(queue.add).not.toHaveBeenCalled();
  });
});
