import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

const SAFE_REQUEST_ID = /^[a-zA-Z0-9._-]{8,80}$/;

export function redactLogPath(path: string): string {
  return path.replace(/\b[a-f0-9]{48}\b/gi, ':token');
}

/**
 * Emit one structured log line per request. Deliberately omit query strings,
 * request bodies, authorization/cookie headers, and client IPs because they
 * commonly contain credentials or personal data.
 */
export function requestLogging(req: Request, res: Response, next: NextFunction): void {
  const suppliedId = req.get('x-request-id');
  const requestId =
    suppliedId && SAFE_REQUEST_ID.test(suppliedId) ? suppliedId : crypto.randomUUID();
  const startedAt = process.hrtime.bigint();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  res.on('finish', () => {
    if (env.NODE_ENV === 'test') return;
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const record = {
      timestamp: new Date().toISOString(),
      level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      message: 'http_request',
      requestId,
      method: req.method,
      // req.path excludes query parameters, which may contain tokens or secrets.
      path: redactLogPath(req.path),
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100
    };
    const line = JSON.stringify(record);
    if (res.statusCode >= 500) console.error(line);
    else if (res.statusCode >= 400) console.warn(line);
    else console.log(line);
  });
  next();
}
