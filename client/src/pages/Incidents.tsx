// Incident timeline across every monitor in the workspace.
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import StatusBadge from '../components/StatusBadge';
import { getWorkspaceIncidents } from '../api/monitor.api';
import { useAuth } from '../context/AuthContext';
import type { Incident } from '../types';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';

const minutes = (i: Incident, nowMs: number): number =>
  Math.max(
    0,
    Math.round(
      (new Date(i.resolvedAt ?? nowMs).getTime() - new Date(i.startedAt).getTime()) / 60_000
    )
  );

export default function Incidents() {
  const { workspaceId } = useAuth();
  const [items, setItems] = useState<Incident[] | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sampledAt, setSampledAt] = useState<number>(() => Date.now());
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError('');
    try {
      const nextItems = await getWorkspaceIncidents(controller.signal);
      if (controller.signal.aborted) return;
      setItems(nextItems);
      setSampledAt(Date.now());
    } catch (err: unknown) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setError(getErrorMessage(err, 'Unable to load incidents.'));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setItems(null);
    setError('');
    void load();
    return () => {
      abortRef.current?.abort();
    };
  }, [workspaceId, load]);

  const resolved = (items ?? []).filter((i) => i.status === 'RESOLVED');
  const mttr = resolved.length
    ? Math.round(resolved.reduce((sum, i) => sum + minutes(i, sampledAt), 0) / resolved.length)
    : 0;
  const visible = (items ?? []).filter((i) => !openOnly || i.status === 'OPEN');

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <Link to="/" className="btn-ghost">
          ← Dashboard
        </Link>
        <button className="btn-secondary" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>
      <h1 className="mt-4 text-3xl font-semibold text-white">Incidents</h1>
      <p className="mt-2 text-sm text-slate-500">Latest 100. Mean time to recovery: {mttr} min.</p>
      <button
        className="btn-secondary mt-4"
        aria-pressed={openOnly}
        onClick={() => setOpenOnly(!openOnly)}
      >
        {openOnly ? 'Show all' : 'Show open only'}
      </button>
      {error && (
        <p role="alert" className="mt-4 text-rose-300">
          {error}
        </p>
      )}
      {!items && !error && loading && <p className="mt-4 text-slate-500">Loading…</p>}
      {items && !visible.length && <p className="mt-4 text-slate-500">No incidents to show.</p>}
      <ul className="mt-4 space-y-3">
        {visible.map((i) => (
          <li key={i._id} className="panel p-4">
            <div className="flex items-center justify-between gap-3">
              <Link
                to={`/monitors/${i.monitorId}`}
                className="font-medium text-slate-200 hover:text-sky-300"
              >
                {i.monitorName || 'Monitor'}
              </Link>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {i.acknowledgedAt && (
                  <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                    Acknowledged {new Date(i.acknowledgedAt).toLocaleString()}
                  </span>
                )}
                <StatusBadge status={i.status} />
              </div>
            </div>
            <p className="mt-1 text-sm text-slate-400">{i.cause}</p>
            <p className="mt-1 text-xs text-slate-500">
              {new Date(i.startedAt).toLocaleString()} · {i.region} · {minutes(i, sampledAt)} min
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
