import { describe, expect, it } from '@jest/globals';
import { summarizeCertificate } from '../src/services/ssl.service.js';

describe('SSL certificate checks', () => {
  it('calculates remaining days for a valid certificate', () => {
    const now = Date.now();
    const result = summarizeCertificate(
      { valid_to: new Date(now + 10 * 86400000).toUTCString(), issuer: { CN: 'Example CA' } },
      null,
      now
    );
    expect(result.status).toBe('VALID');
    expect(result.daysRemaining).toBe(10);
    expect(result.issuer).toBe('Example CA');
  });
  it('marks expired and untrusted certificates invalid', () => {
    const expired = summarizeCertificate({
      valid_to: new Date(Date.now() - 86400000).toUTCString()
    });
    expect(expired.status).toBe('INVALID');
    const untrusted = summarizeCertificate(
      { valid_to: new Date(Date.now() + 86400000).toUTCString() },
      'SELF_SIGNED_CERT_IN_CHAIN'
    );
    expect(untrusted.status).toBe('INVALID');
  });
});
