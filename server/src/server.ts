import type { Server } from 'node:http';
import app from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { flushTelemetry, initializeTelemetry } from './config/telemetry.js';
import { startHeartbeatScheduler } from './jobs/heartbeat.scheduler.js';
import { startEscalationScheduler } from './jobs/escalation.scheduler.js';
import { closeMonitorQueue } from './jobs/monitor.queue.js';
import { startScheduler } from './jobs/scheduler.js';

interface Stoppable {
  stop: () => Promise<void>;
}

let server: Server | undefined;
let scheduler: Stoppable | undefined;
let escalationScheduler: Stoppable | undefined;
let heartbeatScheduler: Stoppable | undefined;
let shuttingDown = false;

async function start(): Promise<void> {
  await initializeTelemetry();
  await connectDB();
  server = app.listen(env.PORT, () => console.log(`PulseWatch API listening on port ${env.PORT}`));
  scheduler = startScheduler();
  escalationScheduler = startEscalationScheduler();
  heartbeatScheduler = startHeartbeatScheduler();
}

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received; shutting down PulseWatch API`);
  await scheduler?.stop();
  await escalationScheduler?.stop();
  await heartbeatScheduler?.stop();
  if (server) {
    const activeServer = server;
    await new Promise<void>((resolve) => activeServer.close(() => resolve()));
  }
  await closeMonitorQueue();
  await disconnectDB();
  await flushTelemetry();
  process.exit(0);
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
start().catch((error: unknown) => {
  console.error('Unable to start PulseWatch:', error);
  process.exit(1);
});
