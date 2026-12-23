import cron from 'node-cron';
import Monitor from '../models/Monitor.js';
import { getMonitorQueue } from './monitor.queue.js';

const ACTIVE_STATES = new Set(['waiting', 'active', 'delayed', 'prioritized', 'waiting-children']);

interface SchedulableMonitor {
  _id: unknown;
  intervalMinutes: number;
  lastCheckedAt?: Date | null;
  targetRegions?: string[];
  regionalStatuses?: Array<{ region: string; lastCheckedAt?: Date | null }>;
}

export async function enqueueScheduledChecks(
  now: Date = new Date()
): Promise<{ queued: number; skipped: number; failed: number }> {
  const monitors = (await Monitor.find({ isPaused: false })
    .select('_id intervalMinutes lastCheckedAt targetRegions regionalStatuses')
    .lean()) as unknown as SchedulableMonitor[];
  const planned: Array<{ monitorId: string; region: string }> = [];
  for (const monitor of monitors) {
    const regions =
      Array.isArray(monitor.targetRegions) && monitor.targetRegions.length
        ? monitor.targetRegions
        : ['global'];
    for (const region of regions) {
      const regional = monitor.regionalStatuses?.find((entry) => entry.region === region);
      const lastCheckedAt =
        regional?.lastCheckedAt || (regions.length === 1 ? monitor.lastCheckedAt : null);
      const due =
        !lastCheckedAt ||
        now.getTime() - new Date(lastCheckedAt).getTime() >= monitor.intervalMinutes * 60_000;
      if (due) planned.push({ monitorId: String(monitor._id), region });
    }
  }
  if (!planned.length) return { queued: 0, skipped: 0, failed: 0 };
  const results = await Promise.allSettled(
    planned.map(async ({ monitorId, region }) => {
      const queue = getMonitorQueue(region);
      const jobId = `monitor_${monitorId}_${region}`;
      const existing = await queue.getJob(jobId);
      if (existing) {
        const state = await existing.getState();
        if (ACTIVE_STATES.has(state)) return false;
        await existing.remove();
      }
      await queue.add(
        'check-monitor',
        { monitorId, region, scheduledAt: now.toISOString() },
        {
          jobId,
          removeOnComplete: true,
          removeOnFail: { age: 7 * 24 * 60 * 60, count: 5000 }
        }
      );
      return true;
    })
  );
  return {
    queued: results.filter((result) => result.status === 'fulfilled' && result.value === true)
      .length,
    skipped: results.filter((result) => result.status === 'fulfilled' && result.value === false)
      .length,
    failed: results.filter((result) => result.status === 'rejected').length
  };
}

export function startScheduler(): { stop: () => Promise<void> } {
  let inFlight: Promise<unknown> | null = null;
  const task = cron.schedule(
    '* * * * *',
    () => {
      if (inFlight) return;
      inFlight = enqueueScheduledChecks()
        .catch((error: unknown) =>
          console.error(
            'Unable to enqueue scheduled checks:',
            error instanceof Error ? error.message : 'unknown error'
          )
        )
        .finally(() => {
          inFlight = null;
        });
    },
    { scheduled: true, timezone: 'UTC' }
  );
  return {
    async stop() {
      task.stop();
      if (inFlight) await inFlight;
    }
  };
}
