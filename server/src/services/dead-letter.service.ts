import type { Job } from 'bullmq';
import { getDeadLetterQueue, monitorQueueName } from '../jobs/monitor.queue.js';

function redactFailureMessage(value: unknown): string {
  return String(value || 'Unknown worker failure')
    .replace(/https?:\/\/[^\s"'<>]+/gi, (rawUrl) => {
      try {
        const url = new URL(rawUrl.replace(/[),.;]+$/, ''));
        url.username = '';
        url.password = '';
        url.pathname = '/';
        url.search = '';
        url.hash = '';
        return url.origin;
      } catch {
        return '[URL redacted]';
      }
    })
    .replace(/\b(password|passwd|token|secret|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 1000);
}

interface ArchiveJobShape {
  id?: string | number;
  opts?: { attempts?: number };
  attemptsMade?: number;
  data?: { monitorId?: string; region?: string; scheduledAt?: string | null };
}

export async function archiveTerminalFailure(
  job: Job | ArchiveJobShape | undefined | null,
  error: unknown
): Promise<boolean> {
  if (!job) return false;
  const maxAttempts = Math.max(1, Number(job.opts?.attempts) || 1);
  if (Number(job.attemptsMade || 0) < maxAttempts) return false;

  const deadLetterQueue = getDeadLetterQueue();
  const originalJobId = String(job.id || 'unknown');
  const details = error as { name?: unknown; code?: unknown; message?: unknown } | null | undefined;
  const region = job.data?.region || 'global';
  await deadLetterQueue.add(
    'terminal-failure',
    {
      sourceQueue: monitorQueueName(region),
      region,
      originalJobId,
      monitorId: String(job.data?.monitorId || ''),
      payload: { scheduledAt: job.data?.scheduledAt || null },
      attemptsMade: Number(job.attemptsMade || 0),
      failure: {
        name: String(details?.name || 'Error').slice(0, 100),
        code: String(details?.code || '').slice(0, 80),
        message: redactFailureMessage(details?.message)
      },
      failedAt: new Date().toISOString()
    },
    {
      jobId: `dead_${originalJobId}`,
      removeOnComplete: false,
      removeOnFail: false
    }
  );
  return true;
}

export { redactFailureMessage };
