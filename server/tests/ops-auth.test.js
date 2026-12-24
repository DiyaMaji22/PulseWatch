import { describe, expect, it } from '@jest/globals';
import { matchesOpsKey } from '../src/middlewares/ops-auth.middleware.js';

describe('operations API key validation', () => {
  it('accepts an exact configured key', () => {
    expect(matchesOpsKey('a'.repeat(40), 'a'.repeat(40))).toBe(true);
  });
  it('rejects missing, empty or different-length keys', () => {
    expect(matchesOpsKey('', 'x')).toBe(false);
    expect(matchesOpsKey('secret', '')).toBe(false);
    expect(matchesOpsKey('secret', 'longer-secret')).toBe(false);
  });
  it('rejects incorrect keys', () => {
    expect(matchesOpsKey('expected-ops-key', 'incorrect-ops-key')).toBe(false);
  });
});
