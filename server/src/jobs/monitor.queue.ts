import { Queue, type ConnectionOptions } from 'bullmq';
import { env } from '../config/env.js';

export const MONITOR_QUEUE_NAME = 'pulsewatch-monitor-checks';
export function monitorQueueName(region = 'global'): string {
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(region)) throw new Error('Invalid monitoring region');
  return `${MONITOR_QUEUE_NAME}-${region}`;
}
export const DEAD_LETTER_QUEUE_NAME = 'pulsewatch-monitor-dead-letters';

export interface MonitorJobData {
  monitorId: string;
  region: string;
  scheduledAt: string;
  replayedFromDeadLetter?: string;
}

export interface DeadLetterJobData {
  sourceQueue: string;
  region: string;
  originalJobId: string;
  monitorId: string;
  payload: { scheduledAt: string | null };
  attemptsMade: number;
  failure: {
    name: string;
    code: string;
    message: string;
  };
  failedAt: string;
}

const queues = new Map<string, Queue<MonitorJobData>>();
let deadLetterQueue: Queue<DeadLetterJobData> | null = null;

export function redisConnectionOptions(): ConnectionOptions {
  const parsed = new URL(env.REDIS_URL);
  const options: ConnectionOptions & { tls?: Record<string, never> } = {
    host: parsed.hostname,
    port: Number(parsed.port || (parsed.protocol === 'rediss:' ? 6380 : 6379)),
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0,
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    connectTimeout: env.REDIS_CONNECT_TIMEOUT_MS
  };
  if (parsed.protocol === 'rediss:') options.tls = {};
  return options;
}

export function getMonitorQueue(region: string = env.MONITOR_REGION): Queue<MonitorJobData> {
  let queue = queues.get(region);
  if (!queue) {
    queue = new Queue<MonitorJobData>(monitorQueueName(region), {
      connection: redisConnectionOptions(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 60 * 60, count: 5000 }
      }
    });
    queues.set(region, queue);
  }
  return queue;
}

export function getDeadLetterQueue(): Queue<DeadLetterJobData> {
  if (!deadLetterQueue) {
    deadLetterQueue = new Queue<DeadLetterJobData>(DEAD_LETTER_QUEUE_NAME, {
      connection: redisConnectionOptions(),
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: false,
        removeOnFail: false
      }
    });
  }
  return deadLetterQueue;
}

export async function closeMonitorQueue(): Promise<void> {
  const activeQueues: Array<Queue<MonitorJobData> | Queue<DeadLetterJobData>> = [
    ...queues.values(),
    ...(deadLetterQueue ? [deadLetterQueue] : [])
  ];
  queues.clear();
  deadLetterQueue = null;
  await Promise.all(activeQueues.map((item) => item.close()));
}

export async function pingMonitorQueueRedis(): Promise<string> {
  const client = (await getMonitorQueue(env.MONITOR_REGION).client) as unknown as {
    ping: () => Promise<string>;
  };
  return client.ping();
}
