import axios from 'axios';
import crypto from 'node:crypto';
import https from 'node:https';
import type { HydratedDocument } from 'mongoose';
import WebhookDelivery from '../models/WebhookDelivery.js';
import WorkspaceWebhook, { type WorkspaceWebhookDoc } from '../models/WorkspaceWebhook.js';
import { decryptSecret } from './crypto.service.js';
import { resolvePublicTarget, createPinnedLookup } from './ssrf.service.js';
import { env } from '../config/env.js';
import type { WebhookEvent } from '../types/domain.js';

export interface WebhookDeliverySummary {
  _id: unknown;
  webhookId: unknown;
  event: string;
  statusCode: number | null;
  durationMs: number;
  success: boolean;
  errorCode: string | null;
  signaturePrefix: string | null;
  isTest: boolean;
  deliveredAt: Date;
}

function safeErrorCode(error: unknown): string {
  const details = error as { code?: unknown; name?: unknown } | null | undefined;
  return String(details?.code || details?.name || 'delivery_failed');
}

function extractStatusCode(error: unknown): number | null {
  const response = (error as { response?: { status?: unknown } } | null | undefined)?.response;
  return typeof response?.status === 'number' ? response.status : null;
}

async function deliverSingleWebhook(
  webhook: HydratedDocument<WorkspaceWebhookDoc>,
  event: WebhookEvent | 'webhook.test',
  data: Record<string, unknown>,
  isTest = false
): Promise<WebhookDeliverySummary> {
  const startedAt = Date.now();
  let statusCode: number | null = null;
  let success = false;
  let errorCode: string | null = null;
  let signaturePrefix: string | null = null;

  try {
    const parsed = new URL(webhook.url);
    if (parsed.protocol !== 'https:') {
      throw Object.assign(new Error('Workspace webhooks must use HTTPS'), {
        code: 'INVALID_PROTOCOL'
      });
    }
    const secret = decryptSecret(webhook.secretEncrypted);
    if (!secret) {
      throw Object.assign(new Error('Webhook signing secret unavailable'), {
        code: 'MISSING_SECRET'
      });
    }
    const target = await resolvePublicTarget(webhook.url);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({
      id: crypto.randomUUID(),
      event,
      timestamp: new Date().toISOString(),
      data
    });
    const signature = crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}.${body}`)
      .digest('hex');
    signaturePrefix = `sha256=${signature.slice(0, 12)}`;
    const agentOptions = { keepAlive: false, lookup: createPinnedLookup(target) };
    const response = await axios.post(webhook.url, body, {
      timeout: env.ALERT_TIMEOUT_MS,
      maxRedirects: 0,
      proxy: false,
      maxContentLength: 64 * 1024,
      maxBodyLength: 16 * 1024,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': env.PING_USER_AGENT,
        'X-PulseWatch-Event': event,
        'X-PulseWatch-Timestamp': timestamp,
        'X-PulseWatch-Signature': `sha256=${signature}`
      },
      httpsAgent: new https.Agent({ ...agentOptions, rejectUnauthorized: true }),
      validateStatus: (status) => status >= 200 && status < 300
    });
    statusCode = typeof response.status === 'number' ? response.status : null;
    success = true;
  } catch (error) {
    statusCode = extractStatusCode(error);
    errorCode = safeErrorCode(error);
  }

  const durationMs = Math.max(0, Date.now() - startedAt);
  const deliveredAt = new Date();

  if (success) {
    webhook.lastDeliveredAt = deliveredAt;
    webhook.lastFailureAt = null;
    await webhook.save().catch(() => {});
  } else {
    await WorkspaceWebhook.updateOne(
      { _id: webhook._id },
      { $set: { lastFailureAt: deliveredAt } }
    ).catch(() => {});
  }

  let savedId: unknown = null;
  try {
    const saved = await WebhookDelivery.create({
      workspaceId: webhook.workspaceId,
      webhookId: webhook._id,
      event,
      statusCode,
      durationMs,
      success,
      errorCode,
      signaturePrefix,
      isTest,
      deliveredAt
    });
    savedId = saved._id;
  } catch (recordError) {
    console.error('PulseWatch webhook delivery audit write failed:', safeErrorCode(recordError));
  }

  return {
    _id: savedId,
    webhookId: webhook._id,
    event,
    statusCode,
    durationMs,
    success,
    errorCode,
    signaturePrefix,
    isTest,
    deliveredAt
  };
}

export async function sendTestWebhook(
  webhook: HydratedDocument<WorkspaceWebhookDoc>
): Promise<WebhookDeliverySummary> {
  return deliverSingleWebhook(
    webhook,
    'webhook.test',
    { message: 'PulseWatch webhook test delivery' },
    true
  );
}

export async function dispatchWorkspaceWebhook(
  workspaceId: unknown,
  event: WebhookEvent,
  data: Record<string, unknown> = {}
): Promise<{ delivered: number; failed: number }> {
  if (!workspaceId) return { delivered: 0, failed: 0 };
  const webhooks = await WorkspaceWebhook.find({
    workspaceId,
    enabled: true,
    events: event
  }).select('+secretEncrypted');
  const outcomes = await Promise.allSettled(
    webhooks.map((webhook) => deliverSingleWebhook(webhook, event, data, false))
  );
  let delivered = 0;
  let failed = 0;
  for (const outcome of outcomes) {
    if (outcome.status === 'fulfilled' && outcome.value.success) {
      delivered += 1;
    } else {
      failed += 1;
      const code =
        outcome.status === 'fulfilled'
          ? outcome.value.errorCode || 'delivery_failed'
          : safeErrorCode(outcome.reason);
      console.error('PulseWatch workspace webhook delivery failed:', code);
    }
  }
  return { delivered, failed };
}
