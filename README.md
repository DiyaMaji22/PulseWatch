# PulseWatch 2.3.0

PulseWatch is a full-stack, multi-tenant **uptime, heartbeat, incident, and status-page monitoring platform** built as a strict TypeScript monorepo (`server/` + `client/`). It supports HTTP (`GET`/`HEAD`/`POST` with encrypted bodies), SSRF-pinned TCP port checks, DNS record assertions, TLS certificate expiry inspection, real-time Server-Sent Events (SSE), opt-in localhost dev monitoring, signed HTTPS webhooks, scoped API keys, public status pages, and dual **Dark (Cobalt–Ember)** / **Light (Editorial)** themes.

## Screenshots

| Home (Dark Theme) | Home (Light Theme) |
| --- | --- |
| ![PulseWatch Home Dark](./docs/screenshots/home-dark.png) | ![PulseWatch Home Light](./docs/screenshots/home-light.png) |

| Dashboard (Dark Mode) | Monitor Detail (Uptime Strip & Latency Chart) |
| --- | --- |
| ![PulseWatch Dashboard Dark](./docs/screenshots/dashboard-dark.png) | ![PulseWatch Monitor Detail Dark](./docs/screenshots/monitor-detail-dark.png) |

| Heartbeats (Live Countdown & Sparklines) | Public Status Page |
| --- | --- |
| ![PulseWatch Heartbeats Dark](./docs/screenshots/heartbeats-dark.png) | ![PulseWatch Public Status Dark](./docs/screenshots/public-status-dark.png) |

| Sign In | Workspace Settings (API Keys & SLA Print) |
| --- | --- |
| ![PulseWatch Login Dark](./docs/screenshots/login-dark.png) | ![PulseWatch Workspace Settings](./docs/screenshots/workspace-settings.png) |

## Architecture

```mermaid
flowchart LR
    Browser["React + Vite Client\n(Dark/Light Theme, SSE)"] --> Auth["Auth & RBAC\n(HS256 JWT / pw_live_ Keys)"]
    Public["Public Visitors (/status/:slug)"] --> Routes["Express REST Routes"]
    Cron["Cron Jobs (/api/public/heartbeat/:token)"] --> Routes
    Auth --> Routes
    Routes --> DB[("MongoDB")]
    Routes --> SSE["Workspace SSE Bus (/api/events)"]
    Sched["node-cron Schedulers"] --> Redis["Redis (BullMQ + Rate Limits)"] --> Worker["Monitor Worker"]
    Worker --> SSRF["SSRF Guard\n(DNS Pinning + Opt-In Loopback)"] --> Targets["HTTP / POST / TCP / DNS"]
    Worker --> DB
    Worker --> SSE
    Sched --> Webhooks["Signed HTTPS Webhooks"]
    Worker --> Alerts["Email / Discord / Telegram"]
```

## Stack

- **API:** Node.js 22+, Express 4, TypeScript (`strict: true`), Mongoose 8, Zod, JWT (HS256), Helmet, `ipaddr.js`, `@sentry/node`, rate limits
- **Queue/worker:** Redis + BullMQ (separate API scheduler and worker process, `node-cron`)
- **Frontend:** React 18, TypeScript (`strict: true`), Vite 8, Tailwind CSS 3, shadcn/ui New York (`@radix-ui/*`), React Router 6, Recharts 2, Lucide React
- **Real-time & Themes:** `fetch` + `ReadableStream` SSE (`Authorization: Bearer`, no JWT in query strings), persistent Obsidian Cobalt–Ember dark theme (default) + warm newsprint light toggle
- **Tests & Quality:** Jest ESM (`@swc/jest`), Supertest, MongoDB Memory Server, Playwright Chromium E2E, ESLint 9, Prettier 3
- **Notifications:** SMTP email via Nodemailer, Discord webhooks, Telegram Bot API, HMAC-SHA256 workspace webhooks with delivery logs

## What's included (2.3.0 highlights)

