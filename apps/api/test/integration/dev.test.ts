import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { devModeEnabled } from '../../src/env';
import { createLogger } from '../../src/lib/logger';
import { createProviders } from '../../src/providers';
import { ExpoPushProvider } from '../../src/providers/push';
import { OutboxPushProvider } from '../../src/providers/outbox';
import { DEMO_USERS } from '../../src/domain/dev';
import { app, call, createAccount, makeCtx, resetDb, testEnv, type TestCtx } from '../helpers/ctx';

const ROUTES: [string, string, object?][] = [
  ['POST', '/v1/dev/login', { role: 'owner' }],
  ['GET', '/v1/dev/outbox'],
  ['DELETE', '/v1/dev/outbox'],
  ['POST', '/v1/dev/simulate', { object_id: '11111111-1111-4111-8111-111111111111', event: 'wind', source_level: 'yellow' }],
];

describe('dev routes are not registered outside dev mode', () => {
  const cases: [string, Parameters<typeof testEnv>[0]][] = [
    ['APP_ENV=production', { APP_ENV: 'production', SUPABASE_URL: 'https://x.supabase.co' }],
    ['APP_ENV=production without SUPABASE_URL', { APP_ENV: 'production' }],
    ['APP_ENV=staging', { APP_ENV: 'staging' }],
    ['APP_ENV=development with SUPABASE_URL set', { APP_ENV: 'development', SUPABASE_URL: 'https://x.supabase.co' }],
    ['APP_ENV=test', { APP_ENV: 'test' }],
  ];
  for (const [name, overrides] of cases) {
    it(`returns 404 with ${name}`, async () => {
      const env = testEnv(overrides);
      expect(devModeEnabled(env)).toBe(false);
      const a = await app(makeCtx({ env }));
      for (const [method, url, body] of ROUTES) {
        const res = await a.inject({ method: method as 'GET', url, payload: body });
        expect(res.statusCode, `${method} ${url}`).toBe(404);
      }
      await a.close();
    });
  }

  it('keeps the routes out of the OpenAPI document even in dev mode', async () => {
    const a = await app(makeCtx({ env: testEnv({ APP_ENV: 'development' }) }));
    const doc = a.swagger() as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths).filter((p) => p.includes('/dev/'))).toEqual([]);
    await a.close();
  });
});

