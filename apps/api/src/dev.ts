import { assertDevEnv, createContext, DeferredQueue } from './bootstrap';
import { describeTarget, explainPostgisMissing, waitForDatabase } from './db/connect-check';
import { migrate } from './db/migrate';
import { seed } from './db/seed';
import { devModeEnabled, loadEnv, type Env } from './env';
import { buildApp } from './http/app';
import { PgBossQueue } from './jobs/queue';
import { startWorker } from './worker';

/** Where startup got to; decides how a failure is explained. */
type Phase = 'config' | 'database' | 'start' | 'listen';

function errorCode(err: unknown): string | undefined {
  const e = err as { code?: string; errors?: { code?: string }[] };
  return e.code ?? e.errors?.[0]?.code;
}

/** One readable block on stderr, then exit 1. tsx watch stays running and restarts the API after the next file change. */
function failStartup(reason: string, action: string): never {
  process.stderr.write(`\n✖ API failed to start: ${reason}\n  → ${action}\n\n`);
  process.exit(1);
}

function reportFailure(err: unknown, phase: Phase, env: Env | undefined): never {
  const msg = (err as Error)?.message ?? String(err);
  const code = errorCode(err);

  if (phase === 'listen' && env) {
    const { PORT: port, HOST: host } = env;
    if (code === 'EADDRINUSE') {
      failStartup(
        `Port ${port} is already in use`,
        `Stop the other program (see \`lsof -nP -iTCP:${port} -sTCP:LISTEN\`) or set PORT=<other> in .env; the web app then needs NEXT_PUBLIC_API_URL=http://localhost:<other>.`,
      );
    }
    if (code === 'EADDRNOTAVAIL') {
      failStartup(`Cannot listen on address ${host}`, `HOST=${host} is not an address of this machine. Set HOST=localhost in .env (or remove HOST) for local development.`);
    }
    failStartup(`Could not listen on ${host}:${port}`, `${msg}. Check PORT and HOST in .env.`);
  }

  if (phase === 'database' && env) {
    failStartup(`Cannot use the database at ${describeTarget(env.DATABASE_URL)}`, msg);
  }

  if (phase === 'config') {
    failStartup('Invalid configuration', msg);
  }

  if (err instanceof Error && err.stack) process.stderr.write(`${err.stack}\n`);
  failStartup(msg.split('\n')[0] ?? msg, 'Fix the problem shown above, then save a file in apps/api to restart the API (tsx watch does this automatically).');
}

/** `pnpm dev`: migrates, seeds, and runs the API and worker in one process. */
async function main() {
  const queue = new DeferredQueue();
  let env: Env | undefined;
  let phase: Phase = 'config';
  try {
    assertDevEnv(); // before loadEnv, so a missing APP_ENV gives this message and not the production variable list
    const cfg = loadEnv();
    env = cfg;
    const ctx = createContext(queue, cfg);

    phase = 'database';
    await waitForDatabase(ctx.pool, cfg.DATABASE_URL);
    await migrate(ctx.pool, (m) => ctx.log.info(m)).catch((err) => {
      throw explainPostgisMissing(err, cfg.DATABASE_URL);
    });
    await seed(ctx.pool);
    const boss = await PgBossQueue.start(cfg.DATABASE_URL, ctx.log);
    queue.target = boss;

    phase = 'start';
    await startWorker(ctx, boss);
    const app = await buildApp(ctx);

    phase = 'listen';
    await app.listen({ port: cfg.PORT, host: cfg.HOST });
    const mode = devModeEnabled(cfg) ? 'dev mode: demo login enabled' : 'dev mode: Supabase auth';
    process.stdout.write(`✔ API ready on http://localhost:${cfg.PORT} (${mode})\n`);
  } catch (err) {
    reportFailure(err, phase, env);
  }
}

main();