- **Multi-protocol checks:** HTTP `GET`/`HEAD`/`POST` (AES-256-GCM encrypted body), SSRF-pinned TCP port checks, and DNS record assertions (`A`, `AAAA`, `CNAME`, `TXT`, `MX`).
- **Opt-in localhost monitoring:** Set `ALLOW_LOCALHOST_TARGETS=true` locally to check personal apps on `localhost`, `127.0.0.1`, or `[::1]` (forbidden when `NODE_ENV=production`; LAN, cloud metadata, DNS rebinding, DNS record checks, and webhooks stay strictly blocked).
- **Dashboard power features:** Pagination (`25`/`50`/`100`), column sorting, tag group filtering, multi-select bulk actions (`POST /api/monitors/bulk`), CSV export, and real-time SSE refreshes.
- **Analytics & incident lifecycle:** 30-day horizontal uptime strip (`GET /api/monitors/:id/uptime-history`), latency chart with toggleable P50/P95 lines, failure dots, and `<Brush>` zoom, configurable `failureThreshold` (`1–10`), recurring weekly maintenance windows, incident notes (capped at 100), manual Resolve/Reopen, and incidents CSV export.
- **Heartbeats:** Dead-man's-switch monitoring with SHA-256 token hashing, one-time token rotation, live `dueAt` countdowns, and 20-ping sparklines.
- **Scoped API keys & webhooks:** `pw_live_` workspace API keys with SHA-256 storage, deny-by-default scope enforcement (`monitors:read`, `monitors:write`, `incidents:write`, `heartbeats:write`), creator-membership verification, webhook test button, 30-day TTL delivery logs, and `@media print` SLA reports.
- **Landing page & shortcuts:** Dedicated `/home` landing page (`/` for signed-out visitors), persistent light/dark theme toggle, `⌘K` command palette, and keyboard shortcuts (`?`, `/`, `n`, `g d/h/i/s/w`).

## Project layout

```text
pulsewatch/
├── client/                   # React dashboard and public status pages
├── server/
│   ├── src/config/            # MongoDB and validated environment config
│   ├── src/models/            # Users, monitors, logs, incidents, status pages
│   ├── src/controllers/       # Authentication, monitoring, status and readiness
│   ├── src/routes/            # Auth, monitor, status-page and public routes
│   ├── src/services/          # Pinger, SSRF, SSL, analytics, alerts, encryption and DLQ
│   ├── src/jobs/              # BullMQ queue, scheduler and worker process
│   ├── src/middlewares/       # Auth, validation, Redis limits, request logs and errors
│   ├── scripts/               # Retention, incident, workspace and backup verification
│   └── tests/                 # API, services, migrations and Playwright support
├── ops/                       # MongoDB backup, guarded restore and scheduler service example
├── scripts/                   # Dependency-free bounded HTTP load test
├── client/e2e/                # Playwright browser journeys
├── docker-compose.yml         # MongoDB, Redis, API, worker and frontend stack
├── .github/dependabot.yml     # Weekly npm and GitHub Actions update PRs
├── .github/workflows/ci.yml   # MongoDB/Redis-backed tests and frontend build
└── README.md
```

See [CHANGELOG.md](./CHANGELOG.md) for the latest maintenance feedback cycle.

## Requirements

- Node.js 22 LTS (Node 20.19+ should also work with the configured Vite release)
- npm 10+
- Docker Compose (recommended for local MongoDB and Redis) or compatible MongoDB 7 and Redis 7 instances

## Local setup

1. Start MongoDB and Redis:

   ```bash
   docker compose up -d mongodb redis
   ```

2. Install workspace dependencies from the repository root:

   ```bash
   npm install
   ```

3. Copy the environment examples:

   ```bash
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```

4. Generate separate unique values for `JWT_SECRET`, `ALERT_ENCRYPTION_KEY`, and `OPS_API_KEY` (at least 32 random bytes each) with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Run the command three times and use separate generated values. Keep the encryption key backed up: replacing it makes existing encrypted request headers and notification credentials unreadable. In production, all three values must be explicitly supplied. Keep `OPS_API_KEY` out of browser/client configuration.

5. Configure SMTP if email alerts are required. Email notifications are safely skipped when `SMTP_HOST` is empty. Discord and Telegram credentials are configured per monitor in the dashboard.

6. Start the API, worker and frontend in separate terminals:

   ```bash
   npm run dev:server
   npm run dev:worker
   npm run dev:client
   ```

   Dashboard: `http://localhost:5173`  
   API health: `http://localhost:5000/api/health`

   In production, configure the static web host to serve `client/dist/index.html` for SPA routes such as `/status/:slug` and `/monitors/:id`.

The API process schedules due checks once per minute and adds them to Redis. Scheduler ticks do not overlap, and graceful API shutdown waits for an in-flight enqueue cycle before closing Redis. The independent worker consumes jobs, archives terminal failures to a dead-letter queue, and applies dead-letter retention. Keep both the API and worker running for scheduled checks. Manual **Ping now** requests execute immediately through the same pinger service.

## Run the complete stack with Docker Compose

For a one-command local stack (MongoDB, Redis, API, independent worker and production-built frontend):

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
docker compose up -d --build
```

Open `http://localhost:5173`. The API is available at `http://localhost:5000`, MongoDB at `localhost:27017`, and Redis at `localhost:6379`. All published ports bind to `127.0.0.1` by default, so the local database and cache are not exposed on the LAN. Compose waits for MongoDB and Redis health checks before starting the API and worker. The API container health check uses `/api/health/ready`.

