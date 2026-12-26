// Create and watch cron-job check-ins.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Clock, Copy, RefreshCw, Trash2 } from 'lucide-react';
import {
  createHeartbeat,
  deleteHeartbeat,
  getHeartbeats,
  rotateHeartbeat,
  type Heartbeat
} from '../api/heartbeat.api';
import { getWorkspace } from '../api/workspace.api';
import StatusBadge from '../components/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { useEventStream } from '../hooks/useEventStream';
import type { WorkspaceRole } from '../types';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';

const apiBase = new URL(
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  window.location.origin
).href.replace(/\/+$/, '');

const INTEGER_PATTERN = /^\d+$/;
const MAX_SPARKLINE_PINGS = 20;
const COUNTDOWN_TICK_MS = 10_000;
const SSE_REFRESH_DEBOUNCE_MS = 500;
const HEARTBEAT_STREAM_EVENTS: string[] = ['heartbeat.checked', 'heartbeat.updated'];

function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(safeSeconds / 86_400);
  const hours = Math.floor((safeSeconds % 86_400) / 3_600);
  const minutes = Math.floor((safeSeconds % 3_600) / 60);
  const seconds = safeSeconds % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function formatCountdown(
  dueAt: string | null | undefined,
  nowMs: number
): { label: string; isOverdue: boolean } {
  if (!dueAt) {
    return { label: 'Awaiting first check-in', isOverdue: false };
  }
  const dueMs = Date.parse(dueAt);
  if (!Number.isFinite(dueMs)) {
    return { label: 'Awaiting first check-in', isOverdue: false };
  }
  const diffMs = dueMs - nowMs;
  if (diffMs === 0) {
    return { label: 'Due now', isOverdue: false };
  }
  if (diffMs > 0) {
    return { label: `Due in ${formatDuration(Math.ceil(diffMs / 1000))}`, isOverdue: false };
  }
  return {
    label: `Overdue by ${formatDuration(Math.max(1, Math.floor(-diffMs / 1000)))}`,
    isOverdue: true
  };
}

function formatPingTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString();
}

interface RevealedHeartbeat {
  id: string;
  name: string;
  url: string;
}

