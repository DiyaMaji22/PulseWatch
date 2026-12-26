import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleHelp, RefreshCw, ShieldAlert } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { getPublicStatusPage } from '../api/monitor.api';
import StatusBadge from '../components/StatusBadge';
import ThemeToggle from '../components/ThemeToggle';
import UptimeStrip from '../components/UptimeStrip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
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
  const bannerAccent =
    overall === 'OPERATIONAL'
      ? 'border-l-success'
      : overall === 'DEGRADED'
        ? 'border-l-destructive'
        : 'border-l-border';
  const iconTone =
    overall === 'OPERATIONAL'
      ? 'text-success'
      : overall === 'DEGRADED'
        ? 'text-destructive'
        : 'text-muted-foreground';
  const Icon =
    overall === 'OPERATIONAL' ? CheckCircle2 : overall === 'DEGRADED' ? ShieldAlert : CircleHelp;

  return (
    <main className="relative min-h-screen bg-background px-4 py-12 text-foreground sm:py-16">
      <div className="fixed right-5 top-5 z-20 print:hidden">
        <ThemeToggle />
      </div>
      <div className="mx-auto max-w-3xl">
        {loading && !page ? (
          <p className="py-20 text-center text-sm text-muted-foreground">Loading status…</p>
        ) : error ? (
          <Alert variant="destructive" className="py-6 text-center">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : (
          page && (
            <>
              <header className="text-center">
                <p className="editorial-kicker">Public Service Bulletin</p>
                <p className="mt-2 font-serif text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
                  PulseWatch Status
                </p>
                <p className="mt-2 text-xs tabular-nums text-muted-foreground">
                  Edition updated {new Date(page.updatedAt).toLocaleString()}
                </p>
                <div className="editorial-rule-double mt-5" />
                <h1 className="mt-6 font-serif text-2xl font-semibold leading-tight text-foreground sm:text-3xl">
                  {page.title}
                </h1>
                {page.description && (
                  <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                    {page.description}
                  </p>
                )}
              </header>

              <Card
                className={cn('mt-8 flex items-center gap-4 border-l-4 p-5 sm:p-6', bannerAccent)}
              >
                <Icon size={24} className={cn('shrink-0', iconTone)} />
                <div className="min-w-0 flex-1">
                  <p className="font-serif text-xl font-semibold leading-snug text-foreground sm:text-2xl">
                    {overall === 'OPERATIONAL'
                      ? 'All systems operational'
                      : overall === 'DEGRADED'
                        ? 'Some systems are experiencing issues'
                        : 'Status is being established'}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    Last updated {new Date(page.updatedAt).toLocaleString()}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="shrink-0"
                  onClick={() => void load()}
                  aria-label="Refresh"
                  title="Refresh status"
                >
                  <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </Button>
              </Card>

              <section className="mt-6">
                <Card className="overflow-hidden">
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border px-5 py-4 sm:px-6">
                    <CardTitle className="text-lg">Services</CardTitle>
                    <span className="editorial-kicker tabular-nums">
                      {page.services.length} {page.services.length === 1 ? 'service' : 'services'}
                    </span>
                  </CardHeader>
                  <CardContent className="p-0 sm:p-0">
                    {page.services.length === 0 ? (
                      <p className="p-8 text-center text-sm text-muted-foreground">
                        No services have been added to this page.
                      </p>
                    ) : (
                      <div className="divide-y divide-border">
                        {page.services.map((service) => {
                          const incidents =
                            service.currentIncidents ||
                            (service.currentIncident ? [service.currentIncident] : []);
                          return (
                            <article
                              key={service.id}
                              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-6 sm:py-5"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="font-serif text-lg font-medium leading-snug text-foreground">
                                  {service.name}
                                </p>
                                <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                                  30-day uptime: {service.uptimePercentage}%
                                  {service.lastCheckedAt
                                    ? ` · Checked ${new Date(service.lastCheckedAt).toLocaleString()}`
                                    : ''}
                                </p>
                                {service.uptimeHistory && service.uptimeHistory.length > 0 && (
                                  <div className="mt-3">
                                    <UptimeStrip days={service.uptimeHistory} compact />
                                  </div>
                                )}
                                {incidents.map((incident, index) => (
                                  <p
                                    key={`${incident.region || 'global'}-${index}`}
                                    className="mt-2 text-xs font-medium text-destructive"
                                  >
                                    {incident.region || 'global'} incident: {incident.cause}
                                  </p>
                                ))}
                                {service.sslDaysRemaining != null && (
                                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                                    TLS certificate: {service.sslDaysRemaining} days remaining
                                  </p>
                                )}
                              </div>
                              <div className="shrink-0">
                                <StatusBadge status={service.status} />
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </section>

              <footer className="mt-8 border-t border-border pt-4 text-center text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                Published by PulseWatch · Automatically refreshes every 60 seconds
              </footer>
            </>
          )
        )}
      </div>
    </main>
  );
}
