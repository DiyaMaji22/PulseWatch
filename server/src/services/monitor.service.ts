import mongoose, { type PipelineStage } from 'mongoose';
import CheckLog from '../models/CheckLog.js';
import Incident from '../models/Incident.js';
import Monitor from '../models/Monitor.js';
import StatusPage from '../models/StatusPage.js';
import type { TimeRange, UptimeDayBucket } from '../types/domain.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_MS: Record<TimeRange, number> = {
  '24h': DAY_MS,
  '7d': 7 * DAY_MS,
  '30d': 30 * DAY_MS
};
// Planned downtime is left out of every aggregate.
const COUNTED = { inMaintenance: { $ne: true } };

function normalizeRange(range: string | undefined, fallback: TimeRange): TimeRange {
  return range === '24h' || range === '7d' || range === '30d' ? range : fallback;
}

export interface MonitorStatsSummary {
  totalChecks: number;
  uptimePercentage: number;
  avgResponseTimeMs: number;
}

export interface MonitorStatsResult {
  range: TimeRange;
  region: string;
  since: Date;
  totalChecks: number;
  uptimePercentage: number;
  avgResponseTimeMs: number;
  p95ResponseTimeMs: number;
  minResponseTimeMs: number;
  maxResponseTimeMs: number;
  logs: unknown[];
}

export async function getOwnedMonitor(monitorId: string, workspaceId: string) {
  return Monitor.findOne({ _id: monitorId, workspaceId }).select(
    '+requestHeadersEncrypted +requestBodyEncrypted'
  );
}

export async function deleteMonitorAndHistory(monitorId: unknown) {
  await Promise.all([
    CheckLog.deleteMany({ monitorId }),
    Incident.deleteMany({ monitorId }),
    StatusPage.updateMany({ monitorIds: monitorId }, { $pull: { monitorIds: monitorId } })
  ]);
  return Monitor.findByIdAndDelete(monitorId);
}

/**
 * Fetch rolling uptime and average latency summaries for all monitors in a
 * workspace in a single aggregation so dashboards avoid N+1 requests.
 */
export async function getWorkspaceMonitorStats(
  workspaceId: string,
  range: string = '24h'
): Promise<Record<string, MonitorStatsSummary>> {
  const selectedRange = normalizeRange(range, '24h');
  const monitors = await Monitor.find({ workspaceId }).select('_id').lean();
  if (!monitors.length) return {};

  const monitorIds = monitors.map((monitor) => new mongoose.Types.ObjectId(String(monitor._id)));
  const since = new Date(Date.now() - RANGE_MS[selectedRange]);
  const rows = await CheckLog.aggregate<{
    _id: mongoose.Types.ObjectId;
    totalChecks: number;
    upChecks: number;
    avgResponseTimeMs: number;
  }>([
    {
      $match: {
        ...COUNTED,
        monitorId: { $in: monitorIds },
        checkedAt: { $gte: since }
      }
    },
    {
      $group: {
        _id: '$monitorId',
        totalChecks: { $sum: 1 },
        upChecks: { $sum: { $cond: ['$isUp', 1, 0] } },
        avgResponseTimeMs: { $avg: '$responseTimeMs' }
      }
    }
  ]);

  const byId: Record<string, MonitorStatsSummary> = {};
  for (const monitor of monitors) {
    byId[String(monitor._id)] = {
      totalChecks: 0,
      uptimePercentage: 0,
      avgResponseTimeMs: 0
    };
  }
  for (const row of rows) {
    byId[String(row._id)] = {
      totalChecks: row.totalChecks,
      uptimePercentage: row.totalChecks
        ? Math.round((row.upChecks / row.totalChecks) * 10000) / 100
        : 0,
      avgResponseTimeMs: row.totalChecks ? Math.round(row.avgResponseTimeMs * 100) / 100 : 0
    };
  }
  return byId;
}

