// Invitations, roles and removal.
import crypto from 'node:crypto';
import User from '../../models/User.js';
import WorkspaceInvitation from '../../models/WorkspaceInvitation.js';
import WorkspaceMember from '../../models/WorkspaceMember.js';
import { asyncHandler } from '../../utils/async-handler.js';

export const inviteWorkspaceMember = asyncHandler(async (req, res) => {
  if (req.body.role === 'admin' && req.workspace!.role !== 'owner') {
    return res
      .status(403)
      .json({ success: false, message: 'Only workspace owners can invite admins' });
  }
  const email = String(req.body.email).toLowerCase();
  const existingUser = await User.findOne({ email }).select('_id');
  if (
    existingUser &&
    (await WorkspaceMember.exists({ workspaceId: req.workspace!.id, userId: existingUser._id }))
  ) {
    return res
      .status(409)
      .json({ success: false, message: 'This user is already a workspace member' });
  }
  await WorkspaceInvitation.deleteMany({ workspaceId: req.workspace!.id, email, acceptedAt: null });
  const token = crypto.randomBytes(32).toString('base64url');
  const invitation = await WorkspaceInvitation.create({
    workspaceId: req.workspace!.id,
    email,
    role: req.body.role,
    tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
    invitedBy: req.user!.id,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  });
  // Return the one-time token so the workspace admin can deliver it using their approved channel.
  return res.status(201).json({
    success: true,
    data: {
      id: invitation._id,
      email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      invitationToken: token
    }
  });
});

export const acceptWorkspaceInvitation = asyncHandler(async (req, res) => {
  const tokenHash = crypto.createHash('sha256').update(String(req.body.token)).digest('hex');
  const userEmail = req.user!.email.toLowerCase();
  const now = new Date();

  const existing = await WorkspaceInvitation.findOne({
    tokenHash,
    acceptedAt: null,
    expiresAt: { $gt: now }
  }).select('email');
  if (!existing) {
    return res.status(404).json({ success: false, message: 'Invitation is invalid or expired' });
  }
  if (existing.email !== userEmail) {
    return res
      .status(403)
      .json({ success: false, message: 'Invitation was sent to a different email address' });
  }

  // Atomically mark accepted so concurrent requests cannot consume the same token twice.
  const invitation = await WorkspaceInvitation.findOneAndUpdate(
    { _id: existing._id, email: userEmail, acceptedAt: null, expiresAt: { $gt: now } },
    { $set: { acceptedAt: now } },
    { new: true }
  );
  if (!invitation) {
    return res.status(404).json({ success: false, message: 'Invitation is invalid or expired' });
  }

  await WorkspaceMember.findOneAndUpdate(
    { workspaceId: invitation.workspaceId, userId: req.user!.id },
    { $setOnInsert: { role: invitation.role, invitedBy: invitation.invitedBy, joinedAt: now } },
    { upsert: true, new: true }
  );
  return res.json({
    success: true,
    data: { workspaceId: invitation.workspaceId, role: invitation.role }
  });
});

export const updateMemberRole = asyncHandler(async (req, res) => {
  const membership = await WorkspaceMember.findOne({
    _id: req.params.memberId,
    workspaceId: req.workspace!.id
  });
  if (!membership) {
    return res.status(404).json({ success: false, message: 'Workspace member not found' });
  }
  if (membership.role === 'owner') {
    return res.status(409).json({
      success: false,
      message: 'Transfer workspace ownership before changing the owner role'
    });
  }
  if (
    (membership.role === 'admin' || req.body.role === 'admin') &&
    req.workspace!.role !== 'owner'
  ) {
    return res
      .status(403)
      .json({ success: false, message: 'Only workspace owners can manage admin roles' });
  }
  membership.role = req.body.role;
  await membership.save();
  return res.json({ success: true, data: { id: membership._id, role: membership.role } });
});

export const removeWorkspaceMember = asyncHandler(async (req, res) => {
  const membership = await WorkspaceMember.findOne({
    _id: req.params.memberId,
    workspaceId: req.workspace!.id
  });
  if (!membership) {
    return res.status(404).json({ success: false, message: 'Workspace member not found' });
  }
  if (membership.role === 'owner' || String(membership.userId) === req.user!.id) {
    return res.status(409).json({
      success: false,
      message:
        'The workspace owner cannot be removed; members may leave through a separate account workflow'
    });
  }
  if (membership.role === 'admin' && req.workspace!.role !== 'owner') {
    return res
      .status(403)
      .json({ success: false, message: 'Only workspace owners can remove admins' });
  }
  await membership.deleteOne();
  return res.json({ success: true, message: 'Workspace member removed' });
});
