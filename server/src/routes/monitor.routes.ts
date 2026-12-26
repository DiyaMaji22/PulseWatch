import { Router } from 'express';
import {
  acknowledgeIncident,
  addIncidentNote,
  bulkMonitors,
  createMonitor,
  getMonitor,
  listMonitors,
  listWorkspaceIncidents,
  monitorIncidents,
  monitorStats,
  monitorUptimeHistory,
  pingNow,
  removeMonitor,
  reopenIncident,
  resolveIncident,
  setMaintenance,
  updateMonitor,
  workspaceMonitorStats
} from '../controllers/monitor.controller.js';
import {
  requireApiKeyScope,
  requireAuth,
  requireWorkspaceRole
} from '../middlewares/auth.middleware.js';
import { distributedRateLimit } from '../middlewares/distributed-rate-limit.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { incidentNoteSchema } from '../validators/incident.schema.js';
import {
  bulkMonitorSchema,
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
router.get('/', requireApiKeyScope('monitors:read'), listMonitors);
router.get('/stats', requireApiKeyScope('monitors:read'), workspaceMonitorStats);
router.get('/incidents', requireApiKeyScope('monitors:read'), listWorkspaceIncidents);
router.post(
  '/bulk',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('monitors:write'),
  validate(bulkMonitorSchema),
  bulkMonitors
);
router.get('/:id', requireApiKeyScope('monitors:read'), getMonitor);
router.put(
  '/:id/maintenance',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('monitors:write'),
  validate(maintenanceSchema),
  setMaintenance
);
router.post(
  '/',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('monitors:write'),
  validate(createMonitorSchema),
  createMonitor
);
router.patch(
  '/:id',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('monitors:write'),
  validate(updateMonitorSchema),
  updateMonitor
);
router.delete(
  '/:id',
  requireWorkspaceRole('owner', 'admin'),
  requireApiKeyScope('monitors:write'),
  removeMonitor
);
router.post(
  '/:id/ping',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('monitors:write'),
  onDemandPingLimiter,
  pingNow
);
router.get('/:id/stats', requireApiKeyScope('monitors:read'), monitorStats);
router.get('/:id/uptime-history', requireApiKeyScope('monitors:read'), monitorUptimeHistory);
router.get('/:id/incidents', requireApiKeyScope('monitors:read'), monitorIncidents);
router.post(
  '/:id/incidents/:incidentId/acknowledge',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('incidents:write'),
  acknowledgeIncident
);
router.post(
  '/:id/incidents/:incidentId/notes',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('incidents:write'),
  validate(incidentNoteSchema),
  addIncidentNote
);
router.post(
  '/:id/incidents/:incidentId/resolve',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('incidents:write'),
  resolveIncident
);
router.post(
  '/:id/incidents/:incidentId/reopen',
  requireWorkspaceRole('owner', 'admin', 'member'),
  requireApiKeyScope('incidents:write'),
  reopenIncident
);
export default router;