The Compose file is intended as a local development/demo stack. The checked-in example environment uses `NODE_ENV=development` so the local HTTP origins work. For an internet-facing deployment, do not publish MongoDB or Redis ports, use authenticated/TLS Redis and MongoDB, terminate HTTPS at a reverse proxy, set `NODE_ENV=production`, set `CLIENT_URL` and `PUBLIC_APP_URL` to your HTTPS origins, and set `VITE_API_URL` to the HTTPS API URL at client image build time.

To start only data services for local Node development, use `docker compose up -d mongodb redis` as described above.

## Health, readiness and request logs

- `GET /api/health` and `GET /api/health/live` are liveness endpoints. They do not depend on database or queue availability.
- `GET /api/health/ready` checks an actual MongoDB ping and Redis queue connection. It returns HTTP `200` only when both dependencies are ready, otherwise `503`. Dependency errors are reported as `unavailable`; internal connection strings and credentials are never returned.
- Each HTTP response includes an `X-Request-Id`. Clients may supply a safe `X-Request-Id` value or the API generates one. Structured JSON request logs include method, path (never query string), status, duration and request ID. Authorization headers, cookies, bodies and client IPs are deliberately excluded. Request logs are suppressed in the Jest test environment.
- Production configuration requires `CLIENT_URL` to contain comma-separated HTTPS origins (no paths or embedded credentials) and `PUBLIC_APP_URL` to be a clean HTTPS origin. `SMTP_SECURE` accepts only `true` or `false`.

## Continuous integration

`.github/workflows/ci.yml` runs on pushes and pull requests to `main`/`master`. It provisions MongoDB and Redis service containers, installs all workspaces, audits dependencies, runs the backend Jest suite against the service MongoDB (avoiding a MongoDB Memory Server download), exercises the real Redis rate-limit integration test, builds the Vite frontend, installs Chromium, and runs Playwright browser journeys for registration, workspace access, monitor creation and public status-page publishing.

## Production commands

```bash
npm run build
npm run start:server
npm run start:worker
```

Run one API instance or multiple API instances behind a reverse proxy. BullMQ job IDs prevent the same monitor from accumulating duplicate active jobs across scheduler instances. Use managed MongoDB and Redis, TLS-protected Redis (`rediss://`), HTTPS at the edge, process supervision, and regular backups.

## Upgrade migrations (2.3.0)

Stop the API and all monitor workers before applying migrations to an existing 2.2.x database. Run the following once, in this order, from the repository root after installing dependencies and configuring `server/.env`:

```bash
npm run migrate:retention
npm run migrate:workspace
npm run migrate:regions
npm run migrate:incidents
```

The order matters: workspace ownership is established first; legacy monitors and logs are assigned to the `global` region next; the incident migration resolves duplicate open incidents before it builds the region-scoped partial unique index. Back up the database before running production migrations. Migrations are designed to be repeatable, but run them first against a restored staging copy.

### CheckLog retention migration

PulseWatch 1.x used a seven-day TTL index. PulseWatch 2.1.0+ requires 35 days of raw CheckLog retention so a rolling 30-day analytics window remains available. After installing dependencies and configuring `server/.env`, run this once against the existing database before deploying the 2.0 API:

```bash
npm run migrate:retention --workspace pulsewatch-server
```

The migration drops and recreates the `checkedAt_1` TTL index with `expireAfterSeconds: 3024000` (35 days). MongoDB TTL deletion is asynchronous. Logs already removed by the former seven-day policy cannot be restored, so historical 30-day analytics will fill back in as new checks are collected.

PulseWatch 2.1.0+ also enforces at most one `OPEN` incident per monitor. Before deploying over an existing database, run the incident migration to resolve any duplicate legacy open incidents and create its partial unique index:

```bash
npm run migrate:incidents --workspace pulsewatch-server
```

The retention and incident migrations can be rerun safely; the workspace and region migrations are also idempotent. New databases receive their indexes automatically from the Mongoose models.

## Feature guide

### Workspaces, teams and roles

Each account receives a personal workspace. Members can be invited by email address using a short-lived, one-time token (the current release returns the token to a workspace admin for delivery through an approved channel). The invitee must sign in with the invited email address to accept. The client can switch between workspaces with the `x-workspace-id` request header, and the API reloads membership and role on every authenticated request so role changes take effect immediately. Roles are `owner`, `admin`, `member`, and `viewer`; viewers are read-only, members can manage monitors/status pages and acknowledge incidents, and owners/admins can manage workspace settings, members and webhooks. Ownership transfer is intentionally not exposed in this release.

