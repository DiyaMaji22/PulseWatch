import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  Globe2,
  LoaderCircle,
  LogOut,
  Plus,
  RadioTower,
  RefreshCw
} from 'lucide-react';
import { Link } from 'react-router-dom';
import SummaryCards from '../components/SummaryCards';
import MonitorTable from '../components/MonitorTable';
import EmptyState from '../components/EmptyState';
import MonitorModal from '../components/MonitorModal';
import MonitorFilters from '../components/MonitorFilters';
import {
  createMonitor,
  deleteMonitor,
  getMonitors,
  getWorkspaceMonitorStats,
  pingMonitor,
  setMaintenance,
  updateMonitor
} from '../api/monitor.api';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { useMonitorFilter } from '../hooks/useMonitorFilter';
import { useAuth } from '../context/AuthContext';
import { exportMonitorsCsv } from '../utils/exportCsv';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';
import type { Monitor, MonitorPayload, MonitorStatsSummary, Summary } from '../types';

export default function Dashboard() {
  const { user, workspaceId, logout } = useAuth();
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [statsById, setStatsById] = useState<Record<string, MonitorStatsSummary | undefined>>({});
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Monitor | null>(null);
  const [saving, setSaving] = useState(false);
  const [pinging, setPinging] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const { query, setQuery, status, setStatus, filtered } = useMonitorFilter(monitors);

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
      const [items, stats] = await Promise.all([
        getMonitors(controller.signal),
        getWorkspaceMonitorStats('24h', controller.signal)
      ]);
      if (requestId !== requestSeqRef.current || controller.signal.aborted) return;
      setMonitors(items);
      setStatsById(stats);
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

  useEffect(() => {
    setMonitors([]);
    setStatsById({});
    setError('');
    setNotice('');
    setModalOpen(false);
    setEditing(null);
    void load();
    return () => {
      requestSeqRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, [load, workspaceId]);

  useAutoRefresh(load);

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

  const saveMonitor = async (payload: MonitorPayload) => {
    setSaving(true);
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
      setNotice(isEditing ? 'Monitor updated.' : 'Monitor created.');
      await load(true);
    } catch (err: unknown) {
      setNotice('');
      setError(getErrorMessage(err, 'Unable to save monitor.'));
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
      setNotice('Monitor and its history deleted.');
      await load(true);
    } catch (err: unknown) {
      setNotice('');
      setError(getErrorMessage(err, 'Unable to delete monitor.'));
    }
  };

  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-ink-950/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-400 text-slate-950">
              <Activity size={19} strokeWidth={2.5} />
            </span>
            <span className="text-lg font-bold tracking-tight text-white">
              Pulse<span className="text-sky-400">Watch</span>
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-200">{user?.name || 'Workspace'}</p>
              <p className="text-xs text-slate-500">{user?.email}</p>
            </div>
            <button className="btn-ghost" onClick={logout} title="Sign out">
              <LogOut size={17} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.2em] text-sky-400">
              <RadioTower size={14} /> System overview
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-white">Monitor dashboard</h1>
            <p className="mt-2 text-sm text-slate-500">
              A live view of your endpoints and service health.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-secondary"
              onClick={() => exportMonitorsCsv(filtered)}
              disabled={!filtered.length}
            >
              Export CSV
            </button>
            <Link className="btn-secondary" to="/incidents">
              Incidents
            </Link>
            <Link className="btn-secondary" to="/workspace">
              <Building2 size={15} /> Workspace
            </Link>
            <Link className="btn-secondary" to="/status-pages">
              <Globe2 size={15} /> Status pages
            </Link>
            <button className="btn-secondary" onClick={() => void load()} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              <Plus size={17} /> Add monitor
            </button>
          </div>
        </div>
        {notice && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            {notice}
            <button onClick={() => setNotice('')} className="text-emerald-200">
              Dismiss
            </button>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
          >
            {error}
          </div>
        )}
        <SummaryCards summary={summary} />
        <section className="panel mt-6 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-semibold text-slate-100">Your monitors</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {monitors.length} configured endpoint{monitors.length === 1 ? '' : 's'}
              </p>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Scheduler
              active
            </span>
          </div>
          {monitors.length > 0 && (
            <MonitorFilters
              query={query}
              status={status}
              onQueryChange={setQuery}
              onStatusChange={setStatus}
            />
          )}
          {loading ? (
            <div className="grid min-h-64 place-items-center text-slate-500">
              <LoaderCircle className="animate-spin" size={22} />
            </div>
          ) : monitors.length === 0 ? (
            <EmptyState
              onAdd={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            />
          ) : (
            <MonitorTable
              monitors={filtered}
              statsById={statsById}
              pinging={pinging}
              onPing={(monitor) => void runPing(monitor)}
              onTogglePause={(monitor) => void togglePause(monitor)}
              onEdit={(monitor) => {
                setEditing(monitor);
                setModalOpen(true);
              }}
              onRemove={(monitor) => void remove(monitor)}
              onMaintenance={(monitor) => void toggleMaintenance(monitor)}
            />
          )}
        </section>
        <p className="mt-5 text-center text-xs text-slate-600">
          Checks are scheduled every minute. Each monitor runs at its configured interval.
        </p>
      </div>
      <MonitorModal
        open={modalOpen}
        initialValue={editing}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSave={saveMonitor}
        saving={saving}
      />
    </main>
  );
}
