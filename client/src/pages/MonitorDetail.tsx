import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import axios from 'axios';
import {
  Activity,
  Award,
  CalendarClock,
  Clock3,
  ExternalLink,
  Globe2,
  LoaderCircle,
  MessageSquare,
  Printer,
  RefreshCw,
  Server,
  ShieldCheck,
  ShieldX,
  Tag,
  Zap,
  type LucideIcon
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { isLocalTargetUrl } from '../utils/isLocalTarget';
import { isMaintenanceWindowActive } from '../utils/maintenance';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  acknowledgeMonitorIncident,
  addIncidentNote,
  getMonitor,
  getMonitorIncidents,
  getMonitorStats,
  getMonitorUptimeHistory,
  pingMonitor,
  reopenMonitorIncident,
  resolveMonitorIncident
} from '../api/monitor.api';
import { getWorkspace } from '../api/workspace.api';
import { useAuth } from '../context/AuthContext';
import { useEventStream } from '../hooks/useEventStream';
import StatusBadge from '../components/StatusBadge';
import LatencyChart from '../components/LatencyChart';
import UptimeStrip from '../components/UptimeStrip';
import type {
  Incident,
  MaintenanceWindow,
  Monitor,
  MonitorStats,
  SslInfo,
  TimeRange,
  UptimeDayBucket,
  WorkspaceRole
} from '../types';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';

const MONITOR_STREAM_EVENTS = [
  'monitor.checked',
  'monitor.updated',
  'monitor.maintenance',
  'incident.opened',
  'incident.resolved',
  'incident.acknowledged',
  'incident.updated'
];
const STREAM_DEBOUNCE_MS = 800;
const MAX_NOTE_LENGTH = 1000;

function formatCheckTypeLabel(monitor: Monitor): string | null {
  if (monitor.checkType === 'tcp') {
    return monitor.tcpPort ? `TCP :${monitor.tcpPort}` : 'TCP';
  }
  if (monitor.checkType === 'dns') {
    return ['DNS', monitor.dnsRecordType, monitor.dnsExpectedValue].filter(Boolean).join(' ');
  }
  if (monitor.method && monitor.method !== 'GET') {
    return `HTTP ${monitor.method}`;
  }
  if (monitor.checkType === 'http') {
    return `HTTP ${monitor.method ?? 'GET'}`;
  }
  return null;
}

interface MaintenanceSummary {
  label: string;
  isActive: boolean;
}

