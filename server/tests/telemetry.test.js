import { describe, expect, it } from '@jest/globals';
import { sanitizeTelemetryEvent } from '../src/config/telemetry.js';

describe('telemetry privacy sanitization', () => {
  it('removes URL credentials and query strings from event data', () => {
    const event = {
      message: 'Request failed: https://user:pass@example.com/path?token=abc token=loose-secret',
      exception: { values: [{ value: 'GET https://host.example/check?apiKey=private' }] },
      request: {
        url: 'https://host.example/path?secret=private',
        headers: { authorization: 'Bearer secret' },
        cookies: 'session=secret',
        ip_address: '203.0.113.9',
        data: { email: 'private@example.com' }
      },
      user: { id: 'user-secret', email: 'private@example.com' },
      breadcrumbs: [
        {
          message: 'GET https://host.example/path?token=breadcrumb-secret',
          data: { apiKey: 'breadcrumb-api-secret' }
        }
      ]
    };
    const result = sanitizeTelemetryEvent(event);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('pass');
    expect(serialized).not.toContain('loose-secret');
    expect(serialized).not.toContain('token=abc');
    expect(serialized).not.toContain('apiKey=private');
    expect(serialized).not.toContain('secret=private');
    expect(serialized).not.toContain('authorization');
    expect(serialized).not.toContain('cookies');
    expect(serialized).not.toContain('203.0.113.9');
    expect(serialized).not.toContain('private@example.com');
    expect(serialized).not.toContain('user-secret');
    expect(serialized).not.toContain('breadcrumb-secret');
    expect(serialized).not.toContain('breadcrumb-api-secret');
  });
});
