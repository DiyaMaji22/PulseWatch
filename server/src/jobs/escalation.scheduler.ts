import cron from 'node-cron';
import { env } from '../config/env.js';
import Incident from '../models/Incident.js';
import Monitor from '../models/Monitor.js';
import Workspace from '../models/Workspace.js';
import { sendMonitorAlert } from '../services/alert.service.js';
import { dispatchWorkspaceWebhook } from '../services/webhook.service.js';
import { isMonitorInMaintenance } from '../utils/maintenance.js';

function errorLabel(error: unknown): string {
  const details = error as { code?: unknown; name?: unknown } | null | undefined;
  return String(details?.code || details?.name || 'unknown error');
}

export async function escalateUnacknowledgedIncidents(
  now: Date = new Date()
): Promise<{ escalated: number; inspected: number }> {
  // The workspace policy can be as low as five minutes; inspect from that floor,
  // then apply each workspace's own threshold before atomically claiming an escalation.
  const fallbackDue = new Date(now.getTime() - 5 * 60_000);
  const candidates = await Incident.find({
    status: 'OPEN',
    acknowledgedAt: null,
    startedAt: { $lte: fallbackDue }
  })
    .sort({ startedAt: 1 })
    .limit(100)
    .lean();
  let escalated = 0;
  for (const incident of candidates) {
    const monitor = await Monitor.findById(incident.monitorId).select(
      'workspaceId name url maintenanceUntil maintenanceWindows'
    );
    if (!monitor?.workspaceId || isMonitorInMaintenance(monitor, now)) {
      continue;
    }
    const workspace = await Workspace.findById(monitor.workspaceId).select(
      'settings.escalationMinutes'
    );
    const threshold = Math.max(
      5,
      workspace?.settings?.escalationMinutes || env.INCIDENT_ESCALATION_MINUTES
    );
    const dueAt = new Date(now.getTime() - threshold * 60_000);
    if (incident.startedAt > dueAt) continue;
    const claimed = await Incident.findOneAndUpdate(
      {
        _id: incident._id,
        status: 'OPEN',
        acknowledgedAt: null,
        $or: [{ lastEscalatedAt: null }, { lastEscalatedAt: { $lt: dueAt } }]
      },
      { $set: { lastEscalatedAt: now }, $inc: { escalationCount: 1 } },
      { new: true }
    );
    if (!claimed) continue;
    escalated += 1;
    void sendMonitorAlert(
      monitor._id,
      'ESCALATED',
      `Incident in ${incident.region || 'global'} has not been acknowledged`
    );
    void Promise.resolve(
      dispatchWorkspaceWebhook(monitor.workspaceId, 'incident.escalated', {
        monitorId: String(monitor._id),
        incidentId: String(incident._id),
        region: incident.region || 'global',
        escalationCount: claimed.escalationCount,
        startedAt: incident.startedAt
      })
    ).catch((error: unknown) => {
      console.error('Incident escalation webhook failed:', errorLabel(error));
    });
  }
  return { escalated, inspected: candidates.length };
}

export function startEscalationScheduler(): { stop: () => Promise<void> } {
  let inFlight: Promise<unknown> | null = null;
  const task = cron.schedule(
    '* * * * *',
    () => {
      if (inFlight) return;
      inFlight = escalateUnacknowledgedIncidents()
        .catch((error: unknown) =>
          console.error('Incident escalation cycle failed:', errorLabel(error))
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
