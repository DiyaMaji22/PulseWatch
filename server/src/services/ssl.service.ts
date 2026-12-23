import net from 'node:net';
import tls, { type PeerCertificate, type TLSSocket } from 'node:tls';
import type { PinnedTarget, SslSummary } from '../types/domain.js';

interface CertificateLike {
  valid_to?: string;
  issuer?: { CN?: string; O?: string };
}

const CERTIFICATE_ERROR_CODES = new Set([
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'ERR_CERT_AUTHORITY_INVALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'ERR_TLS_CERT_ALTNAME_INVALID'
]);

function formatIssuerPart(value: string | string[] | undefined): string | null {
  if (typeof value === 'string') return value || null;
  if (Array.isArray(value)) return value.filter(Boolean).join(', ') || null;
  return null;
}

export function summarizeCertificate(
  certificate: PeerCertificate | CertificateLike | null | undefined,
  authorizationError: string | Error | null = null,
  now: number = Date.now()
): SslSummary {
  const authErrorMessage =
    authorizationError instanceof Error ? authorizationError.message : authorizationError;
  if (!certificate?.valid_to) {
    return {
      status: 'UNKNOWN',
      expiresAt: null,
      daysRemaining: null,
      issuer: null,
      error: authErrorMessage || 'Certificate details unavailable'
    };
  }
  const expiresAt = new Date(certificate.valid_to);
  const expiryTime = expiresAt.getTime();
  if (!Number.isFinite(expiryTime)) {
    return {
      status: 'UNKNOWN',
      expiresAt: null,
      daysRemaining: null,
      issuer:
        formatIssuerPart(certificate.issuer?.CN) || formatIssuerPart(certificate.issuer?.O) || null,
      error: 'Certificate expiration date is invalid'
    };
  }
  // Round up so a certificate expiring in 9 days and 23 hours is displayed as 10 days.
  const daysRemaining = Math.ceil((expiryTime - now) / 86400000);
  return {
    status: authErrorMessage || daysRemaining < 0 ? 'INVALID' : 'VALID',
    expiresAt,
    daysRemaining,
    issuer:
      formatIssuerPart(certificate.issuer?.CN) || formatIssuerPart(certificate.issuer?.O) || null,
    error: authErrorMessage || (daysRemaining < 0 ? 'Certificate has expired' : null)
  };
}

export function inspectTlsCertificate(
  url: string | URL,
  target: PinnedTarget,
  timeoutMs = 5000,
  connect: typeof tls.connect = tls.connect
): Promise<SslSummary> {
  const parsed = url instanceof URL ? url : new URL(url);
  const port = Number(parsed.port || 443);
  return new Promise<SslSummary>((resolve) => {
    let settled = false;
    const finish = (result: SslSummary, socket?: TLSSocket) => {
      if (settled) return;
      settled = true;
      socket?.destroy();
      resolve(result);
    };
    const lookup: NonNullable<tls.ConnectionOptions['lookup']> = (_hostname, options, callback) => {
      if (options.all) {
        callback(
          null,
          target.addresses.map(({ address, family }) => ({ address, family }))
        );
      } else {
        callback(null, target.selected.address, target.selected.family);
      }
    };
    let socket: TLSSocket | undefined;
    try {
      socket = connect({
        host: target.hostname,
        port,
        servername: net.isIP(target.hostname) ? undefined : target.hostname,
        rejectUnauthorized: false,
        lookup
      });
      socket.setTimeout(timeoutMs, () =>
        finish(
          {
            status: 'UNKNOWN',
            expiresAt: null,
            daysRemaining: null,
            issuer: null,
            error: 'TLS certificate check timed out'
          },
          socket
        )
      );
      socket.once('secureConnect', () => {
        const cert = socket?.getPeerCertificate();
        finish(summarizeCertificate(cert, socket?.authorizationError || null), socket);
      });
      socket.once('error', (error: NodeJS.ErrnoException) => {
        const certificateError = Boolean(error.code && CERTIFICATE_ERROR_CODES.has(error.code));
        finish(
          {
            status: certificateError ? 'INVALID' : 'UNKNOWN',
            expiresAt: null,
            daysRemaining: null,
            issuer: null,
            error: error.message
          },
          socket
        );
      });
    } catch (error) {
      finish(
        {
          status: 'UNKNOWN',
          expiresAt: null,
          daysRemaining: null,
          issuer: null,
          error: error instanceof Error ? error.message : 'TLS check failed'
        },
        socket
      );
    }
  });
}
