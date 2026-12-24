// Dashboard list of monitors with per-row actions.
import {
  ArrowUpRight,
  ExternalLink,
  LoaderCircle,
  Pause,
  Pencil,
  Play,
  Server,
  Trash2,
  Wrench,
  Zap
} from 'lucide-react';
import { Link } from 'react-router-dom';
import StatusBadge from './StatusBadge';
import type { Monitor, MonitorStatsSummary } from '../types';

interface Props {
  monitors: Monitor[];
  statsById: Record<string, MonitorStatsSummary | undefined>;
  pinging: string | null;
  onPing: (monitor: Monitor) => void;
  onTogglePause: (monitor: Monitor) => void;
  onEdit: (monitor: Monitor) => void;
  onRemove: (monitor: Monitor) => void;
  onMaintenance: (monitor: Monitor) => void;
}

function isMaintenanceActive(maintenanceUntil?: string | null): boolean {
  if (!maintenanceUntil) return false;
  const until = new Date(maintenanceUntil).getTime();
  return Number.isFinite(until) && until > Date.now();
}

export default function MonitorTable({
  monitors,
  statsById,
  pinging,
  onPing,
  onTogglePause,
  onEdit,
  onRemove,
  onMaintenance
}: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-left">
        <thead className="bg-ink-950/60 text-[11px] uppercase tracking-[.13em] text-slate-500">
          <tr>
            <th className="px-6 py-3 font-semibold">Service</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 font-semibold">Interval</th>
            <th className="px-4 py-3 font-semibold">Last checked</th>
            <th className="px-4 py-3 font-semibold">Latency avg.</th>
            <th className="px-6 py-3 text-right font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/80">
          {monitors.length === 0 && (
            <tr>
              <td colSpan={6} className="px-6 py-8 text-center text-sm text-slate-500">
                No monitors match your filters.
              </td>
            </tr>
          )}
          {monitors.map((monitor) => {
            const stats = statsById[monitor._id];
            const latencyLabel =
              stats && stats.totalChecks > 0 && Number.isFinite(stats.avgResponseTimeMs)
                ? `${Math.round(stats.avgResponseTimeMs)} ms`
                : '—';
            const inMaintenance = isMaintenanceActive(monitor.maintenanceUntil);

            return (
              <tr key={monitor._id} className="transition hover:bg-slate-800/20">
                <td className="px-6 py-4">
                  <Link to={`/monitors/${monitor._id}`} className="group flex items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-700/70 bg-slate-800/70 text-sky-300">
                      <Server size={16} />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium text-slate-200 group-hover:text-sky-300">
                        {monitor.name}
                      </span>
                      <span className="mt-0.5 flex max-w-[280px] items-center gap-1 truncate text-xs text-slate-500">
                        {monitor.url}
                        <ExternalLink size={11} className="shrink-0" />
                      </span>
                    </span>
                    <ArrowUpRight size={14} className="text-slate-700 group-hover:text-sky-400" />
                  </Link>
                </td>
                <td className="px-4 py-4">
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge status={monitor.status} />
                    {monitor.isPaused && <span className="text-[10px] text-amber-400">PAUSED</span>}
                    {inMaintenance && <span className="text-[10px] text-sky-300">MAINTENANCE</span>}
                  </div>
                </td>
                <td className="px-4 py-4 text-sm text-slate-400">{monitor.intervalMinutes} min</td>
                <td className="px-4 py-4 text-sm text-slate-500">
                  {monitor.lastCheckedAt
                    ? new Date(monitor.lastCheckedAt).toLocaleString()
                    : 'Not checked yet'}
                </td>
                <td className="px-4 py-4 text-sm tabular-nums text-slate-400">{latencyLabel}</td>
                <td className="px-6 py-4">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      className="btn-ghost"
                      onClick={() => onPing(monitor)}
                      disabled={pinging === monitor._id}
                      title="Ping now"
                    >
                      {pinging === monitor._id ? (
                        <LoaderCircle size={16} className="animate-spin" />
                      ) : (
                        <Zap size={16} className="text-sky-400" />
                      )}
                      <span className="hidden xl:inline">Ping</span>
                    </button>
                    <button
                      className="btn-ghost"
                      onClick={() => onTogglePause(monitor)}
                      title={monitor.isPaused ? 'Resume' : 'Pause'}
                    >
                      {monitor.isPaused ? <Play size={16} /> : <Pause size={16} />}
                    </button>
                    <button className="btn-ghost" onClick={() => onEdit(monitor)} title="Edit">
                      <Pencil size={15} />
                    </button>
                    <button
                      className="btn-ghost"
                      onClick={() => onMaintenance(monitor)}
                      title="Maintenance window"
                    >
                      <Wrench size={15} />
                    </button>
                    <button
                      className="btn-ghost hover:text-rose-300"
                      onClick={() => onRemove(monitor)}
                      title="Delete"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
