// Service level reporting.
import CheckLog from '../../models/CheckLog.js';
import Monitor from '../../models/Monitor.js';
import type { SloRange } from '../../types/domain.js';
import { asyncHandler } from '../../utils/async-handler.js';

interface AggregateRow {
  _id: { monitorId: unknown; region?: string };
  checks: number;
  failed: number;
}

interface RegionalCount {
  region: string;
  checks: number;
  failed: number;
}

export const workspaceSloReport = asyncHandler(async (req, res) => {
  const rawRange = req.query.range;
  const range: SloRange = rawRange === '7d' || rawRange === '30d' ? rawRange : '30d';
  const since = new Date(Date.now() - (range === '7d' ? 7 : 30) * 86400000);
  const monitors = await Monitor.find({ workspaceId: req.workspace!.id })
    .select('_id name targetRegions')
    .lean();
  const ids = monitors.map((monitor) => monitor._id);
  const rows = ids.length
    ? await CheckLog.aggregate<AggregateRow>([
        {
          $match: {
            inMaintenance: { $ne: true },
            monitorId: { $in: ids },
            checkedAt: { $gte: since }
          }
        },
        {
          $group: {
            _id: { monitorId: '$monitorId', region: '$region' },
            checks: { $sum: 1 },
            failed: { $sum: { $cond: ['$isUp', 0, 1] } }
          }
        }
      ])
    : [];
  const rowsById = new Map<string, RegionalCount[]>();
  for (const row of rows) {
    const key = String(row._id.monitorId);
    const list = rowsById.get(key) || [];
    list.push({ region: row._id.region || 'global', checks: row.checks, failed: row.failed });
    rowsById.set(key, list);
  }
  const target = req.workspace!.settings?.sloTargetPercentage ?? 99.9;
  const perMonitor = monitors.map((monitor) => {
    const regionalRows = rowsById.get(String(monitor._id)) || [];
    const row = regionalRows.reduce(
      (total, item) => ({ checks: total.checks + item.checks, failed: total.failed + item.failed }),
      { checks: 0, failed: 0 }
    );
    const allowedFailures = row.checks * (1 - target / 100);
    return {
      monitorId: monitor._id,
      name: monitor.name,
      checks: row.checks,
      failedChecks: row.failed,
      uptimePercentage: row.checks
        ? Math.round(((row.checks - row.failed) / row.checks) * 10000) / 100
        : 0,
      targetPercentage: target,
      allowedFailedChecks: Math.round(allowedFailures * 100) / 100,
      remainingErrorBudget: Math.round((allowedFailures - row.failed) * 100) / 100,
      errorBudgetConsumedPercentage:
        allowedFailures > 0
          ? Math.round((row.failed / allowedFailures) * 10000) / 100
          : row.failed
            ? 100
            : 0,
      regions: regionalRows.map((regional) => {
        const regionalBudget = regional.checks * (1 - target / 100);
        return {
          region: regional.region,
          checks: regional.checks,
          failedChecks: regional.failed,
          uptimePercentage: regional.checks
            ? Math.round(((regional.checks - regional.failed) / regional.checks) * 10000) / 100
            : 0,
          remainingErrorBudget: Math.round((regionalBudget - regional.failed) * 100) / 100
        };
      })
    };
  });
  const totalChecks = perMonitor.reduce((sum, row) => sum + row.checks, 0);
  const totalFailed = perMonitor.reduce((sum, row) => sum + row.failedChecks, 0);
  const allowedFailures = totalChecks * (1 - target / 100);
  res.json({
    success: true,
    data: {
      range,
      targetPercentage: target,
      totalChecks,
      failedChecks: totalFailed,
      uptimePercentage: totalChecks
        ? Math.round(((totalChecks - totalFailed) / totalChecks) * 10000) / 100
        : 0,
      allowedFailedChecks: Math.round(allowedFailures * 100) / 100,
      remainingErrorBudget: Math.round((allowedFailures - totalFailed) * 100) / 100,
      errorBudgetConsumedPercentage:
        allowedFailures > 0
          ? Math.round((totalFailed / allowedFailures) * 10000) / 100
          : totalFailed
            ? 100
            : 0,
      monitors: perMonitor
    }
  });
});
