# Deploying on Vercel

One Vercel project deploys the whole site from this repository, using Vercel Services (beta). The root `vercel.json` defines two services, both in the Mumbai region (`bom1`):

| Service | Folder | Public path | Notes |
|---|---|---|---|
| `web` | `apps/web` | Everything not under `/api` | Next.js. Calls `api` server-side through a binding (`API_SERVICE_URL`) |
| `api` | `apps/api` | `/api/*` | NestJS as one Vercel Function (`api/index.mjs` > `src/serverless.ts`) |

The database stays on Supabase (Mumbai). Background jobs run in short passes triggered every minute by Supabase. There is no server to maintain and no Docker. Decisions: DECISIONS H6-H12.

**Addresses.** Browsers and the mobile app use `https://<domain>/api/v1/...`. The API removes the `/api` prefix itself, so internal calls over the binding use `/v1/...`. Both reach the same routes. Health checks are at `/api/health/live` and `/api/health/ready`.

Vercel's free Hobby plan is for personal, non-commercial use only, so a paid marketplace needs the **Pro** plan.

## 1. Create the project

1. Vercel dashboard > **Add New > Project** > import this GitHub repository. Keep the **Root Directory** at the repository root; the root `vercel.json` defines the services.
2. **Settings > General > Node.js Version**: **22.x** (the repository's engine range).
3. **Environment Variables** (Production environment). They are shared by both services; server-only values never reach the browser unless their name starts with `NEXT_PUBLIC_`.

API:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `APP_ENV` | `production` (there is no staging, DECISIONS H13) |
| `PUBLIC_WEB_ORIGIN` | The site address, e.g. `https://makemeprepare.com` |
| `CORS_ORIGINS` | Same as above (the website is same-origin; this also covers other approved origins, comma-separated) |
| `TRUST_PROXY_HOPS` | `1` |
| `INTERNAL_CALLER_TOKEN` | A long random string (`openssl rand -base64 32`); also set as `API_INTERNAL_TOKEN` below |
| `FIREBASE_PROJECT_ID` | The Firebase project id |
| `DATABASE_URL` | Supabase **transaction pooler** (port 6543) URL for `exam_app`: the value of `PROD_DATABASE_URL` in your local `.env` |
| `WORKER_DATABASE_URL` | Supabase **transaction pooler** (port 6543) URL for `exam_worker`: the value of `PROD_WORKER_DATABASE_URL` |
| `DATABASE_POOL_MAX` | `3` |
| `DATABASE_CA_CERT` | The Supabase CA certificate as text: open the `.crt` file from Supabase (Database settings > SSL) and paste its whole contents |
| `CRON_SECRET` | A long random string (at least 32 characters); used again in step 2 |
| `EXAMINER_AGREEMENT_VERSION`, `EXAMINER_AGREEMENT_TEXT` | Owner-approved agreement (required when deployed) |
| Providers | Razorpay, email (Resend), PostHog, Firebase service account, AI: names and formats in `.env.example` |
| `STORAGE_*`, `ANTIVIRUS_*` | Optional; see "Uploads" below |

Website:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `/api/v1` (same origin) |
| `API_INTERNAL_TOKEN` | The API's `INTERNAL_CALLER_TOKEN` |
| `NEXT_PUBLIC_SITE_URL` | The site address |
| `SITE_INDEXABLE` | `true` for the production domain |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` | Firebase web app config |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | Optional analytics |

Never set `API_SERVICE_URL`: Vercel injects it at run time from the `web` > `api` binding. It does not exist during the build, so pages built ahead of time show the "try again" state until their first refresh (60 seconds).

4. **Deploy**. Then open `https://<deployment>/api/health/ready`; it should answer `{"status":"ok",...}`.
5. **Settings > Domains** > add the domain.
6. Firebase console > Authentication > Settings > **Authorized domains** > add the domain (and the `*.vercel.app` address if you test on it).

Database migrations never run on Vercel. Run them from a developer machine before deploying code that needs them (SETUP "Supabase staging").

## 2. Background jobs every minute (Supabase)

The API has no long-running worker on Vercel. Every minute, Supabase calls `POST /api/v1/internal/jobs/run` with the `CRON_SECRET`. Each call runs due jobs (emails, receipts, analytics, AI checks, account deletions) for up to 45 seconds, times out attempts past their deadline, and publishes scheduled tests. The API also runs a short pass right after each successful change, so most emails go out within seconds.

1. Supabase dashboard > **Integrations** > **Cron** > enable it (pg_cron), and **Database > Extensions** > enable **pg_net**.
2. SQL editor, replacing the two placeholders:

```sql
select vault.create_secret('<CRON_SECRET value>', 'jobs_cron_secret');

select cron.schedule(
  'run-jobs',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://<domain>/api/v1/internal/jobs/run',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'jobs_cron_secret')
    ),
    timeout_milliseconds := 55000
  );
  $$
);
```

3. Check it after a few minutes: `select status_code, content from net._http_response order by created desc limit 5;` should show `200` and `{"status":"ok","ran":...}`.

To rotate the secret: change `CRON_SECRET` in Vercel, redeploy, then `select vault.update_secret((select id from vault.secrets where name = 'jobs_cron_secret'), '<new value>');`.

Alternative on Vercel Pro: add `"crons": [{ "path": "/api/v1/internal/jobs/run", "schedule": "* * * * *" }]` at the top level of `vercel.json`. Vercel sends the same `Authorization: Bearer <CRON_SECRET>` header. Use one scheduler, not both; running both is safe but wasteful.

## 3. Mobile app

Set `EXPO_PUBLIC_API_BASE_URL` to `https://<domain>/api/v1` for the build profile that should use this API.

## Local check of the Vercel build

`vercel build` builds both services without deploying (Vercel CLI 68 or later; run `vercel link` first, or `vercel pull` for settings). `vercel dev` runs both services together and injects the binding. Packaged output built on Windows cannot be run directly: Vercel's packaging shim joins paths for Linux. The real build runs on Vercel's Linux machines.

## Uploads (examiner files and KYC)

Uploads need two things that Vercel does not provide. Until both are set, every upload is refused with a clear message and the rest of the site works.

- **Object storage**: any S3-compatible store with presigned URLs and bucket CORS rules. Proposed: Cloudflare R2 (DECISIONS H10, owner to confirm). Set `STORAGE_ENDPOINT` (`<account-id>.r2.cloudflarestorage.com`), `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_REGION=auto` and `STORAGE_BUCKET_PREFIX` (e.g. `mmp-prod-`). Create the buckets `<prefix>question-assets` and `<prefix>examiner-kyc` and add a CORS rule allowing `PUT` with `content-type` from the site origin.
- **Malware scanner**: a ClamAV daemon reachable at `ANTIVIRUS_HOST`/`ANTIVIRUS_PORT`. Vercel cannot run one. Open owner decision (DECISIONS H11).

## Updates and rollback

Every push to `main` deploys both services together. A bad deploy is undone from the project's **Deployments** page with **Instant Rollback**. Schema changes are forward-only: run the migration first, and keep the previous code compatible with it (INFRA "CI and release").

## Limits to know

- Vercel Services is in beta.
- Rate limits count per running instance, so on Vercel they are looser than on one server. Vercel Firewall rules can add a shared limit. Calls over the binding skip the Firewall; the website identifies them with `API_INTERNAL_TOKEN`.
- Function time limit is 60 seconds. No API request comes close today; long imports are the ones to watch.
- Razorpay webhooks rely on the raw request body for the signature. Point the Razorpay webhook at `https://<domain>/api/v1/webhooks/razorpay` and confirm with a test-mode webhook after the first deploy.
