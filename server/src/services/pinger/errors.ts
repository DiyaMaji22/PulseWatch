// Turns low-level request errors into readable messages.

interface RequestErrorLike {
  code?: string;
  message?: string;
}

const TLS_ERROR_CODES = new Set([
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'ERR_CERT_AUTHORITY_INVALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'ERR_TLS_CERT_ALTNAME_INVALID'
]);

export function describeRequestError(error: unknown): string {
  const err = (error || {}) as RequestErrorLike;
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') return 'Request timed out';
  if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') return 'DNS lookup failed';
  if (err.code === 'ECONNREFUSED') return 'Connection refused';
  if (err.code && TLS_ERROR_CODES.has(err.code)) {
    return `TLS certificate validation failed: ${err.message || err.code}`;
  }
  return err.message || 'Request failed';
}
