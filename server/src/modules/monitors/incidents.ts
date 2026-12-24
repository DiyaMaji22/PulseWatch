// Incident history and acknowledgement.
import Incident from '../../models/Incident.js';
import Monitor from '../../models/Monitor.js';
import { getOwnedMonitor } from '../../services/monitor.service.js';
import { asyncHandler } from '../../utils/async-handler.js';

export const monitorIncidents = asyncHandler(async (req, res) => {
  const monitor = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  const incidents = await Incident.find({ monitorId: monitor._id }).sort({ startedAt: -1 }).lean();
  return res.json({ success: true, data: incidents });
});

export const acknowledgeIncident = asyncHandler(async (req, res) => {
  const monitor = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  const incident = await Incident.findOneAndUpdate(
    { _id: req.params.incidentId, monitorId: monitor._id, status: 'OPEN' },
    { $set: { acknowledgedAt: new Date(), acknowledgedBy: req.user!.id } },
    { new: true }
  );
  if (!incident)
    return res.status(404).json({ success: false, message: 'Open incident not found' });
  const { dispatchWorkspaceWebhook } = await import('../../services/webhook.service.js');
  void Promise.resolve(
    dispatchWorkspaceWebhook(monitor.workspaceId, 'incident.acknowledged', {
      monitorId: String(monitor._id),
      incidentId: String(incident._id),
      region: incident.region,
      acknowledgedAt: incident.acknowledgedAt
    })
  ).catch((error: unknown) => {
    const code = (error as { code?: unknown; name?: unknown } | null)?.code;
    console.error('PulseWatch incident acknowledgement webhook failed:', code || 'unknown error');
  });
  return res.json({ success: true, data: incident });
});

export const listWorkspaceIncidents = asyncHandler(async (req, res) => {
  const monitors = await Monitor.find({ workspaceId: req.workspace!.id }).select('name').lean();
  if (!monitors.length) return res.json({ success: true, data: [] });
  const names = new Map(monitors.map((monitor) => [String(monitor._id), monitor.name]));
  const incidents = await Incident.find({
    monitorId: { $in: monitors.map((monitor) => monitor._id) }
  })
    .sort({ startedAt: -1 })
    .limit(100)
    .lean();
  return res.json({
    success: true,
    data: incidents.map((incident) => ({
      ...incident,
      monitorName: names.get(String(incident.monitorId)) || 'Unknown monitor'
    }))
  });
});