Workspace endpoints include `GET /api/workspace`, `GET /api/workspace/memberships`, `PATCH /api/workspace`, `POST /api/workspace/invitations`, `POST /api/workspace/invitations/accept`, `PATCH/DELETE /api/workspace/members/:memberId`, and `GET /api/workspace/slo?range=7d|30d`. The SLO report includes workspace and per-monitor error budgets, with regional availability breakdowns.

### SLOs, incident response and signed webhooks

Workspace admins can set an availability target (90–100%) and escalation threshold (5–1440 minutes). The SLO API reports observed uptime, allowed failed checks, remaining error budget and consumed budget for the last 7 or 30 days, including per-region results. Open incidents can be acknowledged through `POST /api/monitors/:id/incidents/:incidentId/acknowledge`. Unacknowledged incidents are escalated by the API's one-minute escalation scheduler using an atomic database claim to prevent duplicate escalation from multiple API replicas.

Workspace webhooks are configured under Workspace settings and must use HTTPS with publicly routable DNS addresses. The destination is re-resolved and pinned for each delivery, redirects are disabled, and payloads are signed with HMAC-SHA256. Receivers should validate `X-PulseWatch-Signature` against `timestamp + "." + raw JSON body`, compare signatures in constant time, and reject timestamps outside a short replay window. The raw signing secret is shown only once at creation. Events include `incident.opened`, `incident.acknowledged`, `incident.escalated`, `incident.resolved`, and `ssl.expiring`.

### Redis + BullMQ

- `server/src/jobs/scheduler.js` queries active, due monitors once per minute.
- `server/src/jobs/monitor.queue.js` owns the Redis queue and stable monitor-specific job IDs.
- `server/src/jobs/worker.js` runs independently, processes checks concurrently, and records retryable infrastructure failures. Tune concurrency with `WORKER_CONCURRENCY` and the global checks/minute cap with `WORKER_RATE_LIMIT_MAX`.
- A monitor job is not duplicated while an existing job is waiting, active or delayed. Completed jobs are removed; terminal failures are retained for up to 7 days (capped at 5,000) for Redis-level diagnostics.

### SSRF and API security

- Only HTTP and HTTPS URLs are accepted; URLs with embedded credentials are rejected.
- Localhost, private, loopback, link-local, reserved and non-public IP ranges are rejected.
- All DNS answers are checked; a hostname is rejected if any answer is non-public.
- A vetted IP is pinned into the HTTP/TLS lookup callback for each request to mitigate DNS rebinding.
- Redirects are disabled, system HTTP proxies are disabled for monitored requests, response bodies are capped at 1 MiB, and request timeouts are enforced.
- Helmet, CORS allow-listing, JSON body limits, and Redis-backed distributed endpoint rate limits protect the API. Manual pings are additionally throttled to 10 requests per authenticated account per minute, independent of client IP. Production limits are shared across API replicas; the process-local fallback is limited to development/tests and is rejected by production configuration.
- Sensitive custom request headers, Discord webhooks, Telegram bot tokens and chat IDs are encrypted using AES-256-GCM before storage. They are never returned by API list/detail payloads.
- Discord webhook URLs are restricted to official Discord webhook hostnames and paths; Telegram delivery always targets the official Telegram Bot API host.

### Regional monitoring and analytics

Monitors can target one or more configured regions. Each region has its own BullMQ queue and worker deployment, and CheckLogs/incidents are tagged by region. Run one worker per region with the same API/database/Redis configuration and a distinct `MONITOR_REGION` value, for example `MONITOR_REGION=us-east-1 npm run start:worker` and `MONITOR_REGION=eu-west-1 npm run start:worker`. In Docker Compose, add one worker service per additional region using the same image with `MONITOR_REGION` overridden; the bundled single worker consumes only `global` by default. Use supported region slugs configured by your deployment; the default region is `global`.

`GET /api/monitors/:id/stats?range=24h|7d|30d&region=global` returns region-scoped uptime percentage, mean/P95/min/max latency, total checks and up to 250 chart logs in the selected window. The Monitor Detail page includes a region selector. P95 uses MongoDB's approximate `$percentile` aggregation accumulator (MongoDB 7+); empty windows return zero-valued metrics rather than `NaN`. Workspace SLO reports include per-monitor and per-region availability and error-budget breakdowns.

### Alert channels

On incident open and recovery, PulseWatch attempts the enabled channels:

- **Email:** monitor owner's account email through SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`)
- **Discord:** official Discord webhook URL configured for the monitor
- **Telegram:** bot token and chat ID configured for the monitor

