# Local development

The API, worker and website run on your computer against a Supabase database. Nothing else is installed: no Docker and no local PostgreSQL (DECISIONS H7). Staging and production run on Vercel with Supabase (Mumbai); see [VERCEL](VERCEL.md). Mobile remains a standalone student demo.

## Prerequisites

Node **22.23.5** (`.node-version`), pnpm **11.13.1** and Git. On Windows use `pnpm.cmd` if PowerShell blocks `pnpm.ps1`; no execution-policy change is needed. Native Android needs Java/Android SDK; iOS compilation needs macOS/Xcode or EAS. Keep the repository on a path without spaces: the React Native Android CMake step fails otherwise (DECISIONS X1).

Use a **separate Supabase project for development** (free plan, Mumbai). Development seeds, test data and mistakes then never touch staging or production.

## First run

1. Create the development project in Supabase. Copy the **session pooler** connection string (port 5432) and download the CA certificate (Database settings > SSL) to a path outside the repository.
2. `pnpm install --frozen-lockfile` and `pnpm setup` (creates `.env` from `.env.example`; existing files are kept).
3. In `.env`: set `MIGRATION_DATABASE_URL` to the session-pooler string (owner `postgres.<ref>`) and `DATABASE_CA_CERT_PATH` to the certificate's full path.
4. `pnpm db:migrate`
5. Create the restricted roles: `OUTPUT_ENV_FILE=../../.env OUTPUT_PREFIX=DEV_ pnpm --filter @exam-prep/db provision-roles` (the path is relative to `packages/db`; the other settings come from `.env`). It appends `DEV_DATABASE_URL` and `DEV_WORKER_DATABASE_URL` to `.env` without printing them. Copy those two values into `DATABASE_URL` and `WORKER_DATABASE_URL`.
6. `pnpm db:seed`, then `pnpm dev`.

In PowerShell, set the two variables first: `$env:OUTPUT_ENV_FILE = "../../.env"; $env:OUTPUT_PREFIX = "DEV_"`.

| Role | Used by | Rights |
|---|---|---|
| `postgres.<ref>` | `db:migrate`, `db:seed` (`MIGRATION_DATABASE_URL`) | Owns the schema |
| `exam_app` | API (`DATABASE_URL`) | Row reads/writes only; cannot create, alter or drop tables |
| `exam_worker` | Worker and job passes (`WORKER_DATABASE_URL`) | Row reads/writes only |