describe('dev mode (APP_ENV=development, no SUPABASE_URL)', () => {
  let ctx: TestCtx;
  let a: Awaited<ReturnType<typeof app>>;
  beforeAll(async () => {
    await resetDb();
    ctx = makeCtx({ env: testEnv({ APP_ENV: 'development' }) });
    a = await app(ctx);
  });
  afterAll(async () => a.close());
  beforeEach(() => ctx.providers.outbox?.clear());

  const login = async (role: 'owner' | 'delegate' | 'member') => {
    const res = await call(a, null).post('/v1/dev/login', { role });
    expect(res.statusCode).toBe(200);
    return res.json() as { token: string; user_id: string; name: string; role: string };
  };

  it('is enabled', () => expect(devModeEnabled(ctx.env)).toBe(true));

  it('logs in idempotently and creates the demo account once', async () => {
    const owner = await login('owner');
    await login('owner');
    const delegate = await login('delegate');
    const member = await login('member');
    expect(owner.name).toBe('Kari Nordmann');
    expect(delegate.name).toBe('Ola');
    expect(member.name).toBe('Nina');
    // parallel logins cannot duplicate objects either
    await Promise.all([login('owner'), login('owner'), login('delegate')]);

    const me = await call(a, owner.token).get('/v1/me');
    expect(me.statusCode).toBe(200);
    expect(me.json().user.effective_role).toBe('owner');
    expect((await call(a, delegate.token).get('/v1/me')).json().user.effective_role).toBe('delegate');
    expect((await call(a, member.token).get('/v1/me')).json().user.effective_role).toBe('member');

    const counts = await ctx.pool.query(`select (select count(*)::int from accounts) as accounts, (select count(*)::int from users) as users,
      (select count(*)::int from objects) as objects, (select count(*)::int from devices) as devices`);
    expect(counts.rows[0]).toEqual({ accounts: 1, users: 3, objects: 4, devices: 3 });

    const objects = (await call(a, owner.token).get('/v1/objects')).json().items as { display_name: string; location_kind: string; status_key: string }[];
    expect(objects.map((o) => o.display_name).sort()).toEqual(['Bjørnvika', 'Båten', 'Hjemme der vi bor', 'Uten plassering']);
    expect(objects.find((o) => o.display_name === 'Uten plassering')?.location_kind).toBe('none');
    expect(objects.find((o) => o.display_name === 'Hjemme der vi bor')?.status_key).toBe('exterior_work');

    const account = (await call(a, owner.token).get('/v1/account')).json();
    expect(account.plan_key ?? account.plan?.key).toBe('familie');
  });

  it('requires a token for outbox and simulate', async () => {
    expect((await call(a, null).get('/v1/dev/outbox')).statusCode).toBe(401);
    expect((await call(a, null).delete('/v1/dev/outbox')).statusCode).toBe(401);
    expect((await call(a, 'garbage').post('/v1/dev/simulate', ROUTES[3]![2])).statusCode).toBe(401);
  });

  it('simulates a warning, pushes land in the outbox, update and cancel work', async () => {
    const owner = await login('owner');
    const objects = (await call(a, owner.token).get('/v1/objects')).json().items as { id: string; display_name: string }[];
    const bjornvika = objects.find((o) => o.display_name === 'Bjørnvika')!;

    const sim = await call(a, owner.token).post('/v1/dev/simulate', { object_id: bjornvika.id, event: 'wind', source_level: 'yellow' });
    expect(sim.statusCode).toBe(201);
    const first = sim.json() as { reference: string; alert_id: string | null };
    expect(first.reference).toContain('simulator@varslingsapp');
    expect(first.alert_id).toBeTruthy();
    await ctx.drain();

    const detail = (await call(a, owner.token).get(`/v1/objects/${bjornvika.id}`)).json();
    expect(detail.light).toBe('yellow');

    const outbox = (await call(a, owner.token).get('/v1/dev/outbox')).json().items as { channel: string; title: string | null; body: string; recipient_user_id: string | null }[];
    expect(outbox.length).toBeGreaterThan(0);
    expect(outbox.some((m) => m.channel === 'push' && m.recipient_user_id === owner.user_id)).toBe(true);
    expect(outbox.some((m) => m.body.includes('Bjørnvika') || m.title?.includes('Bjørnvika'))).toBe(true);

    const upd = await call(a, owner.token).post('/v1/dev/simulate', { object_id: bjornvika.id, event: 'wind', source_level: 'red', msg_type: 'Update', references: [first.reference] });
    expect(upd.statusCode).toBe(201);
    await ctx.drain();
    expect((await call(a, owner.token).get(`/v1/objects/${bjornvika.id}`)).json().light).toBe('red');

    const cancel = await call(a, owner.token).post('/v1/dev/simulate', { object_id: bjornvika.id, event: 'wind', source_level: 'red', msg_type: 'Cancel', references: [upd.json().reference] });
    expect(cancel.statusCode).toBe(201);
    await ctx.drain();
    expect((await call(a, owner.token).get(`/v1/objects/${bjornvika.id}`)).json().light).toBe('none');

    expect((await call(a, owner.token).delete('/v1/dev/outbox')).statusCode).toBe(204);
    expect((await call(a, owner.token).get('/v1/dev/outbox')).json().items).toEqual([]);
  });

  it('returns 422 for an object without location and 404 for another account\'s object', async () => {
    const owner = await login('owner');
    const objects = (await call(a, owner.token).get('/v1/objects')).json().items as { id: string; display_name: string }[];
    const none = objects.find((o) => o.display_name === 'Uten plassering')!;
    const res = await call(a, owner.token).post('/v1/dev/simulate', { object_id: none.id, event: 'wind', source_level: 'yellow' });
    expect(res.statusCode).toBe(422);
    const other = await call(a, owner.token).post('/v1/dev/simulate', { object_id: '11111111-1111-4111-8111-111111111111', event: 'wind', source_level: 'yellow' });
    expect(other.statusCode).toBe(404);
  });

  it('hides and keeps other accounts\' outbox messages', async () => {
    const owner = await login('owner');
    const other = await createAccount(ctx);
    // The test helper's phone sequence can collide with the demo phones, so give B a distinct number.
    await ctx.pool.query(`update users set phone_e164 = '+4799999999' where id = $1`, [other.owner.id]);
    const otherUser = (await ctx.pool.query('select phone_e164, email from users where id = $1', [other.owner.id])).rows[0] as { phone_e164: string; email: string };
    const outbox = ctx.providers.outbox!;
    outbox.add({ channel: 'sms', to: otherUser.phone_e164, title: null, body: 'for B (phone)' });
    outbox.add({ channel: 'email', to: otherUser.email, title: 's', body: 'for B (email)' });
    outbox.add({ channel: 'push', to: `ExponentPushToken[${other.owner.id}]`, title: 't', body: 'for B (push)' });
    outbox.add({ channel: 'email', to: 'nobody@example.invalid', title: 's', body: 'unresolvable' });
    outbox.add({ channel: 'sms', to: DEMO_USERS.owner.phone, title: null, body: 'for A' });

    const seenA = (await call(a, owner.token).get('/v1/dev/outbox')).json().items as { body: string }[];
    expect(seenA.map((m) => m.body)).toEqual(['for A']);
    expect((await call(a, owner.token).delete('/v1/dev/outbox')).statusCode).toBe(204);
    expect(outbox.list().map((m) => m.body).sort()).toEqual(['for B (email)', 'for B (phone)', 'for B (push)', 'unresolvable']);

    const seenB = (await call(a, other.owner).get('/v1/dev/outbox')).json().items as { body: string }[];
    expect(seenB.map((m) => m.body).sort()).toEqual(['for B (email)', 'for B (phone)', 'for B (push)']);
  });

  it('keeps only the last 200 outbox messages, newest first', async () => {
    const outbox = ctx.providers.outbox!;
    for (let i = 0; i < 205; i++) outbox.add({ channel: 'sms', to: '+4790000001', title: null, body: `m${i}` });
    const list = outbox.list();
    expect(list).toHaveLength(200);
    expect(list[0]!.body).toBe('m204');
    expect(list[199]!.body).toBe('m5');
  });
});

