// NOTE: devSimulate creates a global alert polygon, so it can notify other accounts' objects in the same area. Acceptable for local dev only.
import type { LocationInput, schemas } from '@varsling/shared';
import type { z } from 'zod';
import type { Ctx } from '../context';
import { one, withTx } from '../db/client';
import { devJwtSecret } from '../env';
import { unprocessable } from '../lib/errors';
import { signTestToken } from '../providers/auth';
import { createObject, getObjectRow } from './objects';
import { effectiveRole, type Actor } from './permissions';
import { simulateAlert } from './simulate';

/**
 * Local dev mode only (see devModeEnabled in env.ts): demo account, demo login and simulated warnings.
 * Routes in http/routes/dev.ts are not registered unless dev mode is active.
 */

export type DemoRole = 'owner' | 'delegate' | 'member';

export const DEMO_ACCOUNT_ID = 'd0000000-0000-4000-8000-000000000001';
export const DEMO_USERS: Record<DemoRole, { id: string; name: string; phone: string; email: string; token: string }> = {
  owner: { id: 'd0000000-0000-4000-8000-0000000000a1', name: 'Kari Nordmann', phone: '+4790000001', email: 'kari@example.invalid', token: 'ExponentPushToken[demo-owner]' },
  delegate: { id: 'd0000000-0000-4000-8000-0000000000a2', name: 'Ola', phone: '+4790000002', email: 'ola@example.invalid', token: 'ExponentPushToken[demo-delegate]' },
  member: { id: 'd0000000-0000-4000-8000-0000000000a3', name: 'Nina', phone: '+4790000003', email: 'nina@example.invalid', token: 'ExponentPushToken[demo-member]' },
};

const DAY_MS = 86_400_000;

function box(lon: number, lat: number, halfKm: number): [number, number][] {
  const dLat = halfKm / 111.32;
  const dLon = halfKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  return [[lon - dLon, lat - dLat], [lon + dLon, lat - dLat], [lon + dLon, lat + dLat], [lon - dLon, lat + dLat], [lon - dLon, lat - dLat]];
}

function demoObjects(now: Date): z.infer<typeof schemas.ObjectCreate>[] {
  const point = (lon: number, lat: number, place_label: string): LocationInput => ({ kind: 'point', geometry: { type: 'Point', coordinates: [lon, lat] }, place_label });
  return [
    { nickname: 'Bjørnvika', type_key: 'holiday_home', location: point(16.9946, 68.6806, 'Stræte, Grovfjord'), situations: [{ situation_key: 'wind', sensitivity: 'medium' }] },
    {
      nickname: 'Hjemme der vi bor', type_key: 'private_home', location: point(16.1194, 69.3143, 'Andenes'),
      situations: [{ situation_key: 'wind', sensitivity: 'high' }], status_key: 'exterior_work', status_until: new Date(now.getTime() + 7 * DAY_MS).toISOString(),
    },
    { nickname: 'Båten', type_key: 'boat', location: { kind: 'area', geometry: { type: 'Polygon', coordinates: [box(10.72, 59.9, 1)] }, place_label: 'Oslofjorden' } },
    { nickname: 'Uten plassering', type_key: 'caravan', location: { kind: 'none' } },
  ];
}

let inFlight: Promise<unknown> = Promise.resolve();

/** Idempotent: creates the demo account, users, devices and (once) the demo objects. Serialised so parallel logins cannot duplicate objects. */
export function ensureDemoAccount(ctx: Ctx): Promise<void> {
  const run = inFlight.then(() => doEnsure(ctx));
  inFlight = run.catch(() => undefined);
  return run;
}

async function doEnsure(ctx: Ctx): Promise<void> {
  await withTx(ctx.pool, async (db) => {
    await db.query(
      `insert into accounts(id, kind, legal_name, plan_key, status, stripe_customer_id, stripe_subscription_id)
       values ($1, 'person', 'Demo', 'familie', 'active', 'cus_demo', 'sub_demo')
       on conflict (id) do update set status = 'active', plan_key = 'familie', deleted_at = null, erased_at = null, past_due_since = null`,
      [DEMO_ACCOUNT_ID],
    );
    for (const [role, u] of Object.entries(DEMO_USERS) as [DemoRole, (typeof DEMO_USERS)[DemoRole]][]) {
      await db.query(
        `insert into users(id, account_id, role, can_manage_objects, name, email, phone_e164, phone_verified_at, locale)
         values ($1, $2, $3, $4, $5, $6, $7, now(), 'nb')
         on conflict (id) do update set account_id = $2, role = $3, can_manage_objects = $4, name = $5, email = $6, phone_e164 = $7,
           phone_verified_at = coalesce(users.phone_verified_at, now()), removed_at = null`,
        [u.id, DEMO_ACCOUNT_ID, role === 'owner' ? 'owner' : 'member', role === 'delegate', u.name, u.email, u.phone],
      );
      await db.query(
        `insert into devices(user_id, platform, push_token) values ($1, 'ios', $2)
         on conflict (push_token) do update set user_id = $1, disabled_at = null`,
        [u.id, u.token],
      );
    }
  });
  const existing = await one<{ n: number }>(ctx.pool, 'select count(*)::int as n from objects where account_id = $1 and deleted_at is null', [DEMO_ACCOUNT_ID]);
  if (existing!.n > 0) return;
  const owner = DEMO_USERS.owner;
  const actor: Actor = { id: owner.id, accountId: DEMO_ACCOUNT_ID, role: 'owner', canManageObjects: false, effective: effectiveRole('owner', false), locale: 'nb', name: owner.name };
  for (const input of demoObjects(ctx.now())) await createObject(ctx, actor, input);
}

export async function devLogin(ctx: Ctx, role: DemoRole) {
  await ensureDemoAccount(ctx);
  const u = DEMO_USERS[role];
  const token = await signTestToken(devJwtSecret(ctx.env), { sub: u.id, email: u.email, phone: u.phone });
  return { token, user_id: u.id, name: u.name, role };
}

export type DevSimulate = {
  object_id: string;
  event: string;
  source_level: 'yellow' | 'orange' | 'red';
  msg_type?: 'Alert' | 'Update' | 'Cancel';
  references?: string[];
};

/** Polygon about 10 km around a point, or around an area's bounding box plus a margin. */
export function polygonAround(geometry: { type: 'Point'; coordinates: number[] } | { type: 'Polygon'; coordinates: number[][][] }): [number, number][] {
  if (geometry.type === 'Point') return box(geometry.coordinates[0]!, geometry.coordinates[1]!, 10);
  const ring = geometry.coordinates[0]!;
  const lons = ring.map((p) => p[0]!);
  const lats = ring.map((p) => p[1]!);
  const margin = 0.1;
  const [w, e, s, n] = [Math.min(...lons) - margin, Math.max(...lons) + margin, Math.min(...lats) - margin, Math.max(...lats) + margin];
  return [[w, s], [e, s], [e, n], [w, n], [w, s]];
}

export async function devSimulate(ctx: Ctx, actor: Actor, input: DevSimulate) {
  const o = await getObjectRow(ctx, ctx.pool, actor, input.object_id);
  if (o.location_kind === 'none' || !o.geometry) throw unprocessable('object_has_no_location', 'the object has no location, so it cannot be warned about');
  return simulateAlert(ctx, {
    geometry: { type: 'Polygon', coordinates: [polygonAround(o.geometry as Parameters<typeof polygonAround>[0])] },
    event: input.event,
    source_level: input.source_level,
    msg_type: input.msg_type ?? 'Alert',
    references: input.references ?? [],
  });
}
