import { Router } from 'express';
import { requireApiKeyScope, requireAuth } from '../middlewares/auth.middleware.js';
import { subscribeWorkspaceEvents } from '../services/events.service.js';

const router = Router();
router.use(requireAuth, requireApiKeyScope('monitors:read'));
router.get('/', (req, res) => {
  if (!subscribeWorkspaceEvents(req.workspace!.id, req, res)) {
    res.status(429).json({ success: false, message: 'Too many active event streams' });
  }
});

export default router;
