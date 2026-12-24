import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import User from '../models/User.js';
import { createPersonalWorkspace, ensurePersonalWorkspace } from '../services/workspace.service.js';

interface UserRecord {
  _id: unknown;
  name: string;
  email: string;
  defaultWorkspaceId?: unknown;
  createdAt?: Date;
}

function issueToken(user: UserRecord): string {
  return jwt.sign({ email: user.email }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(user._id),
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn']
  });
}

function publicUser(user: UserRecord) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    defaultWorkspaceId: user.defaultWorkspaceId || null,
    createdAt: user.createdAt
  };
}

export async function register(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<Response | void> {
  try {
    const { name, email, password } = req.body as {
      name: string;
      email: string;
      password: string;
    };
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email: email.toLowerCase(), passwordHash });
    const { workspace, role } = await createPersonalWorkspace(user);
    return res.status(201).json({
      success: true,
      data: {
        user: publicUser(user),
        workspace: { id: workspace._id, name: workspace.name, slug: workspace.slug, role },
        token: issueToken(user)
      }
    });
  } catch (error) {
    return next(error);
  }
}

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<Response | void> {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }
    const { workspace, role } = await ensurePersonalWorkspace(user);
    return res.json({
      success: true,
      data: {
        user: publicUser(user),
        workspace: { id: workspace._id, name: workspace.name, slug: workspace.slug, role },
        token: issueToken(user)
      }
    });
  } catch (error) {
    return next(error);
  }
}
