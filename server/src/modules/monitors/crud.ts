// Monitor create, read, update and delete.
import { env } from '../../config/env.js';
import CheckLog from '../../models/CheckLog.js';
import Incident from '../../models/Incident.js';
import Monitor from '../../models/Monitor.js';
import StatusPage from '../../models/StatusPage.js';
import { encryptSecret } from '../../services/crypto.service.js';
import { publishWorkspaceEvent } from '../../services/events.service.js';
import { deleteMonitorAndHistory, getOwnedMonitor } from '../../services/monitor.service.js';
import { assertUrlSyntaxAllowed } from '../../services/ssrf.service.js';
import type { EncryptedNotificationConfig } from '../../types/domain.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { SECRET_SELECT, encryptedNotifications, serializeMonitor } from './shared.js';

const ALLOWED_SORT_FIELDS = new Set(['name', 'status', 'lastCheckedAt', 'createdAt']);

export const listMonitors = asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = { workspaceId: req.workspace!.id };
  if (typeof req.query.tags === 'string' && req.query.tags.trim()) {
    const tags = req.query.tags
      .split(',')
      .map((tag) => tag.trim().toLowerCase())
      .filter((tag) => /^[a-z0-9][a-z0-9-]{0,23}$/.test(tag));
    if (tags.length) {
      filter.tags = { $all: tags };
    }
  }
  const sortField =
    typeof req.query.sort === 'string' && ALLOWED_SORT_FIELDS.has(req.query.sort)
      ? req.query.sort
      : 'createdAt';
  const sortOrder: 1 | -1 = req.query.order === 'asc' ? 1 : -1;
  const monitors = await Monitor.find(filter)
    .select(SECRET_SELECT)
    .sort({ [sortField]: sortOrder });
  res.json({ success: true, data: monitors.map(serializeMonitor) });
});

export const getMonitor = asyncHandler(async (req, res) => {
  const monitor = await Monitor.findOne({
    _id: req.params.id,
    workspaceId: req.workspace!.id
  }).select(SECRET_SELECT);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  return res.json({ success: true, data: serializeMonitor(monitor) });
});

export const createMonitor = asyncHandler(async (req, res) => {
  assertUrlSyntaxAllowed(req.body.url, {
    allowLoopback: env.ALLOW_LOCALHOST_TARGETS && req.body.checkType !== 'dns'
  });
  const count = await Monitor.countDocuments({ workspaceId: req.workspace!.id });
  if (count >= env.MAX_MONITORS_PER_USER) {
    return res
      .status(409)
      .json({ success: false, message: `Monitor limit reached (${env.MAX_MONITORS_PER_USER}).` });
  }
  const payload = { ...req.body, userId: req.user!.id, workspaceId: req.workspace!.id };
  payload.notifications = encryptedNotifications(req.body.notifications);
  payload.requestHeadersEncrypted = Object.keys(req.body.requestHeaders || {}).length
    ? encryptSecret(JSON.stringify(req.body.requestHeaders))
    : null;
  delete payload.requestHeaders;
  payload.requestBodyEncrypted = req.body.requestBody ? encryptSecret(req.body.requestBody) : null;
  delete payload.requestBody;
  const monitor = await Monitor.create(payload);
  publishWorkspaceEvent(req.workspace!.id, 'monitor.created', {
    monitorId: String(monitor._id),
    name: monitor.name
  });
  return res.status(201).json({ success: true, data: serializeMonitor(monitor) });
});

