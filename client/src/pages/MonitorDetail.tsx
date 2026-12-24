import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Award,
  Clock3,
  ExternalLink,
  Globe2,
  LoaderCircle,
  RefreshCw,
  Server,
  ShieldCheck,
  ShieldX,
  Zap,
  type LucideIcon
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import {
  acknowledgeMonitorIncident,
  getMonitor,
  getMonitorIncidents,
  getMonitorStats,
  pingMonitor
} from '../api/monitor.api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LatencyChart from '../components/LatencyChart';
import type { Incident, Monitor, MonitorStats, SslInfo, TimeRange } from '../types';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';

export default function MonitorDetail() {
  const { id } = useParams<{ id: string }>();
  const { workspaceId } = useAuth();
  const [monitor, setMonitor] = useState<Monitor | null>(null);
  const [stats, setStats] = useState<MonitorStats | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [range, setRange] = useState<TimeRange>('24h');
  const [region, setRegion] = useState<string>('all');
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);
  const [pinging, setPinging] = useState(false);
  const [error, setError] = useState('');
  const [statsError, setStatsError] = useState('');
  const detailsAbortRef = useRef<AbortController | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);
  const contextRef = useRef<{ id: string | undefined; workspaceId: string | null }>({
    id,
    workspaceId
  });

  const loadDetails = useCallback(async () => {
    if (!id) return;
    detailsAbortRef.current?.abort();
    const controller = new AbortController();
    detailsAbortRef.current = controller;
    setLoadingDetails(true);
    setError('');
    try {
      const [nextMonitor, nextIncidents] = await Promise.all([
        getMonitor(id, controller.signal),
        getMonitorIncidents(id, controller.signal)
      ]);
      if (controller.signal.aborted) return;
      setMonitor(nextMonitor);
      setIncidents(nextIncidents);
    } catch (err: unknown) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setError(getErrorMessage(err, 'Unable to load monitor details.'));
    } finally {
      if (detailsAbortRef.current === controller) {
        detailsAbortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setLoadingDetails(false);
      }
    }
  }, [id]);

  const loadStats = useCallback(async () => {
    if (!id) return;
    statsAbortRef.current?.abort();
    const controller = new AbortController();
    statsAbortRef.current = controller;
    setLoadingStats(true);
    setStatsError('');
    try {
      const nextStats = await getMonitorStats(
        id,
        range,
        region === 'all' ? null : region,
        controller.signal
      );
      if (controller.signal.aborted) return;
      setStats(nextStats);
    } catch (err: unknown) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setStatsError(getErrorMessage(err, 'Unable to load monitor analytics.'));
    } finally {
      if (statsAbortRef.current === controller) {
        statsAbortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setLoadingStats(false);
      }
    }
  }, [id, range, region]);

  const refreshAll = useCallback(async () => {
    if (!id) return;
    await Promise.all([loadDetails(), loadStats()]);
  }, [id, loadDetails, loadStats]);

  useEffect(() => {
    contextRef.current = { id, workspaceId };
    setMonitor(null);
    setStats(null);
    setIncidents([]);
    setError('');
    setStatsError('');
    if (!id) {
      detailsAbortRef.current?.abort();
      statsAbortRef.current?.abort();
      setLoadingDetails(false);
      setLoadingStats(false);
      setError('Monitor not found.');
      return;
    }
    void loadDetails();
    return () => {
      detailsAbortRef.current?.abort();
    };
  }, [id, workspaceId, loadDetails]);

  useEffect(() => {
    if (!id) return;
    void loadStats();
    return () => {
      statsAbortRef.current?.abort();
    };
  }, [id, workspaceId, loadStats]);

  useEffect(() => {
    return () => {
      contextRef.current = { id: undefined, workspaceId: null };
    };
  }, []);

  const acknowledge = async (incidentId: string) => {
    if (!id) return;
    const targetId = id;
    const targetWorkspaceId = workspaceId;
    setError('');
    try {
      await acknowledgeMonitorIncident(targetId, incidentId);
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      await refreshAll();
    } catch (err: unknown) {
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      setError(getErrorMessage(err, 'Unable to acknowledge incident.'));
    }
  };

  const runPing = async () => {
    if (!id) return;
    const targetId = id;
    const targetWorkspaceId = workspaceId;
    setPinging(true);
    setError('');
    try {
      await pingMonitor(
        targetId,
        region === 'all' ? monitor?.targetRegions?.[0] || 'global' : region
      );
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      await refreshAll();
    } catch (err: unknown) {
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      setError(getErrorMessage(err, 'Ping failed.'));
    } finally {
      if (
        contextRef.current.id === targetId &&
        contextRef.current.workspaceId === targetWorkspaceId
      ) {
        setPinging(false);
      }
    }
  };

  const loading = loadingDetails || loadingStats;
  const displayError = error || statsError;

  if (loadingDetails && !monitor)
    return (
      <div className="grid min-h-screen place-items-center text-slate-500">
        <LoaderCircle className="animate-spin" />
      </div>
    );
  if (!monitor)
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <p className="text-slate-400">{displayError || 'Monitor not found.'}</p>
        <Link to="/" className="mt-4 inline-flex text-sm text-sky-400">
          Return to dashboard
        </Link>
      </main>
    );
  const ssl: SslInfo = monitor.ssl ?? { status: 'UNKNOWN' };
  const regionalStatuses = monitor.regionalStatuses ?? [];
  return (
    <main className="min-h-screen">
      <header className="border-b border-slate-800 bg-ink-950/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-2 text-sm font-medium text-slate-400 transition hover:text-white"
          >
            <ArrowLeft size={16} /> Dashboard
          </Link>
          <button
            className="btn-secondary"
            onClick={() => void refreshAll()}
            disabled={loading || !id}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh data
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {displayError && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
          >
            {displayError}
          </div>
        )}
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.2em] text-sky-400">
              <Server size={14} /> Endpoint details
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-white">{monitor.name}</h1>
            <a
              href={monitor.url}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex max-w-full items-center gap-1.5 truncate text-sm text-slate-500 hover:text-sky-300"
            >
              {monitor.url}
              <ExternalLink size={12} />
            </a>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={monitor.status} />
            {monitor.isPaused && <span className="text-xs font-medium text-amber-400">Paused</span>}
            <button className="btn-primary" onClick={() => void runPing()} disabled={pinging}>
              <Zap size={16} />
              {pinging ? 'Pinging…' : 'Ping now'}
            </button>
          </div>
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-slate-300">Analytics window and region</p>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Analytics region"
              className="input max-w-44"
              value={region}
              onChange={(event) => setRegion(event.target.value)}
            >
              <option value="all">All regions</option>
              {(monitor.targetRegions?.length ? monitor.targetRegions : ['global']).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <select
              aria-label="Analytics time range"
              className="input max-w-40"
              value={range}
              onChange={(event) => setRange(event.target.value as TimeRange)}
            >
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
          </div>
        </div>
        <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            label={`${range} uptime`}
            value={`${stats?.uptimePercentage ?? 0}%`}
            hint={`${stats?.totalChecks ?? 0} checks in this period`}
            icon={Activity}
          />
          <Metric
            label="Average response"
            value={`${Math.round(stats?.avgResponseTimeMs ?? 0)} ms`}
            hint="Mean response time"
            icon={Clock3}
          />
          <Metric
            label="P95 latency"
            value={`${Math.round(stats?.p95ResponseTimeMs ?? 0)} ms`}
            hint="95% of checks are at or below this"
            icon={Award}
          />
          <Metric
            label="Total checks"
            value={stats?.totalChecks ?? 0}
            hint="Recorded health checks"
            icon={Zap}
          />
        </section>
        {regionalStatuses.length > 0 && (
          <section className="panel mb-6 p-5">
            <div className="mb-3 flex items-center gap-2">
              <Globe2 size={16} className="text-sky-300" />
              <h2 className="font-semibold text-slate-100">Regional health</h2>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {regionalStatuses.map((item) => (
                <div
                  key={item.region}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-ink-950/50 px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-200">{item.region}</p>
                    <p className="text-[11px] text-slate-600">
                      {item.lastCheckedAt
                        ? new Date(item.lastCheckedAt).toLocaleString()
                        : 'Awaiting first check'}
                    </p>
                  </div>
                  <StatusBadge status={item.status} />
                </div>
              ))}
            </div>
          </section>
        )}
        <section className="panel mb-6 p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-slate-100">Response time</h2>
              <p className="mt-1 text-xs text-slate-500">
                Latest {Math.min(stats?.logs?.length || 0, 250)} checks · milliseconds
              </p>
            </div>
            <span className="rounded-lg border border-slate-800 bg-ink-950 px-2.5 py-1.5 text-[11px] text-slate-500">{`${range.toUpperCase()} · ${region === 'all' ? 'ALL REGIONS' : region.toUpperCase()}`}</span>
          </div>
          <LatencyChart logs={stats?.logs || []} />
        </section>
        <section className="panel mb-6 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span
                className={`grid h-10 w-10 place-items-center rounded-xl ${ssl.status === 'VALID' ? 'bg-emerald-500/10 text-emerald-300' : ssl.status === 'INVALID' ? 'bg-rose-500/10 text-rose-300' : 'bg-slate-800 text-slate-400'}`}
              >
                {ssl.status === 'INVALID' ? <ShieldX size={20} /> : <ShieldCheck size={20} />}
              </span>
              <div>
                <h2 className="font-semibold text-slate-100">SSL certificate</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {ssl.status === 'NOT_APPLICABLE'
                    ? 'This monitor uses HTTP, not HTTPS.'
                    : ssl.error ||
                      (ssl.expiresAt
                        ? `Expires ${new Date(ssl.expiresAt).toLocaleDateString()}`
                        : 'Certificate details will appear after a successful TLS check.')}
                </p>
              </div>
            </div>
            {ssl.daysRemaining !== null && ssl.daysRemaining !== undefined && (
              <span
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${ssl.daysRemaining < 15 ? 'bg-amber-500/10 text-amber-300' : 'bg-emerald-500/10 text-emerald-300'}`}
              >
                {ssl.daysRemaining} days remaining
              </span>
            )}
          </div>
        </section>
        <div className="grid gap-6 xl:grid-cols-[1.2fr_.8fr]">
          <section className="panel overflow-hidden">
            <div className="border-b border-slate-800 px-5 py-4">
              <h2 className="font-semibold text-slate-100">Recent check logs</h2>
              <p className="mt-1 text-xs text-slate-500">
                Most recent checks in the selected window
              </p>
            </div>
            {!stats?.logs?.length ? (
              <div className="p-8 text-center text-sm text-slate-500">No check logs yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[580px] text-left">
                  <thead className="bg-ink-950/50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Timestamp</th>
                      <th className="px-4 py-3">Result</th>
                      <th className="px-4 py-3">Latency</th>
                      <th className="px-5 py-3">Message</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {stats.logs.map((log, index) => (
                      <tr key={log._id || `${log.checkedAt}-${index}`}>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-400">
                          {new Date(log.checkedAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          {log.isUp ? (
                            <span className="text-xs font-semibold text-emerald-300">
                              UP · {log.statusCode}
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-rose-300">
                              DOWN{log.statusCode ? ` · ${log.statusCode}` : ''}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-slate-300">
                          {Math.round(log.responseTimeMs)} ms
                        </td>
                        <td className="max-w-[230px] truncate px-5 py-3 text-xs text-slate-500">
                          {log.errorMessage || log.sslStatus === 'INVALID'
                            ? log.errorMessage || 'Invalid TLS certificate'
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="panel overflow-hidden">
            <div className="border-b border-slate-800 px-5 py-4">
              <h2 className="font-semibold text-slate-100">Incident history</h2>
              <p className="mt-1 text-xs text-slate-500">Downtime events and recoveries</p>
            </div>
            {incidents.length === 0 ? (
              <div className="flex min-h-48 flex-col items-center justify-center px-5 text-center">
                <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-300">
                  <Activity size={18} />
                </span>
                <p className="text-sm font-medium text-slate-300">No incidents recorded</p>
                <p className="mt-1 text-xs text-slate-500">
                  This monitor has no recorded downtime events.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {incidents.map((incident) => (
                  <article key={incident._id} className="p-5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={incident.status} />
                        <span className="rounded-full bg-slate-800 px-2 py-1 text-[10px] text-slate-400">
                          {incident.region || 'global'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-600">
                        {new Date(incident.startedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-sm leading-5 text-slate-300">{incident.cause}</p>
                    {incident.status === 'OPEN' && (
                      <div className="mt-3 flex items-center justify-between">
                        {incident.acknowledgedAt ? (
                          <span className="text-xs text-emerald-300">
                            Acknowledged {new Date(incident.acknowledgedAt).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-xs text-amber-300">Awaiting acknowledgement</span>
                        )}
                        {!incident.acknowledgedAt && (
                          <button
                            className="btn-secondary"
                            onClick={() => void acknowledge(incident._id)}
                          >
                            Acknowledge
                          </button>
                        )}
                      </div>
                    )}
                    <dl className="mt-3 space-y-1 text-xs text-slate-500">
                      <div className="flex justify-between gap-3">
                        <dt>Started</dt>
                        <dd>{new Date(incident.startedAt).toLocaleString()}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt>Resolved</dt>
                        <dd>
                          {incident.resolvedAt
                            ? new Date(incident.resolvedAt).toLocaleString()
                            : 'Ongoing'}
                        </dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

interface MetricProps {
  label: string;
  value: string | number;
  hint: string;
  icon: LucideIcon;
}

function Metric({ label, value, hint, icon: Icon }: MetricProps) {
  return (
    <article className="panel p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-sky-500/10 text-sky-300">
          <Icon size={16} />
        </span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-white">{value}</p>
      <p className="mt-1 text-xs text-slate-600">{hint}</p>
    </article>
  );
}
