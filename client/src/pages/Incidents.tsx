// Incident timeline across every monitor in the workspace.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import axios from 'axios';
import { ArrowUpRight, Download, MessageSquare, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import StatusBadge from '../components/StatusBadge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  acknowledgeMonitorIncident,
  addIncidentNote,
  getWorkspaceIncidents,
  reopenMonitorIncident,
  resolveMonitorIncident
} from '../api/monitor.api';
import { getWorkspace } from '../api/workspace.api';
import { useAuth } from '../context/AuthContext';
import { useEventStream } from '../hooks/useEventStream';
import type { Incident, WorkspaceRole } from '../types';
import { exportIncidentsCsv } from '../utils/exportCsv';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';

type StatusFilter = 'ALL' | 'OPEN' | 'RESOLVED';

const INCIDENT_STREAM_EVENTS = [
  'incident.opened',
  'incident.resolved',
  'incident.acknowledged',
  'incident.updated'
];
const STREAM_DEBOUNCE_MS = 800;
const MAX_NOTE_LENGTH = 1000;

const FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'OPEN', label: 'Open' },
  { value: 'RESOLVED', label: 'Resolved' }
];

const minutes = (i: Incident, nowMs: number): number =>
  Math.max(
    0,
    Math.round(
      (new Date(i.resolvedAt ?? nowMs).getTime() - new Date(i.startedAt).getTime()) / 60_000
    )
  );

function getReopenErrorMessage(err: unknown): string {
  if (axios.isAxiosError<{ message?: string }>(err) && err.response?.status === 409) {
    return (
      err.response.data?.message || 'An open incident already exists for this monitor and region.'
    );
  }
  return getErrorMessage(err, 'Unable to reopen incident.');
}

