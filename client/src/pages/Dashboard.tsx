import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LoaderCircle, Pause, Play, Plus, RefreshCw, Trash2, Wrench, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import SummaryCards from '../components/SummaryCards';
import MonitorTable from '../components/MonitorTable';
import EmptyState from '../components/EmptyState';
import MonitorModal from '../components/MonitorModal';
import MonitorFilters from '../components/MonitorFilters';
import {
  bulkMonitors,
  createMonitor,
  deleteMonitor,
  getMonitors,
  getWorkspaceMonitorStats,
  pingMonitor,
  setMaintenance,
  updateMonitor
} from '../api/monitor.api';
import { getWorkspace } from '../api/workspace.api';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { useEventStream } from '../hooks/useEventStream';
import { useMonitorFilter } from '../hooks/useMonitorFilter';
import { useAuth } from '../context/AuthContext';
import { exportMonitorsCsv } from '../utils/exportCsv';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';
import type {
  BulkMonitorAction,
  Monitor,
  MonitorPayload,
  MonitorStatsSummary,
  Summary,
  WorkspaceRole
} from '../types';

const LIVE_STREAM_EVENTS = [
  'monitor.created',
  'monitor.updated',
  'monitor.deleted',
  'monitor.checked',
  'monitor.maintenance',
  'monitor.bulk',
  'incident.opened',
  'incident.resolved'
];

const LIVE_REFRESH_DEBOUNCE_MS = 1500;

interface TagGroupSummary {
  tag: string;
  count: number;
  downCount: number;
}

