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

  /**
   * Outbox messages visible to the caller's account: recipient (push token, phone or email) belongs to
   * a user of that account. Everything else is hidden, so one dev token cannot read other accounts' messages.
   */
  const visibleItems = async (accountId: string) => {
    const items = outbox.list();
    const to = [...new Set(items.map((m) => m.to))];
    const rows = to.length
      ? await many<{ k: string; id: string; account_id: string }>(
          ctx.pool,
          `select d.push_token as k, d.user_id as id, u.account_id from devices d join users u on u.id = d.user_id where d.push_token = any($1)
           union all select u.phone_e164, u.id, u.account_id from users u where u.phone_e164 = any($1)
           union all select u.email, u.id, u.account_id from users u where u.email = any($1)`,
          [to],
        )
      : [];
    const mine = new Map<string, string>();
    for (const x of rows) if (x.account_id === accountId) mine.set(x.k, x.id);
    return items.filter((m) => mine.has(m.to)).map((m) => ({ ...m, recipient_user_id: mine.get(m.to) ?? null }));
  };

  r.get('/dev/outbox', { schema: hidden, preHandler: auth }, async (req) => ({ items: await visibleItems(req.actor!.accountId) }));

  r.delete('/dev/outbox', { schema: hidden, preHandler: auth }, async (req, reply) => {
    const ids = new Set((await visibleItems(req.actor!.accountId)).map((m) => m.id));
    outbox.removeWhere((m) => ids.has(m.id));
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
