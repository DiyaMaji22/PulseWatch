import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, CheckCircle2, CircleHelp, RefreshCw, ShieldAlert } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { getPublicStatusPage } from '../api/monitor.api';
import type { PublicStatusPageData } from '../types';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';

export default function PublicStatusPage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<PublicStatusPageData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const loadControllerRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!slug) {
        loadControllerRef.current?.abort();
        loadControllerRef.current = null;
        setPage(null);
        setError('Status page unavailable.');
        setLoading(false);
        return;
      }

      loadControllerRef.current?.abort();
      const controller = new AbortController();
      loadControllerRef.current = controller;

      if (!silent) {
        setLoading(true);
        setError('');
      }
      try {
        const data = await getPublicStatusPage(slug, controller.signal);
        if (controller.signal.aborted) return;
        setPage(data);
        setError('');
      } catch (err) {
        if (isCanceledError(err) || controller.signal.aborted) return;
        if (!silent) {
          setError(getErrorMessage(err, 'Status page unavailable.'));
        }
      } finally {
        if (loadControllerRef.current === controller) {
          loadControllerRef.current = null;
          setLoading(false);
        }
      }
    },
    [slug]
  );

  useEffect(() => {
    setPage(null);
    setError('');
    void load();
    if (!slug) {
      return () => {
        loadControllerRef.current?.abort();
      };
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load({ silent: true });
      }
    }, 60000);
    return () => {
      window.clearInterval(timer);
      loadControllerRef.current?.abort();
    };
  }, [load, slug]);

  const overall = page?.overallStatus || 'UNKNOWN';
  const colors =
    overall === 'OPERATIONAL'
      ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300'
      : overall === 'DEGRADED'
        ? 'border-rose-500/20 bg-rose-500/10 text-rose-300'
        : 'border-slate-700 bg-slate-800/50 text-slate-300';
  const Icon =
    overall === 'OPERATIONAL' ? CheckCircle2 : overall === 'DEGRADED' ? ShieldAlert : CircleHelp;

  return (
    <main className="min-h-screen bg-ink-950 px-4 py-12 text-slate-100">
      <div className="mx-auto max-w-3xl">
        {loading && !page ? (
          <p className="py-20 text-center text-slate-500">Loading status…</p>
        ) : error ? (
          <div className="panel p-8 text-center text-rose-300">{error}</div>
        ) : (
          page && (
            <>
              <div className="mb-8 flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-sky-400 text-slate-950">
                  <Activity size={22} />
                </span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[.18em] text-sky-400">
                    PulseWatch status
                  </p>
                  <h1 className="text-2xl font-semibold">{page.title}</h1>
                </div>
              </div>
              <div className={`mb-6 flex items-center gap-3 rounded-2xl border p-5 ${colors}`}>
                <Icon size={24} />
                <div>
                  <p className="font-semibold">
                    {overall === 'OPERATIONAL'
                      ? 'All systems operational'
                      : overall === 'DEGRADED'
                        ? 'Some systems are experiencing issues'
                        : 'Status is being established'}
                  </p>
                  <p className="mt-1 text-xs opacity-75">
                    Last updated {new Date(page.updatedAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  className="ml-auto rounded-lg p-2 opacity-70 hover:opacity-100"
                  onClick={() => void load()}
                  aria-label="Refresh"
                >
                  <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                </button>
              </div>
              <p className="mb-6 text-sm text-slate-400">{page.description}</p>
              <section className="panel overflow-hidden">
                <div className="border-b border-slate-800 px-5 py-4">
                  <h2 className="font-semibold">Services</h2>
                </div>
                {page.services.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500">
                    No services have been added to this page.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800">
                    {page.services.map((service) => {
                      const incidents =
                        service.currentIncidents ||
                        (service.currentIncident ? [service.currentIncident] : []);
                      return (
                        <article
                          key={service.id}
                          className="flex items-center justify-between gap-4 p-5"
                        >
                          <div>
                            <p className="font-medium">{service.name}</p>
                            <p className="mt-1 text-xs text-slate-500">
                              30-day uptime: {service.uptimePercentage}%
                              {service.lastCheckedAt
                                ? ` · Checked ${new Date(service.lastCheckedAt).toLocaleString()}`
                                : ''}
                            </p>
                            {incidents.map((incident, index) => (
                              <p
                                key={`${incident.region || 'global'}-${index}`}
                                className="mt-2 text-xs text-rose-300"
                              >
                                {incident.region || 'global'} incident: {incident.cause}
                              </p>
                            ))}
                            {service.sslDaysRemaining != null && (
                              <p className="mt-1 text-xs text-slate-500">
                                TLS certificate: {service.sslDaysRemaining} days remaining
                              </p>
                            )}
                          </div>
                          <span
                            className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${
                              service.status === 'UP'
                                ? 'bg-emerald-500/10 text-emerald-300'
                                : service.status === 'DOWN'
                                  ? 'bg-rose-500/10 text-rose-300'
                                  : 'bg-slate-700/50 text-slate-300'
                            }`}
                          >
                            {service.status}
                          </span>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
              <p className="mt-6 text-center text-[11px] text-slate-600">
                Powered by PulseWatch · Automatically refreshes every 60 seconds
              </p>
            </>
          )
        )}
      </div>
    </main>
  );
}
