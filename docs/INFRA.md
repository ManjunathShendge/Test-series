# Infrastructure and deployment

> **Storage (18 November 2026):** PostgreSQL on Supabase (Mumbai), accessed with `pg` and a PostgreSQL job table instead of Prisma and pg-boss; see "PostgreSQL on Supabase" in [DECISIONS](DECISIONS.md). Where this document names pg-boss, read the job table.

> **Hosting (9 December 2026):** website and API on one Vercel project with two services (Pro, Mumbai `bom1`, root `vercel.json`), database on Supabase Mumbai, no Docker, no Oracle or AWS (DECISIONS H6-H12). Background jobs run in bounded passes every minute, triggered by Supabase pg_cron. Object storage proposal: Cloudflare R2 (H10, owner to confirm). Malware scanning for uploads is an open decision (H11). Steps: [VERCEL](VERCEL.md).

Local -> isolated staging -> production. Prefer India-region compute/Postgres/private objects (the PRD named AWS Mumbai; the owner replaced it with Vercel `bom1` and Supabase Mumbai). Free-tier candidates in requirement.text are historical suggestions, not verified current offers. Do not assume they cover a 500-student beta or any paid/live test workload. Validate region, commercial terms, capacity, backup/PITR, egress and actual bill before selection.

## Services

| Component | Development | Production direction |
|---|---|---|
| API/worker/web | Local Node processes (`pnpm dev`) | Vercel Functions (API) and Vercel Next.js (web), Mumbai; jobs in bounded passes every minute |
| PostgreSQL | Separate Supabase dev project | Supabase Mumbai, transaction pooler for the API, PITR on a paid plan, monitored connection budget |
| Objects | Optional development bucket | S3-compatible private bucket with signed access and CORS (R2 proposed, H10) |
| Malware scan | Optional local ClamAV | Open decision (H11); uploads refused until configured |
| Auth | Firebase emulator | Separate Firebase project; review provider data location |
| Billing | Fake + provider sandboxes | Razorpay live, Apple/Play production after launch gates |
| Push/email | Unset providers are skipped | Expo push; Resend over SMTP (H3) |
| AI | Fake/disabled | Approved small-model provider, terms/cost gate |
| Telemetry/builds | Local output | Sentry/PostHog and EAS after privacy/budget review |

Core India hosting does not imply Firebase, push, analytics, CDN or LLM processing is India-only. Maintain data inventory and transfer assessment; do not assert blanket residency.

## CI and release

CI installs locked dependencies, runs lint/typecheck/unit tests, Postgres integration/migration tests, builds packages/apps and checks forbidden public secrets/key leakage. Vercel builds each commit once and keeps every deployment, so Instant Rollback returns to the previous one. PR previews use fake/sandbox providers, no production data.

Production deployment: verify backup and migration plan -> run backward-compatible migration with migration role -> deploy API and web on Vercel -> readiness + smoke -> monitor. Use expand/backfill/contract migrations across releases; roll back a deployment only if compatible. No destructive down migration as routine recovery. Store apps have independent release cadence; API supports current and previous supported clients and versioned event schemas.

## Database, storage and edge

API bounded connection pool (`DATABASE_POOL_MAX=3` per Vercel instance) through the Supabase transaction pooler; job passes use the same pooler with a two-connection pool; migrations use the session pooler from a developer machine. Budget total connections across replicas/jobs. Separate app/migration roles and private network access.

TLS/HSTS, strict origin allowlist, security headers, request size/rate limits, signed short-lived object URLs. Public metadata may use CDN; private papers/solutions/KYC never become public through cache headers. Prefix/bucket separation for public images, papers, KYC, invoice/statement files. Artifact integrity hash and immutable keys allow safe retries.

## Backups and recovery objectives

Proposed staging RPO 24h, RTO 8h; production RPO <=15min, RTO <=2h pending owner budget approval. Live-window 99.9% uptime is a separate target and is not guaranteed by a two-hour disaster RTO. Paid launch needs documented PITR capability; nightly encrypted dumps are a second copy, not a substitute. Suggested retention 14 daily/6 monthly backups pending retention policy; separate access/key handling. Monthly restore drill includes DB, object-version references, secrets access and event/payment reconciliation. Never replay outbound payments blindly after restore.

## Observability and capacity

Structured request/event/order IDs, no content/PII. Metrics: API latency/errors, DB saturation, outbox lag, failed jobs, pending payment/ack age, attempt save latency, finalizer lag, QC SLA, notification errors. Alert thresholds proposed: readiness failure 2min; payment/ack backlog threatens provider deadline; QC oldest >36h; outbox lag >60s; answer failure >1%/5min. Tune from staging evidence.

Upgrade before real payments/live windows or when headroom fails. k6 covers start burst, worst-case dirty clients every 5s, retries, submit burst, worker backlog and full-duration run. Founder must choose concurrency; report measured throughput and bottlenecks, not theoretical guarantees. See TESTING and OPERATIONS.
