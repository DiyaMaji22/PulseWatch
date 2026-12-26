// On-demand pings and statistics.
import {
  getMonitorStats,
  getMonitorUptimeHistory,
  getOwnedMonitor,
  getWorkspaceMonitorStats
} from '../../services/monitor.service.js';
import { pingMonitor } from '../../services/pinger.service.js';
import { asyncHandler } from '../../utils/async-handler.js';

function singleQueryString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export const workspaceMonitorStats = asyncHandler(async (req, res) => {
  const range = singleQueryString(req.query.range) || '24h';
  const stats = await getWorkspaceMonitorStats(req.workspace!.id, range);
  return res.json({ success: true, data: stats });
});

export const pingNow = asyncHandler(async (req, res) => {
  const monitor = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  const targetRegions = (
    monitor.targetRegions?.length ? monitor.targetRegions : ['global']
  ) as string[];
  const requestedRegion =
    req.query.region === undefined ? null : singleQueryString(req.query.region);
  if (req.query.region !== undefined && !requestedRegion) {
    return res.status(400).json({ success: false, message: 'Invalid region parameter' });
  }
  const region = requestedRegion || targetRegions[0] || 'global';
  if (!targetRegions.includes(region)) {
    return res
      .status(400)
      .json({ success: false, message: 'Region is not configured for this monitor' });
  }
  const result = await pingMonitor(monitor, { region });
  return res.json({ success: true, data: result });
});

export const monitorStats = asyncHandler(async (req, res) => {
  const monitor = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  if (req.query.region !== undefined && typeof req.query.region !== 'string') {
    return res.status(400).json({ success: false, message: 'Invalid region parameter' });
  }
  const region = singleQueryString(req.query.region);
  const targetRegions = (
    monitor.targetRegions?.length ? monitor.targetRegions : ['global']
  ) as string[];
  if (region && !targetRegions.includes(region)) {
    return res
      .status(400)
      .json({ success: false, message: 'Region is not configured for this monitor' });
  }
  const range = singleQueryString(req.query.range) || '24h';
  const stats = await getMonitorStats(monitor._id, range, region);
  return res.json({ success: true, data: stats });
});

export const monitorUptimeHistory = asyncHandler(async (req, res) => {
  const monitor = await getOwnedMonitor(req.params.id, req.workspace!.id);
  if (!monitor) return res.status(404).json({ success: false, message: 'Monitor not found' });
  if (req.query.region !== undefined && typeof req.query.region !== 'string') {
    return res.status(400).json({ success: false, message: 'Invalid region parameter' });
  }
  const region = singleQueryString(req.query.region);
  const targetRegions = (
    monitor.targetRegions?.length ? monitor.targetRegions : ['global']
  ) as string[];
  if (region && !targetRegions.includes(region)) {
    return res
      .status(400)
      .json({ success: false, message: 'Region is not configured for this monitor' });
  }
  const rawDays = singleQueryString(req.query.days);
  const parsedDays = rawDays !== null ? Number(rawDays) : 30;
  const days = Number.isFinite(parsedDays) ? Math.max(7, Math.min(90, Math.floor(parsedDays))) : 30;
  const history = await getMonitorUptimeHistory(monitor._id, days, region);
  return res.json({ success: true, data: history });
});
