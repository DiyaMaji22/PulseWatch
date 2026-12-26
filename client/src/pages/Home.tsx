import {
  Activity,
  ArrowRight,
  BellRing,
  Globe2,
  HeartPulse,
  Laptop,
  Radio,
  ShieldCheck
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import AuroraBackdrop from '../components/AuroraBackdrop';
import ThemeToggle from '../components/ThemeToggle';
import { useAuth } from '../context/AuthContext';

const CAPABILITIES = [
  {
    number: '01',
    icon: Activity,
    title: 'Multi-Protocol Probes',
    body: 'HTTP GET, HEAD, and encrypted POST bodies alongside SSRF-pinned TCP port checks and DNS record assertions.'
  },
  {
    number: '02',
    icon: Radio,
    title: 'Real-Time SSE Streams',
    body: 'Live dashboard, heartbeat, and incident updates pushed over Bearer-authenticated Server-Sent Events — zero polling lag.'
  },
  {
    number: '03',
    icon: HeartPulse,
    title: 'Cron Heartbeats',
    body: 'Dead-man’s-switch monitoring for background jobs with live due countdowns, 20-ping sparklines, and SHA-256 token rotation.'
  },
  {
    number: '04',
    icon: BellRing,
    title: 'Incident Timelines',
    body: 'Acknowledge to halt escalations, leave team timeline notes, resolve or reopen outages, and export formula-safe CSV logs.'
  },
  {
    number: '05',
    icon: Laptop,
    title: 'Localhost Dev Mode',
    body: 'Opt-in loopback monitoring for personal apps on localhost or 127.0.0.1 while LAN, metadata IPs, and webhooks stay locked.'
  },
  {
    number: '06',
    icon: ShieldCheck,
    title: 'Security & RBAC',
    body: 'Workspace isolation, owner/admin/member/viewer roles, scoped API keys, HMAC-signed webhooks, and printable SLA reports.'
  }
];

const WORKFLOW = [
  {
    step: '01',
    title: 'Probe',
    detail:
      'Scheduled workers check public cloud endpoints or local loopback services with DNS pinning, TLS expiry inspection, and configurable failure thresholds.'
  },
  {
    step: '02',
    title: 'Respond',
    detail:
      'Outages stream live to your team. Acknowledge to stop repeat escalations, capture timeline notes, and dispatch signed webhooks with delivery logs.'
  },
  {
    step: '03',
    title: 'Publish',
    detail:
      'Expose curated real-time status pages with 30-day availability strips and print-ready broadsheet SLA reports for stakeholders.'
  }
];

export default function Home() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Full-viewport hero mirroring the luminous obsidian cobalt -> ember aesthetic */}
      <section className="relative flex min-h-screen flex-col overflow-hidden px-6 py-7 sm:px-12 sm:py-9 lg:px-16">
        <AuroraBackdrop intensity="hero" />

        {/* Top hairline header */}
        <header className="relative z-10 flex items-center justify-between gap-4 border-b border-foreground/15 pb-5">
          <Link
            to="/home"
            className="font-display text-[11px] font-semibold uppercase tracking-[0.22em] text-foreground transition-opacity hover:opacity-80"
          >
            PulseWatch
          </Link>

          <nav className="flex items-center gap-4 sm:gap-6">
            <a
              href="#capabilities"
              className="hidden text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground sm:inline"
            >
              Capabilities
            </a>
            <Link
              to="/status/core-services"
              className="hidden text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground md:inline"
            >
              Live Status
            </Link>
            <span className="hidden text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground lg:inline">
              Live Monitoring · 2026
            </span>
            <ThemeToggle className="text-muted-foreground hover:text-foreground" />
            {isAuthenticated ? (
              <Link
                to="/"
                className="text-[11px] font-semibold uppercase tracking-[0.16em] text-foreground underline underline-offset-4 transition-opacity hover:opacity-80"
              >
                Dashboard
              </Link>
            ) : (
              <Link
                to="/login"
                className="text-[11px] font-semibold uppercase tracking-[0.16em] text-foreground underline underline-offset-4 transition-opacity hover:opacity-80"
              >
                Sign in
              </Link>
            )}
          </nav>
        </header>

        {/* Centerpiece architectural title */}
        <div className="relative z-10 flex flex-1 flex-col justify-center py-16 sm:py-24">
          <div className="max-w-4xl">
            <h1 className="font-display text-[clamp(4.2rem,14vw,10.75rem)] font-light uppercase leading-[0.88] tracking-[-0.03em] text-foreground">
              Pulse
              <br />
              Watch
            </h1>

            <p className="mt-7 max-w-2xl font-display text-lg font-normal leading-snug tracking-[-0.01em] text-foreground/90 sm:mt-9 sm:text-[1.45rem]">
              Real-time uptime, heartbeats, and incident intelligence from a single link.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              {isAuthenticated ? (
                <>
                  <Button asChild size="lg" className="px-6">
                    <Link to="/">
                      Open dashboard <ArrowRight size={15} />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="lg"
                    variant="outline"
                    className="bg-background/30 backdrop-blur-sm"
                  >
                    <Link to="/status/core-services">
                      <Globe2 size={15} /> View status page
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button asChild size="lg" className="px-6">
                    <Link to="/register">
                      Get started <ArrowRight size={15} />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="lg"
                    variant="outline"
                    className="bg-background/30 backdrop-blur-sm"
                  >
                    <Link to="/login">Sign in</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Bottom metadata strip */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pt-4 text-[10px] font-medium uppercase tracking-[0.22em] text-muted-foreground sm:text-[11px]">
          <span>Uptime Engine · v2.3</span>
          <span>SSE · SSRF-Safe · Multi-Tenant</span>
        </div>
      </section>

      {/* Capabilities grid */}
      <section
        id="capabilities"
        className="border-t border-border px-6 py-24 sm:px-12 lg:px-16 lg:py-28"
      >
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col justify-between gap-6 border-b border-border pb-10 md:flex-row md:items-end">
            <div>
              <p className="font-display text-[11px] font-medium uppercase tracking-[0.22em] text-muted-foreground">
                Capabilities
              </p>
              <h2 className="mt-3 font-display text-3xl font-light tracking-[-0.03em] text-foreground sm:text-5xl">
                Built for calm clarity during outages.
              </h2>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
              Monitor external cloud APIs and local development apps with real TLS inspection,
              30-day availability strips, and security-first defaults.
            </p>
          </div>

          <div className="grid divide-y divide-border border-b border-border md:grid-cols-2 md:divide-y-0 lg:grid-cols-3">
            {CAPABILITIES.map(({ number, icon: Icon, title, body }, idx) => (
              <article
                key={title}
                className={[
                  'group relative p-7 transition-colors hover:bg-secondary/40 sm:p-9',
                  idx < 4 ? 'md:border-b md:border-border' : '',
                  idx < 3 ? 'lg:border-b lg:border-border' : 'lg:border-b-0',
                  idx % 2 === 0 ? 'md:border-r md:border-border' : '',
                  idx % 3 !== 2 ? 'lg:border-r lg:border-border' : 'lg:border-r-0'
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground">
                    {number}
                  </span>
                  <Icon
                    size={16}
                    className="text-muted-foreground transition-colors group-hover:text-warning"
                  />
                </div>
                <h3 className="mt-6 font-display text-xl font-medium tracking-[-0.02em] text-foreground">
                  {title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Workflow band */}
      <section className="px-6 pb-24 sm:px-12 lg:px-16 lg:pb-28">
        <div className="mx-auto max-w-7xl">
          <p className="font-display text-[11px] font-medium uppercase tracking-[0.22em] text-muted-foreground">
            Architecture
          </p>
          <h2 className="mt-3 font-display text-3xl font-light tracking-[-0.03em] text-foreground sm:text-4xl">
            How PulseWatch operates.
          </h2>
          <div className="mt-10 grid gap-8 border-t border-border pt-10 md:grid-cols-3 md:gap-10">
            {WORKFLOW.map((item) => (
              <div key={item.step} className="space-y-3">
                <p className="font-mono text-xs tracking-[0.2em] text-warning">{item.step}</p>
                <h3 className="font-display text-2xl font-normal tracking-[-0.02em] text-foreground">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom ambient CTA */}
      <section className="relative overflow-hidden border-t border-border px-6 py-24 sm:px-12 lg:px-16">
        <AuroraBackdrop intensity="subtle" />
        <div className="relative z-10 mx-auto flex max-w-7xl flex-col justify-between gap-8 md:flex-row md:items-end">
          <div>
            <p className="font-display text-[11px] font-medium uppercase tracking-[0.22em] text-muted-foreground">
              Ready
            </p>
            <h2 className="mt-3 font-display text-4xl font-light uppercase leading-[0.95] tracking-[-0.03em] text-foreground sm:text-6xl">
              Watch every endpoint.
            </h2>
          </div>
          <div className="flex flex-wrap gap-3">
            {isAuthenticated ? (
              <Button asChild size="lg" className="px-7">
                <Link to="/">
                  Go to dashboard <ArrowRight size={15} />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild size="lg" className="px-7">
                  <Link to="/register">
                    Create workspace <ArrowRight size={15} />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="bg-background/30 backdrop-blur-sm"
                >
                  <Link to="/login">Sign in</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border px-6 py-7 sm:px-12 lg:px-16">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 text-[10px] font-medium uppercase tracking-[0.22em] text-muted-foreground sm:text-[11px]">
          <span>PulseWatch · December 2026</span>
          <span>Live Monitoring Edition</span>
        </div>
      </footer>
    </div>
  );
}