export async function getMonitorStats(
  monitorId: unknown,
  range: string = '24h',
  region: string | null = null
): Promise<MonitorStatsResult> {
  const selectedRange = normalizeRange(range, '24h');
  const since = new Date(Date.now() - RANGE_MS[selectedRange]);
  const [aggregate, logs] = await Promise.all([
    CheckLog.aggregate<{
      totalChecks: number;
      upChecks: number;
      avgResponseTimeMs: number;
      minResponseTimeMs: number;
      maxResponseTimeMs: number;
      p95: number[];
    }>([
      {
        $match: {
          ...COUNTED,
          monitorId: new mongoose.Types.ObjectId(String(monitorId)),
          ...(region ? { region } : {}),
          checkedAt: { $gte: since }
        }
      },
      {
        $group: {
          _id: null,
          totalChecks: { $sum: 1 },
          upChecks: { $sum: { $cond: ['$isUp', 1, 0] } },
          avgResponseTimeMs: { $avg: '$responseTimeMs' },
          minResponseTimeMs: { $min: '$responseTimeMs' },
          maxResponseTimeMs: { $max: '$responseTimeMs' },
          p95: { $percentile: { input: '$responseTimeMs', p: [0.95], method: 'approximate' } }
        }
      } as PipelineStage,
      {
        $project: {
          _id: 0,
          totalChecks: 1,
          upChecks: 1,
          avgResponseTimeMs: 1,
          minResponseTimeMs: 1,
          maxResponseTimeMs: 1,
          p95: 1
        }
      }
    ]),
    CheckLog.find({
      monitorId,
      ...(region ? { region } : {}),
      checkedAt: { $gte: since }
    })
      .sort({ checkedAt: -1 })
      .limit(250)
      .lean()
  ]);
  const totals = aggregate[0];
  const p95ResponseTimeMs = Array.isArray(totals?.p95) ? totals.p95[0] || 0 : 0;
  return {
    range: selectedRange,
    region: region || 'all',
    since,
    totalChecks: totals?.totalChecks || 0,
    uptimePercentage: totals?.totalChecks
      ? Math.round((totals.upChecks / totals.totalChecks) * 10000) / 100
      : 0,
    avgResponseTimeMs: totals?.totalChecks ? Math.round(totals.avgResponseTimeMs * 100) / 100 : 0,
    p95ResponseTimeMs: Math.round(p95ResponseTimeMs * 100) / 100,
    minResponseTimeMs: totals?.minResponseTimeMs ?? 0,
    maxResponseTimeMs: totals?.maxResponseTimeMs ?? 0,
    logs
  };
}

export async function getMonitorUptimeSummary(
  monitorId: unknown,
  range: string = '30d'
): Promise<{ range: TimeRange; totalChecks: number; uptimePercentage: number }> {
  const selectedRange = normalizeRange(range, '30d');
  const since = new Date(Date.now() - RANGE_MS[selectedRange]);
  const [summary] = await CheckLog.aggregate<{ totalChecks: number; upChecks: number }>([
    {
      $match: {
        ...COUNTED,
        monitorId: new mongoose.Types.ObjectId(String(monitorId)),
        checkedAt: { $gte: since }
      }
    },
    {
      $group: {
        _id: null,
        totalChecks: { $sum: 1 },
        upChecks: { $sum: { $cond: ['$isUp', 1, 0] } }
      }
    }
  ]);
  return {
    range: selectedRange,
    totalChecks: summary?.totalChecks || 0,
    uptimePercentage: summary?.totalChecks
      ? Math.round((summary.upChecks / summary.totalChecks) * 10000) / 100
      : 0
  };
}

