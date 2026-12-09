import type { Database } from '@exam-prep/db';
import type { Environment } from '../config/env.js';
import { PostHogCapture } from '../providers/analytics/posthog.js';
import { SmtpEmail } from '../providers/email/smtp-email.js';
import { FirebaseAdminIdentity, parseServiceAccount } from '../providers/firebase/admin-identity.js';
import { AnthropicLlm } from '../providers/llm/anthropic.js';
import { ExpoPush } from '../providers/push/expo-push.js';
import { deleteIdentityHandler, finalizeDeletionsHandler, purchaseAnalyticsHandler } from './account.js';
import { checkQuestionHandler, checkTestHandler } from './ai-checks.js';
import { notificationHandler } from './notifications.js';
import { enqueue, JobRunner } from './runner.js';

/**
 * Background work: the job runner and its periodic schedule. Runs in the worker process
 * (worker.ts), inside the API (RUN_WORKER_IN_API), or on serverless hosts one bounded pass per
 * call (runOnce, from serverless.ts). Jobs are claimed with leases from the database queue, so
 * any number of copies is safe.
 */
export function createBackground(env: Environment, database: Database) {
  // Providers are optional: anything not configured is skipped and recorded, never fatal.
  const email = env.EMAIL_SMTP_URL && env.EMAIL_FROM ? new SmtpEmail(env.EMAIL_SMTP_URL, env.EMAIL_FROM) : null;
  const push = new ExpoPush(env.EXPO_ACCESS_TOKEN);
  const posthog = env.POSTHOG_API_KEY ? new PostHogCapture(env.POSTHOG_API_KEY, env.POSTHOG_HOST) : null;
  const llm = env.LLM_API_KEY ? new AnthropicLlm(env.LLM_API_KEY, env.LLM_MODEL) : null;
  const firebase = env.FIREBASE_SERVICE_ACCOUNT_JSON ? new FirebaseAdminIdentity(parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON)) : null;

  const runner = new JobRunner(database, {
    notify: notificationHandler({ db: database, push, email, webOrigin: env.PUBLIC_WEB_ORIGIN, brand: env.SELLER_LEGAL_NAME ?? 'MakeMePrepare' }),
    analytics: purchaseAnalyticsHandler(database, posthog),
    'account.finalize_deletions': finalizeDeletionsHandler(database),
    'account.delete_identity': deleteIdentityHandler(firebase),
    'ai.check_test': checkTestHandler(database, llm !== null),
    'ai.check_question': checkQuestionHandler({
      db: database,
      llm,
      priceInPerMTok: env.LLM_PRICE_INPUT_PER_MTOK_USD,
      priceOutPerMTok: env.LLM_PRICE_OUTPUT_PER_MTOK_USD,
      monthlyCapUsd: env.AI_MONTHLY_CAP_USD,
    }),
  });

  /** Periodic work is queued like any job; the hourly key keeps several workers from doubling it. */
  const schedule = async (): Promise<void> => {
    const hour = new Date().toISOString().slice(0, 13);
    await enqueue(database, 'account.finalize_deletions', hour, {});
  };

  let timer: NodeJS.Timeout | undefined;
  return {
    email,
    summary: `email ${email ? 'on' : 'off'}, analytics ${posthog ? 'on' : 'off'}, identity deletion ${firebase ? 'on' : 'off'}, AI ${llm ? `on (${env.LLM_MODEL})` : 'off'}`,
    async start(): Promise<void> {
      if (email) await email.verify().catch((e: unknown) => console.error(`Email provider check failed: ${e instanceof Error ? e.message : String(e)}`));
      await schedule();
      timer = setInterval(() => void schedule().catch(() => undefined), 15 * 60_000);
      runner.start();
    },
    async stop(): Promise<void> {
      clearInterval(timer);
      await runner.stop();
    },
    /** One bounded pass: queue periodic work, then run due jobs until none are left or the deadline. */
    async runOnce(deadline: number): Promise<number> {
      await schedule();
      return runner.drain(deadline);
    },
  };
}
