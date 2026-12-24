import { Router } from 'express';
import { requireAuth, requireWorkspaceRole } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  acceptWorkspaceInvitation,
  createWorkspaceWebhook,
  deleteWorkspaceWebhook,
  getWorkspace,
  listMyWorkspaces,
  inviteWorkspaceMember,
  removeWorkspaceMember,
  updateMemberRole,
  updateWorkspace,
  workspaceSloReport
} from '../controllers/workspace.controller.js';
import {
  acceptInvitationSchema,
  inviteSchema,
  memberRoleSchema,
  updateWorkspaceSchema,
  webhookSchema
} from '../validators/workspace.schema.js';

const router = Router();
router.use(requireAuth);
router.get('/', getWorkspace);
router.get('/memberships', listMyWorkspaces);
router.patch(
  '/',
  requireWorkspaceRole('owner', 'admin'),
  validate(updateWorkspaceSchema),
  updateWorkspace
);
router.post(
  '/invitations',
  requireWorkspaceRole('owner', 'admin'),
  validate(inviteSchema),
  inviteWorkspaceMember
);
router.post('/invitations/accept', validate(acceptInvitationSchema), acceptWorkspaceInvitation);
router.patch(
  '/members/:memberId',
  requireWorkspaceRole('owner', 'admin'),
  validate(memberRoleSchema),
  updateMemberRole
);
router.delete('/members/:memberId', requireWorkspaceRole('owner', 'admin'), removeWorkspaceMember);
router.get('/slo', workspaceSloReport);
router.post(
  '/webhooks',
  requireWorkspaceRole('owner', 'admin'),
  validate(webhookSchema),
  createWorkspaceWebhook
);
router.delete(
  '/webhooks/:webhookId',
  requireWorkspaceRole('owner', 'admin'),
  deleteWorkspaceWebhook
);
export default router;
