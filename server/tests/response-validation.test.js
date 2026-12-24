import { describe, expect, it } from '@jest/globals';
import { validateResponseBody } from '../src/services/response-validation.service.js';

describe('response validation', () => {
  it('supports body contains assertions', () => {
    expect(
      validateResponseBody('service healthy', { type: 'contains', text: 'healthy' }).valid
    ).toBe(true);
    expect(
      validateResponseBody('service warming', { type: 'contains', text: 'healthy' }).valid
    ).toBe(false);
  });
  it('supports JSON path exists, equals and contains assertions', () => {
    const body = '{"data":{"status":"ready-now"}}';
    expect(
      validateResponseBody(body, { type: 'json', path: 'data.status', operator: 'exists' }).valid
    ).toBe(true);
    expect(
      validateResponseBody(body, {
        type: 'json',
        path: 'data.status',
        operator: 'equals',
        value: 'ready-now'
      }).valid
    ).toBe(true);
    expect(
      validateResponseBody(body, {
        type: 'json',
        path: 'data.status',
        operator: 'contains',
        value: 'ready'
      }).valid
    ).toBe(true);
  });
  it('does not let a missing JSON field satisfy an equals assertion', () => {
    expect(
      validateResponseBody('{"status":"ok"}', {
        type: 'json',
        path: 'missing',
        operator: 'equals',
        value: 'undefined'
      }).valid
    ).toBe(false);
  });

  it('rejects invalid JSON and blocks prototype path traversal', () => {
    expect(
      validateResponseBody('{bad', { type: 'json', path: 'x', operator: 'exists' }).valid
    ).toBe(false);
    expect(
      validateResponseBody('{"x":1}', { type: 'json', path: '__proto__', operator: 'exists' }).valid
    ).toBe(false);
    expect(
      validateResponseBody('{"x":1}', { type: 'json', path: 'toString', operator: 'exists' }).valid
    ).toBe(false);
  });
});