Certificate-expiry reminders are sent once per day while a certificate is within 14 days of expiration. Delivery is best-effort: channel failures are logged and do not roll back check or incident state. A malformed credential in one channel does not block other channels; notification URLs redact query strings and fragments to avoid copying query-based API keys into messages. Configure and verify SMTP credentials in your deployment environment before enabling email alerts.

### Public status pages

Authenticated users create pages from **Dashboard → Status pages**, choose the monitors to publish, then share the generated `/status/:slug` URL. Public payloads intentionally include service names, status, last check, 30-day uptime, active incident details and SSL status, but not endpoint URLs, owner data, credentials or private monitor settings. Public page responses use a short cache window and a rate limit. Service records, 30-day uptime summaries, and open incidents are fetched in batched queries to avoid per-service N+1 database calls. A service cannot be selected more than once on a page.

### Advanced API checks

Each monitor supports custom request headers plus one body assertion:

- HTTP status only
- Response body contains a text fragment
- JSON path exists, equals a value, or contains a text fragment

Header names/values are validated, hop-by-hop and host-routing headers are blocked, and the encrypted header configuration is decrypted only in the worker/pinger path.

### SSL certificate monitoring

For HTTPS monitors the pinger performs a TLS certificate inspection and records certificate validity, issuer, expiration time, days remaining and errors on the monitor and CheckLog. Certificates within 14 days of expiry trigger daily reminders. HTTP monitors report SSL as `NOT_APPLICABLE`.


## PulseWatch 2.2.0: operations and reliability

### Redis-backed distributed rate limiting

In production, API rate limits are implemented with Redis atomic `INCR`/`PEXPIRE` operations, so limits are shared across API replicas. Set `RATE_LIMIT_MEMORY_FALLBACK=false` in production (the application refuses to start otherwise). In development and tests, the in-memory fallback can be enabled with `RATE_LIMIT_MEMORY_FALLBACK=true`; this fallback is process-local and is not suitable for multi-instance deployments. When Redis is unavailable in production, rate-limited endpoints fail closed with HTTP 503 rather than silently allowing unmetered traffic.

