import { Router } from 'express';
import {
  rejectApiKey,
  requireApiKeyScope,
  requireAuth,
  requireWorkspaceRole
} from '../middlewares/auth.middleware.js';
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
import { createApiKey, listApiKeys, revokeApiKey } from '../modules/workspaces/api-keys.js';
import { listWebhookDeliveries, testWorkspaceWebhook } from '../modules/workspaces/webhooks.js';
import {
  acceptInvitationSchema,
  inviteSchema,
  memberRoleSchema,
  updateWorkspaceSchema,
  webhookSchema
} from '../validators/workspace.schema.js';

const router = Router();
router.use(requireAuth);
router.get('/', rejectApiKey, getWorkspace);
router.get('/memberships', rejectApiKey, listMyWorkspaces);
router.patch(
  '/',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  validate(updateWorkspaceSchema),
  updateWorkspace
);
router.post(
  '/invitations',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  validate(inviteSchema),
  inviteWorkspaceMember
);
router.post(
  '/invitations/accept',
  rejectApiKey,
  validate(acceptInvitationSchema),
  acceptWorkspaceInvitation
);
router.patch(
  '/members/:memberId',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  validate(memberRoleSchema),
  updateMemberRole
);
router.delete(
  '/members/:memberId',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  removeWorkspaceMember
);
router.get('/slo', requireApiKeyScope('monitors:read'), workspaceSloReport);
router.post(
  '/webhooks',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  validate(webhookSchema),
  createWorkspaceWebhook
);
router.delete(
  '/webhooks/:webhookId',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  deleteWorkspaceWebhook
);
router.get(
  '/webhooks/:webhookId/deliveries',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  listWebhookDeliveries
);
router.post(
  '/webhooks/:webhookId/test',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  testWorkspaceWebhook
);
router.get('/api-keys', rejectApiKey, requireWorkspaceRole('owner', 'admin'), listApiKeys);
router.post('/api-keys', rejectApiKey, requireWorkspaceRole('owner', 'admin'), createApiKey);
router.delete(
  '/api-keys/:keyId',
  rejectApiKey,
  requireWorkspaceRole('owner', 'admin'),
  revokeApiKey
);
export default router;
