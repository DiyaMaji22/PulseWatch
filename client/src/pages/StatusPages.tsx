import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Copy, ExternalLink, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  createStatusPage,
  deleteStatusPage,
  getMonitors,
  getStatusPages
} from '../api/monitor.api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '../context/AuthContext';
import type { Monitor, StatusPage } from '../types';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';

export default function StatusPages() {
  const { workspaceId } = useAuth();
  const [pages, setPages] = useState<StatusPage[]>([]);
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [title, setTitle] = useState('My service status');
  const [description, setDescription] = useState('Live service health and uptime.');
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const loadControllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;
    setLoading(true);
    setError('');
    try {
      const [pageData, monitorData] = await Promise.all([
        getStatusPages(controller.signal),
        getMonitors(controller.signal)
      ]);
      if (controller.signal.aborted) return;
      setPages(pageData);
      setMonitors(monitorData);
      const validIds = new Set(monitorData.map((monitor) => monitor._id));
      setSelected((current) => current.filter((id) => validIds.has(id)));
    } catch (err) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setError(getErrorMessage(err, 'Unable to load status pages.'));
    } finally {
      if (loadControllerRef.current === controller) {
        loadControllerRef.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setSelected([]);
    setNotice('');
    void load();
    return () => {
      loadControllerRef.current?.abort();
    };
  }, [load, workspaceId]);

  const remove = async (page: StatusPage) => {
    if (!window.confirm(`Delete public status page "${page.title}"?`)) return;
    setError('');
    setNotice('');
    try {
      await deleteStatusPage(page._id);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to delete status page.'));
    }
  };

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await createStatusPage({
        title: title.trim(),
        description: description.trim(),
        monitorIds: selected,
        isPublic: true
      });
      setSelected([]);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to create status page.'));
    } finally {
      setSaving(false);
    }
  };

  const copyUrl = async (url: string) => {
    setError('');
    setNotice('');
    if (!navigator.clipboard?.writeText) {
      setError('Clipboard access is unavailable in this browser.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Status page URL copied to clipboard.');
    } catch {
      setError('Clipboard access was blocked by the browser.');
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <header>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="editorial-kicker">Public Bulletin</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Status pages
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Share a live, read-only view of selected services with customers and stakeholders.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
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

      <section className="mt-6">
        <Card>
          <CardHeader className="border-b border-border py-4">
            <CardTitle>Create a public page</CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <form className="space-y-5" onSubmit={(event) => void create(event)}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="status-page-title">Page title</Label>
                  <Input
                    id="status-page-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    required
                    maxLength={100}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="status-page-description">Description</Label>
                  <Input
                    id="status-page-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    maxLength={500}
                  />
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Services to display
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {monitors.map((monitor) => (
                    <label
                      key={monitor._id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius)] border border-border bg-background/60 px-3 py-2 text-sm text-foreground transition-colors hover:border-foreground/50"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={selected.includes(monitor._id)}
                        onChange={(event) =>
                          setSelected((current) =>
                            event.target.checked
                              ? [...current, monitor._id]
                              : current.filter((id) => id !== monitor._id)
                          )
                        }
                      />
                      {monitor.name}
                    </label>
                  ))}
                </div>
                {monitors.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Create a monitor before adding services to a status page.
                  </p>
                )}
              </div>
              <Button type="submit" disabled={saving || !title.trim()}>
                <Plus size={15} />
                {saving ? 'Creating…' : 'Create status page'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>

      <section className="mt-6">
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-border py-4">
            <CardTitle>Your pages</CardTitle>
          </CardHeader>
          <CardContent className="p-0 sm:p-0">
            {loading ? (
              <p className="p-8 text-center text-sm text-muted-foreground">Loading…</p>
            ) : pages.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                No public status pages yet.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {pages.map((page) => (
                  <article
                    key={page._id}
                    className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-secondary/35 sm:flex-row sm:items-center sm:px-6"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-serif text-lg font-medium leading-snug text-foreground">
                          {page.title}
                        </p>
                        <Badge variant={page.isPublic ? 'outline' : 'secondary'}>
                          {page.isPublic ? 'Public' : 'Hidden'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                        {page.monitorIds.length} monitored service(s)
                      </p>
                      <a
                        className="mt-1.5 inline-flex items-center gap-1 break-all text-xs text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
                        href={page.publicUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {page.publicUrl}
                        <ExternalLink size={12} className="shrink-0" />
                      </a>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void copyUrl(page.publicUrl)}
                      >
                        <Copy size={14} /> Copy URL
                      </Button>
                      <Button asChild size="sm">
                        <a href={page.publicUrl} target="_blank" rel="noreferrer">
                          Preview <ExternalLink size={14} />
                        </a>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="hover:text-destructive"
                        onClick={() => void remove(page)}
                        title="Delete status page"
                        aria-label="Delete status page"
                      >
                        <Trash2 size={15} />
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
