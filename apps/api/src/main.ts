import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createDatabase } from '@exam-prep/db';
import { AppModule } from './app.module.js';
import { configureHttpApp } from './http-app.js';

import { parseEnvironment } from './config/env.js';
import { createBackground } from './jobs/background.js';

async function bootstrap(): Promise<void> {
  const env = parseEnvironment(process.env);
  // rawBody: provider webhook signatures are computed over the original bytes.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableShutdownHooks();
  configureHttpApp(app, env);

  const port = env.API_PORT;
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}`);

  // Single-service hosting: run the worker's jobs inside this process (RUN_WORKER_IN_API).
  if (env.RUN_WORKER_IN_API) {
    const database = createDatabase(env.WORKER_DATABASE_URL ?? env.DATABASE_URL, { caCertPath: env.DATABASE_CA_CERT_PATH, caCert: env.DATABASE_CA_CERT, max: 4 });
    const background = createBackground(env, database);
    await background.start();
    console.log(`Background jobs running in the API; ${background.summary}`);
    const stop = () => void background.stop().then(() => database.end()).catch(() => undefined);
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
  }
}

await bootstrap();
