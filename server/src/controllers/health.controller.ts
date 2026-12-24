import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { pingMonitorQueueRedis } from '../jobs/monitor.queue.js';

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    Promise.resolve(promise),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Dependency check timed out')), timeoutMs);
      timer.unref?.();
    })
  ]).finally(() => clearTimeout(timer));
}

async function pingMongoDB(): Promise<void> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('MongoDB is not connected');
  }
  await mongoose.connection.db.admin().ping();
}

export interface ReadinessSnapshotOptions {
  mongoCheck?: () => Promise<unknown>;
  redisCheck?: () => Promise<unknown>;
  timeoutMs?: number;
}

export interface ReadinessSnapshot {
  ready: boolean;
  statusCode: 200 | 503;
  data: {
    status: 'ready' | 'not_ready';
    dependencies: {
      mongodb: { status: 'ok' | 'unavailable' };
      redis: { status: 'ok' | 'unavailable' };
    };
  };
}

/** Dependency-injected to make readiness behavior deterministic in tests. */
export async function getReadinessSnapshot({
  mongoCheck = pingMongoDB,
  redisCheck = pingMonitorQueueRedis,
  timeoutMs = env.READINESS_TIMEOUT_MS
}: ReadinessSnapshotOptions = {}): Promise<ReadinessSnapshot> {
  const [mongoResult, redisResult] = await Promise.allSettled([
    withTimeout(Promise.resolve().then(mongoCheck), timeoutMs),
    withTimeout(Promise.resolve().then(redisCheck), timeoutMs)
  ]);
  const dependencies = {
    mongodb: {
      status: (mongoResult.status === 'fulfilled' ? 'ok' : 'unavailable') as 'ok' | 'unavailable'
    },
    redis: {
      status: (redisResult.status === 'fulfilled' ? 'ok' : 'unavailable') as 'ok' | 'unavailable'
    }
  };
  const ready = Object.values(dependencies).every((dependency) => dependency.status === 'ok');
  return {
    ready,
    statusCode: ready ? 200 : 503,
    data: { status: ready ? 'ready' : 'not_ready', dependencies }
  };
}

export async function readinessHandler(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await getReadinessSnapshot();
    res
      .set('Cache-Control', 'no-store')
      .status(result.statusCode)
      .json({ success: result.ready, data: result.data });
  } catch (error) {
    next(error);
  }
}
