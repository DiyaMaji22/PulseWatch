import axios from 'axios';
import crypto from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';
import Workspace from '../src/models/Workspace.js';
import WorkspaceWebhook from '../src/models/WorkspaceWebhook.js';
import User from '../src/models/User.js';
import { encryptSecret } from '../src/services/crypto.service.js';

const resolvePublicTarget = jest.fn(async () => ({
  hostname: 'hooks.example.com',
  addresses: [{ address: '93.184.216.34', family: 4 }],
  selected: { address: '93.184.216.34', family: 4 }
}));
const createPinnedLookup = jest.fn(
  () => (_hostname, _options, callback) => callback(null, '93.184.216.34', 4)
);
jest.unstable_mockModule('../src/services/ssrf.service.js', () => ({
  resolvePublicTarget,
  createPinnedLookup
}));
const { dispatchWorkspaceWebhook } = await import('../src/services/webhook.service.js');

let postSpy;
beforeAll(connectTestDB);
afterEach(async () => {
  postSpy?.mockRestore();
  await clearTestDB();
});
afterAll(closeTestDB);

describe('signed workspace webhooks', () => {
  it('sends a timestamped HMAC signature and pins the public destination', async () => {
    const user = await User.create({
      name: 'Webhook Test',
      email: 'webhook-test@example.com',
      passwordHash: 'unused'
    });
    const workspace = await Workspace.create({
      name: 'Webhook Team',
      slug: 'webhook-team-test',
      ownerId: user._id
    });
    await WorkspaceWebhook.create({
      workspaceId: workspace._id,
      name: 'Receiver',
      url: 'https://hooks.example.com/pulsewatch',
      secretEncrypted: encryptSecret('test-secret'),
      events: ['incident.opened']
    });
    postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ status: 204 });
    const result = await dispatchWorkspaceWebhook(workspace._id, 'incident.opened', {
      incidentId: 'incident-1'
    });
    expect(result).toEqual({ delivered: 1, failed: 0 });
    expect(resolvePublicTarget).toHaveBeenCalledWith('https://hooks.example.com/pulsewatch');
    const [url, body, options] = postSpy.mock.calls[0];
    expect(url).toBe('https://hooks.example.com/pulsewatch');
    const expected = crypto
      .createHmac('sha256', 'test-secret')
      .update(`${options.headers['X-PulseWatch-Timestamp']}.${body}`)
      .digest('hex');
    expect(options.headers['X-PulseWatch-Signature']).toBe(`sha256=${expected}`);
    expect(options.maxRedirects).toBe(0);
  });
});
