import { Router } from 'express';
import { getPublicStatusPage, getStatusBadge } from '../controllers/status-page.controller.js';
const router = Router();
router.get('/:slug/badge.svg', getStatusBadge);
router.get('/:slug', getPublicStatusPage);
export default router;
