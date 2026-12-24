// Monitor create, read, update and delete.
import { env } from '../../config/env.js';
import Monitor from '../../models/Monitor.js';
import { encryptSecret } from '../../services/crypto.service.js';
import { deleteMonitorAndHistory, getOwnedMonitor } from '../../services/monitor.service.js';
import { assertUrlSyntaxAllowed } from '../../services/ssrf.service.js';
import type { EncryptedNotificationConfig } from '../../types/domain.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { SECRET_SELECT, encryptedNotifications, serializeMonitor } from './shared.js';

export const listMonitors = asyncHandler(async (req, res) => {
  const monitors = await Monitor.find({ workspaceId: req.workspace!.id })
    .select(SECRET_SELECT)
    .sort({ createdAt: -1 });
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
  assertUrlSyntaxAllowed(req.body.url);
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
  const monitor = await Monitor.create(payload);
  return res.status(201).json({ success: true, data: serializeMonitor(monitor) });
});

export const updateMonitor = asyncHandler(async (req, res) => {
  if (req.body.url) assertUrlSyntaxAllowed(req.body.url);
  const monitor = await Monitor.findOne({
    _id: req.params.id,
    workspaceId: req.workspace!.id
  }).select(SECRET_SELECT);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  const updates = { ...req.body };
  if (updates.requestHeaders !== undefined) {
    updates.requestHeadersEncrypted = Object.keys(updates.requestHeaders || {}).length
      ? encryptSecret(JSON.stringify(updates.requestHeaders))
      : null;
    delete updates.requestHeaders;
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
  return res.json({ success: true, data: serializeMonitor(monitor) });
});

export const removeMonitor = asyncHandler(async (req, res) => {
  const owned = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!owned) return res.status(404).json({ success: false, message: 'Monitor not found' });
  await deleteMonitorAndHistory(owned._id);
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
  return res.json({ success: true, data: serializeMonitor(monitor) });
});