`db:migrate` applies `packages/db/migrations/postgres` in one transaction under an advisory lock; a changed, already-applied migration is rejected. `db:seed` is idempotent and needs `APP_ENV=local` or `test`. `pnpm --filter @exam-prep/db seed:demo` adds the synthetic demo catalogue (the mobile demo's exams, examiner personas, series, 11 live tests and their questions, from `seeds/demo-catalogue.json`); it is idempotent, allowed on local/test, and on staging only with `APP_ENV=staging CONFIRM_DEMO_SEED=staging`. It creates no student accounts, purchases, entitlements or attempts.

Uploads (examiner files, KYC, imports) need object storage and a malware scanner. Neither is set up by default, so uploads are refused with a clear message and everything else works. To test uploads (and to run `pnpm test:browser`, which uploads for real), point the `STORAGE_*` settings at a development bucket (Cloudflare R2, [VERCEL](VERCEL.md) "Uploads") and set `ANTIVIRUS_HOST`/`ANTIVIRUS_PORT` to a reachable ClamAV daemon.

`dev` builds server dependencies before starting API, worker and web. The API TypeScript watcher recompiles the server graph; Node watchers restart API and worker independently. Mobile starts separately with `pnpm --filter @exam-prep/mobile start` (development client), or `pnpm --filter @exam-prep/mobile exec expo start --go` for the existing Expo Go demo. Current device testing is Expo Go on a physical iPhone on the same Wi-Fi: set `EXPO_PUBLIC_API_BASE_URL` in `apps/mobile/.env` to the computer's LAN address and allow port 3001 through the Windows firewall.

## Local endpoints

| Service | Address |
|---|---|
| Web | http://localhost:3000 |
| API | http://localhost:3001 (domain routes use `/v1`) |
| Worker health | http://localhost:3002/health/ready |

API/web development listeners can be reached from devices through the host LAN address and appropriate firewall rules. Android emulators use `10.0.2.2` for the host.

## Supabase staging

Supabase is used as a database only: Supabase Auth and Edge Functions are unused, and the Data API must stay disabled so the NestJS API is the only path to data.

| Setting | Supabase connection |
|---|---|
| `DATABASE_URL` (API) | Transaction pooler, port 6543 |
| `WORKER_DATABASE_URL`, `MIGRATION_DATABASE_URL` | Session pooler, port 5432 |
| `DATABASE_CA_CERT_PATH` | CA certificate downloaded from the Supabase dashboard (Database settings, SSL) |

On Vercel, the API and its job passes both use the transaction pooler (6543), and the certificate is given as text in `DATABASE_CA_CERT` (DECISIONS H9). Direct connections are IPv6-only and are not used. Staging and production refuse to start without `DATABASE_CA_CERT_PATH`, so TLS always verifies the server certificate. Keep connection strings in the gitignored `.env` or the host's secret store; never commit them.

Provisioning a hosted database (done for staging on 19 November 2026):

1. Migrate with the owner (`postgres.<project-ref>`) session-pooler URL as `MIGRATION_DATABASE_URL` and `DATABASE_CA_CERT_PATH` set: `pnpm db:migrate`.
2. Create or rotate the restricted roles: `pnpm --filter @exam-prep/db provision-roles` with the same two variables plus `OUTPUT_ENV_FILE` and `OUTPUT_PREFIX` (for example `.env` and `STAGING_`). It generates passwords, writes `<PREFIX>DATABASE_URL` (exam_app, port 6543), `<PREFIX>WORKER_DATABASE_URL` (exam_worker, port 5432) and `<PREFIX>DATABASE_CA_CERT_PATH` into that file and never prints them. Re-running rotates both passwords.

Supabase enables row-level security on every new table (its `ensure_rls` event trigger). The migrator therefore keeps RLS on for every public table, everywhere, with one `exam_service_access` policy for `exam_app` and `exam_worker`; it reapplies this after every run. Provisioning also revokes Supabase's `anon` and `authenticated` access to public tables, so data stays closed even if the Data API is re-enabled. In the local `.env`, staging values use the `STAGING_` and `SUPABASE_` prefixes so they never replace the dev-project URLs.

### Keeping the free-plan project awake

Supabase pauses free-plan projects after about a week without activity. `.github/workflows/keep-supabase-awake.yml` runs daily (and on demand from the Actions tab). It runs `SELECT now()` as `exam_keepalive`, a login-only role with no access to any table, verifying TLS against the committed public Supabase root certificate in `.github/certs/`. It then calls the project's `/auth/v1/health` API endpoint with the public publishable key, because in November 2026 Supabase warned of inactivity while the database query alone was succeeding every three days.

- Create or rotate the role: `pnpm --filter @exam-prep/db provision-keepalive-role` with the owner `MIGRATION_DATABASE_URL`, `DATABASE_CA_CERT_PATH`, `OUTPUT_ENV_FILE` and `OUTPUT_PREFIX`; it writes `<PREFIX>KEEPALIVE_DATABASE_URL` without printing it.
- Copy that value into the repository secret `SUPABASE_KEEPALIVE_DATABASE_URL` (Settings, Secrets and variables, Actions). Rotating the role requires updating the secret.
- Add repository secrets `SUPABASE_KEEPALIVE_URL` (Project URL, `https://<project-ref>.supabase.co`) and `SUPABASE_KEEPALIVE_PUBLISHABLE_KEY` (publishable or legacy anon key, never the secret/service_role key) from Supabase Project Settings, API Keys.
- GitHub disables scheduled workflows after 60 days without repository activity; re-enable it from the Actions tab if that happens. A paid Supabase plan does not pause, so the workflow can be removed then.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm check:public-env
pnpm build
```

These need no database and are what CI runs on every push, with a secret scan. CI has no database: the project uses Supabase only.

The database integration tests (`pnpm test:int`) and the HTTP smoke test (`pnpm test:e2e`) need a PostgreSQL where they can create and drop throwaway databases, which a Supabase project does not allow safely. They stay in the repository but are not run in CI. Run them only against a disposable PostgreSQL, never against a Supabase project that holds data. `apps/api/test/integration/serverless.test.mjs` covers the Vercel entry and its job endpoint.

API `/health/live` is dependency-free. `/health/ready` returns 503 when PostgreSQL or the schema version is unavailable; responses never include connection details. Worker readiness also checks the job table.

## Troubleshooting

- Connection errors: check the pooler host and port (5432 session pooler for migrations, 6543 transaction pooler for the API and worker) and that `DATABASE_CA_CERT_PATH` points at the Supabase certificate.
- An older `.env` still points at `127.0.0.1`: replace the three database URLs as in "First run".
- A free Supabase project pauses after about a week without use; restore it from the Supabase dashboard.
- The old Docker volumes and the SQLite file under `data/` are no longer used; they were left in place, not converted or deleted.
- Invalid database URLs, ports/origins or production emulator flags fail application startup. Errors identify variable names without printing credentials.
- Upgrade local Node with your Node manager if it is below the engine range; installing dependencies does not upgrade it. On Windows: `winget install --id OpenJS.NodeJS.22 --version 22.23.5 --exact`.

## Development build and Google sign-in

Expo Go cannot load Google Sign-In, so Google needs a development build (`expo-dev-client`), built in the cloud with EAS from Windows. Email sign-in keeps working in Expo Go. The consent screen in **Testing** mode needs no product domain; add yourself as a test user. Publishing it for all students needs the domain with privacy and terms pages.

1. **Firebase** (project in `EXPO_PUBLIC_FIREBASE_PROJECT_ID`): Authentication > Sign-in method > Add provider > Google > Enable, set the support email, Save. Copy **Web client ID** from Web SDK configuration.
2. **Google Cloud** (same project): Google Auth Platform > Branding (app name, support and developer email); Audience > Test users > add the Gmail you will test with.
3. **Bundle ID**: choose it, because the OAuth clients are tied to it. Put it in `apps/mobile/.env` as `APP_BUNDLE_ID`.
4. **Firebase iOS app**: Project settings > Add app > iOS with that bundle ID; download `GoogleService-Info.plist` (keep it out of git). `CLIENT_ID` goes in `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `REVERSED_CLIENT_ID` in `GOOGLE_IOS_URL_SCHEME`.
5. **`apps/mobile/.env`**: set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `APP_BUNDLE_ID`, `GOOGLE_IOS_URL_SCHEME`.
6. **EAS** (needs a paid Apple Developer account for a physical iPhone), from `apps/mobile`:

```powershell
pnpm dlx eas-cli@latest login
pnpm dlx eas-cli@latest init --id 3036cec0-1fd4-4295-b0ed-765e950af6d8   # projectId is already in app.config.ts
pnpm dlx eas-cli@latest env:create --environment development --name APP_BUNDLE_ID --value <bundle id> --visibility plaintext
pnpm dlx eas-cli@latest env:create --environment development --name GOOGLE_IOS_URL_SCHEME --value <REVERSED_CLIENT_ID> --visibility plaintext
pnpm dlx eas-cli@latest device:create          # open the link on the iPhone, install the profile
pnpm dlx eas-cli@latest build --profile development --platform ios
```

The cloud build cannot read the gitignored `.env`, so the two build-time values must be EAS environment variables; a build without `GOOGLE_IOS_URL_SCHEME` stops with an error. The `EXPO_PUBLIC_` values reach the app from your local `.env` through Metro. Install the finished build from its link, enable Developer Mode on the iPhone (Settings > Privacy & Security), then run `pnpm --filter @exam-prep/mobile start` and open the installed app instead of Expo Go. Rebuild only when native packages or these build-time values change.

Android later: add the Android app in Firebase with the same package and the SHA-1 from `eas credentials`; the web client ID is enough in code.

## Website sign-in (local)

`apps/web/.env.local` (gitignored) holds the Firebase web config (`NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID`; same project as the app and the API's `FIREBASE_PROJECT_ID`) and `NEXT_PUBLIC_API_BASE_URL` (the API as the browser reaches it). The website's origin must be in the API's `CORS_ORIGINS` (local default `http://localhost:3000`). For Google on a deployed domain, add the domain under Firebase console > Authentication > Settings > Authorized domains; `localhost` is authorized by default. Firebase loads only on `/sign-in`, `/forgot-password`, `/onboarding` and `/account`.

