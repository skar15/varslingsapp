import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Ctx } from '../../context';
import { devLogin, devSimulate } from '../../domain/dev';
import { devModeEnabled } from '../../env';
import { many } from '../../db/client';
import { requireUser } from '../auth';

const hidden = { hide: true, tags: ['dev'] };

/**
 * Local dev mode only: demo login, outbox, simulated warnings. Not registered at all unless
 * devModeEnabled(env) (APP_ENV=development and no SUPABASE_URL); tests prove 404 elsewhere.
 * Hidden from OpenAPI on purpose, so these routes never reach the generated client.
 */
export async function devRoutes(app: FastifyInstance, ctx: Ctx) {
  if (!devModeEnabled(ctx.env) || !ctx.providers.outbox) return;
  const outbox = ctx.providers.outbox;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const auth = requireUser(ctx);

  r.post('/dev/login', { schema: { ...hidden, body: z.object({ role: z.enum(['owner', 'delegate', 'member']) }) } },
    async (req) => devLogin(ctx, req.body.role));

  r.get('/dev/outbox', { schema: hidden, preHandler: auth }, async () => {
    const items = outbox.list();
    // Resolve the recipient user id from token, phone or email at read time (nothing is logged).
    const to = [...new Set(items.map((m) => m.to))];
    const rows = to.length
      ? await many<{ k: string; id: string }>(
          ctx.pool,
          `select d.push_token as k, d.user_id as id from devices d where d.push_token = any($1)
           union all select u.phone_e164, u.id from users u where u.phone_e164 = any($1)
           union all select u.email, u.id from users u where u.email = any($1)`,
          [to],
        )
      : [];
    const byTo = new Map(rows.map((x) => [x.k, x.id]));
    return { items: items.map((m) => ({ ...m, recipient_user_id: byTo.get(m.to) ?? null })) };
  });

  r.delete('/dev/outbox', { schema: hidden, preHandler: auth }, async (_req, reply) => {
    outbox.clear();
    return reply.code(204).send();
  });

  r.post('/dev/simulate', {
    schema: {
      ...hidden,
      body: z.object({
        object_id: z.uuid(),
        event: z.string().min(1).max(40),
        source_level: z.enum(['yellow', 'orange', 'red']),
        msg_type: z.enum(['Alert', 'Update', 'Cancel']).optional(),
        references: z.array(z.string()).optional(),
      }),
    },
    preHandler: auth,
  }, async (req, reply) => reply.code(201).send(await devSimulate(ctx, req.actor!, req.body)));
}
