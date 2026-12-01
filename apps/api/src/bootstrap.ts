import * as Sentry from '@sentry/node';
import type { Ctx } from './context';
import { createPool } from './db/client';
import { devModeEnabled, loadEnv, type Env } from './env';
import type { JobQueue } from './jobs/types';
import { createLogger } from './lib/logger';
import { createProviders } from './providers';
import { createSources } from './sources';

/** server.ts and worker.ts call this: dev mode (demo login, public JWT secret) must never run in a deployed process. */
export function assertNotDevMode(env: Pick<Env, 'APP_ENV' | 'SUPABASE_URL'>): void {
  if (devModeEnabled(env)) {
    throw new Error('Refusing to start: local dev mode is active (APP_ENV=development and no SUPABASE_URL). Dev mode only runs through `pnpm dev` (src/dev.ts). Set APP_ENV and SUPABASE_URL for a real deployment.');
  }
}

/** dev.ts calls this: `pnpm dev` only runs with an explicit APP_ENV=development. */
export function assertDevEnv(source: Record<string, string | undefined> = process.env): void {
  const appEnv = source.APP_ENV?.trim() || undefined;
  if (appEnv !== 'development') {
    throw new Error(`Refusing to start \`pnpm dev\`: APP_ENV is ${appEnv ? `"${appEnv}"` : 'not set'}. Set APP_ENV=development in .env (copy .env.example); an unset APP_ENV means production.`);
  }
}

export function initSentry(env: Env) {
  if (env.SENTRY_DSN) Sentry.init({ dsn: env.SENTRY_DSN, environment: env.APP_ENV, tracesSampleRate: 0.05 });
}

export function createContext(jobs: JobQueue, envIn?: Env): Ctx {
  const env = envIn ?? loadEnv();
  const log = createLogger(env.LOG_LEVEL);
  initSentry(env);
  return {
    env,
    log,
    pool: createPool(env.DATABASE_URL),
    providers: createProviders(env, log),
    sources: createSources(env),
    jobs,
    now: () => new Date(),
    opsAlert: (message, extra) => {
      log.error({ ops: true, ...extra }, message);
      if (env.SENTRY_DSN) Sentry.captureMessage(message, { level: 'error', extra });
    },
  };
}

/** A queue that only allows sending; replaced by pg-boss once it has started. */
export class DeferredQueue implements JobQueue {
  target?: JobQueue;
  async send(...args: Parameters<JobQueue['send']>) {
    if (!this.target) throw new Error('job queue not started');
    return this.target.send(...args);
  }
}
