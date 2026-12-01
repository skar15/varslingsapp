import { assertDevEnv, createContext, DeferredQueue } from './bootstrap';
import { loadEnv } from './env';
import { migrate } from './db/migrate';
import { seed } from './db/seed';
import { buildApp } from './http/app';
import { PgBossQueue } from './jobs/queue';
import { startWorker } from './worker';

/** `pnpm dev`: migrates, seeds, and runs the API and worker in one process. */
async function main() {
  const queue = new DeferredQueue();
  assertDevEnv(); // before loadEnv, so a missing APP_ENV gives this message and not the production variable list
  const env = loadEnv();
  const ctx = createContext(queue, env);
  await migrate(ctx.pool, (m) => ctx.log.info(m));
  await seed(ctx.pool);
  const boss = await PgBossQueue.start(ctx.env.DATABASE_URL, ctx.log);
  queue.target = boss;
  await startWorker(ctx, boss);
  const app = await buildApp(ctx);
  await app.listen({ port: ctx.env.PORT, host: ctx.env.HOST });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
