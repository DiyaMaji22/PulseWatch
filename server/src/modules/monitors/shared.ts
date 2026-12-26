// Helpers shared by the monitors handlers.
import { encryptSecret } from '../../services/crypto.service.js';
import type { EncryptedNotificationConfig, NotificationInput } from '../../types/domain.js';

export const SECRET_SELECT =
  '+notifications.discordWebhookEncrypted +notifications.telegramBotTokenEncrypted +notifications.telegramChatId +requestHeadersEncrypted +requestBodyEncrypted';

type SerializableMonitor = {
  toObject?: () => Record<string, unknown>;
};

export function serializeMonitor(monitor: SerializableMonitor | object): Record<string, unknown> {
  const candidate = monitor as SerializableMonitor;
  const result = (
    typeof candidate.toObject === 'function' ? candidate.toObject() : { ...monitor }
  ) as Record<string, unknown>;
  const notifications = (result.notifications || {}) as EncryptedNotificationConfig;
  result.notifications = {
    emailEnabled: Boolean(notifications.emailEnabled),
    hasDiscordWebhook: Boolean(notifications.discordWebhookEncrypted),
    hasTelegram: Boolean(notifications.telegramBotTokenEncrypted && notifications.telegramChatId)
  };
  result.hasCustomHeaders = Boolean(result.requestHeadersEncrypted);
  delete result.requestHeadersEncrypted;
  result.hasRequestBody = Boolean(result.requestBodyEncrypted);
  delete result.requestBodyEncrypted;
  return result;
}

export function encryptedNotifications(
  input: NotificationInput | undefined,
  existing: EncryptedNotificationConfig = {}
): EncryptedNotificationConfig {
  if (!input) return existing;
  return {
    emailEnabled: input.emailEnabled ?? existing.emailEnabled ?? false,
    discordWebhookEncrypted:
      input.discordWebhook === undefined
        ? existing.discordWebhookEncrypted
        : input.discordWebhook
          ? encryptSecret(input.discordWebhook)
          : null,
    telegramBotTokenEncrypted:
      input.telegramBotToken === undefined
        ? existing.telegramBotTokenEncrypted
        : input.telegramBotToken
          ? encryptSecret(input.telegramBotToken)
          : null,
    telegramChatId:
      input.telegramChatId === undefined
        ? existing.telegramChatId
        : input.telegramChatId
          ? encryptSecret(input.telegramChatId)
          : null
  };
}
