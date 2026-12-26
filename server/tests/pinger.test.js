import axios from 'axios';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from '@jest/globals';

const publicTarget = {
  hostname: 'api.example.test',
  addresses: [{ address: '93.184.216.34', family: 4 }],
  selected: { address: '93.184.216.34', family: 4 }
};
const resolvePublicTarget = jest.fn(async () => publicTarget);
const createPinnedLookup = jest.fn(
  () => (_hostname, _options, callback) => callback(null, '93.184.216.34', 4)
);
const inspectTlsCertificate = jest.fn(async () => ({
  status: 'VALID',
  expiresAt: new Date(Date.now() + 86400000 * 90),
  daysRemaining: 90,
  issuer: 'Test CA',
  error: null
}));
jest.unstable_mockModule('../src/services/ssrf.service.js', () => ({
  resolvePublicTarget,
  createPinnedLookup,
  assertUrlSyntaxAllowed: jest.fn(() => true)
}));
jest.unstable_mockModule('../src/services/ssl.service.js', () => ({ inspectTlsCertificate }));
const { pingMonitor } = await import('../src/services/pinger.service.js');
import Monitor from '../src/models/Monitor.js';
import CheckLog from '../src/models/CheckLog.js';
import Incident from '../src/models/Incident.js';
import User from '../src/models/User.js';
import { clearTestDB, closeTestDB, connectTestDB } from './testDb.js';

let monitor;
let requestSpy;
beforeAll(async () => {
  await connectTestDB();
});
beforeEach(async () => {
  resolvePublicTarget.mockResolvedValue(publicTarget);
  inspectTlsCertificate.mockResolvedValue({
    status: 'VALID',
    expiresAt: new Date(Date.now() + 86400000 * 90),
    daysRemaining: 90,
    issuer: 'Test CA',
    error: null
  });
  const user = await User.create({
    name: 'Ping Tester',
    email: 'ping@example.com',
    passwordHash: 'not-used-in-this-test'
  });
  monitor = await Monitor.create({
    userId: user._id,
    name: 'Test endpoint',
    url: 'https://api.example.test/health',
    method: 'GET',
    expectedStatus: 200,
    timeoutMs: 1000
  });
});
afterEach(async () => {
  requestSpy?.mockRestore();
  await clearTestDB();
});
afterAll(closeTestDB);

describe('pingMonitor', () => {
  it('records a successful 200 response and TLS certificate metadata', async () => {
    requestSpy = jest
      .spyOn(axios, 'request')
      .mockResolvedValue({ status: 200, data: '{"status":"ok"}' });
    const result = await pingMonitor(monitor);
    expect(result.log.isUp).toBe(true);
    expect(result.log.statusCode).toBe(200);
    expect(result.monitor.status).toBe('UP');
    expect(result.log.sslDaysRemaining).toBe(90);
  });

  it('records an HTTP 500 mismatch as DOWN', async () => {
    requestSpy = jest.spyOn(axios, 'request').mockResolvedValue({ status: 500, data: 'error' });
    const result = await pingMonitor(monitor);
    expect(result.log.isUp).toBe(false);
    expect(result.log.errorMessage).toBe('Expected HTTP 200, got 500');
    expect(result.monitor.status).toBe('DOWN');
  });

  it('classifies timeout and opens an incident after two failures, then resolves on recovery', async () => {
    const timeout = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
    requestSpy = jest.spyOn(axios, 'request').mockRejectedValue(timeout);
    const first = await pingMonitor(monitor);
    expect(first.log.errorMessage).toBe('Request timed out');
    expect(first.monitor.consecutiveFailures).toBe(1);
    const second = await pingMonitor(first.monitor);
    expect(second.monitor.consecutiveFailures).toBe(2);
    expect(await Incident.countDocuments({ monitorId: monitor._id, status: 'OPEN' })).toBe(1);
    requestSpy.mockResolvedValue({ status: 200, data: 'ok' });
    const recovered = await pingMonitor(second.monitor);
    expect(recovered.monitor.status).toBe('UP');
    expect(recovered.monitor.consecutiveFailures).toBe(0);
    const incident = await Incident.findOne({ monitorId: monitor._id });
    expect(incident.status).toBe('RESOLVED');
    expect(incident.resolvedAt).toBeInstanceOf(Date);
    expect(await CheckLog.countDocuments({ monitorId: monitor._id })).toBe(3);
  });

  it('maintains isolated region status and incidents for each region', async () => {
    monitor.targetRegions = ['us-east-1', 'eu-west-1'];
    await monitor.save();
    requestSpy = jest.spyOn(axios, 'request').mockResolvedValue({ status: 200, data: 'ok' });
    const east = await pingMonitor(monitor, { region: 'us-east-1' });
    expect(east.monitor.status).toBe('PENDING');
    const west = await pingMonitor(east.monitor, { region: 'eu-west-1' });
    expect(west.monitor.status).toBe('UP');
    requestSpy.mockRejectedValue(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }));
    await pingMonitor(west.monitor, { region: 'us-east-1' });
    await pingMonitor(west.monitor, { region: 'us-east-1' });
    expect(
      await Incident.countDocuments({ monitorId: monitor._id, region: 'us-east-1', status: 'OPEN' })
    ).toBe(1);
    expect(await Incident.countDocuments({ monitorId: monitor._id, region: 'eu-west-1' })).toBe(0);
    expect(await CheckLog.distinct('region', { monitorId: monitor._id })).toEqual(
      expect.arrayContaining(['us-east-1', 'eu-west-1'])
    );
  });

  it('does not issue an HTTP request when DNS resolves to a private address', async () => {
    resolvePublicTarget.mockRejectedValueOnce(
      new Error('Target resolves to a private or non-public network address')
    );
    requestSpy = jest.spyOn(axios, 'request');
    const result = await pingMonitor(monitor);
    expect(requestSpy).not.toHaveBeenCalled();
    expect(result.log.isUp).toBe(false);
    expect(result.log.errorMessage).toContain('Target blocked');
  });

  it('fails a healthy HTTP status when a JSON response assertion does not match', async () => {
    monitor.responseValidation = {
      type: 'json',
      path: 'data.state',
      operator: 'equals',
      value: 'ready'
    };
    requestSpy = jest
      .spyOn(axios, 'request')
      .mockResolvedValue({ status: 200, data: '{"data":{"state":"starting"}}' });
    const result = await pingMonitor(monitor);
    expect(result.log.isUp).toBe(false);
    expect(result.log.errorMessage).toContain('did not match');
  });
});