export async function getMonitorUptimeSummaries(
  monitorIds: unknown[],
  range: string = '30d'
): Promise<Map<string, number>> {
  const selectedRange = normalizeRange(range, '30d');
  if (!monitorIds?.length) return new Map();
  const since = new Date(Date.now() - RANGE_MS[selectedRange]);
  const rows = await CheckLog.aggregate<{
    _id: mongoose.Types.ObjectId;
    totalChecks: number;
    upChecks: number;
  }>([
    {
      $match: {
        ...COUNTED,
        monitorId: { $in: monitorIds.map((id) => new mongoose.Types.ObjectId(String(id))) },
        checkedAt: { $gte: since }
      }
    },
    {
      $group: {
        _id: '$monitorId',
        totalChecks: { $sum: 1 },
        upChecks: { $sum: { $cond: ['$isUp', 1, 0] } }
      }
    }
  ]);
  return new Map(
    rows.map((row) => [
      String(row._id),
      row.totalChecks ? Math.round((row.upChecks / row.totalChecks) * 10000) / 100 : 0
    ])
  );
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function bucketStatus(
  uptimePercentage: number | null,
  totalChecks: number
): UptimeDayBucket['status'] {
  if (totalChecks === 0 || uptimePercentage === null) return 'NO_DATA';
  if (uptimePercentage >= 99.5) return 'UP';
  if (uptimePercentage >= 90) return 'DEGRADED';
  return 'DOWN';
}

function utcDayWindow(days: number): { since: Date; dates: string[] } {
  const clampedDays = Math.max(1, Math.min(90, Math.floor(Number(days) || 30)));
  const now = new Date();
  const todayUtcStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const since = new Date(todayUtcStart - (clampedDays - 1) * DAY_MS);
  const dates: string[] = [];
  for (let i = clampedDays - 1; i >= 0; i -= 1) {
    dates.push(formatUtcDate(new Date(todayUtcStart - i * DAY_MS)));
  }
  return { since, dates };
}

function buildUtcDayBuckets(
  dates: string[],
  countsByDate: Map<string, { totalChecks: number; upChecks: number }>
): UptimeDayBucket[] {
  return dates.map((date) => {
    const row = countsByDate.get(date);
    const totalChecks = row?.totalChecks || 0;
    const upChecks = row?.upChecks || 0;
    const uptimePercentage = totalChecks
      ? Math.round((upChecks / totalChecks) * 10000) / 100
      : null;
    return {
      date,
      totalChecks,
      upChecks,
      uptimePercentage,
      status: bucketStatus(uptimePercentage, totalChecks)
    };
  });
}

export async function getMonitorUptimeHistory(
  monitorId: unknown,
  days: number = 30,
  region: string | null = null
): Promise<UptimeDayBucket[]> {
  const { since, dates } = utcDayWindow(days);
  const rows = await CheckLog.aggregate<{
    _id: string;
    totalChecks: number;
    upChecks: number;
  }>([
    {
      $match: {
        ...COUNTED,
        monitorId: new mongoose.Types.ObjectId(String(monitorId)),
        ...(region ? { region } : {}),
        checkedAt: { $gte: since }
      }
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$checkedAt', timezone: 'UTC' } },
        totalChecks: { $sum: 1 },
        upChecks: { $sum: { $cond: ['$isUp', 1, 0] } }
      }
    }
  ]);
  const countsByDate = new Map(
    rows.map((row) => [row._id, { totalChecks: row.totalChecks, upChecks: row.upChecks }])
  );
  return buildUtcDayBuckets(dates, countsByDate);
}

export async function getMonitorsUptimeHistories(
  monitorIds: unknown[],
  days: number = 30
): Promise<Map<string, UptimeDayBucket[]>> {
  const result = new Map<string, UptimeDayBucket[]>();
  if (!monitorIds?.length) return result;
  const { since, dates } = utcDayWindow(days);
  const objectIds = monitorIds.map((id) => new mongoose.Types.ObjectId(String(id)));
  const rows = await CheckLog.aggregate<{
    _id: { monitorId: mongoose.Types.ObjectId; date: string };
    totalChecks: number;
    upChecks: number;
  }>([
    {
      $match: {
        ...COUNTED,
        monitorId: { $in: objectIds },
        checkedAt: { $gte: since }
      }
    },
    {
      $group: {
        _id: {
          monitorId: '$monitorId',
          date: { $dateToString: { format: '%Y-%m-%d', date: '$checkedAt', timezone: 'UTC' } }
        },
        totalChecks: { $sum: 1 },
        upChecks: { $sum: { $cond: ['$isUp', 1, 0] } }
      }
    }
  ]);
  const byMonitor = new Map<string, Map<string, { totalChecks: number; upChecks: number }>>();
  for (const row of rows) {
    const monitorKey = String(row._id.monitorId);
    let countsByDate = byMonitor.get(monitorKey);
    if (!countsByDate) {
      countsByDate = new Map();
      byMonitor.set(monitorKey, countsByDate);
    }
    countsByDate.set(row._id.date, { totalChecks: row.totalChecks, upChecks: row.upChecks });
  }
  for (const id of monitorIds) {
    const key = String(id);
    result.set(key, buildUtcDayBuckets(dates, byMonitor.get(key) || new Map()));
  }
  return result;
}