export default function Dashboard() {
  const { workspaceId } = useAuth();
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [statsById, setStatsById] = useState<Record<string, MonitorStatsSummary | undefined>>({});
  const [currentRole, setCurrentRole] = useState<WorkspaceRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Monitor | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [pinging, setPinging] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const liveRefreshTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const canEdit = currentRole !== null && currentRole !== 'viewer';
  const canDelete = currentRole === 'owner' || currentRole === 'admin';

  const {
    query,
    setQuery,
    status,
    setStatus,
    tag,
    setTag,
    sortBy,
    sortDir,
    toggleSort,
    page,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    filtered,
    paginated
  } = useMonitorFilter(monitors, statsById);

  const load = useCallback(async (silent = false) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestSeqRef.current;

    if (!silent) {
      setLoading(true);
      setError('');
    }

    try {
      const [items, stats, workspaceDetails] = await Promise.all([
        getMonitors(controller.signal),
        getWorkspaceMonitorStats('24h', controller.signal),
        getWorkspace(controller.signal).catch((err: unknown) => {
          if (isCanceledError(err) || controller.signal.aborted) throw err;
          return null;
        })
      ]);
      if (requestId !== requestSeqRef.current || controller.signal.aborted) return;
      setMonitors(items);
      setStatsById(stats);
      if (workspaceDetails) {
        setCurrentRole(workspaceDetails.currentRole);
      }
      const validIds = new Set(items.map((item) => item._id));
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set<string>();
        prev.forEach((id) => {
          if (validIds.has(id)) next.add(id);
        });
        return next.size === prev.size ? prev : next;
      });
    } catch (err: unknown) {
      if (
        isCanceledError(err) ||
        requestId !== requestSeqRef.current ||
        controller.signal.aborted
      ) {
        return;
      }
      setNotice('');
      setError(getErrorMessage(err, 'Unable to load monitors.'));
    } finally {
      if (requestId === requestSeqRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  const clearLiveRefreshTimer = useCallback(() => {
    if (liveRefreshTimerRef.current !== null) {
      window.clearTimeout(liveRefreshTimerRef.current);
      liveRefreshTimerRef.current = null;
    }
  }, []);

  const scheduleLiveRefresh = useCallback(() => {
    if (liveRefreshTimerRef.current !== null) return;
    liveRefreshTimerRef.current = window.setTimeout(() => {
      liveRefreshTimerRef.current = null;
      void load(true);
    }, LIVE_REFRESH_DEBOUNCE_MS);
  }, [load]);

  useEffect(() => {
    clearLiveRefreshTimer();
    setMonitors([]);
    setStatsById({});
    setCurrentRole(null);
    setSelectedIds(new Set());
    setError('');
    setNotice('');
    setModalOpen(false);
    setEditing(null);
    void load();
    return () => {
      clearLiveRefreshTimer();
      requestSeqRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, [load, workspaceId, clearLiveRefreshTimer]);

  useAutoRefresh(load);
  useEventStream(LIVE_STREAM_EVENTS, scheduleLiveRefresh);

  useEffect(() => {
    const onNewMonitor = () => {
      if (!canEdit) return;
      setEditing(null);
      setModalOpen(true);
    };
    const onFocusSearch = () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener('pulsewatch:new-monitor', onNewMonitor);
    window.addEventListener('pulsewatch:focus-search', onFocusSearch);
    return () => {
      window.removeEventListener('pulsewatch:new-monitor', onNewMonitor);
      window.removeEventListener('pulsewatch:focus-search', onFocusSearch);
    };
  }, [canEdit]);

  const summary = useMemo<Summary>(() => {
    const total = monitors.length;
    const up = monitors.filter((item) => item.status === 'UP').length;
    const down = monitors.filter((item) => item.status === 'DOWN').length;
    const latencies = monitors
      .map((item) => statsById[item._id])
      .filter(
        (stats): stats is MonitorStatsSummary =>
          stats !== undefined && stats.totalChecks > 0 && Number.isFinite(stats.avgResponseTimeMs)
      )
      .map((stats) => stats.avgResponseTimeMs);
    return {
      total,
      up,
      down,
      latency: latencies.length
        ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length
        : 0
    };
  }, [monitors, statsById]);

  const tagGroups = useMemo<TagGroupSummary[]>(() => {
    const map = new Map<string, TagGroupSummary>();
    for (const monitor of monitors) {
      const isDown = !monitor.isPaused && monitor.status === 'DOWN';
      for (const rawTag of monitor.tags ?? []) {
        const normalized = rawTag.trim().toLowerCase();
        if (!normalized) continue;
        const entry = map.get(normalized) ?? { tag: normalized, count: 0, downCount: 0 };
        entry.count += 1;
        if (isDown) entry.downCount += 1;
        map.set(normalized, entry);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.tag.localeCompare(b.tag));
  }, [monitors]);

  const selectedMonitors = useMemo(
    () => monitors.filter((item) => selectedIds.has(item._id)),
    [monitors, selectedIds]
  );

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const toggleSelectPage = useCallback((ids: string[], checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return next;
    });
  }, []);

  const runBulkAction = async (action: BulkMonitorAction, minutes?: number) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    if (action === 'delete') {
      if (!canDelete) return;
      if (
        !window.confirm(
          `Delete ${ids.length} selected monitor${ids.length === 1 ? '' : 's'} and all check history?`
        )
      ) {
        return;
      }
    } else if (!canEdit) {
      return;
    }

    setBulkBusy(true);
    setError('');
    try {
      const result = await bulkMonitors(ids, action, minutes);
      setSelectedIds(new Set());
      const plural = result.count === 1 ? '' : 's';
      if (action === 'pause') {
        setNotice(`Paused ${result.count} monitor${plural}.`);
      } else if (action === 'resume') {
        setNotice(`Resumed ${result.count} monitor${plural}.`);
      } else if (action === 'maintenance') {
        setNotice(
          `Started ${minutes ?? 30}-minute maintenance for ${result.count} monitor${plural}.`
        );
      } else {
        setNotice(`Deleted ${result.count} monitor${plural}.`);
      }
      await load(true);
    } catch (err: unknown) {
      setNotice('');
      setError(getErrorMessage(err, 'Unable to apply bulk action.'));
    } finally {
      setBulkBusy(false);
    }
  };

  const saveMonitor = async (payload: MonitorPayload) => {
    setSaving(true);
    setModalError('');
    setError('');
    try {
      const isEditing = Boolean(editing);
      if (editing) {
        await updateMonitor(editing._id, payload);
      } else {
        await createMonitor(payload);
      }
      setModalOpen(false);
      setEditing(null);
      setModalError('');
      setNotice(isEditing ? 'Monitor updated.' : 'Monitor created.');
      await load(true);
    } catch (err: unknown) {
      setNotice('');
      setModalError(getErrorMessage(err, 'Unable to save monitor.'));
    } finally {
      setSaving(false);
    }
  };

  const togglePause = async (monitor: Monitor) => {
    setError('');
    try {
      await updateMonitor(monitor._id, { isPaused: !monitor.isPaused });
      await load(true);
    } catch (err: unknown) {
      setNotice('');
      setError(getErrorMessage(err, 'Unable to update monitor.'));
    }
  };

  const runPing = async (monitor: Monitor) => {
    setPinging(monitor._id);
    setError('');
    try {
      const result = await pingMonitor(monitor._id);
      setNotice(
        result.log.isUp
          ? `${monitor.name} responded successfully.`
          : `${monitor.name} is reporting DOWN.`
      );
      await load(true);
    } catch (err: unknown) {
      setNotice('');
      setError(getErrorMessage(err, 'Ping failed to complete.'));
    } finally {
      setPinging(null);
    }
  };

  const toggleMaintenance = async (monitor: Monitor) => {
    setError('');
    const active = monitor.maintenanceUntil
      ? Number.isFinite(new Date(monitor.maintenanceUntil).getTime()) &&
        new Date(monitor.maintenanceUntil).getTime() > Date.now()
      : false;
    const answer = active
      ? '0'
      : window.prompt(
          `Silence new incidents for “${monitor.name}” for how many minutes? (0–10080)`,
          '60'
        );
    if (answer === null) return;
    const trimmed = answer.trim();
    if (!/^\d+$/.test(trimmed)) {
      setNotice('');
      setError('Enter a whole number of minutes between 0 and 10080.');
      return;
    }
    const minutes = Number(trimmed);
    if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 10080) {
      setNotice('');
      setError('Enter a whole number of minutes between 0 and 10080.');
      return;
    }
    try {
      await setMaintenance(monitor._id, minutes);
      setNotice(minutes > 0 ? 'Maintenance started.' : 'Maintenance ended.');
      await load(true);
    } catch (err: unknown) {
      setNotice('');
      setError(getErrorMessage(err, 'Unable to change maintenance. Use 0 to 10080 minutes.'));
    }
  };

  const remove = async (monitor: Monitor) => {
    setError('');
    if (!window.confirm(`Delete “${monitor.name}” and all its check history?`)) return;
    try {
      await deleteMonitor(monitor._id);
      setSelectedIds((prev) => {
        if (!prev.has(monitor._id)) return prev;
        const next = new Set(prev);
        next.delete(monitor._id);
        return next;
      });
      setNotice('Monitor and its history deleted.');
      await load(true);
    } catch (err: unknown) {
      setNotice('');
      setError(getErrorMessage(err, 'Unable to delete monitor.'));
    }
  };

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="editorial-kicker">Operations Desk · Live Edition</p>
              <h1 className="mt-1.5 font-serif text-4xl font-semibold tracking-tight text-foreground">
                Monitor dashboard
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                A live view of your endpoints and service health.
              </p>
            </div>
            <div className="no-print flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => exportMonitorsCsv(filtered)}
                disabled={!filtered.length}
              >
                Export CSV
              </Button>
              <Button variant="outline" onClick={() => void load()} disabled={loading}>
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
              </Button>
              {canEdit && (
                <Button
                  onClick={() => {
                    setEditing(null);
                    setModalOpen(true);
                  }}
                >
                  <Plus size={15} /> Add monitor
                </Button>
              )}
            </div>
          </div>
          <div className="editorial-rule-double mt-5" />
        </header>
        {notice && (
          <Alert variant="success" className="mb-5 flex items-center justify-between gap-4">
            <AlertDescription>{notice}</AlertDescription>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setNotice('')}
              className="h-auto px-2 py-1 text-xs font-semibold text-success hover:bg-success/10 hover:text-success"
            >
              Dismiss
            </Button>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive" className="mb-5">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <SummaryCards summary={summary} />

        {tagGroups.length > 0 && (
          <section
            aria-label="Tag groups"
            className="no-print mt-5 flex items-center gap-2 overflow-x-auto border-y border-border bg-card/85 px-4 py-2.5 backdrop-blur-[1px]"
          >
            <span className="editorial-kicker shrink-0 pr-1 text-[10px]">Groups</span>
            <button
              type="button"
              aria-pressed={tag === 'ALL'}
              onClick={() => setTag('ALL')}
              className={cn(
                'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--radius)] border px-2.5 py-1 text-xs transition-colors',
                tag === 'ALL'
                  ? 'border-foreground bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:border-foreground/50 hover:bg-secondary/60'
              )}
            >
              <span className="font-medium">All</span>
              <span
                className={cn(
                  'tabular-nums text-[11px]',
                  tag === 'ALL' ? 'text-primary-foreground/80' : 'text-muted-foreground'
                )}
              >
                {monitors.length}
              </span>
            </button>
            {tagGroups.map((group) => {
              const active = tag === group.tag;
              return (
                <button
                  key={group.tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTag(active ? 'ALL' : group.tag)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--radius)] border px-2.5 py-1 text-xs transition-colors',
                    active
                      ? 'border-foreground bg-primary text-primary-foreground'
                      : 'border-border bg-card text-foreground hover:border-foreground/50 hover:bg-secondary/60'
                  )}
                >
                  <span className="font-medium">{group.tag}</span>
                  <span
                    className={cn(
                      'tabular-nums text-[11px]',
                      active ? 'text-primary-foreground/80' : 'text-muted-foreground'
                    )}
                  >
                    {group.count}
                  </span>
                  {group.downCount > 0 && (
                    <span
                      className={cn(
                        'rounded-[var(--radius)] px-1 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] tabular-nums',
                        active
                          ? 'bg-destructive text-destructive-foreground'
                          : 'bg-destructive/10 text-destructive'
                      )}
                    >
                      {group.downCount} down
                    </span>
                  )}
                </button>
              );
            })}
          </section>
        )}

        <Card className="mt-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-serif text-xl font-semibold text-foreground">Your monitors</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {monitors.length} configured endpoint{monitors.length === 1 ? '' : 's'}
                {filtered.length !== monitors.length ? ` · ${filtered.length} matching` : ''}
              </p>
            </div>
            <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              <span className="h-2 w-2 animate-pulse rounded-full bg-success" /> Scheduler active
            </span>
          </div>
          {monitors.length > 0 && (
            <MonitorFilters
              query={query}
              status={status}
              onQueryChange={setQuery}
              onStatusChange={setStatus}
              pageSize={pageSize}
              onPageSizeChange={setPageSize}
              inputRef={searchInputRef}
            />
          )}
          {selectedIds.size > 0 && (
            <div
              role="region"
              aria-label="Bulk monitor actions"
              className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-foreground/20 bg-secondary/70 px-5 py-2.5 sm:px-6"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground tabular-nums">
                {selectedIds.size} selected
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {canEdit && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={bulkBusy}
                      onClick={() => void runBulkAction('pause')}
                    >
                      <Pause size={13} /> Pause
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={bulkBusy}
                      onClick={() => void runBulkAction('resume')}
                    >
                      <Play size={13} /> Resume
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={bulkBusy}
                      onClick={() => void runBulkAction('maintenance', 30)}
                    >
                      <Wrench size={13} /> Maintenance (30m)
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={bulkBusy || selectedMonitors.length === 0}
                  onClick={() => exportMonitorsCsv(selectedMonitors)}
                >
                  Export selected
                </Button>
                {canDelete && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={bulkBusy}
                    className="border-destructive/35 text-destructive hover:border-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => void runBulkAction('delete')}
                  >
                    <Trash2 size={13} /> Delete
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={bulkBusy}
                  onClick={() => setSelectedIds(new Set())}
                >
                  <X size={13} /> Clear
                </Button>
              </div>
            </div>
          )}
          {loading ? (
            <div className="grid min-h-64 place-items-center text-muted-foreground">
              <LoaderCircle className="animate-spin" size={22} />
            </div>
          ) : monitors.length === 0 ? (
            <EmptyState
              onAdd={() => {
                if (!canEdit) return;
                setEditing(null);
                setModalOpen(true);
              }}
            />
          ) : (
            <MonitorTable
              monitors={paginated}
              statsById={statsById}
              pinging={pinging}
              sortBy={sortBy}
              sortDir={sortDir}
              onToggleSort={toggleSort}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onToggleSelectPage={toggleSelectPage}
              page={page}
              pageSize={pageSize}
              totalFiltered={filtered.length}
              totalPages={totalPages}
              onPageChange={setPage}
              canEdit={canEdit}
              canDelete={canDelete}
              onPing={(monitor) => void runPing(monitor)}
              onTogglePause={(monitor) => void togglePause(monitor)}
              onEdit={(monitor) => {
                setEditing(monitor);
                setModalError('');
                setModalOpen(true);
              }}
              onRemove={(monitor) => void remove(monitor)}
              onMaintenance={(monitor) => void toggleMaintenance(monitor)}
            />
          )}
        </Card>
        <p className="mt-6 border-t border-border pt-4 text-center text-xs text-muted-foreground">
          Checks are scheduled every minute. Each monitor runs at its configured interval.
        </p>
      </div>
      <MonitorModal
        open={modalOpen}
        initialValue={editing}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
          setModalError('');
        }}
        onSave={saveMonitor}
        saving={saving}
        serverError={modalError}
      />
    </main>
  );
}
