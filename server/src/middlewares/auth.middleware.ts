import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import User from '../models/User.js';
import { ensurePersonalWorkspace } from '../services/workspace.service.js';
import type { WorkspaceRole } from '../types/domain.js';

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<Response | void> {
  const [scheme, token, extra] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token || extra) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload !== 'object' || payload === null || typeof payload.sub !== 'string') {
      return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
    const user = await User.findById(payload.sub).select('_id name email defaultWorkspaceId');
    if (!user) return res.status(401).json({ success: false, message: 'Account no longer exists' });

    const rawWorkspaceId = req.headers['x-workspace-id'];
    if (Array.isArray(rawWorkspaceId)) {
      return res.status(400).json({ success: false, message: 'Invalid workspace identifier' });
    }
    const preferredWorkspaceId =
      typeof rawWorkspaceId === 'string' && rawWorkspaceId.trim() ? rawWorkspaceId.trim() : null;
    if (preferredWorkspaceId && !mongoose.isValidObjectId(preferredWorkspaceId)) {
      return res.status(400).json({ success: false, message: 'Invalid workspace identifier' });
    }

    const { workspace, role } = await ensurePersonalWorkspace(user, preferredWorkspaceId);
    req.user = { id: String(user._id), email: user.email, name: user.name };
    req.workspace = {
      id: String(workspace._id),
      name: workspace.name,
      slug: workspace.slug,
      role,
      settings: workspace.settings
    };
    return next();
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'JsonWebTokenError' || name === 'TokenExpiredError' || name === 'NotBeforeError') {
      return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
    return next(error);
  }
}

export function requireWorkspaceRole(...roles: WorkspaceRole[]) {
  return (req: Request, res: Response, next: NextFunction): Response | void => {
    if (!req.workspace || !roles.includes(req.workspace.role)) {
      return res
        .status(403)
        .json({ success: false, message: 'Your workspace role does not allow this action' });
    }
    return next();
  };
}