The manual ping limit is keyed by authenticated account ID, while general API limits are keyed by client IP. Requests return `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, and, when blocked, `Retry-After` headers.

### Dead-letter queue and operations API

Terminal BullMQ failures are copied to a separate `pulsewatch-monitor-dead-letters` queue after all configured attempts have been exhausted. Payloads contain monitor IDs and bounded, redacted error metadata—not monitor credentials. The worker prunes waiting dead-letter records older than `DEAD_LETTER_RETENTION_DAYS` (default 30) once per hour.

Configure `OPS_API_KEY` with at least 32 random bytes before using operations endpoints. The example leaves it blank so operations routes stay disabled until configured. Production rejects blank or placeholder keys. Keep it in a secret manager and do not expose it to the browser. Operations endpoints require the `x-ops-key` header:

- `GET /api/ops/queues` — queue counts for monitor checks and dead letters.
- `GET /api/ops/dead-letters?start=0&end=49` — bounded dead-letter listing.
- `POST /api/ops/dead-letters/:id/retry` — requeue a terminal failure if its monitor still exists and is not paused.
- `DELETE /api/ops/dead-letters/:id` — delete a dead-letter record.

Example:

```bash
curl -H "x-ops-key: $OPS_API_KEY" http://localhost:5000/api/ops/queues
```

Operations routes are disabled with HTTP 503 when `OPS_API_KEY` is not configured. Store and rotate the key like any other production credential.

### Backups and restore

The `ops/backup-mongodb.sh` and `ops/restore-mongodb.sh` scripts use the MongoDB Database Tools (`mongodump`/`mongorestore`). Install MongoDB Database Tools **100.3.0 or newer** on the host or run the scripts in a dedicated backup container. The scripts use the tools’ `--config` option for sensitive URI values; see the [mongodump configuration-file documentation](https://www.mongodb.com/docs/database-tools/mongodump/) and [mongorestore configuration-file documentation](https://www.mongodb.com/docs/database-tools/mongorestore/). Backup archives are written with restrictive file permissions under `./backups/` by default, and this directory is ignored by Git. The scripts put the URI in a temporary mode-600 MongoDB Database Tools YAML config file (not in the child process arguments) and remove it on exit.

```bash
MONGODB_URI="mongodb://127.0.0.1:27017/pulsewatch" npm run db:backup
CONFIRM_RESTORE=YES MONGODB_URI="mongodb://127.0.0.1:27017/pulsewatch" npm run db:restore -- ./backups/pulsewatch-20261224T000000Z.archive.gz
```

For a recurring backup loop (daily by default) with isolated restore verification:

```bash
MONGODB_URI="mongodb://127.0.0.1:27017/pulsewatch" \
BACKUP_INTERVAL_SECONDS=86400 BACKUP_RETENTION_DAYS=14 \
npm run db:backup:schedule
```

Each archive is restored into a randomly named temporary verification database using a mode-600 Database Tools config file. The verifier checks that MongoDB can enumerate the restored database, then drops the temporary database. Failed verification keeps the archive for investigation. The scheduler removes archives older than the configured retention period. Keep this process supervised (systemd/container/orchestrator) and store backups off-host as well; local scheduled backups are not disaster recovery on their own. A hardened systemd unit example is included at `ops/pulsewatch-backup.service.example`; adapt its service user, install path, environment file and writable backup directory before enabling it. `ops/backup.env.example` shows the required environment values. Store the real MongoDB URI in `/etc/pulsewatch/backup.env` with restrictive ownership/permissions (for example `root:pulsewatch` mode `0640`) and never commit the populated file.

Restore does not drop existing collections by default. Set `RESTORE_DROP=YES` only when intentionally replacing target collections. Always test restores against a separate database before using the procedure for production recovery. Backups should be encrypted at rest and copied off-host; the bundled script creates a local archive but does not provide off-site storage or encryption key management.

### Load testing

A dependency-free load-test runner measures latency percentiles, response codes, throughput and failures against a URL you control. It is intentionally bounded to 100,000 requests and concurrency 250:

```bash
LOAD_TEST_URL=http://127.0.0.1:5000/api/health/live \
LOAD_TEST_REQUESTS=1000 LOAD_TEST_CONCURRENCY=30 npm run load:test
```

Only run load tests against your own staging or development deployment. Avoid using the runner against third-party services or production without an agreed test window and capacity limits.

### Error tracking and privacy

Set `SENTRY_DSN` to enable the optional `@sentry/node` SDK. Leave it empty to keep Sentry disabled. `SENTRY_TRACES_SAMPLE_RATE` controls tracing sample rate. The SDK (`@sentry/node` 11.29.x) is configured to opt out of automatic user info, cookies, headers, request bodies, query parameters, database payloads, queue payloads and AI/MCP content. See the [official Node SDK guide](https://docs.sentry.io/platforms/javascript/guides/node/) for account setup and project DSNs. Event URL values are additionally stripped of credentials, query strings and fragments before sending. Review your organization's data-processing requirements before enabling any third-party error tracker.

### Dependency scanning and upgrades

Run `npm install` to resolve the workspace dependencies and create a lockfile, then run:

```bash
npm run security:audit
```

GitHub Actions runs `npm audit --audit-level=high` after dependency installation, in addition to Jest and the Vite production build. Dependabot is configured to propose weekly npm and GitHub Actions dependency updates. Review and test dependency updates rather than auto-merging them.

## API endpoints

### Authentication

- `POST /api/auth/register`
- `POST /api/auth/login`

### Authenticated monitors (`Authorization: Bearer <JWT>` or `pw_live_` API key with scope)

- `GET /api/monitors` (supports `?tags=a,b&sort=name|status|lastCheckedAt|createdAt&order=asc|desc`)
- `GET /api/monitors/stats?range=24h|7d|30d`
- `GET /api/monitors/incidents`
- `POST /api/monitors`
- `POST /api/monitors/bulk` (`pause`, `resume`, `maintenance`, role-gated `delete`)
- `GET /api/monitors/:id`
- `PATCH /api/monitors/:id`
- `PUT /api/monitors/:id/maintenance`
- `DELETE /api/monitors/:id`
- `POST /api/monitors/:id/ping`
- `GET /api/monitors/:id/stats?range=24h|7d|30d`
- `GET /api/monitors/:id/uptime-history?days=7..90&region=...`
- `GET /api/monitors/:id/incidents`
- `POST /api/monitors/:id/incidents/:incidentId/acknowledge`
- `POST /api/monitors/:id/incidents/:incidentId/notes`
- `POST /api/monitors/:id/incidents/:incidentId/resolve`
- `POST /api/monitors/:id/incidents/:incidentId/reopen`

### Real-time events & heartbeats

- `GET /api/events` (SSE stream, Bearer JWT or `monitors:read` API key; never accepts tokens in query strings)
- `GET /api/heartbeats` (authenticated, `monitors:read` for API keys)
- `POST /api/heartbeats`, `POST /api/heartbeats/:id/rotate`, `DELETE /api/heartbeats/:id`
- `GET|POST /api/public/heartbeat/:token` (unauthenticated check-in, SHA-256 lookup)

### Workspace API (authenticated; API keys denied except `GET /slo` with `monitors:read`)

- `GET /api/workspace` and `GET /api/workspace/memberships`
- `PATCH /api/workspace` (owner/admin)
- `POST /api/workspace/invitations` and `POST /api/workspace/invitations/accept`
- `PATCH/DELETE /api/workspace/members/:memberId` (owner/admin)
- `GET /api/workspace/slo?range=7d|30d`
- `POST /api/workspace/webhooks` and `DELETE /api/workspace/webhooks/:webhookId` (owner/admin)
- `GET /api/workspace/webhooks/:webhookId/deliveries` and `POST /api/workspace/webhooks/:webhookId/test` (owner/admin)
- `GET /api/workspace/api-keys`, `POST /api/workspace/api-keys`, `DELETE /api/workspace/api-keys/:keyId` (owner/admin)

### Operations API (requires `x-ops-key`)

- `GET /api/ops/queues`
- `GET /api/ops/dead-letters`
- `POST /api/ops/dead-letters/:id/retry`
- `DELETE /api/ops/dead-letters/:id`

### Status pages

- `GET /api/status-pages` (authenticated)
- `POST /api/status-pages` (authenticated)
- `PATCH /api/status-pages/:id` (authenticated)
- `DELETE /api/status-pages/:id` (authenticated)
- `GET /api/public/status/:slug` (public)

## Browser end-to-end tests

Playwright covers the primary user journey: unauthenticated redirects, registration, workspace access, monitor creation and public status-page publishing. It starts the API and Vite dev server automatically, so start MongoDB and Redis first, then install the Chromium browser once:

```bash
docker compose up -d mongodb redis
npm exec --workspace pulsewatch-client -- playwright install chromium
npm run test:e2e
```

The Playwright API uses an isolated `pulsewatch_e2e` database by default (`E2E_MONGODB_URI` and `E2E_REDIS_URL` can override it). Do not point it at production. GitHub Actions provisions MongoDB/Redis, installs Chromium and runs these browser tests after Jest and the production build.

## Tests and builds

```bash
npm test
npm run build
```

The Jest suites mock outbound HTTP and DNS target resolution, so tests do not ping public endpoints. `REDIS_INTEGRATION_TESTS=true` enables a real shared-quota test against Redis; the GitHub Actions workflow sets this flag. Without it, rate-limit unit tests use the isolated in-memory fallback and no Redis service is required. The default test database uses `mongodb-memory-server`; its MongoDB binary must be cached for a fully offline first run. To use an already-running local MongoDB instead, set `MONGODB_TEST_URI` before running tests. The test helper connects to that URI and does not start/download a memory server.

```bash
# Example: a dedicated local test database
MONGODB_TEST_URI=mongodb://127.0.0.1:27017/pulsewatch_test npm test
```

Tests clean MongoDB collections after each test. Never point `MONGODB_TEST_URI` at production data.

## Operational and security notes

- Public DNS resolution and private-IP checks are repeated for every monitor request. A DNS result containing even one non-public address is blocked.
- Redirects are deliberately disabled. If a legitimate endpoint redirects, monitor the final destination directly.
- The monitor URL is user-controlled. Continue to review SSRF policy whenever adding new outbound integrations or new URL-fetching features.
- SMTP host settings are trusted deployment configuration; do not expose SMTP configuration to ordinary users.
- Keep the alert encryption key stable and backed up. Use a key rotation process that decrypts and re-encrypts stored values before replacing it.
- Production rate limits use the shared Redis store; keep Redis available and configure TLS/authentication for internet-facing deployments.
- Monitor queue depth and dead-letter counts through the API-key protected operations endpoints. The API health endpoint intentionally does not expose internal connection secrets.
- This project provides application-level protections but still needs a production deployment review, dependency scanning, secrets management, TLS, backups, alert-delivery verification and load testing before internet-facing use.

## TypeScript layout

- `server/src/modules/<feature>/`: request handlers grouped by concern; `controllers/` re-exports them.
- `client/src/{api,components,hooks,pages,utils}`: UI code by role.
- Both workspaces run with TypeScript `strict: true`; `npm run build` typechecks the server via `tsc` and builds the client via Vite. Run `npm run typecheck`, `npm run lint`, and `npm run format:check` to verify types, lint rules, and formatting.

## Short demonstration walkthrough

1. Open **`http://localhost:5173/home`** to explore the obsidian cobalt-to-ember landing page, capabilities matrix, and persistent **dark/light theme toggle**.
2. Sign in and open **`http://localhost:5173/`** to filter monitors by the two subtypes (**`local`** and **`public`**), sort columns, paginate (`25`/`50`/`100`), and test multi-select bulk actions.
3. Click any monitor (such as a `503`/`502`/`500` failing test endpoint) to inspect the **30-day uptime strip**, **P50/P95 latency chart** with zoom brush, TLS certificate status, and **Acknowledge / Resolve / Reopen / Notes** incident workflow.
4. Open **`http://localhost:5173/heartbeats`** to observe live countdown timers, 20-ping sparklines, and real-time **SSE** updates when check-ins arrive.
5. Open **`http://localhost:5173/status/core-services`** to view the unauthenticated customer-facing status page with live TLS expiry days and compact uptime strips.
6. Press **`?`** anywhere for keyboard shortcuts or **`⌘K`** for the command palette.