describe('push provider selection', () => {
  const log = createLogger('silent');
  it('uses the outbox in dev mode, real Expo with PUSH_PROVIDER=expo, and Expo outside dev mode', () => {
    expect(createProviders(testEnv({ APP_ENV: 'development' }), log).push).toBeInstanceOf(OutboxPushProvider);
    expect(createProviders(testEnv({ APP_ENV: 'development', PUSH_PROVIDER: 'expo' }), log).push).toBeInstanceOf(ExpoPushProvider);
    expect(createProviders(testEnv({ APP_ENV: 'staging' }), log).push).toBeInstanceOf(ExpoPushProvider);
    expect(createProviders(testEnv({ APP_ENV: 'development' }), log).outbox).toBeDefined();
    expect(createProviders(testEnv({ APP_ENV: 'staging' }), log).outbox).toBeUndefined();
  });
});

describe('CORS preflight', () => {
  const preflight = async (overrides: Parameters<typeof testEnv>[0], origin: string) => {
    const a = await app(makeCtx({ env: testEnv(overrides) }));
    const res = await a.inject({
      method: 'OPTIONS',
      url: '/v1/dev/login',
      headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' },
    });
    await a.close();
    return res.headers['access-control-allow-origin'];
  };

  it('allows any loopback origin and port in dev mode', async () => {
    for (const origin of ['http://localhost:3001', 'http://127.0.0.1:3000', 'http://[::1]:3002', 'http://localhost:3000']) {
      expect(await preflight({ APP_ENV: 'development' }, origin), origin).toBe(origin);
    }
  });

  it('still rejects non-loopback origins in dev mode', async () => {
    expect(await preflight({ APP_ENV: 'development' }, 'https://evil.example')).toBeUndefined();
    expect(await preflight({ APP_ENV: 'development' }, 'http://localhost.evil.example:3000')).toBeUndefined();
  });

  it('keeps CORS_ORIGINS only outside dev mode', async () => {
    const configs: Parameters<typeof testEnv>[0][] = [
      { APP_ENV: 'test' },
      { APP_ENV: 'production', SUPABASE_URL: 'https://x.supabase.co' },
      { APP_ENV: 'development', SUPABASE_URL: 'https://x.supabase.co' },
    ];
    for (const c of configs) {
      expect(await preflight(c, 'http://localhost:3001'), JSON.stringify(c)).toBeUndefined();
      expect(await preflight(c, 'http://localhost:3000'), JSON.stringify(c)).toBe('http://localhost:3000');
    }
  });
});
