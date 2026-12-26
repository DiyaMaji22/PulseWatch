// Outbound webhook management.
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import WebhookDelivery from '../../models/WebhookDelivery.js';
import WorkspaceWebhook from '../../models/WorkspaceWebhook.js';
import { encryptSecret } from '../../services/crypto.service.js';
import { resolvePublicTarget } from '../../services/ssrf.service.js';
import { sendTestWebhook } from '../../services/webhook.service.js';
import { asyncHandler } from '../../utils/async-handler.js';

export async function createWorkspaceWebhook(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<Response | void> {
  try {
    if (new URL(req.body.url).protocol !== 'https:') {
      return res.status(400).json({ success: false, message: 'Workspace webhooks must use HTTPS' });
    }
    const target = await resolvePublicTarget(req.body.url);
    const secret = crypto.randomBytes(32).toString('base64url');
    const webhook = await WorkspaceWebhook.create({
      workspaceId: req.workspace!.id,
      name: req.body.name,
      url: req.body.url,
      secretEncrypted: encryptSecret(secret),
      events: req.body.events,
      enabled: true
    });
    return res.status(201).json({
      success: true,
      data: {
        id: webhook._id,
        name: webhook.name,
        url: webhook.url,
        events: webhook.events,
        enabled: webhook.enabled,
        createdAt: webhook.createdAt,
        signingSecret: secret,
        validatedAddress: target.selected.address
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (
      message.includes('private') ||
      message.includes('reserved') ||
      message.includes('resolve')
    ) {
      return res.status(400).json({
        success: false,
        message: 'Webhook URL must resolve exclusively to public IP addresses'
      });
    }
    return next(error);
  }
}

export const deleteWorkspaceWebhook = asyncHandler(async (req, res) => {
  const deleted = await WorkspaceWebhook.findOneAndDelete({
    _id: req.params.webhookId,
    workspaceId: req.workspace!.id
  });
  if (!deleted) return res.status(404).json({ success: false, message: 'Webhook not found' });
  await WebhookDelivery.deleteMany({ webhookId: deleted._id, workspaceId: req.workspace!.id });
  return res.json({ success: true, message: 'Webhook deleted' });
});

export const listWebhookDeliveries = asyncHandler(async (req, res) => {
  const webhook = await WorkspaceWebhook.findOne({
    _id: req.params.webhookId,
    workspaceId: req.workspace!.id
  })
    .select('_id')
    .lean();
  if (!webhook) return res.status(404).json({ success: false, message: 'Webhook not found' });
  const deliveries = await WebhookDelivery.find({
    webhookId: webhook._id,
    workspaceId: req.workspace!.id
  })
    .sort({ deliveredAt: -1 })
    .limit(30)
    .lean();
  return res.json({ success: true, data: deliveries });
});

export const testWorkspaceWebhook = asyncHandler(async (req, res) => {
  const webhook = await WorkspaceWebhook.findOne({
    _id: req.params.webhookId,
    workspaceId: req.workspace!.id
  }).select('+secretEncrypted');
  if (!webhook) return res.status(404).json({ success: false, message: 'Webhook not found' });
  const delivery = await sendTestWebhook(webhook);
  return res.status(200).json({ success: true, data: delivery });
});
