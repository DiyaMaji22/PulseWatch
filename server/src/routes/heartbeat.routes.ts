// Heartbeat management (authenticated) and the public check-in endpoint.
import crypto from 'node:crypto';
import { Router } from 'express';
import mongoose, { type PipelineStage } from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  requireApiKeyScope,
  requireAuth,
  requireWorkspaceRole
} from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import Heartbeat from '../models/Heartbeat.js';
import { dispatchWorkspaceWebhook } from '../services/webhook.service.js';
import { publishWorkspaceEvent } from '../services/events.service.js';
import { asyncHandler } from '../utils/async-handler.js';

const TOKEN_PATTERN = /^[a-f0-9]{48}$/i;

function generateToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function errorLabel(error: unknown): string {
  const details = error as { code?: unknown; name?: unknown } | null | undefined;
  return String(details?.code || details?.name || 'unknown error');
}

function serializeHeartbeat(item: object): Record<string, unknown> {
  const source = 'toObject' in item && typeof item.toObject === 'function' ? item.toObject() : item;
  const copy = { ...(source as Record<string, unknown>) };
  delete copy.tokenHash;
  delete copy.token;
  return copy;
}

const createSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    periodMinutes: z.number().int().min(1).max(10080),
    graceMinutes: z.number().int().min(0).max(1440)
  })
  .strict();

export const heartbeatRoutes = Router();
heartbeatRoutes.use(requireAuth);
heartbeatRoutes.get(
  '/',
  requireApiKeyScope('monitors:read'),
  asyncHandler(async (req, res) => {
    const items = await Heartbeat.find({ workspaceId: req.workspace!.id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({
      success: true,
      data: items.map(serializeHeartbeat)
    });
  })
);
heartbeatRoutes.post(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('heartbeats:write'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const workspaceId = req.workspace!.id;
    if ((await Heartbeat.countDocuments({ workspaceId })) >= env.MAX_MONITORS_PER_USER) {
      return res.status(409).json({
        success: false,
        message: `Heartbeat limit reached (${env.MAX_MONITORS_PER_USER}).`
      });
    }
    const token = generateToken();
    const item = await Heartbeat.create({
      ...req.body,
      workspaceId,
      tokenHash: hashToken(token)
    });
    publishWorkspaceEvent(workspaceId, 'heartbeat.updated', { heartbeatId: String(item._id) });
    res.status(201).json({ success: true, data: { ...serializeHeartbeat(item), token } });
  })
);
heartbeatRoutes.post(
  '/:id/rotate',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('heartbeats:write'),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid resource identifier' });
    }
    const token = generateToken();
    const item = await Heartbeat.findOneAndUpdate(
      { _id: req.params.id, workspaceId: req.workspace!.id },
      { $set: { tokenHash: hashToken(token) } },
      { new: true }
    );
    if (!item) return res.status(404).json({ success: false, message: 'Heartbeat not found' });
    publishWorkspaceEvent(req.workspace!.id, 'heartbeat.updated', {
      heartbeatId: String(item._id)
    });
    res.status(200).json({ success: true, data: { ...serializeHeartbeat(item), token } });
  })
);
heartbeatRoutes.delete(
  '/:id',
  requireWorkspaceRole('owner', 'admin'),
  requireApiKeyScope('heartbeats:write'),
  asyncHandler(async (req, res) => {
    const removed = await Heartbeat.findOneAndDelete({
      _id: req.params.id,
      workspaceId: req.workspace!.id
    });
    if (!removed) return res.status(404).json({ success: false, message: 'Heartbeat not found' });
    publishWorkspaceEvent(req.workspace!.id, 'heartbeat.updated', {
      heartbeatId: String(removed._id)
    });
    res.json({ success: true });
  })
);

export const heartbeatPingRoutes = Router();
const ping = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const rawToken = req.params.token;
  if (typeof rawToken !== 'string' || !TOKEN_PATTERN.test(rawToken)) {
    return res.status(404).json({ success: false, message: 'Unknown heartbeat' });
  }
  const now = new Date();
  const updatePipeline: PipelineStage[] = [
    {
      $set: {
        status: 'UP',
        lastPingAt: now,
        dueAt: {
          $add: [now, { $multiply: [{ $add: ['$periodMinutes', '$graceMinutes'] }, 60_000] }]
        },
        recentPings: {
          $slice: [
            { $concatArrays: [{ $ifNull: ['$recentPings', []] }, [{ at: now, ok: true }]] },
            -20
          ]
        }
      }
    }
  ];
  const before = await Heartbeat.findOneAndUpdate(
    { tokenHash: hashToken(rawToken.toLowerCase()) },
    updatePipeline,
    { new: false }
  );
  if (!before) return res.status(404).json({ success: false, message: 'Unknown heartbeat' });
  publishWorkspaceEvent(before.workspaceId, 'heartbeat.checked', {
    heartbeatId: String(before._id),
    status: 'UP',
    lastPingAt: now
  });
  if (before.status === 'DOWN') {
    void Promise.resolve(
      dispatchWorkspaceWebhook(before.workspaceId, 'heartbeat.recovered', {
        heartbeatId: String(before._id),
        name: before.name,
        recoveredAt: now
      })
    ).catch((error: unknown) => {
      console.error('Heartbeat webhook failed:', errorLabel(error));
    });
  }
  res.status(200).json({ success: true });
});
heartbeatPingRoutes.route('/:token').get(ping).post(ping);
