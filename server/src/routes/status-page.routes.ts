import { Router } from 'express';
import {
  createStatusPage,
  deleteStatusPage,
  listStatusPages,
  updateStatusPage
} from '../controllers/status-page.controller.js';
import { rejectApiKey, requireAuth, requireWorkspaceRole } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createStatusPageSchema,
  updateStatusPageSchema
} from '../validators/status-page.schema.js';

const router = Router();
router.use(requireAuth, rejectApiKey);
router.get('/', listStatusPages);
router.post(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validate(createStatusPageSchema),
  createStatusPage
);
router.patch(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validate(updateStatusPageSchema),
  updateStatusPage
);
router.delete('/:id', requireWorkspaceRole('owner', 'admin'), deleteStatusPage);
export default router;
