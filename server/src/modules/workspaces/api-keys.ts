import crypto from 'node:crypto';
import { z } from 'zod';
import WorkspaceApiKey from '../../models/WorkspaceApiKey.js';
import type { ApiKeyScope } from '../../types/domain.js';
import { asyncHandler } from '../../utils/async-handler.js';

const MAX_API_KEYS_PER_WORKSPACE = 20;
const API_KEY_SCOPES = [
  'monitors:read',
  'monitors:write',
  'incidents:write',
  'heartbeats:write'
] as const satisfies readonly ApiKeyScope[];

const createApiKeySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    scopes: z
      .array(z.enum(API_KEY_SCOPES))
      .min(1)
      .refine((scopes) => new Set(scopes).size === scopes.length, 'Scopes must be unique')
  })
  .strict();

export const listApiKeys = asyncHandler(async (req, res) => {
  const keys = await WorkspaceApiKey.find({ workspaceId: req.workspace!.id })
    .select('_id name keyPrefix scopes lastUsedAt createdAt')
    .sort({ createdAt: -1 })
    .lean();
  return res.json({ success: true, data: keys });
});

export const createApiKey = asyncHandler(async (req, res) => {
  const { name, scopes } = createApiKeySchema.parse(req.body);
  const existingCount = await WorkspaceApiKey.countDocuments({ workspaceId: req.workspace!.id });
  if (existingCount >= MAX_API_KEYS_PER_WORKSPACE) {
    return res.status(409).json({
      success: false,
      message: `Workspace has reached the maximum of ${MAX_API_KEYS_PER_WORKSPACE} API keys`
    });
  }

  const rawKey = `pw_live_${crypto.randomBytes(24).toString('hex')}`;
  const keyPrefix = rawKey.slice(0, 16);
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

  const apiKey = await WorkspaceApiKey.create({
    workspaceId: req.workspace!.id,
    name,
    keyPrefix,
    keyHash,
    scopes,
    createdBy: req.user!.id
  });

  return res.status(201).json({
    success: true,
    data: {
      _id: apiKey._id,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      scopes: apiKey.scopes,
      lastUsedAt: apiKey.lastUsedAt,
      createdAt: apiKey.createdAt,
      key: rawKey
    }
  });
});

export const revokeApiKey = asyncHandler(async (req, res) => {
  const deleted = await WorkspaceApiKey.findOneAndDelete({
    _id: req.params.keyId,
    workspaceId: req.workspace!.id
  });
  if (!deleted) {
    return res.status(404).json({ success: false, message: 'API key not found' });
  }
  return res.json({ success: true, message: 'API key revoked' });
});
