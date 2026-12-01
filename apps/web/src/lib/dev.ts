/**
 * Helper for the local dev mode routes under /v1/dev/*.
 *
 * This is the only place in the web app that calls the API without the generated api-client
 * (working rule 8). The dev routes are hidden from the OpenAPI document on purpose
 * (`schema.hide`), so that they can never end up in the client that ships to mobile and web
 * and so that production builds contain no trace of them. We reuse the client's ApiError so
 * that error handling stays the same.
 */
import { ApiError, type ProblemDetails } from '@varsling/api-client';
import { API_URL } from './env';
import { accessToken } from './supabase';

export type DevRole = 'owner' | 'delegate' | 'member';
export type DevLevel = 'yellow' | 'orange' | 'red';
export type DevMsgType = 'Alert' | 'Update' | 'Cancel';

export interface DevLoginResult { token: string; user_id: string; name: string; role: DevRole }
export interface DevOutboxItem {
  id: string;
  at: string;
  channel: 'push' | 'sms' | 'email';
  to: string;
  title: string | null;
  body: string;
  recipient_user_id: string | null;
}
export interface DevSimulateInput { object_id: string; event: string; source_level: DevLevel; msg_type?: DevMsgType; references?: string[] }
export interface DevSimulateResult { source_id: string; reference: string; alert_id: string | null }

async function devFetch<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const token = await accessToken();
  const res = await fetch(`${API_URL.replace(/\/$/, '')}/v1/dev${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let problem: ProblemDetails;
    try {
      problem = (await res.json()) as ProblemDetails;
    } catch {
      problem = { type: 'about:blank', title: res.statusText, status: res.status };
    }
    throw new ApiError(res.status, problem);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const devApi = {
  login: (role: DevRole) => devFetch<DevLoginResult>('POST', '/login', { role }),
  outbox: async () => (await devFetch<{ items: DevOutboxItem[] }>('GET', '/outbox')).items,
  clearOutbox: () => devFetch<void>('DELETE', '/outbox'),
  ping,
  simulate: (input: DevSimulateInput) => devFetch<DevSimulateResult>('POST', '/simulate', input),
};

/** Public health ping for the dev login card. Resolves true when the API answers 2xx, false on any network error. */
async function ping(): Promise<boolean> {
  try {
    return (await fetch(`${API_URL.replace(/\/$/, '')}/v1/health`, { method: 'GET' })).ok;
  } catch {
    return false;
  }
}

export const DEV_EVENTS = ['wind', 'gale', 'polarLow', 'rain', 'snow', 'blowingSnow', 'rainFlood', 'ice', 'icing', 'lightning', 'stormSurge', 'forestFire'] as const;
