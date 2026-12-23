import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

export function matchesOpsKey(configuredKey: string, suppliedKey: string): boolean {
  if (!configuredKey || !suppliedKey) return false;
  const expected = Buffer.from(configuredKey);
  const supplied = Buffer.from(suppliedKey);
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

export function opsAuth(req: Request, res: Response, next: NextFunction): Response | void {
  const configuredKey = env.OPS_API_KEY;
  const suppliedKey = req.get('x-ops-key') || '';
  if (!configuredKey) {
    return res.status(503).json({ success: false, message: 'Operations API is not configured' });
  }
  const valid = matchesOpsKey(configuredKey, suppliedKey);
  if (!valid) {
    return res.status(401).json({ success: false, message: 'Operations authentication required' });
  }
  return next();
}
