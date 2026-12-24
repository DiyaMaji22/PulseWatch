import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Copy, ExternalLink, Globe2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  createStatusPage,
  deleteStatusPage,
  getMonitors,
  getStatusPages
} from '../api/monitor.api';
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
    <main className="min-h-screen">
      <header className="border-b border-slate-800 bg-ink-950/80">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <Link to="/" className="btn-ghost">
            <ArrowLeft size={16} /> Dashboard
          </Link>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-7">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.2em] text-sky-400">
            <Globe2 size={14} /> Public visibility
          </div>
          <h1 className="text-3xl font-semibold text-white">Status pages</h1>
          <p className="mt-2 text-sm text-slate-500">
            Share a live, read-only view of selected services with customers and stakeholders.
          </p>
        </div>
        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-sm text-rose-300"
          >
            {error}
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300"
          >
            <span>{notice}</span>
            <button
              type="button"
              className="text-xs font-medium text-emerald-200 hover:text-white"
              onClick={() => setNotice('')}
            >
              Dismiss
            </button>
          </div>
        )}
        <section className="panel mb-6 p-5 sm:p-6">
          <h2 className="mb-4 font-semibold text-slate-100">Create a public page</h2>
          <form className="space-y-4" onSubmit={(event) => void create(event)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-xs text-slate-400">Page title</span>
                <input
                  className="input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  required
                  maxLength={100}
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs text-slate-400">Description</span>
                <input
                  className="input"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={500}
                />
              </label>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-slate-400">Services to display</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {monitors.map((monitor) => (
                  <label
                    key={monitor._id}
                    className="flex items-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-300"
                  >
                    <input
                      type="checkbox"
                      className="accent-sky-500"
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
                <p className="text-xs text-slate-500">
                  Create a monitor before adding services to a status page.
                </p>
              )}
            </div>
            <button type="submit" className="btn-primary" disabled={saving || !title.trim()}>
              <Plus size={16} />
              {saving ? 'Creating…' : 'Create status page'}
            </button>
          </form>
        </section>
        <section className="panel overflow-hidden">
          <div className="border-b border-slate-800 px-5 py-4">
            <h2 className="font-semibold text-slate-100">Your pages</h2>
          </div>
          {loading ? (
            <p className="p-8 text-center text-sm text-slate-500">Loading…</p>
          ) : pages.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No public status pages yet.</p>
          ) : (
            <div className="divide-y divide-slate-800">
              {pages.map((page) => (
                <article
                  key={page._id}
                  className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-medium text-slate-100">{page.title}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {page.monitorIds.length} monitored service(s) ·{' '}
                      {page.isPublic ? 'Public' : 'Hidden'}
                    </p>
                    <a
                      className="mt-2 inline-flex items-center gap-1 text-xs text-sky-300"
                      href={page.publicUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {page.publicUrl}
                      <ExternalLink size={12} />
                    </a>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void copyUrl(page.publicUrl)}
                    >
                      <Copy size={14} /> Copy URL
                    </button>
                    <a
                      className="btn-primary"
                      href={page.publicUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Preview <ExternalLink size={14} />
                    </a>
                    <button
                      type="button"
                      className="btn-ghost hover:text-rose-300"
                      onClick={() => void remove(page)}
                      title="Delete status page"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