## AI development experience (Code0)

> **Attribution note:** The automated engineering, code-review, and Playwright verification session captured in this repository was executed with **Antigravity (`agy` CLI)**. If your submission specifically evaluates **Code0**, please add or update any Code0-specific steps you personally performed.

AI-assisted development was used as a structured engineering accelerator rather than a one-shot code generator:

- **Parallel task decomposition:** Multi-module work was split into disjoint backend and frontend ownership waves (server routes/models/services, client pages/components, and Jest tests) to move quickly without merge conflicts or mismatched TypeScript contracts.
- **Dedicated read-only quality review:** After each major implementation wave, a separate **Code Quality Watcher** review pass audited the full diff for SSRF edge cases, API key scope bypasses, tenant isolation, secret leakage, and accessibility issues before finalizing.
- **Tool-grounded verification loop:** Changes were verified directly against Prettier, ESLint, strict `tsc`, Vite builds, Jest (`23/23` active suites, `110/110` active tests), Playwright E2E (`2/2`), live HTTP/TCP/DNS checks, and visual screenshot inspection—catching bugs static reading alone misses (such as React 18 ref typing, stale Tailwind dev-server configs, hairline border overlaps, and `networkidle` timeouts on open SSE streams).
- **Security-first guardrails:** Explicit boundaries (DNS pinning, deny-by-default API keys, production rejection of `ALLOW_LOCALHOST_TARGETS`, one-time secret display, and SHA-256 hashing) were preserved on every change.

