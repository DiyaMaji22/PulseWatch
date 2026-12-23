import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { captureException } from '../config/telemetry.js';
import type { HttpErrorLike } from '../types/domain.js';

export function notFound(req: Request, res: Response): void {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.path}` });
}

export function errorHandler(
  error: HttpErrorLike,
  req: Request,
  res: Response,
  next: NextFunction
): Response | void {
  if (res.headersSent) return next(error);
  if (error instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message
      }))
    });
  }
  if (error instanceof mongoose.Error.CastError) {
    return res.status(400).json({ success: false, message: 'Invalid resource identifier' });
  }
  if (error?.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || 'field';
    return res.status(409).json({
      success: false,
      message: `${field} already exists`,
      errors: [{ field, message: 'Already in use' }]
    });
  }
  if (error instanceof mongoose.Error.ValidationError) {
    return res.status(400).json({
      success: false,
      message: 'Database validation failed',
      errors: Object.values(error.errors).map((item) => ({
        field: item.path,
        message: item.message
      }))
    });
  }
  const status =
    typeof error.statusCode === 'number' && Number.isInteger(error.statusCode)
      ? error.statusCode
      : typeof error.status === 'number' && Number.isInteger(error.status)
        ? error.status
        : 500;
  if (status >= 500) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'http_request_failed',
        requestId: req.requestId || null,
        errorName: error.name || 'Error',
        errorCode: error.code || null
      })
    );
    captureException(error, { requestId: req.requestId, method: req.method, path: req.path });
  }
  return res.status(status).json({
    success: false,
    message: status >= 500 ? 'Internal server error' : error.message || 'Request failed'
  });
}
