import { describe, expect, it, jest } from '@jest/globals';
import {
  assertUrlSyntaxAllowed,
  isLoopbackAddress,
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

  it('classifies only loopback addresses for opt-in local target mode', () => {
    expect(isLoopbackAddress('127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('::1')).toBe(true);
    expect(isLoopbackAddress('10.0.0.4')).toBe(false);
    expect(isLoopbackAddress('169.254.169.254')).toBe(false);
    expect(isLoopbackAddress('1.1.1.1')).toBe(false);
  });

  it('allows loopback targets only when allowLoopback is enabled while blocking LAN and metadata', async () => {
    expect(() =>
      assertUrlSyntaxAllowed('http://localhost:3000/health', { allowLoopback: true })
    ).not.toThrow();
    expect(() =>
      assertUrlSyntaxAllowed('http://127.0.0.1:8080/api', { allowLoopback: true })
    ).not.toThrow();
    expect(() =>
      assertUrlSyntaxAllowed('http://[::1]:5000/api/health', { allowLoopback: true })
    ).not.toThrow();
    expect(() =>
      assertUrlSyntaxAllowed('http://169.254.169.254/latest/meta-data/', { allowLoopback: true })
    ).toThrow(/private/);
    expect(() =>
      assertUrlSyntaxAllowed('http://192.168.1.20:3000', { allowLoopback: true })
    ).toThrow(/private/);
    expect(() =>
      assertUrlSyntaxAllowed('http://metadata.google.internal', { allowLoopback: true })
    ).toThrow(/reserved/);

    const loopbackLookup = jest.fn().mockResolvedValue([
      { address: '::1', family: 6 },
      { address: '127.0.0.1', family: 4 }
    ]);
    const localTarget = await resolvePublicTarget('http://localhost:3000/health', loopbackLookup, {
      allowLoopback: true
    });
    expect(localTarget.selected.address).toBe('127.0.0.1');

    const rebindToLoopback = jest.fn().mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
    await expect(
      resolvePublicTarget('https://rebind.example/health', rebindToLoopback, {
        allowLoopback: true
      })
    ).rejects.toThrow(/private/);

    const poisonedLocalhost = jest.fn().mockResolvedValue([
      { address: '127.0.0.1', family: 4 },
      { address: '169.254.169.254', family: 4 }
    ]);
    await expect(
      resolvePublicTarget('http://localhost:3000/health', poisonedLocalhost, {
        allowLoopback: true
      })
    ).rejects.toThrow(/loopback/);
  });
});
