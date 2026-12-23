import crypto from 'node:crypto';
import type { Types } from 'mongoose';
import Monitor from '../models/Monitor.js';
import StatusPage from '../models/StatusPage.js';
import Workspace from '../models/Workspace.js';
import WorkspaceMember from '../models/WorkspaceMember.js';
import type { WorkspaceRole, WorkspaceSettings } from '../types/domain.js';

interface UserLike {
  _id: Types.ObjectId | unknown;
  name: string;
  defaultWorkspaceId?: Types.ObjectId | unknown;
  save: () => Promise<unknown>;
}

interface WorkspaceLike {
  _id: Types.ObjectId | unknown;
  name: string;
  slug: string;
  ownerId: { equals: (other: unknown) => boolean };
  settings?: WorkspaceSettings;
}

function slugBase(value: unknown): string {
  return (
    String(value || 'workspace')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'workspace'
  );
}

export async function createPersonalWorkspace(
  user: UserLike
): Promise<{ workspace: WorkspaceLike; role: WorkspaceRole }> {
  const slug = `${slugBase(user.name)}-${crypto.randomBytes(4).toString('hex')}`;
  const workspace = (await Workspace.create({
    name: `${user.name}'s workspace`,
    slug,
    ownerId: user._id
  })) as unknown as WorkspaceLike;
  await WorkspaceMember.create({ workspaceId: workspace._id, userId: user._id, role: 'owner' });
  await Promise.all([
    Monitor.updateMany(
      { userId: user._id, workspaceId: null },
      { $set: { workspaceId: workspace._id, targetRegions: ['global'] } }
    ),
    StatusPage.updateMany(
      { userId: user._id, workspaceId: null },
      { $set: { workspaceId: workspace._id } }
    )
  ]);
  user.defaultWorkspaceId = workspace._id;
  await user.save();
  return { workspace, role: 'owner' };
}

// Lazy migration path for users created before workspace support was introduced.
export async function ensurePersonalWorkspace(
  user: UserLike,
  preferredWorkspaceId: string | null = null
): Promise<{ workspace: WorkspaceLike; role: WorkspaceRole }> {
  let membership = preferredWorkspaceId
    ? await WorkspaceMember.findOne({
        userId: user._id,
        workspaceId: preferredWorkspaceId
      }).populate('workspaceId')
    : null;
  if (preferredWorkspaceId && !membership) {
    throw Object.assign(new Error('You are not a member of the requested workspace'), {
      statusCode: 403
    });
  }
  if (!membership && user.defaultWorkspaceId) {
    membership = await WorkspaceMember.findOne({
      userId: user._id,
      workspaceId: user.defaultWorkspaceId
    }).populate('workspaceId');
  }
  if (!membership) {
    membership = await WorkspaceMember.findOne({ userId: user._id })
      .sort({ createdAt: 1 })
      .populate('workspaceId');
  }
  if (membership?.workspaceId) {
    return {
      workspace: membership.workspaceId as unknown as WorkspaceLike,
      role: membership.role as WorkspaceRole
    };
  }
  if (user.defaultWorkspaceId) {
    const workspace = (await Workspace.findById(
      user.defaultWorkspaceId
    )) as unknown as WorkspaceLike | null;
    if (workspace) {
      membership = await WorkspaceMember.findOneAndUpdate(
        { workspaceId: workspace._id, userId: user._id },
        { $setOnInsert: { role: workspace.ownerId.equals(user._id) ? 'owner' : 'member' } },
        { upsert: true, new: true }
      );
      await Promise.all([
        Monitor.updateMany(
          { userId: user._id, workspaceId: null },
          { $set: { workspaceId: workspace._id, targetRegions: ['global'] } }
        ),
        StatusPage.updateMany(
          { userId: user._id, workspaceId: null },
          { $set: { workspaceId: workspace._id } }
        )
      ]);
      return { workspace, role: (membership?.role || 'member') as WorkspaceRole };
    }
  }
  return createPersonalWorkspace(user);
}

export function canManageWorkspace(role: WorkspaceRole): boolean {
  return ['owner', 'admin'].includes(role);
}
