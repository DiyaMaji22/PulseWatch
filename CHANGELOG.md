# PulseWatch changelog

## 2.3.0 — Enterprise monitoring

- Added personal and shared workspaces, expiring hashed invitations, workspace switching and owner/admin/member/viewer access controls with fresh membership checks on every API request.
- Added regional monitor targets, per-region BullMQ queues and worker agents, region-specific due-time calculation, regional check logs/incidents, and region-filtered analytics.
- Added workspace SLO targets, 7/30-day error-budget reports with regional breakdowns, incident acknowledgement and atomic unacknowledged-incident escalation.
- Added encrypted, signed workspace webhooks for incident and certificate events with HTTPS-only public-DNS destinations, pinned lookups, redirect blocking and HMAC-SHA256 signatures.
- Added Playwright browser end-to-end journeys for registration, workspace access, monitor creation and public status-page publishing; CI now installs Chromium and runs them.
- Added scheduled MongoDB backup runner and isolated temporary-database restore verification with automatic cleanup.
- Fixed migration sequencing so legacy regions are populated before duplicate OPEN incidents are reconciled and the regional unique index is created.
- Replaced unbounded P95 sample arrays with MongoDB 7+ approximate `$percentile` aggregation and added region selection in the monitor analytics UI.
- Public status pages now display multiple concurrent regional incidents for the same service.


## 2.2.0

- Replaced process-local Express rate limits with atomic Redis-backed fixed-window limits in production, with an explicit local-only development/test fallback and fail-closed behavior when production Redis is unavailable.
- Added a dedicated BullMQ dead-letter queue for terminal monitor-job failures, bounded and redacted error metadata, hourly retention cleanup, and graceful waiting for archive writes during worker shutdown.
- Added API-key protected operations endpoints for queue counts and dead-letter listing, retry and deletion.
- Added MongoDB backup/restore scripts with restrictive backup permissions, explicit restore acknowledgement and optional destructive collection replacement. Connection URIs are passed through temporary mode-600 Database Tools config files rather than command-line arguments.
- Added a bounded, dependency-free HTTP load-test runner reporting P50/P95/P99 latency, throughput, status codes and failures.
- Added optional Sentry error tracking with conservative data collection and URL/credential sanitization.
- Added dependency audit scripts and weekly Dependabot updates for npm packages and GitHub Actions.
- Added tests for distributed rate-limit behavior (including a Redis integration test in CI), terminal dead-letter archiving, ops-key comparison, telemetry privacy filtering and protected backup/restore configuration.

## 2.0.1 — Maintenance feedback cycle

- Batch public status-page service, uptime and incident lookups to avoid per-service N+1 queries.
- Limit on-demand pings to 10 per authenticated account per minute per API process (multi-replica deployments should use a shared Redis rate-limit store).
- Reject duplicate monitor IDs in status-page create/update payloads.
- Redact query strings and fragments from alert message URLs.
- Isolate notification-channel decryption failures so a malformed Discord credential does not suppress Telegram or email delivery.
- Configure SMTP greeting timeouts and require TLS 1.2 or newer.
- Prevent scheduler ticks from overlapping and await in-flight enqueue work during graceful API shutdown.
- Added tests for ping throttling, duplicate page services, batched public uptime, alert URL redaction and channel isolation.

## 2.0.0

Initial PulseWatch 2.0 release with BullMQ, SSRF protections, rolling uptime analytics, alerts, public status pages, response assertions and SSL certificate monitoring.

## 2.1.0

- Added liveness and dependency-aware readiness endpoints for MongoDB and Redis.
- Added safe request correlation with `X-Request-Id` and structured JSON HTTP logs that omit query strings, bodies, credentials and client IPs.
- Tightened production configuration checks for HTTPS client/public origins, SMTP secure-mode values and port bounds.
- Added API and worker Docker image configuration plus an Nginx-served frontend image and full Docker Compose stack.
- Added GitHub Actions CI using MongoDB/Redis service containers to run Jest and the frontend production build.
- Added readiness, liveness, request-ID and query-string redaction tests.

