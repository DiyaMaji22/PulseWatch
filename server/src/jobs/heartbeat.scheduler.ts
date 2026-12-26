// Marks overdue heartbeats DOWN and notifies workspace webhooks.
import cron from 'node-cron';
import Heartbeat from '../models/Heartbeat.js';
import { dispatchWorkspaceWebhook } from '../services/webhook.service.js';
import { publishWorkspaceEvent } from '../services/events.service.js';

function errorLabel(error: unknown): string {
  const details = error as { code?: unknown; name?: unknown } | null | undefined;
  return String(details?.code || details?.name || 'unknown error');
}

export async function flagMissedHeartbeats(now = new Date()): Promise<void> {
  const overdue = { status: 'UP' as const, dueAt: { $lt: now } };
  for (const { _id } of await Heartbeat.find(overdue)
    .select('_id')
    .sort({ dueAt: 1 })
    .limit(500)
    .lean()) {
    // Atomic claim: only one server instance sends the alert.
    const item = await Heartbeat.findOneAndUpdate(
      { ...overdue, _id },
      {
        $set: { status: 'DOWN' },
        $push: { recentPings: { $each: [{ at: now, ok: false }], $slice: -20 } }
      }
    );
    if (!item) continue;
    publishWorkspaceEvent(item.workspaceId, 'heartbeat.checked', {
      heartbeatId: String(_id),
      status: 'DOWN'
    });
    void Promise.resolve(
      dispatchWorkspaceWebhook(item.workspaceId, 'heartbeat.missed', {
        heartbeatId: String(_id),
        name: item.name,
        cause: 'Missed check-in',
        missedAt: now
      })
    ).catch((error: unknown) => {
      console.error('Heartbeat webhook failed:', errorLabel(error));
    });
  }
}

export function startHeartbeatScheduler(): { stop: () => Promise<void> } {
  let inFlight: Promise<unknown> | null = null;
  const task = cron.schedule(
    '* * * * *',
    () => {
      if (inFlight) return;
      inFlight = flagMissedHeartbeats()
        .catch((error: unknown) => console.error('Heartbeat cycle failed:', errorLabel(error)))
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