function summarizeMaintenance(
  windows: MaintenanceWindow[] | undefined,
  maintenanceUntil: string | null | undefined,
  nowMs: number
): MaintenanceSummary | null {
  let adHocActiveUntil: number | null = null;
  if (maintenanceUntil) {
    const untilMs = new Date(maintenanceUntil).getTime();
    if (!Number.isNaN(untilMs) && untilMs > nowMs) {
      adHocActiveUntil = untilMs;
    }
  }

  let activeCount = 0;
  let upcomingCount = 0;
  let recurringCount = 0;

  for (const window of windows ?? []) {
    if (window.recurringWeekly) {
      recurringCount += 1;
    }
    const startMs = new Date(window.startAt).getTime();
    const endMs = new Date(window.endAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;
    if (isMaintenanceWindowActive(window, nowMs)) {
      activeCount += 1;
    } else if (!window.recurringWeekly && startMs > nowMs) {
      upcomingCount += 1;
    }
  }

  if (adHocActiveUntil !== null) {
    return {
      label: `Maintenance until ${new Date(adHocActiveUntil).toLocaleString()}`,
      isActive: true
    };
  }

  const totalScheduled = activeCount + upcomingCount + recurringCount;
  if (totalScheduled === 0) return null;

  if (activeCount > 0) {
    const extra = upcomingCount > 0 ? `, ${upcomingCount} upcoming` : '';
    return {
      label: `Maintenance active (${activeCount}${extra})`,
      isActive: true
    };
  }

  if (upcomingCount > 0 && recurringCount > 0) {
    return {
      label: `${upcomingCount} upcoming · ${recurringCount} recurring maintenance`,
      isActive: false
    };
  }

  if (upcomingCount > 0) {
    return {
      label: `${upcomingCount} upcoming maintenance ${upcomingCount === 1 ? 'window' : 'windows'}`,
      isActive: false
    };
  }

  return {
    label: `${recurringCount} recurring maintenance ${recurringCount === 1 ? 'window' : 'windows'}`,
    isActive: false
  };
}

function getReopenErrorMessage(err: unknown): string {
  if (axios.isAxiosError<{ message?: string }>(err) && err.response?.status === 409) {
    return (
      err.response.data?.message || 'An open incident already exists for this monitor and region.'
    );
  }
  return getErrorMessage(err, 'Unable to reopen incident.');
}

export default function MonitorDetail() {
  const { id } = useParams<{ id: string }>();
  const { workspaceId } = useAuth();
  const [monitor, setMonitor] = useState<Monitor | null>(null);
  const [stats, setStats] = useState<MonitorStats | null>(null);
  const [uptimeHistory, setUptimeHistory] = useState<UptimeDayBucket[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [currentRole, setCurrentRole] = useState<WorkspaceRole | null>(null);
  const [range, setRange] = useState<TimeRange>('24h');
  const [region, setRegion] = useState<string>('all');
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);
  const [loadingUptime, setLoadingUptime] = useState(true);
  const [pinging, setPinging] = useState(false);
  const [error, setError] = useState('');
  const [statsError, setStatsError] = useState('');
  const [uptimeError, setUptimeError] = useState('');
  const [busyIncidentId, setBusyIncidentId] = useState<string | null>(null);
  const [noteSubmittingId, setNoteSubmittingId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [incidentErrors, setIncidentErrors] = useState<Record<string, string>>({});
  const [sampledAt, setSampledAt] = useState<number>(() => Date.now());
  const detailsAbortRef = useRef<AbortController | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);
  const uptimeAbortRef = useRef<AbortController | null>(null);
  const streamTimerRef = useRef<number | null>(null);
  const contextRef = useRef<{ id: string | undefined; workspaceId: string | null }>({
    id,
    workspaceId
  });

  const selectedRegion = region === 'all' ? null : region;

  const loadDetails = useCallback(
    async (silent = false) => {
      if (!id) return;
      detailsAbortRef.current?.abort();
      const controller = new AbortController();
      detailsAbortRef.current = controller;
      if (!silent) {
        setLoadingDetails(true);
        setError('');
      }
      try {
        const [nextMonitor, nextIncidents, workspaceDetails] = await Promise.all([
          getMonitor(id, controller.signal),
          getMonitorIncidents(id, controller.signal),
          getWorkspace(controller.signal).catch(() => null)
        ]);
        if (controller.signal.aborted) return;
        setMonitor(nextMonitor);
        setIncidents(nextIncidents);
        setSampledAt(Date.now());
        if (workspaceDetails) {
          setCurrentRole(workspaceDetails.currentRole);
        }
      } catch (err: unknown) {
        if (isCanceledError(err) || controller.signal.aborted) return;
        if (!silent) {
          setError(getErrorMessage(err, 'Unable to load monitor details.'));
        }
      } finally {
        if (detailsAbortRef.current === controller) {
          detailsAbortRef.current = null;
        }
        if (!controller.signal.aborted && !silent) {
          setLoadingDetails(false);
        }
      }
    },
    [id]
  );

  const loadStats = useCallback(
    async (silent = false) => {
      if (!id) return;
      statsAbortRef.current?.abort();
      const controller = new AbortController();
      statsAbortRef.current = controller;
      if (!silent) {
        setLoadingStats(true);
        setStatsError('');
      }
      try {
        const nextStats = await getMonitorStats(id, range, selectedRegion, controller.signal);
        if (controller.signal.aborted) return;
        setStats(nextStats);
        if (silent) {
          setStatsError('');
        }
      } catch (err: unknown) {
        if (isCanceledError(err) || controller.signal.aborted) return;
        if (!silent) {
          setStatsError(getErrorMessage(err, 'Unable to load monitor analytics.'));
        }
      } finally {
        if (statsAbortRef.current === controller) {
          statsAbortRef.current = null;
        }
        if (!controller.signal.aborted && !silent) {
          setLoadingStats(false);
        }
      }
    },
    [id, range, selectedRegion]
  );

  const loadUptime = useCallback(
    async (silent = false) => {
      if (!id) return;
      uptimeAbortRef.current?.abort();
      const controller = new AbortController();
      uptimeAbortRef.current = controller;
      if (!silent) {
        setLoadingUptime(true);
        setUptimeError('');
      }
      try {
        const nextHistory = await getMonitorUptimeHistory(
          id,
          30,
          selectedRegion,
          controller.signal
        );
        if (controller.signal.aborted) return;
        setUptimeHistory(nextHistory);
        setUptimeError('');
      } catch (err: unknown) {
        if (isCanceledError(err) || controller.signal.aborted) return;
        if (!silent) {
          setUptimeError(getErrorMessage(err, 'Unable to load 30-day uptime history.'));
        }
      } finally {
        if (uptimeAbortRef.current === controller) {
          uptimeAbortRef.current = null;
        }
        if (!controller.signal.aborted && !silent) {
          setLoadingUptime(false);
        }
      }
    },
    [id, selectedRegion]
  );

  const refreshAll = useCallback(
    async (silent = false) => {
      if (!id) return;
      await Promise.all([loadDetails(silent), loadStats(silent), loadUptime(silent)]);
    },
    [id, loadDetails, loadStats, loadUptime]
  );

  const handleStreamEvent = useCallback(
    (_event: string, data: Record<string, unknown>) => {
      if (!id || data.monitorId !== id) return;
      if (streamTimerRef.current !== null) {
        window.clearTimeout(streamTimerRef.current);
      }
      streamTimerRef.current = window.setTimeout(() => {
        streamTimerRef.current = null;
        void refreshAll(true);
      }, STREAM_DEBOUNCE_MS);
    },
    [id, refreshAll]
  );

  useEventStream(MONITOR_STREAM_EVENTS, handleStreamEvent, Boolean(id));

  useEffect(() => {
    contextRef.current = { id, workspaceId };
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    setMonitor(null);
    setStats(null);
    setUptimeHistory([]);
    setIncidents([]);
    setCurrentRole(null);
    setNoteDrafts({});
    setIncidentErrors({});
    setBusyIncidentId(null);
    setNoteSubmittingId(null);
    setError('');
    setStatsError('');
    setUptimeError('');
    if (!id) {
      detailsAbortRef.current?.abort();
      statsAbortRef.current?.abort();
      uptimeAbortRef.current?.abort();
      setLoadingDetails(false);
      setLoadingStats(false);
      setLoadingUptime(false);
      setError('Monitor not found.');
      return;
    }
    void loadDetails(false);
    return () => {
      detailsAbortRef.current?.abort();
    };
  }, [id, workspaceId, loadDetails]);

  useEffect(() => {
    if (!id) return;
    void loadStats(false);
    return () => {
      statsAbortRef.current?.abort();
    };
  }, [id, workspaceId, loadStats]);

  useEffect(() => {
    if (!id) return;
    void loadUptime(false);
    return () => {
      uptimeAbortRef.current?.abort();
    };
  }, [id, workspaceId, loadUptime]);

  useEffect(() => {
    return () => {
      contextRef.current = { id: undefined, workspaceId: null };
      if (streamTimerRef.current !== null) {
        window.clearTimeout(streamTimerRef.current);
        streamTimerRef.current = null;
      }
    };
  }, []);

  const replaceIncident = (updated: Incident) => {
    setIncidents((prev) => prev.map((item) => (item._id === updated._id ? updated : item)));
  };

  const setIncidentError = (incidentId: string, message: string) => {
    setIncidentErrors((prev) => {
      if (!message) {
        const next = { ...prev };
        delete next[incidentId];
        return next;
      }
      return { ...prev, [incidentId]: message };
    });
  };

  const acknowledge = async (incidentId: string) => {
    if (!id) return;
    const targetId = id;
    const targetWorkspaceId = workspaceId;
    setBusyIncidentId(incidentId);
    setIncidentError(incidentId, '');
    setError('');
    try {
      const updated = await acknowledgeMonitorIncident(targetId, incidentId);
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      replaceIncident(updated);
    } catch (err: unknown) {
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      setIncidentError(incidentId, getErrorMessage(err, 'Unable to acknowledge incident.'));
    } finally {
      if (
        contextRef.current.id === targetId &&
        contextRef.current.workspaceId === targetWorkspaceId
      ) {
        setBusyIncidentId(null);
      }
    }
  };

  const resolveIncident = async (incidentId: string) => {
    if (!id) return;
    const targetId = id;
    const targetWorkspaceId = workspaceId;
    setBusyIncidentId(incidentId);
    setIncidentError(incidentId, '');
    setError('');
    try {
      const updated = await resolveMonitorIncident(targetId, incidentId);
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      replaceIncident(updated);
      void loadStats(true);
      void loadUptime(true);
    } catch (err: unknown) {
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      setIncidentError(incidentId, getErrorMessage(err, 'Unable to resolve incident.'));
    } finally {
      if (
        contextRef.current.id === targetId &&
        contextRef.current.workspaceId === targetWorkspaceId
      ) {
        setBusyIncidentId(null);
      }
    }
  };

  const reopenIncident = async (incidentId: string) => {
    if (!id) return;
    const targetId = id;
    const targetWorkspaceId = workspaceId;
    setBusyIncidentId(incidentId);
    setIncidentError(incidentId, '');
    setError('');
    try {
      const updated = await reopenMonitorIncident(targetId, incidentId);
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      replaceIncident(updated);
      void loadStats(true);
      void loadUptime(true);
    } catch (err: unknown) {
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      setIncidentError(incidentId, getReopenErrorMessage(err));
    } finally {
      if (
        contextRef.current.id === targetId &&
        contextRef.current.workspaceId === targetWorkspaceId
      ) {
        setBusyIncidentId(null);
      }
    }
  };

  const submitNote = async (event: FormEvent<HTMLFormElement>, incidentId: string) => {
    event.preventDefault();
    if (!id) return;
    const draft = noteDrafts[incidentId] ?? '';
    const trimmed = draft.trim();
    if (!trimmed) {
      setIncidentError(incidentId, 'Note cannot be empty.');
      return;
    }
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setIncidentError(incidentId, `Note must be ${MAX_NOTE_LENGTH} characters or fewer.`);
      return;
    }

    const targetId = id;
    const targetWorkspaceId = workspaceId;
    setNoteSubmittingId(incidentId);
    setIncidentError(incidentId, '');
    try {
      const updated = await addIncidentNote(targetId, incidentId, trimmed);
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      replaceIncident(updated);
      setNoteDrafts((prev) => ({ ...prev, [incidentId]: '' }));
    } catch (err: unknown) {
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      setIncidentError(incidentId, getErrorMessage(err, 'Unable to add note.'));
    } finally {
      if (
        contextRef.current.id === targetId &&
        contextRef.current.workspaceId === targetWorkspaceId
      ) {
        setNoteSubmittingId(null);
      }
    }
  };

  const runPing = async () => {
    if (!id) return;
    const targetId = id;
    const targetWorkspaceId = workspaceId;
    setPinging(true);
    setError('');
    try {
      await pingMonitor(targetId, selectedRegion ?? (monitor?.targetRegions?.[0] || 'global'));
      if (
        contextRef.current.id !== targetId ||
        contextRef.current.workspaceId !== targetWorkspaceId
      )
        return;
      await refreshAll(false);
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

  const canEdit = currentRole !== null && currentRole !== 'viewer';
  const loading = loadingDetails || loadingStats || loadingUptime;
  const displayError = error || statsError;

  if (loadingDetails && !monitor)
    return (
      <div className="grid min-h-screen place-items-center text-muted-foreground">
        <LoaderCircle className="animate-spin" size={22} />
      </div>
    );
  if (!monitor)
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <p className="editorial-kicker">Endpoint Report</p>
        <p className="mt-3 font-serif text-2xl text-foreground">
          {displayError || 'Monitor not found.'}
        </p>
        <div className="editorial-rule-double mx-auto mt-6 max-w-xs" />
        <Link
          to="/"
          className="mt-6 inline-flex text-sm font-semibold text-foreground underline underline-offset-4 hover:text-foreground/75"
        >
          Return to dashboard
        </Link>
      </main>
    );

  const ssl: SslInfo = monitor.ssl ?? { status: 'UNKNOWN' };
  const regionalStatuses = monitor.regionalStatuses ?? [];
  const checkTypeLabel = formatCheckTypeLabel(monitor);
  const maintenanceSummary = summarizeMaintenance(
    monitor.maintenanceWindows,
    monitor.maintenanceUntil,
    sampledAt
  );
  const hasMetadata =
    isLocalTargetUrl(monitor.url) ||
    Boolean(checkTypeLabel) ||
    Boolean(monitor.tags?.length) ||
    (monitor.failureThreshold !== undefined &&
      monitor.failureThreshold !== null &&
      monitor.failureThreshold > 0) ||
    Boolean(maintenanceSummary);

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {displayError && (
          <Alert variant="destructive" className="mb-6">
            <AlertDescription>{displayError}</AlertDescription>
          </Alert>
        )}
        <header className="mb-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <p className="editorial-kicker inline-flex items-center gap-1.5">
              <Server size={13} /> Endpoint Report
            </p>
            <div className="no-print flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={() => window.print()}>
                <Printer size={14} /> Print report
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void refreshAll(false)}
                disabled={loading || !id}
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh data
              </Button>
            </div>
          </div>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="min-w-0">
              <h1 className="font-serif text-4xl font-semibold tracking-tight text-foreground">
                {monitor.name}
              </h1>
              <a
                href={monitor.url}
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 inline-flex max-w-full items-center gap-1.5 truncate text-sm text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-foreground"
              >
                {monitor.url}
                <ExternalLink size={12} className="shrink-0" />
              </a>
              {hasMetadata && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {isLocalTargetUrl(monitor.url) && <Badge variant="warning">Local machine</Badge>}
                  {checkTypeLabel && <Badge variant="outline">{checkTypeLabel}</Badge>}
                  {monitor.failureThreshold !== undefined &&
                    monitor.failureThreshold !== null &&
                    monitor.failureThreshold > 0 && (
                      <Badge variant="outline">
                        Threshold: {monitor.failureThreshold}{' '}
                        {monitor.failureThreshold === 1 ? 'failure' : 'failures'}
                      </Badge>
                    )}
                  {maintenanceSummary && (
                    <Badge variant={maintenanceSummary.isActive ? 'warning' : 'outline'}>
                      <CalendarClock size={11} />
                      {maintenanceSummary.label}
                    </Badge>
                  )}
                  {(monitor.tags ?? []).map((tag) => (
                    <Badge key={tag} variant="secondary">
                      <Tag size={10} />
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge status={monitor.status} />
              {monitor.isPaused && (
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-warning">
                  Paused
                </span>
              )}
              {canEdit && (
                <Button
                  type="button"
                  className="no-print"
                  onClick={() => void runPing()}
                  disabled={pinging}
                >
                  <Zap size={15} />
                  {pinging ? 'Pinging…' : 'Ping now'}
                </Button>
              )}
            </div>
          </div>
          <div className="editorial-rule-double mt-5" />
        </header>
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="editorial-kicker">Analytics window and region</p>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Analytics region"
              className="input w-auto min-w-36"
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
              className="input w-auto min-w-36"
              value={range}
              onChange={(event) => setRange(event.target.value as TimeRange)}
            >
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
          </div>
        </div>
        <Card className="mb-6 grid grid-cols-1 overflow-hidden sm:grid-cols-2 xl:grid-cols-4">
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
            className="border-t border-border sm:border-l sm:border-t-0"
          />
          <Metric
            label="P95 latency"
            value={`${Math.round(stats?.p95ResponseTimeMs ?? 0)} ms`}
            hint="95% of checks are at or below this"
            icon={Award}
            className="border-t border-border xl:border-l xl:border-t-0"
          />
          <Metric
            label="Total checks"
            value={stats?.totalChecks ?? 0}
            hint="Recorded health checks"
            icon={Zap}
            className="border-t border-border sm:border-l xl:border-t-0"
          />
        </Card>
        <Card className="mb-6">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-4">
            <div>
              <CardTitle>30-day uptime history</CardTitle>
              <CardDescription className="mt-1">
                Daily availability across recorded health checks
              </CardDescription>
            </div>
            <Badge variant="outline">
              {region === 'all' ? 'ALL REGIONS' : region.toUpperCase()}
            </Badge>
          </CardHeader>
          <CardContent>
            {uptimeError ? (
              <p className="text-xs text-destructive">{uptimeError}</p>
            ) : loadingUptime && uptimeHistory.length === 0 ? (
              <p className="text-xs text-muted-foreground">Loading uptime history…</p>
            ) : (
              <UptimeStrip days={uptimeHistory} />
            )}
          </CardContent>
        </Card>
        {regionalStatuses.length > 0 && (
          <Card className="mb-6">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-2">
                <Globe2 size={16} className="text-muted-foreground" />
                <CardTitle>Regional health</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {regionalStatuses.map((item) => (
                  <div
                    key={item.region}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-border bg-secondary/35 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{item.region}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {item.lastCheckedAt
                          ? new Date(item.lastCheckedAt).toLocaleString()
                          : 'Awaiting first check'}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
        <Card className="mb-6">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-4">
            <div>
              <CardTitle>Response time</CardTitle>
              <CardDescription className="mt-1">
                Latest {Math.min(stats?.logs?.length || 0, 250)} checks · milliseconds
              </CardDescription>
            </div>
            <Badge variant="outline">
              {`${range.toUpperCase()} · ${region === 'all' ? 'ALL REGIONS' : region.toUpperCase()}`}
            </Badge>
          </CardHeader>
          <CardContent>
            <LatencyChart logs={stats?.logs || []} />
          </CardContent>
        </Card>
        <Card className="mb-6 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <span
                className={cn(
                  'grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius)] border',
                  ssl.status === 'VALID'
                    ? 'border-success/30 bg-success/10 text-success'
                    : ssl.status === 'INVALID'
                      ? 'border-destructive/30 bg-destructive/10 text-destructive'
                      : 'border-border bg-secondary text-muted-foreground'
                )}
              >
                {ssl.status === 'INVALID' ? <ShieldX size={20} /> : <ShieldCheck size={20} />}
              </span>
              <div>
                <h2 className="font-serif text-xl font-semibold text-foreground">
                  SSL certificate
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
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
              <Badge variant={ssl.daysRemaining < 15 ? 'warning' : 'success'}>
                {ssl.daysRemaining} days remaining
              </Badge>
            )}
          </div>
        </Card>
        <div className="grid gap-6 xl:grid-cols-[1.2fr_.8fr]">
          <Card className="overflow-hidden">
            <div className="border-b border-border px-5 py-4 sm:px-6">
              <h2 className="font-serif text-xl font-semibold text-foreground">
                Recent check logs
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Most recent checks in the selected window
              </p>
            </div>
            {!stats?.logs?.length ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No check logs yet.
              </div>
            ) : (
              <Table className="min-w-[580px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-5 sm:px-6">Timestamp</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead>Latency</TableHead>
                    <TableHead className="px-5 sm:px-6">Message</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.logs.map((log, index) => (
                    <TableRow key={log._id || `${log.checkedAt}-${index}`}>
                      <TableCell className="whitespace-nowrap px-5 py-3 text-xs text-muted-foreground sm:px-6">
                        {new Date(log.checkedAt).toLocaleString()}
                      </TableCell>
                      <TableCell className="py-3">
                        {log.isUp ? (
                          <span className="text-xs font-semibold text-success">
                            UP{log.statusCode ? ` · ${log.statusCode}` : ''}
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-destructive">
                            DOWN{log.statusCode ? ` · ${log.statusCode}` : ''}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="py-3 text-xs tabular-nums text-foreground">
                        {Math.round(log.responseTimeMs)} ms
                      </TableCell>
                      <TableCell className="max-w-[230px] truncate px-5 py-3 text-xs text-muted-foreground sm:px-6">
                        {log.errorMessage || log.sslStatus === 'INVALID'
                          ? log.errorMessage || 'Invalid TLS certificate'
                          : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
          <Card className="overflow-hidden">
            <div className="border-b border-border px-5 py-4 sm:px-6">
              <h2 className="font-serif text-xl font-semibold text-foreground">Incident history</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Downtime events and recoveries</p>
            </div>
            {incidents.length === 0 ? (
              <div className="flex min-h-48 flex-col items-center justify-center px-5 py-8 text-center">
                <span className="mb-3 grid h-10 w-10 place-items-center rounded-[var(--radius)] border border-success/30 bg-success/10 text-success">
                  <Activity size={18} />
                </span>
                <p className="text-sm font-medium text-foreground">No incidents recorded</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  This monitor has no recorded downtime events.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {incidents.map((incident) => {
                  const notes = incident.notes ?? [];
                  const draft = noteDrafts[incident._id] ?? '';
                  const incidentError = incidentErrors[incident._id] ?? '';
                  const isBusy = busyIncidentId === incident._id;
                  const isSavingNote = noteSubmittingId === incident._id;

                  return (
                    <article key={incident._id} className="p-5 sm:px-6">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={incident.status} />
                          <Badge variant="secondary">{incident.region || 'global'}</Badge>
                        </div>
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          {new Date(incident.startedAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm leading-5 text-foreground">{incident.cause}</p>

                      {incident.status === 'OPEN' && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          {incident.acknowledgedAt ? (
                            <span className="text-xs font-medium text-success">
                              Acknowledged {new Date(incident.acknowledgedAt).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-warning">
                              Awaiting acknowledgement
                            </span>
                          )}
                        </div>
                      )}

                      {canEdit && (
                        <div className="no-print mt-3 flex flex-wrap items-center gap-2">
                          {incident.status === 'OPEN' && !incident.acknowledgedAt && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void acknowledge(incident._id)}
                            >
                              Acknowledge
                            </Button>
                          )}
                          {incident.status === 'OPEN' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void resolveIncident(incident._id)}
                            >
                              Resolve
                            </Button>
                          )}
                          {incident.status === 'RESOLVED' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void reopenIncident(incident._id)}
                            >
                              Reopen
                            </Button>
                          )}
                        </div>
                      )}

                      {incidentError && (
                        <p role="alert" className="mt-2 text-xs font-medium text-destructive">
                          {incidentError}
                        </p>
                      )}

                      <dl className="mt-3 space-y-1 border-t border-border/60 pt-3 text-xs text-muted-foreground">
                        <div className="flex justify-between gap-3">
                          <dt>Started</dt>
                          <dd className="tabular-nums">
                            {new Date(incident.startedAt).toLocaleString()}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt>Resolved</dt>
                          <dd className="tabular-nums">
                            {incident.resolvedAt
                              ? new Date(incident.resolvedAt).toLocaleString()
                              : 'Ongoing'}
                          </dd>
                        </div>
                      </dl>

                      {(notes.length > 0 || canEdit) && (
                        <div className="mt-3 border-t border-border/60 pt-3">
                          {notes.length > 0 && (
                            <div>
                              <p className="editorial-kicker inline-flex items-center gap-1.5">
                                <MessageSquare size={11} /> Notes ({notes.length})
                              </p>
                              <ol className="mt-2 space-y-2 border-l-2 border-border pl-3">
                                {notes.map((note, index) => (
                                  <li
                                    key={note._id || `${note.createdAt}-${index}`}
                                    className="text-xs leading-relaxed"
                                  >
                                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                      <span className="font-semibold text-foreground">
                                        {note.authorName}
                                      </span>
                                      <span className="text-[11px] tabular-nums text-muted-foreground">
                                        {new Date(note.createdAt).toLocaleString()}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 whitespace-pre-wrap break-words text-foreground/85">
                                      {note.text}
                                    </p>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          )}

                          {canEdit && (
                            <form
                              className={cn('no-print space-y-2', notes.length > 0 && 'mt-3')}
                              onSubmit={(event) => void submitNote(event, incident._id)}
                            >
                              <Textarea
                                aria-label="Incident note"
                                className="min-h-[60px] text-xs"
                                placeholder="Add an investigation or recovery note…"
                                maxLength={MAX_NOTE_LENGTH}
                                value={draft}
                                disabled={isSavingNote}
                                onChange={(event) => {
                                  const nextValue = event.target.value;
                                  setNoteDrafts((prev) => ({ ...prev, [incident._id]: nextValue }));
                                  if (incidentErrors[incident._id]) {
                                    setIncidentError(incident._id, '');
                                  }
                                }}
                              />
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] tabular-nums text-muted-foreground">
                                  {draft.length}/{MAX_NOTE_LENGTH}
                                </span>
                                <Button
                                  type="submit"
                                  variant="outline"
                                  size="sm"
                                  disabled={isSavingNote}
                                >
                                  {isSavingNote ? 'Saving…' : 'Add note'}
                                </Button>
                              </div>
                            </form>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </Card>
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
  className?: string;
}

function Metric({ label, value, hint, icon: Icon, className }: MetricProps) {
  return (
    <article className={cn('p-5 sm:p-6', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="editorial-kicker">{label}</p>
        <Icon size={15} className="shrink-0 text-muted-foreground" />
      </div>
      <p className="mt-3 font-serif text-3xl font-semibold tabular-nums tracking-tight text-foreground">
        {value}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </article>
  );
}
