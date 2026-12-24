import { describe, expect, it, jest } from '@jest/globals';
import {
  assertUrlSyntaxAllowed,
  isPublicAddress,
  resolvePublicTarget
} from '../src/services/ssrf.service.js';

describe('SSRF protections', () => {
  it.each([
    '127.0.0.1',
    '10.0.0.4',
    '172.16.1.10',
    '192.168.1.2',
    '169.254.169.254',
    '::1',
    'fc00::1',
    'fe80::1'
  ])('classifies %s as non-public', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it('accepts a public unicast IP', () => {
    expect(isPublicAddress('1.1.1.1')).toBe(true);
  });

  it('rejects localhost, credentials and private literal URLs before creation', () => {
    expect(() => assertUrlSyntaxAllowed('http://localhost/health')).toThrow(/reserved/);
    expect(() => assertUrlSyntaxAllowed('http://127.0.0.1/health')).toThrow(/private/);
    expect(() => assertUrlSyntaxAllowed('https://user:pass@example.com/')).toThrow(/credentials/);
  });

  it('rejects a public hostname if any DNS answer is private (rebinding defense)', async () => {
    const lookup = jest.fn().mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '192.168.1.10', family: 4 }
    ]);
    await expect(resolvePublicTarget('https://rebind.example/health', lookup)).rejects.toThrow(
      /private/
    );
  });

  it('returns a pinned target when every DNS answer is public', async () => {
    const lookup = jest.fn().mockResolvedValue([{ address: '1.1.1.1', family: 4 }]);
    const target = await resolvePublicTarget('https://one.one.one.one/dns-query', lookup);
    expect(target.selected.address).toBe('1.1.1.1');
  });
});
