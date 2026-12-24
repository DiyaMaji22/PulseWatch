import { Router } from 'express';
import {
  acknowledgeIncident,
  createMonitor,
  getMonitor,
  listMonitors,
  listWorkspaceIncidents,
  monitorIncidents,
  monitorStats,
  pingNow,
  removeMonitor,
  setMaintenance,
  updateMonitor,
  workspaceMonitorStats
} from '../controllers/monitor.controller.js';
import { requireAuth, requireWorkspaceRole } from '../middlewares/auth.middleware.js';
import { distributedRateLimit } from '../middlewares/distributed-rate-limit.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createMonitorSchema,
  maintenanceSchema,
  updateMonitorSchema
} from '../validators/monitor.schema.js';

const router = Router();
router.use(requireAuth);
const onDemandPingLimiter = distributedRateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  keyPrefix: 'manual-ping-user',
  keyGenerator: (req) => `user:${req.user?.id || req.ip || 'unknown'}`,
  message: 'On-demand ping limit reached. Try again in a minute.'
});
router.get('/', listMonitors);
router.get('/stats', workspaceMonitorStats);
router.get('/incidents', listWorkspaceIncidents);
router.get('/:id', getMonitor);
router.put(
  '/:id/maintenance',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validate(maintenanceSchema),
  setMaintenance
);
router.post(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validate(createMonitorSchema),
  createMonitor
);
router.patch(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member'),
  validate(updateMonitorSchema),
  updateMonitor
);
router.delete('/:id', requireWorkspaceRole('owner', 'admin'), removeMonitor);
router.post(
  '/:id/ping',
  requireWorkspaceRole('owner', 'admin', 'member'),
  onDemandPingLimiter,
  pingNow
);
router.get('/:id/stats', monitorStats);
router.get('/:id/incidents', monitorIncidents);
router.post(
  '/:id/incidents/:incidentId/acknowledge',
  requireWorkspaceRole('owner', 'admin', 'member'),
  acknowledgeIncident
);
export default router;
