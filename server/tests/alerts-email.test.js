import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';

process.env.SMTP_HOST = 'smtp.test.local';
process.env.SMTP_PORT = '2525';
process.env.SMTP_SECURE = 'false';
const sendMail = jest.fn().mockResolvedValue({ messageId: 'pulsewatch-test-message' });
const createTransport = jest.fn(() => ({ sendMail }));
jest.unstable_mockModule('nodemailer', () => ({ default: { createTransport } }));

const { default: User } = await import('../src/models/User.js');
const { default: Monitor } = await import('../src/models/Monitor.js');
const { sendMonitorAlert } = await import('../src/services/alert.service.js');
const { clearTestDB, closeTestDB, connectTestDB } = await import('./testDb.js');

beforeAll(connectTestDB);
afterEach(async () => {
  jest.clearAllMocks();
  await clearTestDB();
});
afterAll(closeTestDB);

describe('email alert delivery', () => {
  it('sends incident notifications to the monitor owner through the configured SMTP transport', async () => {
    const user = await User.create({
      name: 'Email Alert User',
      email: 'email-alerts@example.com',
      passwordHash: 'unused'
    });
    const monitor = await Monitor.create({
      userId: user._id,
      name: 'Payments API',
      url: 'https://api.example.com/health',
      notifications: { emailEnabled: true }
    });

    await sendMonitorAlert(monitor._id, 'DOWN', 'Connection refused');

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'smtp.test.local', port: 2525 })
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'email-alerts@example.com',
        subject: expect.stringContaining('Service down: Payments API'),
        text: expect.stringContaining('Connection refused')
      })
    );
  });
});
