// Workspace lookup and settings.
import Workspace from '../../models/Workspace.js';
import WorkspaceMember from '../../models/WorkspaceMember.js';
import WorkspaceWebhook from '../../models/WorkspaceWebhook.js';
import type { WorkspaceRole } from '../../types/domain.js';
import { asyncHandler } from '../../utils/async-handler.js';

interface PopulatedWorkspace {
  _id: unknown;
  name: string;
  slug: string;
}

interface PopulatedUser {
  _id: unknown;
  name: string;
  email: string;
}

interface MembershipRow {
  workspaceId?: PopulatedWorkspace | null;
  role: WorkspaceRole;
}

interface MemberRow {
  _id: unknown;
  userId?: PopulatedUser | null;
  role: WorkspaceRole;
  joinedAt: Date;
}

export const listMyWorkspaces = asyncHandler(async (req, res) => {
  const memberships = (await WorkspaceMember.find({ userId: req.user!.id })
    .populate('workspaceId', 'name slug')
    .sort({ createdAt: 1 })
    .lean()) as unknown as MembershipRow[];
  res.json({
    success: true,
    data: memberships
      .filter((membership): membership is MembershipRow & { workspaceId: PopulatedWorkspace } =>
        Boolean(membership.workspaceId)
      )
      .map((membership) => ({
        id: membership.workspaceId._id,
        name: membership.workspaceId.name,
        slug: membership.workspaceId.slug,
        role: membership.role,
        active: String(membership.workspaceId._id) === req.workspace!.id
      }))
  });
});

export const getWorkspace = asyncHandler(async (req, res) => {
  const [workspace, members, webhooks] = await Promise.all([
    Workspace.findById(req.workspace!.id).lean(),
    WorkspaceMember.find({ workspaceId: req.workspace!.id })
      .populate('userId', 'name email')
      .sort({ createdAt: 1 })
      .lean() as unknown as Promise<MemberRow[]>,
    WorkspaceWebhook.find({ workspaceId: req.workspace!.id })
      .select('-secretEncrypted')
      .sort({ createdAt: -1 })
      .lean()
  ]);
  res.json({
    success: true,
    data: {
      workspace,
      currentRole: req.workspace!.role,
      members: members.map((member) => ({
        id: member._id,
        userId: member.userId?._id,
        name: member.userId?.name,
        email: member.userId?.email,
        role: member.role,
        joinedAt: member.joinedAt
      })),
      webhooks
    }
  });
});

export const updateWorkspace = asyncHandler(async (req, res) => {
  const updates: Record<string, unknown> = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.sloTargetPercentage !== undefined) {
    updates['settings.sloTargetPercentage'] = req.body.sloTargetPercentage;
  }
  if (req.body.escalationMinutes !== undefined) {
    updates['settings.escalationMinutes'] = req.body.escalationMinutes;
  }
  const workspace = await Workspace.findByIdAndUpdate(
    req.workspace!.id,
    { $set: updates },
    { new: true, runValidators: true }
  ).lean();
  res.json({ success: true, data: workspace });
});
