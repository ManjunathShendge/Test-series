import type { INestApplication } from '@nestjs/common';
import { buildRules, FixedWindowLimiter, rateLimit, securityHeaders } from './common/security/http-protection.js';
import type { Environment } from './config/env.js';

/** HTTP settings shared by the long-running server (main.ts) and the Vercel function (serverless.ts). */
export function configureHttpApp(app: INestApplication, env: Environment): void {
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  // Behind a load balancer, the client address comes from X-Forwarded-For (TRUST_PROXY_HOPS).
  const http = app.getHttpAdapter().getInstance() as { set(name: string, value: unknown): void; disable(name: string): void };
  http.disable('x-powered-by');
  if (env.TRUST_PROXY_HOPS > 0) http.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(securityHeaders(['staging', 'production'].includes(env.APP_ENV)));
  app.use(rateLimit(new FixedWindowLimiter(buildRules(env.INTERNAL_CALLER_TOKEN))));
  app.setGlobalPrefix('v1', { exclude: ['health/live', 'health/ready'] });
}