export default function Heartbeats() {
  const [items, setItems] = useState<Heartbeat[]>([]);
  const [currentRole, setCurrentRole] = useState<WorkspaceRole | null>(null);
  const [name, setName] = useState('');
  const [period, setPeriod] = useState('60');
  const [grace, setGrace] = useState('5');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revealed, setRevealed] = useState<RevealedHeartbeat | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());
  const abortRef = useRef<AbortController | null>(null);
  const sseRefreshTimerRef = useRef<number | null>(null);

  const load = useCallback(async (silent = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const [heartbeats, details] = await Promise.all([
        getHeartbeats(controller.signal),
        getWorkspace(controller.signal).catch(() => null)
      ]);
      if (controller.signal.aborted) return;
      setItems(heartbeats);
      setCurrentRole(details?.currentRole ?? null);
      setNow(Date.now());
    } catch (err: unknown) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      if (!silent) {
        setError(getErrorMessage(err, 'Unable to load heartbeats.'));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    void load(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, COUNTDOWN_TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (sseRefreshTimerRef.current !== null) {
        window.clearTimeout(sseRefreshTimerRef.current);
        sseRefreshTimerRef.current = null;
      }
    };
  }, []);

  const handleStreamEvent = useCallback(() => {
    if (sseRefreshTimerRef.current !== null) {
      window.clearTimeout(sseRefreshTimerRef.current);
    }
    sseRefreshTimerRef.current = window.setTimeout(() => {
      sseRefreshTimerRef.current = null;
      void load(true);
    }, SSE_REFRESH_DEBOUNCE_MS);
  }, [load]);

  useEventStream(HEARTBEAT_STREAM_EVENTS, handleStreamEvent);

  useAutoRefresh(load, 30_000);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Heartbeat name is required.');
      return;
    }

    const periodValue = period.trim();
    if (!INTEGER_PATTERN.test(periodValue)) {
      setError('Period must be a whole number between 1 and 10080 minutes.');
      return;
    }
    const periodMinutes = Number(periodValue);
    if (periodMinutes < 1 || periodMinutes > 10080) {
      setError('Period must be a whole number between 1 and 10080 minutes.');
      return;
    }

    const graceValue = grace.trim();
    if (!INTEGER_PATTERN.test(graceValue)) {
      setError('Grace period must be a whole number between 0 and 1440 minutes.');
      return;
    }
    const graceMinutes = Number(graceValue);
    if (graceMinutes < 0 || graceMinutes > 1440) {
      setError('Grace period must be a whole number between 0 and 1440 minutes.');
      return;
    }

    setSaving(true);
    try {
      const created = await createHeartbeat({ name: trimmedName, periodMinutes, graceMinutes });
      setName('');
      setPeriod('60');
      setGrace('5');
      setRevealed({
        id: created._id,
        name: created.name,
        url: `${apiBase}/public/heartbeat/${created.token}`
      });
      setNotice(`Heartbeat “${created.name}” created. Save its check-in URL now.`);
      await load(true);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to create heartbeat.'));
    } finally {
      setSaving(false);
    }
  };

  const rotate = async (item: Heartbeat) => {
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const rotated = await rotateHeartbeat(item._id);
      setRevealed({
        id: rotated._id,
        name: rotated.name,
        url: `${apiBase}/public/heartbeat/${rotated.token}`
      });
      setNotice(`Check-in URL rotated for “${rotated.name}”. The previous URL is now invalid.`);
      await load(true);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to rotate heartbeat URL.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: Heartbeat) => {
    if (!window.confirm(`Delete “${item.name}”?`)) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await deleteHeartbeat(item._id);
      setRevealed((current) => (current?.id === item._id ? null : current));
      setNotice(`Heartbeat “${item.name}” deleted.`);
      await load(true);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to delete heartbeat.'));
    } finally {
      setSaving(false);
    }
  };

  const copy = async (url: string) => {
    setError('');
    setNotice('');
    if (!navigator.clipboard?.writeText) {
      setError(
        'Clipboard access is unavailable in this browser. Copy the URL manually from the banner.'
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Check-in URL copied to clipboard.');
    } catch {
      setError(
        'Clipboard access was blocked by the browser. Copy the URL manually from the banner.'
      );
    }
  };

  const canWrite = currentRole !== null && currentRole !== 'viewer';
  const canDelete = currentRole === 'owner' || currentRole === 'admin';

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <header>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="editorial-kicker">Scheduled Jobs Desk</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Heartbeats
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Have a cron job call its URL after each run. A missed check-in notifies your workspace
              webhooks.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load(false)}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </Button>
        </div>
        <div className="editorial-rule-double mt-5" />
      </header>

      {error && (
        <Alert variant="destructive" className="mt-5">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert
          variant="success"
          role="status"
          className="mt-5 flex items-center justify-between gap-3"
        >
          <AlertDescription>{notice}</AlertDescription>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0 text-success hover:bg-success/10 hover:text-success"
            onClick={() => setNotice('')}
          >
            Dismiss
          </Button>
        </Alert>
      )}

      {revealed && (
        <Alert
          variant="warning"
          role="region"
          aria-label="One-time heartbeat check-in URL"
          className="mt-5"
        >
          <div className="mb-2 flex items-start justify-between gap-3">
            <AlertTitle className="mb-0">
              One-time check-in URL for “{revealed.name}” · shown only once (hashed at rest)
            </AlertTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 px-2 text-warning hover:bg-warning/10 hover:text-warning"
              onClick={() => setRevealed(null)}
            >
              Dismiss
            </Button>
          </div>
          <AlertDescription className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-[var(--radius)] border border-warning/30 bg-card px-3 py-2 font-mono text-xs text-foreground">
              {revealed.url}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => void copy(revealed.url)}
            >
              <Copy size={14} /> Copy URL
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {canWrite ? (
        <Card className="mt-6">
          <CardContent className="p-5 sm:p-6">
            <form
              onSubmit={(event) => void submit(event)}
              className="flex flex-wrap items-end gap-3"
            >
              <div className="min-w-48 flex-1 space-y-1.5">
                <Label htmlFor="heartbeat-name">Name</Label>
                <Input
                  id="heartbeat-name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="w-32 space-y-1.5">
                <Label htmlFor="heartbeat-period">Every (min)</Label>
                <Input
                  id="heartbeat-period"
                  type="number"
                  required
                  step={1}
                  min={1}
                  max={10080}
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                />
              </div>
              <div className="w-32 space-y-1.5">
                <Label htmlFor="heartbeat-grace">Grace (min)</Label>
                <Input
                  id="heartbeat-grace"
                  type="number"
                  required
                  step={1}
                  min={0}
                  max={1440}
                  value={grace}
                  onChange={(e) => setGrace(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={saving}>
                {saving ? 'Adding…' : 'Add heartbeat'}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : currentRole === 'viewer' ? (
        <p className="mt-6 border-l-2 border-border pl-3 text-xs text-muted-foreground">
          Viewers have read-only access and cannot create, rotate, or delete heartbeats.
        </p>
      ) : null}

      {loading && items.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <Card className="mt-6 p-8 text-center text-sm text-muted-foreground">
          No heartbeats configured yet.
        </Card>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((item) => {
            const countdown = formatCountdown(item.dueAt, now);
            const recentPings = (item.recentPings ?? []).slice(-MAX_SPARKLINE_PINGS);
            const placeholderCount = MAX_SPARKLINE_PINGS - recentPings.length;

            return (
              <li key={item._id}>
                <Card className="p-4 sm:px-5">
                  <div className="flex flex-wrap items-center gap-4">
                    <StatusBadge status={item.status} />
                    <div className="min-w-0 flex-1">
                      <p className="font-serif text-lg font-medium leading-snug text-foreground">
                        {item.name}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
                        <span>
                          Every {item.periodMinutes} min · grace {item.graceMinutes} min · last{' '}
                          {item.lastPingAt ? new Date(item.lastPingAt).toLocaleString() : 'never'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            countdown.isOverdue
                              ? 'inline-flex items-center gap-1 font-medium text-destructive'
                              : 'inline-flex items-center gap-1 text-muted-foreground'
                          }
                        >
                          <Clock size={12} aria-hidden="true" />
                          {countdown.label}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {canWrite && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={saving}
                          onClick={() => void rotate(item)}
                        >
                          <RefreshCw size={14} /> Rotate URL
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="hover:text-destructive"
                          disabled={saving}
                          onClick={() => void remove(item)}
                        >
                          <Trash2 size={14} /> Delete
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                    <div className="flex items-center gap-2">
                      <span className="editorial-kicker text-[10px]">Recent pings</span>
                      <div
                        className="flex items-center gap-0.5"
                        role={recentPings.length > 0 ? 'list' : undefined}
                        aria-label={
                          recentPings.length > 0
                            ? `Last ${recentPings.length} check-ins for ${item.name}`
                            : undefined
                        }
                      >
                        {Array.from({ length: placeholderCount }, (_, idx) => (
                          <span
                            key={`empty-${idx}`}
                            aria-hidden="true"
                            className="h-3.5 w-1.5 rounded-[1px] bg-muted"
                          />
                        ))}
                        {recentPings.map((ping, idx) => {
                          const timestamp = formatPingTimestamp(ping.at);
                          const label = ping.ok
                            ? `Check-in succeeded at ${timestamp}`
                            : `Check-in missed at ${timestamp}`;
                          return (
                            <span
                              key={`${ping.at}-${idx}`}
                              role="listitem"
                              title={label}
                              aria-label={label}
                              className={
                                ping.ok
                                  ? 'h-3.5 w-1.5 rounded-[1px] bg-success'
                                  : 'h-3.5 w-1.5 rounded-[1px] bg-destructive'
                              }
                            />
                          );
                        })}
                      </div>
                    </div>
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {recentPings.length === 0
                        ? 'No pings recorded yet'
                        : `${recentPings.filter((p) => p.ok).length}/${recentPings.length} on time (last ${MAX_SPARKLINE_PINGS})`}
                    </span>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
