import axios from 'axios';
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import User from '../src/models/User.js';
import Monitor from '../src/models/Monitor.js';
import { encryptSecret } from '../src/services/crypto.service.js';
import { sendMonitorAlert } from '../src/services/alert.service.js';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';

let postSpy;
beforeAll(connectTestDB);
afterEach(async () => {
  postSpy?.mockRestore();
  await clearTestDB();
});
afterAll(closeTestDB);

describe('alert delivery', () => {
  it('redacts query strings from alert messages and isolates malformed channel credentials', async () => {
    const user = await User.create({
      name: 'Alert User',
      email: 'privacy-alerts@example.com',
      passwordHash: 'unused'
    });
    const monitor = await Monitor.create({
      userId: user._id,
      name: 'Private query API',
      url: 'https://api.example.com/health?api_key=do-not-send#fragment',
      notifications: {
        emailEnabled: false,
        discordWebhookEncrypted: 'corrupted-ciphertext',
        telegramBotTokenEncrypted: encryptSecret('123:telegram-token'),
        telegramChatId: encryptSecret('987654')
      }
    });
    postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ status: 200 });
    await sendMonitorAlert(monitor._id, 'DOWN', 'Connection refused');
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(postSpy.mock.calls[0][1].text).toContain('https://api.example.com/health');
    expect(postSpy.mock.calls[0][1].text).not.toContain('api_key');
    expect(postSpy.mock.calls[0][1].text).not.toContain('do-not-send');
  });

  it('uses the encrypted Discord webhook and Telegram credentials for incident alerts', async () => {
    const user = await User.create({
      name: 'Alert User',
      email: 'alerts@example.com',
      passwordHash: 'unused'
    });
    const monitor = await Monitor.create({
      userId: user._id,
      name: 'Alerted service',
      url: 'https://api.example.com',
      notifications: {
        emailEnabled: false,
        discordWebhookEncrypted: encryptSecret('https://discord.com/api/webhooks/123/secret'),
        telegramBotTokenEncrypted: encryptSecret('123:telegram-token'),
        telegramChatId: encryptSecret('987654')
      }
    });
    postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ status: 200 });
    await sendMonitorAlert(monitor._id, 'DOWN', 'Connection refused');
    expect(postSpy).toHaveBeenCalledTimes(2);
    expect(
      postSpy.mock.calls.some(([url]) => url === 'https://discord.com/api/webhooks/123/secret')
    ).toBe(true);
    expect(
      postSpy.mock.calls.some(
        ([url]) => url === 'https://api.telegram.org/bot123:telegram-token/sendMessage'
      )
    ).toBe(true);
  });
});
