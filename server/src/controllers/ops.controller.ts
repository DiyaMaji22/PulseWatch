import type { NextFunction, Request, Response } from 'express';
import { getDeadLetterQueue, getMonitorQueue } from '../jobs/monitor.queue.js';
import Monitor from '../models/Monitor.js';
import { asyncHandler } from '../utils/async-handler.js';

function queryNumber(value: unknown, fallback: number): number {
  if (typeof value !== 'string') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function pagination(query: Request['query']): { start: number; end: number } {
  const start = Math.max(0, Math.min(10000, queryNumber(query.start, 0)));
  const end = Math.min(start + 99, Math.max(start, queryNumber(query.end, start + 49)));
  return { start, end };
}

export async function queueOverview(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const regions = (await Monitor.distinct('targetRegions')) as string[];
    const selectedRegions = regions.length ? regions : ['global'];
    const dead = getDeadLetterQueue();
    const [regionalCounts, deadCounts] = await Promise.all([
      Promise.all(
        selectedRegions.map(async (region) => [
          region,
          await getMonitorQueue(region).getJobCounts(
            'waiting',
            'active',
            'delayed',
            'failed',
            'completed',
            'paused'
          )
        ])
      ),
      dead.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed', 'paused')
    ]);
    res.json({
      success: true,
      data: {
        monitorChecksByRegion: Object.fromEntries(regionalCounts),
        deadLetters: deadCounts,
        sampledAt: new Date().toISOString()
      }
    });
  } catch (error) {
    next(error);
  }
}

export const listDeadLetters = asyncHandler(async (req, res) => {
  const { start, end } = pagination(req.query);
  const jobs = await getDeadLetterQueue().getJobs(
    ['waiting', 'delayed', 'failed'],
    start,
    end,
    true
  );
  res.json({
    success: true,
    data: jobs.map((job) => ({
      id: String(job.id),
      originalJobId: job.data.originalJobId,
      monitorId: job.data.monitorId,
      attemptsMade: job.data.attemptsMade,
      failure: job.data.failure,
      failedAt: job.data.failedAt
    }))
  });
});

export const retryDeadLetter = asyncHandler(async (req, res) => {
  const deadLetter = await getDeadLetterQueue().getJob(req.params.id);
  if (!deadLetter) {
    return res.status(404).json({ success: false, message: 'Dead-letter job not found' });
  }
  const monitorId = String(deadLetter.data?.monitorId || '');
  const monitor = await Monitor.findById(monitorId).select('_id isPaused');
  if (!monitor) {
    return res.status(404).json({ success: false, message: 'Associated monitor no longer exists' });
  }
  if (monitor.isPaused) {
    return res
      .status(409)
      .json({ success: false, message: 'Cannot retry a check for a paused monitor' });
  }

  const region = String(deadLetter.data?.region || 'global');
  const monitorQueue = getMonitorQueue(region);
  const stableJobId = `monitor_${monitorId}_${region}`;
  const existing = await monitorQueue.getJob(stableJobId);
  if (existing) {
    const state = await existing.getState();
    if (['waiting', 'active', 'delayed', 'prioritized', 'waiting-children'].includes(state)) {
      return res
        .status(409)
        .json({ success: false, message: 'A check for this monitor is already queued or running' });
    }
    await existing.remove();
  }
  const retryJob = await monitorQueue.add(
    'check-monitor',
    {
      monitorId,
      region,
      replayedFromDeadLetter: String(deadLetter.id),
      scheduledAt: new Date().toISOString()
    },
    { jobId: stableJobId }
  );
  await deadLetter.remove();
  return res
    .status(202)
    .json({ success: true, data: { queuedJobId: String(retryJob.id), monitorId } });
});

export const deleteDeadLetter = asyncHandler(async (req, res) => {
  const job = await getDeadLetterQueue().getJob(req.params.id);
  if (!job) return res.status(404).json({ success: false, message: 'Dead-letter job not found' });
  await job.remove();
  return res.json({ success: true, message: 'Dead-letter record deleted' });
});
