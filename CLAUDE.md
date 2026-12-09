# Exam Prep Marketplace: project instructions

## Current state and authority

Development foundation and mobile demo exist. Inspect implementation and PROJECT_STATUS before claiming domain features or verification.
Read `docs/DECISIONS.md` for precedence: latest explicit decisions in requirement.text override older draft sections and PRD conflicts. Preserve the original sources. Unresolved business policies are proposals, not approvals.
Use `docs/ROADMAP.md` and `docs/PROJECT_STATUS.md` to choose the next authorized milestone.

## Stack and boundaries

- pnpm workspaces, Turborepo, strict TypeScript.
- `apps/api`: NestJS HTTP and worker entry points; one modular monolith.
- `apps/web`: Next.js App Router; students, examiners, reviewer/admin sections.
- `apps/mobile`: Expo development builds, expo-router; students only.
- `packages/contracts`: Zod request/response contracts.
- `packages/engine`: pure TypeScript attempt reducer, timing, scoring functions.
- `packages/db`: `pg` with parameterized SQL, checksummed SQL migrations, PostgreSQL job table, seeds. PostgreSQL 17 with pg_trgm and btree_gin on Supabase only (Mumbai): a separate dev project for development, staging and production projects, database only. No local PostgreSQL, no Docker, no database in CI. See "PostgreSQL on Supabase" in DECISIONS.
- Hosting: one Vercel project with Services (root `vercel.json`): `web` at `/`, `api` (one Vercel Function) at `/api`, web calls api via binding `API_SERVICE_URL`; region bom1; jobs in bounded passes via `/api/v1/internal/jobs/run` (DECISIONS H6-H12). No Docker, Oracle or AWS.
- Object storage: S3-compatible adapter, Cloudflare R2 proposed (H10); malware scanner for Vercel open (H11).
- Auth: Firebase Google/email; Sign in with Apple deferred (DECISIONS A1, blocks App Store submission).
- Web payments: Razorpay. Mobile payments: Apple IAP and Google Play Billing.
- No Redis, Firestore, external search, embeddings, vector DB, fine-tuning, or OCR at launch.

## Invariants

1. AI only suggests; human-reviewed actions and audit records are required to change content or verdicts. AI failure cannot approve or reject a question.
2. Approved question and published paper versions are immutable. Corrections create versions and explicit rescore mappings.
3. Never expose keys or solutions through student paper payloads, bundles, assets, logs, or caches before authorized review. Staff authoring/review access is separately authorized.
4. Server decides entitlement, price, time, section eligibility, score, and payment status.
5. Money uses integer minor units; launch currency INR (paise). Ledger and audit records are append-only.
6. Mutations affecting admin/reviewer actions commit with audit records. Domain jobs use a transactional outbox and the PostgreSQL job table with leased claims.
7. Provider callbacks are untrusted until verified. Fulfilment, refunds, payout allocation, and job consumers are idempotent.
8. Durable answer persistence precedes UI confirmation. Never discard an answer on an ambiguous network response.
9. Backend SDKs stay behind `apps/api/src/providers/`; necessary client auth/billing SDKs stay behind client adapters. Never put privileged secrets on clients.
10. Do not merge accounts by matching email alone. Require authenticated provider linking.

## Workflow

- Inspect existing files first; work on one milestone or bounded task.
- Read scoped CLAUDE.md and relevant docs before editing that area.
- Check official compatibility docs before installing dependencies; pin resolved versions and lockfile in M0.
- Contract first, then migration/repository, service, controller, client, and meaningful tests.
- Schema changes include migration and DATA_MODEL update. Behavior changes include requirements/test updates.
- Keep controllers thin, SQL parameterized, and authorization inside services as well as route guards.
- Document a material architecture change in DECISIONS before introducing new infrastructure.
- Do not bypass a blocking business decision with invented values. Continue independent work.
- No production data, credentials, real payments, or public releases in fixtures or development.
- Finish with changed behavior, checks actually run, failures, and remaining blockers.

## Development commands

```text
pnpm install --frozen-lockfile
pnpm setup
pnpm db:migrate
pnpm db:seed
pnpm dev
pnpm --filter @exam-prep/mobile start
pnpm typecheck
pnpm lint
pnpm test
pnpm test:int
pnpm test:e2e
pnpm build
```

## Read on demand

| Task | Read |
|---|---|
| Bootstrap | docs/SETUP.md, docs/ARCHITECTURE.md |
| Schema/API/auth | docs/DATA_MODEL.md, docs/API_CONTRACTS.md, docs/SECURITY.md |
| Authoring/QC | docs/CONTENT_AUTHORING.md, docs/QC_PIPELINE.md |
| Attempt/results | docs/TEST_ENGINE.md, docs/RESULTS.md |
| Billing | docs/PAYMENTS.md |
| UI | SKILL.md, design-system/exam-prep-marketplace/MASTER.md, matching page override |
| Deployment | docs/VERCEL.md, docs/INFRA.md, docs/OPERATIONS.md, docs/LAUNCH_CHECKLIST.md |

Definition of done: acceptance criteria met; relevant tests, lint, typecheck and build pass; documentation/status updated. Report unavailable checks and remaining production milestones honestly.