export default function Incidents() {
  const { workspaceId } = useAuth();
  const [items, setItems] = useState<Incident[] | null>(null);
  const [currentRole, setCurrentRole] = useState<WorkspaceRole | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [sampledAt, setSampledAt] = useState<number>(() => Date.now());
  const [error, setError] = useState('');
  const [busyIncidentId, setBusyIncidentId] = useState<string | null>(null);
  const [noteSubmittingId, setNoteSubmittingId] = useState<string | null>(null);
  const [openNoteForms, setOpenNoteForms] = useState<Record<string, boolean>>({});
  const [collapsedNotes, setCollapsedNotes] = useState<Record<string, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [incidentErrors, setIncidentErrors] = useState<Record<string, string>>({});
  const abortRef = useRef<AbortController | null>(null);
  const streamTimerRef = useRef<number | null>(null);
  const workspaceIdRef = useRef<string | null>(workspaceId);

  const load = useCallback(async (silent = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const [nextItems, workspaceDetails] = await Promise.all([
        getWorkspaceIncidents(controller.signal),
        getWorkspace(controller.signal).catch(() => null)
      ]);
      if (controller.signal.aborted) return;
      setItems(nextItems);
      setSampledAt(Date.now());
      if (workspaceDetails) {
        setCurrentRole(workspaceDetails.currentRole);
      }
    } catch (err: unknown) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      if (!silent) {
        setError(getErrorMessage(err, 'Unable to load incidents.'));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!controller.signal.aborted && !silent) {
        setLoading(false);
      }
    }
  }, []);

  const handleStreamEvent = useCallback(() => {
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
    }
    streamTimerRef.current = window.setTimeout(() => {
      streamTimerRef.current = null;
      void load(true);
    }, STREAM_DEBOUNCE_MS);
  }, [load]);

  useEventStream(INCIDENT_STREAM_EVENTS, handleStreamEvent);

  useEffect(() => {
    workspaceIdRef.current = workspaceId;
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    setItems(null);
    setCurrentRole(null);
    setOpenNoteForms({});
    setCollapsedNotes({});
    setNoteDrafts({});
    setIncidentErrors({});
    setBusyIncidentId(null);
    setNoteSubmittingId(null);
    setError('');
    void load(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [workspaceId, load]);

  useEffect(() => {
    return () => {
      workspaceIdRef.current = null;
      if (streamTimerRef.current !== null) {
        window.clearTimeout(streamTimerRef.current);
        streamTimerRef.current = null;
      }
    };
  }, []);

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

  const replaceIncident = (updated: Incident) => {
    setItems((prev) => {
      if (!prev) return prev;
      return prev.map((existing) =>
        existing._id === updated._id
          ? { ...updated, monitorName: existing.monitorName ?? updated.monitorName }
          : existing
      );
    });
  };

  const runIncidentAction = async (
    incident: Incident,
    action: () => Promise<Incident>,
    formatError: (err: unknown) => string
  ) => {
    const targetWorkspaceId = workspaceId;
    setBusyIncidentId(incident._id);
    setIncidentError(incident._id, '');
    try {
      const updated = await action();
      if (workspaceIdRef.current !== targetWorkspaceId) return;
      replaceIncident(updated);
      setSampledAt(Date.now());
    } catch (err: unknown) {
      if (workspaceIdRef.current !== targetWorkspaceId) return;
      setIncidentError(incident._id, formatError(err));
    } finally {
      if (workspaceIdRef.current === targetWorkspaceId) {
        setBusyIncidentId(null);
      }
    }
  };

  const submitNote = async (event: FormEvent<HTMLFormElement>, incident: Incident) => {
    event.preventDefault();
    const draft = noteDrafts[incident._id] ?? '';
    const trimmed = draft.trim();
    if (!trimmed) {
      setIncidentError(incident._id, 'Note cannot be empty.');
      return;
    }
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setIncidentError(incident._id, `Note must be ${MAX_NOTE_LENGTH} characters or fewer.`);
      return;
    }

    const targetWorkspaceId = workspaceId;
    setNoteSubmittingId(incident._id);
    setIncidentError(incident._id, '');
    try {
      const updated = await addIncidentNote(incident.monitorId, incident._id, trimmed);
      if (workspaceIdRef.current !== targetWorkspaceId) return;
      replaceIncident(updated);
      setNoteDrafts((prev) => ({ ...prev, [incident._id]: '' }));
      setCollapsedNotes((prev) => ({ ...prev, [incident._id]: false }));
      setOpenNoteForms((prev) => ({ ...prev, [incident._id]: false }));
    } catch (err: unknown) {
      if (workspaceIdRef.current !== targetWorkspaceId) return;
      setIncidentError(incident._id, getErrorMessage(err, 'Unable to add note.'));
    } finally {
      if (workspaceIdRef.current === targetWorkspaceId) {
        setNoteSubmittingId(null);
      }
    }
  };

  const canEdit = currentRole !== null && currentRole !== 'viewer';
  const allIncidents = items ?? [];
  const resolved = allIncidents.filter((i) => i.status === 'RESOLVED');
  const mttr = resolved.length
    ? Math.round(resolved.reduce((sum, i) => sum + minutes(i, sampledAt), 0) / resolved.length)
    : 0;
  const visible = allIncidents.filter((i) => statusFilter === 'ALL' || i.status === statusFilter);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <header>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="editorial-kicker">Incident Log</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Incidents
            </h1>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={visible.length === 0}
              onClick={() => exportIncidentsCsv(visible)}
            >
              <Download size={14} /> Export CSV
            </Button>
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
        </div>
        <div className="editorial-rule-double mt-5" />
      </header>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm tabular-nums text-muted-foreground">
          Latest 100 · Mean time to recovery: {mttr} min
        </p>
        <div
          className="no-print flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter incidents by status"
        >
          {FILTER_OPTIONS.map((option) => (
            <Button
              key={option.value}
              type="button"
              variant={statusFilter === option.value ? 'default' : 'outline'}
              size="sm"
              aria-pressed={statusFilter === option.value}
              onClick={() => setStatusFilter(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      {error && (
        <Alert variant="destructive" className="mt-5">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!items && !error && loading && (
        <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
      )}

      {items && !visible.length && (
        <Card className="mt-6 p-8 text-center text-sm text-muted-foreground">
          No incidents to show.
        </Card>
      )}

      {visible.length > 0 && (
        <Card className="mt-6 overflow-hidden">
          <ul className="divide-y divide-border">
            {visible.map((i) => {
              const notes = i.notes ?? [];
              const notesVisible = notes.length > 0 && !collapsedNotes[i._id];
              const noteFormOpen = Boolean(openNoteForms[i._id]);
              const draft = noteDrafts[i._id] ?? '';
              const incidentError = incidentErrors[i._id] ?? '';
              const isBusy = busyIncidentId === i._id;
              const isSavingNote = noteSubmittingId === i._id;

              return (
                <li
                  key={i._id}
                  className="px-5 py-4 transition-colors hover:bg-secondary/35 sm:px-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <Link
                      to={`/monitors/${i.monitorId}`}
                      className="font-serif text-lg font-medium leading-snug text-foreground underline-offset-4 hover:underline"
                    >
                      {i.monitorName || 'Monitor'}
                    </Link>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {i.acknowledgedAt && (
                        <Badge variant="success">
                          Acknowledged {new Date(i.acknowledgedAt).toLocaleString()}
                        </Badge>
                      )}
                      <StatusBadge status={i.status} />
                    </div>
                  </div>
                  <p className="mt-1.5 text-sm text-foreground/85">{i.cause}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs tabular-nums text-muted-foreground">
                    <span>{new Date(i.startedAt).toLocaleString()}</span>
                    <span aria-hidden="true">·</span>
                    <Badge variant="secondary">{i.region}</Badge>
                    <span aria-hidden="true">·</span>
                    <span>{minutes(i, sampledAt)} min</span>
                    <span aria-hidden="true">·</span>
                    <Link
                      to={`/monitors/${i.monitorId}`}
                      className="inline-flex items-center gap-0.5 font-medium text-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Inspect logs
                      <ArrowUpRight size={12} />
                    </Link>
                  </div>

                  {(canEdit || notes.length > 0) && (
                    <div className="no-print mt-3 flex flex-wrap items-center gap-2">
                      {canEdit && i.status === 'OPEN' && !i.acknowledgedAt && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            void runIncidentAction(
                              i,
                              () => acknowledgeMonitorIncident(i.monitorId, i._id),
                              (err) => getErrorMessage(err, 'Unable to acknowledge incident.')
                            )
                          }
                        >
                          Acknowledge
                        </Button>
                      )}
                      {canEdit && i.status === 'OPEN' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            void runIncidentAction(
                              i,
                              () => resolveMonitorIncident(i.monitorId, i._id),
                              (err) => getErrorMessage(err, 'Unable to resolve incident.')
                            )
                          }
                        >
                          Resolve
                        </Button>
                      )}
                      {canEdit && i.status === 'RESOLVED' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            void runIncidentAction(
                              i,
                              () => reopenMonitorIncident(i.monitorId, i._id),
                              getReopenErrorMessage
                            )
                          }
                        >
                          Reopen
                        </Button>
                      )}
                      {notes.length > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-expanded={notesVisible}
                          onClick={() =>
                            setCollapsedNotes((prev) => ({
                              ...prev,
                              [i._id]: !prev[i._id]
                            }))
                          }
                        >
                          <MessageSquare size={13} />
                          Notes ({notes.length})
                        </Button>
                      )}
                      {canEdit && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-expanded={noteFormOpen}
                          onClick={() =>
                            setOpenNoteForms((prev) => ({
                              ...prev,
                              [i._id]: !prev[i._id]
                            }))
                          }
                        >
                          {noteFormOpen ? 'Cancel note' : 'Add note'}
                        </Button>
                      )}
                    </div>
                  )}

                  {incidentError && (
                    <p role="alert" className="mt-2 text-xs font-medium text-destructive">
                      {incidentError}
                    </p>
                  )}

                  {notesVisible && (
                    <div className="mt-3 border-t border-border/60 pt-3">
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

                  {canEdit && noteFormOpen && (
                    <form
                      className={cn('no-print mt-3 space-y-2 border-t border-border/60 pt-3')}
                      onSubmit={(event) => void submitNote(event, i)}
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
                          setNoteDrafts((prev) => ({ ...prev, [i._id]: nextValue }));
                          if (incidentErrors[i._id]) {
                            setIncidentError(i._id, '');
                          }
                        }}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          {draft.length}/{MAX_NOTE_LENGTH}
                        </span>
                        <Button type="submit" variant="outline" size="sm" disabled={isSavingNote}>
                          {isSavingNote ? 'Saving…' : 'Save note'}
                        </Button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </main>
  );
}
