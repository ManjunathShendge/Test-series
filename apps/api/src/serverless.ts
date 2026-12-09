import 'reflect-metadata';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { createDatabase, type Database } from '@exam-prep/db';
import { AppModule } from './app.module.js';
import { parseEnvironment, type Environment } from './config/env.js';
import { configureHttpApp } from './http-app.js';
import { createBackground } from './jobs/background.js';
import { AttemptFinalizer } from './modules/attempts/application/attempt-finalizer.js';
import { PublishScheduler } from './modules/qc/application/publish-scheduler.js';

/**
 * Vercel Function entry for the `api` service (api/index.mjs, root vercel.json). The Nest application is created once per instance and
 * reused across requests; it never listens on a port. Background jobs have no long-running
 * worker here, so they run in bounded passes:
 *
 * - `GET|POST /v1/internal/jobs/run` with `Authorization: Bearer <CRON_SECRET>`, called every
 *   minute by Supabase pg_cron (or Vercel Cron), as the safety net for retries and periodic work.
 *   It also runs the attempt deadline finalizer and scheduled publishing, whose in-process
 *   timers only fire while an instance happens to be awake;
 * - a short pass after each successful mutating request, so new work (emails, receipts) starts
 *   within seconds instead of waiting for the next scheduled call.
 */
type Handler = (req: IncomingMessage, res: ServerResponse) => void;
interface Ready {
  env: Environment;
  handle: Handler;
  /** Periodic database passes that a long-running server drives with timers. */
  ticks: () => Promise<void>;
}

export const JOBS_RUN_PATH = '/v1/internal/jobs/run';
/**
 * Public path prefix of the `api` service (root vercel.json rewrite `/api/(.*)`). Vercel passes
 * the original path, so it is removed here; calls over the website's service binding arrive
 * without it. Both reach the same routes: `/api/v1/...` publicly, `/v1/...` internally.
 */
export const PUBLIC_PATH_PREFIX = '/api';

/** Removes the public prefix from a request URL (path and query); other URLs are unchanged. */
export function stripPublicPrefix(url: string): string {
  if (url === PUBLIC_PATH_PREFIX) return '/';
  if (url.startsWith(`${PUBLIC_PATH_PREFIX}/`) || url.startsWith(`${PUBLIC_PATH_PREFIX}?`)) {
    const rest = url.slice(PUBLIC_PATH_PREFIX.length);
    return rest.startsWith('?') ? `/${rest}` : rest;
  }
  return url;
}
/** Scheduled pass: ends well inside a one-minute schedule and the function's maxDuration. */
const SCHEDULED_PASS_MS = 45_000;
/** Pass after a request: keeps the instance briefly; the scheduled pass catches anything left. */
const AFTER_REQUEST_PASS_MS = 15_000;

let ready: Promise<Ready> | undefined;
let jobs: { database: Database; background: ReturnType<typeof createBackground> } | undefined;
let running: Promise<number> | undefined;

function init(): Promise<Ready> {
  ready ??= (async () => {
    const env = parseEnvironment(process.env);
    // rawBody: provider webhook signatures are computed over the original bytes.
    const app = await NestFactory.create(AppModule, { rawBody: true, logger: ['error', 'warn'] });
    configureHttpApp(app, env);
    await app.init();
    const finalizer = app.get(AttemptFinalizer);
    const scheduler = app.get(PublishScheduler);
    return {
      env,
      handle: app.getHttpAdapter().getInstance() as Handler,
      ticks: async () => void (await Promise.all([finalizer.tick(), scheduler.tick()])),
    };
  })().catch((error: unknown) => {
    ready = undefined; // a failed start (for example the database briefly unreachable) retries next request
    throw error;
  });
  return ready;
}

/** Runs one bounded job pass; concurrent triggers in the same instance share it. */
export function runJobPass(env: Environment, budgetMs: number): Promise<number> {
  if (running) return running;
  jobs ??= (() => {
    const database = createDatabase(env.WORKER_DATABASE_URL ?? env.DATABASE_URL, {
      caCertPath: env.DATABASE_CA_CERT_PATH,
      caCert: env.DATABASE_CA_CERT,
      max: 2,
    });
    return { database, background: createBackground(env, database) };
  })();
  running = jobs.background.runOnce(Date.now() + budgetMs).finally(() => (running = undefined));
  return running;
}

/**
 * Keeps the function alive for work after the response, through the request context Vercel
 * provides (the mechanism behind `waitUntil` in @vercel/functions, read directly to avoid that
 * package's dependencies). Elsewhere the promise simply runs on.
 */
function waitUntil(promise: Promise<unknown>): void {
  const context = (globalThis as Record<symbol, { get?: () => { waitUntil?: (p: Promise<unknown>) => void } } | undefined>)[
    Symbol.for('@vercel/request-context')
  ];
  const guarded = promise.catch((error: unknown) => console.error(`job pass failed: ${error instanceof Error ? error.message : String(error)}`));
  context?.get?.()?.waitUntil?.(guarded);
}

function authorised(header: string | undefined, secret: string): boolean {
  if (!header?.startsWith('Bearer ')) return false;
  const a = createHash('sha256').update(header.slice('Bearer '.length)).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let app: Ready;
  try {
    app = await init();
  } catch (error) {
    console.error(`API start failed: ${error instanceof Error ? error.message : String(error)}`);
    json(res, 503, { error: { code: 'unavailable', message: 'The service is starting; retry shortly.' } });
    return;
  }
  const { env, handle, ticks } = app;
  req.url = stripPublicPrefix(req.url ?? '/');
  const path = req.url.split('?')[0]!.replace(/\/+$/, '');

  if (path === JOBS_RUN_PATH) {
    // Disabled (404) until CRON_SECRET is set; wrong or missing secrets get 401.
    if (!env.CRON_SECRET) return json(res, 404, { error: { code: 'not_found', message: 'Not found' } });
    if (req.method !== 'GET' && req.method !== 'POST') return json(res, 405, { error: { code: 'method_not_allowed', message: 'Use GET or POST' } });
    if (!authorised(req.headers.authorization, env.CRON_SECRET)) return json(res, 401, { error: { code: 'unauthorized', message: 'Unauthorized' } });
    try {
      // Finalizer and publisher log and swallow their own failures, so they never block jobs.
      const [ran] = await Promise.all([runJobPass(env, SCHEDULED_PASS_MS), ticks()]);
      return json(res, 200, { status: 'ok', ran });
    } catch (error) {
      console.error(`job pass failed: ${error instanceof Error ? error.message : String(error)}`);
      return json(res, 503, { error: { code: 'unavailable', message: 'Job pass failed; it will be retried.' } });
    }
  }

  if (req.method && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    res.once('finish', () => {
      if (res.statusCode < 400) waitUntil(runJobPass(env, AFTER_REQUEST_PASS_MS));
    });
  }
  handle(req, res);
}
