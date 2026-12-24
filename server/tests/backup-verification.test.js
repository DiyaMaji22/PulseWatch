import { describe, expect, it } from '@jest/globals';
import { createVerificationUri } from '../scripts/verify-backup.mjs';

describe('isolated backup restore URI', () => {
  it('changes only the target database while preserving TLS and auth options', () => {
    const uri =
      'mongodb://backup-user:secret@db.example.com:27017/pulsewatch?authSource=admin&tls=true&replicaSet=rs0';
    const result = new URL(createVerificationUri(uri, 'pulsewatch_restore_verify_123'));
    expect(result.pathname).toBe('/pulsewatch_restore_verify_123');
    expect(result.username).toBe('backup-user');
    expect(result.password).toBe('secret');
    expect(result.searchParams.get('authSource')).toBe('admin');
    expect(result.searchParams.get('tls')).toBe('true');
    expect(result.searchParams.get('replicaSet')).toBe('rs0');
  });

  it('supports mongodb+srv connection strings', () => {
    const result = createVerificationUri(
      'mongodb+srv://user:pass@cluster.example.com/pulsewatch?retryWrites=true',
      'pulsewatch_verify'
    );
    expect(new URL(result).protocol).toBe('mongodb+srv:');
    expect(new URL(result).pathname).toBe('/pulsewatch_verify');
    expect(new URL(result).searchParams.get('retryWrites')).toBe('true');
  });

  it('rejects non-MongoDB connection strings', () => {
    expect(() => createVerificationUri('https://example.com/pulsewatch', 'verify')).toThrow(
      /mongodb/
    );
  });
});
