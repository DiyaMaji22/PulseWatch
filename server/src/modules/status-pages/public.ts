// Unauthenticated public status view.
import Incident from '../../models/Incident.js';
import Monitor from '../../models/Monitor.js';
import StatusPage from '../../models/StatusPage.js';
import {
  getMonitorUptimeSummaries,
  getMonitorsUptimeHistories
} from '../../services/monitor.service.js';
import { asyncHandler } from '../../utils/async-handler.js';

interface PublicIncidentLean {
  monitorId: unknown;
  region?: string;
  startedAt: Date;
  cause: string;
}

interface RegionalStatusLean {
  region: string;
  status: string;
  lastCheckedAt?: Date | null;
  responseTimeMs?: number | null;
}

interface PublicMonitorLean {
  _id: unknown;
  name: string;
  status: string;
  lastCheckedAt?: Date | null;
  ssl?: { status?: string; daysRemaining?: number | null };
  regionalStatuses?: RegionalStatusLean[];
}

export const getStatusBadge = asyncHandler(async (req, res) => {
  const page = await StatusPage.findOne({ slug: req.params.slug, isPublic: true }).lean();
  if (!page) return res.status(404).end();
  const monitorFilter: Record<string, unknown> = { _id: { $in: page.monitorIds } };
  if (page.workspaceId) monitorFilter.workspaceId = page.workspaceId;
  const monitors = await Monitor.find(monitorFilter).select('status').lean();
  const [label, color] = monitors.some((m) => m.status === 'DOWN')
    ? ['degraded', '#e11d48']
    : monitors.length && monitors.every((m) => m.status === 'UP')
      ? ['operational', '#059669']
      : ['unknown', '#64748b'];
  // Helmet blocks cross-origin embedding by default; a badge must allow it.
  res.set({
    'Cache-Control': 'public, max-age=30',
    'Cross-Origin-Resource-Policy': 'cross-origin'
  });
  return res
    .type('image/svg+xml')
    .send(
      `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="20" role="img" aria-label="status: ${label}"><rect width="50" height="20" fill="#334155"/><rect x="50" width="100" height="20" fill="${color}"/><g fill="#fff" font-family="Verdana,sans-serif" font-size="11" text-anchor="middle"><text x="25" y="14">status</text><text x="100" y="14">${label}</text></g></svg>`
    );
});

export const getPublicStatusPage = asyncHandler(async (req, res) => {
  const page = await StatusPage.findOne({ slug: req.params.slug, isPublic: true }).lean();
  if (!page) {
    return res.status(404).json({ success: false, message: 'Public status page not found' });
  }

  const monitorIds = (page.monitorIds || []) as unknown[];
  const monitorFilter: Record<string, unknown> = { _id: { $in: monitorIds } };
  if (page.workspaceId) monitorFilter.workspaceId = page.workspaceId;

  const monitors = await Monitor.find(monitorFilter)
    .select('name status lastCheckedAt ssl targetRegions regionalStatuses')
    .lean<PublicMonitorLean[]>();
  const scopedMonitorIds = monitors.map((monitor) => monitor._id);
  const [uptimeByMonitor, uptimeHistories, openIncidents] = scopedMonitorIds.length
    ? await Promise.all([
        getMonitorUptimeSummaries(scopedMonitorIds, '30d'),
        getMonitorsUptimeHistories(scopedMonitorIds, 30),
        Incident.find({ monitorId: { $in: scopedMonitorIds }, status: 'OPEN' })
          .sort({ startedAt: -1 })
          .select('monitorId region startedAt cause')
          .lean<PublicIncidentLean[]>()
      ])
    : [new Map(), new Map(), [] as PublicIncidentLean[]];
  const monitorsById = new Map(monitors.map((monitor) => [String(monitor._id), monitor]));
  const incidentsByMonitor = new Map<string, PublicIncidentLean[]>();
  for (const incident of openIncidents) {
    const key = String(incident.monitorId);
    const list = incidentsByMonitor.get(key) || [];
    list.push(incident);
    incidentsByMonitor.set(key, list);
  }
  const services = monitorIds.flatMap((id) => {
    const monitor = monitorsById.get(String(id));
    if (!monitor) return [];
    const monitorIncidents = incidentsByMonitor.get(String(monitor._id)) || [];
    return [
      {
        id: monitor._id,
        name: monitor.name,
        status: monitor.status,
        regions: (monitor.regionalStatuses || []).map(
          ({ region, status, lastCheckedAt, responseTimeMs }) => ({
            region,
            status,
            lastCheckedAt,
            responseTimeMs
          })
        ),
        lastCheckedAt: monitor.lastCheckedAt,
        uptimePercentage: uptimeByMonitor.get(String(monitor._id)) || 0,
        uptimeHistory: uptimeHistories.get(String(monitor._id)) || [],
        currentIncidents: monitorIncidents.map((incident) => ({
          region: incident.region || 'global',
          startedAt: incident.startedAt,
          cause: incident.cause
        })),
        currentIncident: monitorIncidents[0]
          ? {
              region: monitorIncidents[0].region || 'global',
              startedAt: monitorIncidents[0].startedAt,
              cause: monitorIncidents[0].cause
            }
          : null,
        sslStatus: monitor.ssl?.status || 'UNKNOWN',
        sslDaysRemaining: monitor.ssl?.daysRemaining ?? null
      }
    ];
  });

  const downCount = services.filter((service) => service.status === 'DOWN').length;
  const allOperational =
    services.length > 0 && services.every((service) => service.status === 'UP');
  res.set('Cache-Control', 'public, max-age=15, stale-while-revalidate=15');
  return res.json({
    success: true,
    data: {
      title: page.title,
      description: page.description,
      slug: page.slug,
      overallStatus: downCount ? 'DEGRADED' : allOperational ? 'OPERATIONAL' : 'UNKNOWN',
      updatedAt: new Date(),
      services
    }
  });
});
