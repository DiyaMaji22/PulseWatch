// Incident history and acknowledgement.
import Incident from '../../models/Incident.js';
import Monitor from '../../models/Monitor.js';
import { getOwnedMonitor } from '../../services/monitor.service.js';
import { publishWorkspaceEvent } from '../../services/events.service.js';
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
  publishWorkspaceEvent(monitor.workspaceId, 'incident.acknowledged', {
    monitorId: String(monitor._id),
    incidentId: String(incident._id),
    region: incident.region,
    acknowledgedAt: incident.acknowledgedAt
  });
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

export const addIncidentNote = asyncHandler(async (req, res) => {
  const monitor = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  const incident = await Incident.findOneAndUpdate(
    { _id: req.params.incidentId, monitorId: monitor._id, 'notes.99': { $exists: false } },
    {
      $push: {
        notes: {
          text: req.body.text,
          authorId: req.user!.id,
          authorName: req.user!.name,
          createdAt: new Date()
        }
      }
    },
    { new: true }
  );
  if (!incident) {
    const exists = await Incident.exists({ _id: req.params.incidentId, monitorId: monitor._id });
    if (!exists) return res.status(404).json({ success: false, message: 'Incident not found' });
    return res
      .status(409)
      .json({ success: false, message: 'Incident has reached the maximum of 100 notes' });
  }
  publishWorkspaceEvent(monitor.workspaceId, 'incident.updated', {
    monitorId: String(monitor._id),
    incidentId: String(incident._id),
    region: incident.region
  });
  return res.status(201).json({ success: true, data: incident });
});

export const resolveIncident = asyncHandler(async (req, res) => {
  const monitor = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  const incident = await Incident.findOneAndUpdate(
    { _id: req.params.incidentId, monitorId: monitor._id, status: 'OPEN' },
    { $set: { status: 'RESOLVED', resolvedAt: new Date() } },
    { new: true }
  );
  if (!incident)
    return res.status(404).json({ success: false, message: 'Open incident not found' });
  publishWorkspaceEvent(monitor.workspaceId, 'incident.resolved', {
    monitorId: String(monitor._id),
    incidentId: String(incident._id),
    region: incident.region,
    resolvedAt: incident.resolvedAt
  });
  const { dispatchWorkspaceWebhook } = await import('../../services/webhook.service.js');
  void Promise.resolve(
    dispatchWorkspaceWebhook(monitor.workspaceId, 'incident.resolved', {
      monitorId: String(monitor._id),
      incidentId: String(incident._id),
      region: incident.region,
      resolvedAt: incident.resolvedAt
    })
  ).catch((error: unknown) => {
    const code = (error as { code?: unknown; name?: unknown } | null)?.code;
    console.error('PulseWatch incident resolution webhook failed:', code || 'unknown error');
  });
  return res.json({ success: true, data: incident });
});

export const reopenIncident = asyncHandler(async (req, res) => {
  const monitor = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  let incident;
  try {
    incident = await Incident.findOneAndUpdate(
      { _id: req.params.incidentId, monitorId: monitor._id, status: 'RESOLVED' },
      {
        $set: {
          status: 'OPEN',
          resolvedAt: null,
          acknowledgedAt: null,
          acknowledgedBy: null,
          lastEscalatedAt: null,
          escalationCount: 0
        }
      },
      { new: true }
    );
  } catch (error: unknown) {
    if ((error as { code?: unknown } | null)?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An open incident already exists for this monitor and region'
      });
    }
    throw error;
  }
  if (!incident)
    return res.status(404).json({ success: false, message: 'Resolved incident not found' });
  publishWorkspaceEvent(monitor.workspaceId, 'incident.opened', {
    monitorId: String(monitor._id),
    incidentId: String(incident._id),
    region: incident.region,
    startedAt: incident.startedAt
  });
  const { dispatchWorkspaceWebhook } = await import('../../services/webhook.service.js');
  void Promise.resolve(
    dispatchWorkspaceWebhook(monitor.workspaceId, 'incident.opened', {
      monitorId: String(monitor._id),
      incidentId: String(incident._id),
      region: incident.region,
      startedAt: incident.startedAt,
      reopened: true
    })
  ).catch((error: unknown) => {
    const code = (error as { code?: unknown; name?: unknown } | null)?.code;
    console.error('PulseWatch incident reopen webhook failed:', code || 'unknown error');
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
