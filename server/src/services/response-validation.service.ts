import type { ResponseValidationConfig } from '../types/domain.js';

export type ResponseValidationResult = { valid: true } | { valid: false; message: string };

function valueAtPath(value: unknown, path: string): unknown {
  if (!path) return value;
  return path.split('.').reduce<unknown>((current, key) => {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') return undefined;
    if (
      current === null ||
      current === undefined ||
      !Object.prototype.hasOwnProperty.call(Object(current), key)
    ) {
      return undefined;
    }
    return (current as Record<string, unknown>)[key];
  }, value);
}

export function validateResponseBody(
  body: unknown,
  validation: ResponseValidationConfig = {}
): ResponseValidationResult {
  const type = validation.type || 'none';
  if (type === 'none') return { valid: true };
  const text = typeof body === 'string' ? body : JSON.stringify(body ?? '');
  if (type === 'contains') {
    const expected = validation.text || '';
    return expected && text.includes(expected)
      ? { valid: true }
      : { valid: false, message: 'Response body did not contain the expected text' };
  }
  if (type === 'json') {
    let parsed: unknown;
    try {
      parsed = typeof body === 'string' ? JSON.parse(body) : body;
    } catch {
      return { valid: false, message: 'Response body was not valid JSON' };
    }
    const actual = valueAtPath(parsed, validation.path || '');
    if (validation.operator === 'exists') {
      return actual !== undefined
        ? { valid: true }
        : { valid: false, message: `Expected JSON path "${validation.path}" to exist` };
    }
    if (validation.operator === 'contains') {
      return typeof actual === 'string' && actual.includes(validation.value || '')
        ? { valid: true }
        : {
            valid: false,
            message: `JSON path "${validation.path}" did not contain the expected value`
          };
    }
    return actual !== undefined && String(actual) === String(validation.value)
      ? { valid: true }
      : {
          valid: false,
          message: `JSON path "${validation.path}" did not match the expected value`
        };
  }
  return { valid: true };
}
