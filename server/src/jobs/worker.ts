import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'bullmq';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { captureException, flushTelemetry, initializeTelemetry } from '../config/telemetry.js';
import Monitor from '../models/Monitor.js';
import { archiveTerminalFailure } from '../services/dead-letter.service.js';
import { pingMonitor } from '../services/pinger.service.js';
import {
  closeMonitorQueue,
  getDeadLetterQueue,
  monitorQueueName,
  redisConnectionOptions,
  type MonitorJobData
} from './monitor.queue.js';

function errorCode(error: unknown): string {
  const details = error as { code?: unknown; name?: unknown } | null | undefined;
  return String(details?.code || details?.name || 'unknown');
}

let worker: Worker<MonitorJobData> | null = null;
let deadLetterMaintenanceTimer: NodeJS.Timeout | null = null;
let deadLetterMaintenanceInFlight: Promise<void> | null = null;
const pendingDeadLetterWrites = new Set<Promise<unknown>>();

export async function startMonitorWorker(
  region: string = env.MONITOR_REGION
): Promise<Worker<MonitorJobData>> {
  await initializeTelemetry();
  await connectDB();
  worker = new Worker<MonitorJobData>(
    monitorQueueName(region),
    async (job) => {
      const monitor = await Monitor.findById(job.data.monitorId).select(
        '+requestHeadersEncrypted +requestBodyEncrypted'
      );
      if (!monitor || monitor.isPaused)
        return { skipped: true, reason: 'Monitor missing or paused' };
      const result = await pingMonitor(monitor, { region: job.data.region || region });
      return {
        monitorId: String(monitor._id),
        isUp: result.log.isUp,
        checkedAt: result.log.checkedAt
      };
    },
    {
      connection: redisConnectionOptions(),
      concurrency: env.WORKER_CONCURRENCY,
      limiter: { max: env.WORKER_RATE_LIMIT_MAX, duration: 60000 },
      lockDuration: 60000
    }
  );
  worker.on('completed', (job) =>
    console.info(
      JSON.stringify({
        level: 'info',
        message: 'monitor_check_completed',
        monitorId: job.data.monitorId,
        jobId: job.id
      })
    )
  );
  worker.on('failed', (job, error) => {
    const record = {
      level: 'error',
      message: 'monitor_job_failed',
      monitorId: job?.data?.monitorId || null,
      jobId: job?.id || null,
      attemptsMade: job?.attemptsMade || 0,
      errorCode: (error as { code?: unknown } | null)?.code || null
    };
    console.error(JSON.stringify(record));
    captureException(error, {
      component: 'monitor-worker',
      jobId: job?.id,
      monitorId: job?.data?.monitorId
    });
    const archiveWrite = archiveTerminalFailure(job, error).catch((archiveError: unknown) => {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'dead_letter_archive_failed',
          jobId: job?.id || null,
          errorCode: errorCode(archiveError)
        })
      );
      captureException(archiveError, { component: 'dead-letter-archive', jobId: job?.id });
    });
    pendingDeadLetterWrites.add(archiveWrite);
    void archiveWrite.finally(() => pendingDeadLetterWrites.delete(archiveWrite));
  });
  worker.on('error', (error) => {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'monitor_worker_error',
        errorCode: errorCode(error)
      })
    );
    captureException(error, { component: 'monitor-worker' });
  });
  const cleanDeadLetters = () => {
    if (deadLetterMaintenanceInFlight) return deadLetterMaintenanceInFlight;
    deadLetterMaintenanceInFlight = (async () => {
      try {
        const removed = await getDeadLetterQueue().clean(
          env.DEAD_LETTER_RETENTION_DAYS * 24 * 60 * 60 * 1000,
          1000,
          'wait'
        );
        if (removed.length) {
          console.info(
            JSON.stringify({
              level: 'info',
              message: 'dead_letter_retention_cleanup',
              removed: removed.length
            })
          );
        }
      } catch (error) {
        console.error(
          JSON.stringify({
            level: 'error',
            message: 'dead_letter_retention_cleanup_failed',
            errorCode: errorCode(error)
          })
        );
        captureException(error, { component: 'dead-letter-retention' });
      }
    })().finally(() => {
      deadLetterMaintenanceInFlight = null;
    });
    return deadLetterMaintenanceInFlight;
  };
  await cleanDeadLetters();
  deadLetterMaintenanceTimer = setInterval(cleanDeadLetters, 60 * 60 * 1000);
  deadLetterMaintenanceTimer.unref?.();
  console.info(
    `PulseWatch worker running in region ${region} (concurrency ${env.WORKER_CONCURRENCY}, rate limit ${env.WORKER_RATE_LIMIT_MAX}/minute)`
  );
  return worker;
}

export async function stopMonitorWorker(): Promise<void> {
  if (deadLetterMaintenanceTimer) {
    clearInterval(deadLetterMaintenanceTimer);
    deadLetterMaintenanceTimer = null;
  }
  if (deadLetterMaintenanceInFlight) await deadLetterMaintenanceInFlight;
  if (worker) {
    await worker.close();
    worker = null;
  }
  if (pendingDeadLetterWrites.size) await Promise.allSettled([...pendingDeadLetterWrites]);
  await closeMonitorQueue();
  await flushTelemetry();
  await disconnectDB();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startMonitorWorker();
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.info(`${signal} received; stopping worker`);
    await stopMonitorWorker();
    process.exit(0);
  };
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
}