export const updateMonitor = asyncHandler(async (req, res) => {
  const monitor = await Monitor.findOne({
    _id: req.params.id,
    workspaceId: req.workspace!.id
  }).select(SECRET_SELECT);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  const effectiveCheckType = req.body.checkType ?? monitor.checkType ?? 'http';
  if (req.body.url || req.body.checkType) {
    assertUrlSyntaxAllowed(req.body.url || monitor.url, {
      allowLoopback: env.ALLOW_LOCALHOST_TARGETS && effectiveCheckType !== 'dns'
    });
  }
  const updates = { ...req.body };
  if (updates.requestHeaders !== undefined) {
    updates.requestHeadersEncrypted = Object.keys(updates.requestHeaders || {}).length
      ? encryptSecret(JSON.stringify(updates.requestHeaders))
      : null;
    delete updates.requestHeaders;
  }
  if (updates.requestBody !== undefined) {
    updates.requestBodyEncrypted = updates.requestBody ? encryptSecret(updates.requestBody) : null;
    delete updates.requestBody;
  }
  if (updates.notifications) {
    const rawNotifications = monitor.notifications as
      (EncryptedNotificationConfig & { toObject?: () => EncryptedNotificationConfig }) | undefined;
    const existingNotifications =
      (typeof rawNotifications?.toObject === 'function'
        ? rawNotifications.toObject()
        : rawNotifications) || {};
    updates.notifications = encryptedNotifications(updates.notifications, existingNotifications);
  }
  delete updates.userId;
  Object.assign(monitor, updates);
  await monitor.save();
  publishWorkspaceEvent(req.workspace!.id, 'monitor.updated', {
    monitorId: String(monitor._id),
    name: monitor.name
  });
  return res.json({ success: true, data: serializeMonitor(monitor) });
});

export const removeMonitor = asyncHandler(async (req, res) => {
  const owned = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!owned) return res.status(404).json({ success: false, message: 'Monitor not found' });
  await deleteMonitorAndHistory(owned._id);
  publishWorkspaceEvent(req.workspace!.id, 'monitor.deleted', {
    monitorId: String(owned._id)
  });
  return res.json({ success: true, message: 'Monitor and history deleted' });
});

export const setMaintenance = asyncHandler(async (req, res) => {
  const { minutes } = req.body as { minutes: number };
  const maintenanceUntil = minutes ? new Date(Date.now() + minutes * 60_000) : null;
  const monitor = await Monitor.findOneAndUpdate(
    { _id: req.params.id, workspaceId: req.workspace!.id },
    { $set: { maintenanceUntil } },
    { new: true }
  ).select(SECRET_SELECT);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  publishWorkspaceEvent(req.workspace!.id, 'monitor.maintenance', {
    monitorId: String(monitor._id),
    maintenanceUntil
  });
  return res.json({ success: true, data: serializeMonitor(monitor) });
});

export const bulkMonitors = asyncHandler(async (req, res) => {
  const { ids, action, minutes } = req.body as {
    ids: string[];
    action: 'pause' | 'resume' | 'delete' | 'maintenance';
    minutes?: number;
  };
  const workspaceId = req.workspace!.id;
  const uniqueIds = Array.from(new Set(ids));

  if (action === 'delete') {
    if (req.workspace!.role !== 'owner' && req.workspace!.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Your workspace role does not allow deleting monitors'
      });
    }
    const owned = await Monitor.find({ _id: { $in: uniqueIds }, workspaceId })
      .select('_id')
      .lean();
    const ownedIds = owned.map((m) => m._id);
    if (ownedIds.length) {
      await Promise.all([
        CheckLog.deleteMany({ monitorId: { $in: ownedIds } }),
        Incident.deleteMany({ monitorId: { $in: ownedIds } }),
        StatusPage.updateMany(
          { monitorIds: { $in: ownedIds } },
          { $pull: { monitorIds: { $in: ownedIds } } }
        )
      ]);
      await Monitor.deleteMany({ _id: { $in: ownedIds }, workspaceId });
    }
    publishWorkspaceEvent(workspaceId, 'monitor.bulk', { action, count: ownedIds.length });
    return res.json({ success: true, data: { action, count: ownedIds.length } });
  }

  let updateSet: Record<string, unknown>;
  if (action === 'pause') {
    updateSet = { isPaused: true };
  } else if (action === 'resume') {
    updateSet = { isPaused: false };
  } else {
    if (minutes === undefined) {
      return res
        .status(400)
        .json({ success: false, message: 'minutes is required for maintenance action' });
    }
    updateSet = {
      maintenanceUntil: minutes ? new Date(Date.now() + minutes * 60_000) : null
    };
  }

  const result = await Monitor.updateMany(
    { _id: { $in: uniqueIds }, workspaceId },
    { $set: updateSet }
  );
  const count = result.matchedCount;
  publishWorkspaceEvent(workspaceId, 'monitor.bulk', { action, count });
  return res.json({ success: true, data: { action, count } });
});