### 5 specific AI-assisted development tasks

1. **Audit, strict TypeScript & N+1 query removal** — Enabled `strict: true` across both `server/` and `client/` (removing `--noCheck`), batched Dashboard stats (`GET /api/monitors/stats`) and public status aggregations, and wired ESLint 9, Prettier, and CI checks.
2. **14-feature build + Code Quality Watcher security review** — Shipped pagination/sorting, tags, bulk actions (`POST /api/monitors/bulk`), 30-day uptime strips, upgraded P50/P95/Brush latency charts, Bearer-authenticated SSE streams, heartbeat countdowns/sparklines, webhook delivery logs + test events, configurable `failureThreshold`, incident timelines, recurring maintenance windows, scoped `pw_live_` API keys, printable SLA reports + CSV export, keyboard shortcuts, and encrypted `POST`/TCP/DNS checks. The Watcher caught and fixed a critical scoped API-key bypass on `/api/workspace/*` and `/api/status-pages/*`, DNS internal suffix oracle risks, API-key creator-membership verification, unbounded `incident.notes`, hidden modal errors, and viewer `Ping now` gating.
3. **Opt-in localhost monitoring with intact SSRF protections** — Added `ALLOW_LOCALHOST_TARGETS` (`env.ts`, `ssrf.service.ts`, `crud.ts`, `check.ts`) so personal dev apps on `localhost`, `127.0.0.1`, and `[::1]` can be monitored locally while production refuses startup and LAN, cloud metadata (`169.254.169.254`), DNS rebinding, DNS record checks, and webhooks stay blocked. Added regression tests in `ssrf.test.js` and `production-env.test.js`.
4. **Live multi-type monitor & heartbeat demo setup** — Replaced synthetic `*.example.*` monitors with live-verified public websites, status APIs, TCP/DNS/POST probes, local endpoints, and failing public test probes (`503`/`502`/`500`/`429`/timeout), collapsed 26 noisy tags into two subtypes (`local` and `public`), and configured real SHA-256-hashed heartbeats with a live background ping runner.
5. **Home landing page, dual dark/light theme & Playwright visual QA** — Built the obsidian cobalt-to-ember **Home** page (`/home` and logged-out `/`), added `ThemeContext`/`ThemeToggle`/`AuroraBackdrop` and theme-aware `LatencyChart` colors, updated the Playwright E2E flow (`workspace-flow.spec.ts`), and visually inspected screenshots across desktop views with **0 console, page, or overflow errors**.
