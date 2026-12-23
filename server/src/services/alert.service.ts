import axios from 'axios';
import nodemailer, { type Transporter } from 'nodemailer';
import Monitor from '../models/Monitor.js';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { decryptSecret } from './crypto.service.js';

export type AlertEvent = 'DOWN' | 'RECOVERED' | 'SSL_EXPIRING' | 'ESCALATED';

interface ErrorDetails {
  code?: string | number;
  name?: string;
}

function errorLabel(error: unknown): string | number {
  const details = error as ErrorDetails | null | undefined;
  return details?.code || details?.name || 'unknown error';
}

let mailer: Transporter | null = null;
function getMailer(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  if (!mailer) {
    mailer = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE === 'true',
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      connectionTimeout: env.ALERT_TIMEOUT_MS,
      socketTimeout: env.ALERT_TIMEOUT_MS,
      greetingTimeout: env.ALERT_TIMEOUT_MS,
      tls: { minVersion: 'TLSv1.2' }
    });
  }
  return mailer;
}

function safeDisplayUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return `${url.origin}${url.pathname}`;
  } catch {
    return '[monitor URL unavailable]';
  }
}

function safeDecrypt(value: string | null | undefined, channel: string): string | null {
  if (!value) return null;
  try {
    return decryptSecret(value);
  } catch (error) {
    console.error(`PulseWatch ${channel} credential could not be decrypted:`, errorLabel(error));
    return null;
  }
}

function isLegacyPlaintextChatId(value: string): boolean {
  return /^-?\d+$|^@[a-zA-Z0-9_]+$/.test(value);
}

function alertMessage(
  event: AlertEvent,
  monitor: { name: string; url: string },
  cause: string
): { subject: string; message: string } {
  const down = event === 'DOWN';
  const expiring = event === 'SSL_EXPIRING';
  const escalated = event === 'ESCALATED';
  const subject = `[PulseWatch] ${expiring ? 'SSL certificate expiring' : escalated ? 'Incident escalation' : down ? 'Service down' : 'Service recovered'}: ${monitor.name}`;
  const message = [
    expiring
      ? `${monitor.name} TLS certificate is expiring soon.`
      : escalated
        ? `${monitor.name} has an unacknowledged incident requiring attention.`
        : `${monitor.name} is ${down ? 'DOWN' : 'UP'}.`,
    `URL: ${safeDisplayUrl(monitor.url)}`,
    `Time: ${new Date().toISOString()}`,
    cause
      ? `Details: ${cause}`
      : down || escalated
        ? 'Cause: Health check failed'
        : 'The health check is responding successfully.',
    `Dashboard: ${env.PUBLIC_APP_URL}`
  ].join('\n');
  return { subject, message };
}

export async function sendMonitorAlert(
  monitorId: unknown,
  event: AlertEvent,
  cause = ''
): Promise<void> {
  try {
    const monitor = await Monitor.findById(monitorId).select(
      '+notifications.discordWebhookEncrypted +notifications.telegramBotTokenEncrypted +notifications.telegramChatId'
    );
    if (!monitor) return;
    const channels = monitor.notifications || {};
    const { subject, message } = alertMessage(event, monitor, cause);
    const tasks: Promise<unknown>[] = [];

    if (channels.emailEnabled && env.SMTP_HOST) {
      tasks.push(
        (async () => {
          const user = await User.findById(monitor.userId).select('email name');
          const transport = getMailer();
          if (user?.email && transport) {
            await transport.sendMail({
              from: env.SMTP_FROM,
              to: user.email,
              subject,
              text: message
            });
          }
        })()
      );
    }

    const discordWebhook = safeDecrypt(channels.discordWebhookEncrypted, 'Discord');
    if (discordWebhook) {
      tasks.push(
        axios.post(
          discordWebhook,
          { content: `**${subject}**\n${message}`.slice(0, 1900) },
          { timeout: env.ALERT_TIMEOUT_MS, maxRedirects: 0, proxy: false }
        )
      );
    }

    const botToken = safeDecrypt(channels.telegramBotTokenEncrypted, 'Telegram bot');
    const rawChatId = channels.telegramChatId;
    const chatId =
      safeDecrypt(rawChatId, 'Telegram chat') ||
      (rawChatId && isLegacyPlaintextChatId(rawChatId) ? rawChatId : null);
    if (botToken && chatId) {
      tasks.push(
        axios.post(
          `https://api.telegram.org/bot${botToken}/sendMessage`,
          { chat_id: chatId, text: `${subject}\n${message}` },
          { timeout: env.ALERT_TIMEOUT_MS, maxRedirects: 0, proxy: false }
        )
      );
    }

    const outcomes = await Promise.allSettled(tasks);
    outcomes.forEach((outcome) => {
      // Do not log raw transport errors: webhook and Telegram credentials can appear in request URLs.
      if (outcome.status === 'rejected') {
        console.error('PulseWatch alert delivery failed:', errorLabel(outcome.reason));
      }
    });
  } catch (error) {
    // Notification delivery is best-effort and must never fail the check/incident state transition.
    console.error('PulseWatch alert dispatch failed:', errorLabel(error));
  }
}
