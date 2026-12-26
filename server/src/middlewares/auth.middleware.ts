import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import WorkspaceApiKey from '../models/WorkspaceApiKey.js';
import WorkspaceMember from '../models/WorkspaceMember.js';
import { ensurePersonalWorkspace } from '../services/workspace.service.js';
import type { ApiKeyScope, WorkspaceRole } from '../types/domain.js';

const API_KEY_PREFIX = 'pw_live_';
const API_KEY_PATTERN = /^pw_live_[a-f0-9]{48}$/;

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<Response | void> {
  const [scheme, token, extra] = (req.headers.authorization || '').split(' ');
  const bearerToken = scheme === 'Bearer' && token && !extra ? token : null;
  const headerApiKey = req.headers['x-api-key'];
  if (Array.isArray(headerApiKey)) {
    return res.status(401).json({ success: false, message: 'Invalid API key' });
  }
  const trimmedHeaderKey =
    typeof headerApiKey === 'string' && headerApiKey.trim() ? headerApiKey.trim() : null;
  const rawApiKey =
    trimmedHeaderKey ||
    (bearerToken && bearerToken.startsWith(API_KEY_PREFIX) ? bearerToken : null);

  if (rawApiKey) {
    if (!API_KEY_PATTERN.test(rawApiKey)) {
      return res.status(401).json({ success: false, message: 'Invalid API key' });
    }
    try {
      const keyHash = crypto.createHash('sha256').update(rawApiKey).digest('hex');
      const apiKey = await WorkspaceApiKey.findOne({ keyHash }).select('+keyHash');
      if (!apiKey) {
        return res.status(401).json({ success: false, message: 'Invalid or revoked API key' });
      }
      const workspace = await Workspace.findById(apiKey.workspaceId).select(
        '_id name slug settings'
      );
      if (!workspace) {
        return res.status(401).json({ success: false, message: 'Workspace no longer exists' });
      }
      const creatorMembership = await WorkspaceMember.findOne({
        workspaceId: apiKey.workspaceId,
        userId: apiKey.createdBy,
        role: { $in: ['owner', 'admin', 'member'] }
      })
        .select('_id')
        .lean();
      if (!creatorMembership) {
        return res.status(401).json({
          success: false,
          message: 'API key owner is no longer an active workspace member'
        });
      }
      const creator = await User.findById(apiKey.createdBy).select('_id name email');
      req.user = creator
        ? { id: String(creator._id), email: creator.email, name: creator.name }
        : { id: String(apiKey.createdBy), email: '', name: 'API Key' };
      req.workspace = {
        id: String(workspace._id),
        name: workspace.name,
        slug: workspace.slug,
        role: 'member',
        settings: workspace.settings
          ? {
              sloTargetPercentage: workspace.settings.sloTargetPercentage,
              escalationMinutes: workspace.settings.escalationMinutes
            }
          : undefined
      };
      req.apiKey = {
        id: String(apiKey._id),
        scopes: [...apiKey.scopes] as ApiKeyScope[]
      };
      const staleBefore = new Date(Date.now() - 60_000);
      void WorkspaceApiKey.updateOne(
        { _id: apiKey._id, $or: [{ lastUsedAt: null }, { lastUsedAt: { $lt: staleBefore } }] },
        { $set: { lastUsedAt: new Date() } }
      ).catch(() => {});
      return next();
    } catch (error) {
      return next(error);
    }
  }

  if (!bearerToken) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(bearerToken, env.JWT_SECRET, { algorithms: ['HS256'] });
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

export function requireApiKeyScope(scope: ApiKeyScope) {
  return (req: Request, res: Response, next: NextFunction): Response | void => {
    if (!req.apiKey) return next();
    if (!req.apiKey.scopes.includes(scope)) {
      return res.status(403).json({ success: false, message: 'API key lacks required scope' });
    }
    return next();
  };
}

export function rejectApiKey(req: Request, res: Response, next: NextFunction): Response | void {
  if (req.apiKey) {
    return res
      .status(403)
      .json({ success: false, message: 'API keys cannot access this endpoint' });
  }
  return next();
}
