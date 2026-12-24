// Authenticated status page management.
import { env } from '../../config/env.js';
import StatusPage from '../../models/StatusPage.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { ensureOwnedMonitors, generatedSlug } from './shared.js';

export const listStatusPages = asyncHandler(async (req, res) => {
  const pages = await StatusPage.find({ workspaceId: req.workspace!.id })
    .sort({ createdAt: -1 })
    .lean();
  res.json({
    success: true,
    data: pages.map((page) => ({
      ...page,
      publicUrl: `${env.PUBLIC_APP_URL}/status/${page.slug}`
    }))
  });
});

export const createStatusPage = asyncHandler(async (req, res) => {
  if (!(await ensureOwnedMonitors(req.body.monitorIds, req.workspace!.id))) {
    return res
      .status(400)
      .json({ success: false, message: 'Every selected monitor must belong to your account' });
  }
  const count = await StatusPage.countDocuments({ workspaceId: req.workspace!.id });
  if (count >= env.MAX_PUBLIC_STATUS_PAGES_PER_USER) {
    return res.status(409).json({ success: false, message: 'Public status page limit reached' });
  }
  const page = await StatusPage.create({
    ...req.body,
    slug: req.body.slug || generatedSlug(req.body.title),
    userId: req.user!.id,
    workspaceId: req.workspace!.id
  });
  const result = {
    ...page.toObject(),
    publicUrl: `${env.PUBLIC_APP_URL}/status/${page.slug}`
  };
  return res.status(201).json({ success: true, data: result });
});

export const updateStatusPage = asyncHandler(async (req, res) => {
  if (req.body.monitorIds && !(await ensureOwnedMonitors(req.body.monitorIds, req.workspace!.id))) {
    return res
      .status(400)
      .json({ success: false, message: 'Every selected monitor must belong to your account' });
  }
  const page = await StatusPage.findOneAndUpdate(
    { _id: req.params.id, workspaceId: req.workspace!.id },
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!page) return res.status(404).json({ success: false, message: 'Status page not found' });
  return res.json({
    success: true,
    data: { ...page.toObject(), publicUrl: `${env.PUBLIC_APP_URL}/status/${page.slug}` }
  });
});

export const deleteStatusPage = asyncHandler(async (req, res) => {
  const deleted = await StatusPage.findOneAndDelete({
    _id: req.params.id,
    workspaceId: req.workspace!.id
  });
  if (!deleted) return res.status(404).json({ success: false, message: 'Status page not found' });
  return res.json({ success: true, message: 'Status page deleted' });
});
