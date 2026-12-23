import axios from 'axios';
import crypto from 'node:crypto';
import https from 'node:https';
import WorkspaceWebhook from '../models/WorkspaceWebhook.js';
import { decryptSecret } from './crypto.service.js';
import { resolvePublicTarget, createPinnedLookup } from './ssrf.service.js';
import { env } from '../config/env.js';
import type { WebhookEvent } from '../types/domain.js';

function safeErrorCode(error: unknown): string {
  const details = error as { code?: unknown; name?: unknown } | null | undefined;
  return String(details?.code || details?.name || 'delivery_failed');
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
    webhooks.map(async (webhook) => {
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
      const agentOptions = { keepAlive: false, lookup: createPinnedLookup(target) };
      await axios.post(webhook.url, body, {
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
      webhook.lastDeliveredAt = new Date();
      webhook.lastFailureAt = null;
      await webhook.save();
      return true;
    })
  );
  let delivered = 0;
  let failed = 0;
  for (let index = 0; index < outcomes.length; index += 1) {
    const outcome = outcomes[index];
    if (outcome.status === 'fulfilled') {
      delivered += 1;
    } else {
      failed += 1;
      await WorkspaceWebhook.updateOne(
        { _id: webhooks[index]._id },
        { $set: { lastFailureAt: new Date() } }
      ).catch(() => {});
      console.error('PulseWatch workspace webhook delivery failed:', safeErrorCode(outcome.reason));
    }
  }
  return { delivered, failed };
}
