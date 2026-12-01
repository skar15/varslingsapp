/**
 * Helper for the local dev mode routes under /v1/dev/*.
 *
 * This is the only hand-written API call in the mobile app (working rule 8). The dev routes are
 * hidden from the OpenAPI document on purpose (`schema.hide`), so they are not in the generated
 * client and production builds contain no trace of them. The ApiError of the client is reused so
 * error handling stays the same. Only used when `devMode` (EXPO_PUBLIC_SUPABASE_URL empty).
 */
import { ApiError, type ProblemDetails } from '@varsling/api-client';
import { API_URL } from './config';

export type DevRole = 'owner' | 'delegate' | 'member';
export type DevLevel = 'yellow' | 'orange' | 'red';

export interface DevLoginResult { token: string; user_id: string; name: string; role: DevRole }
export interface DevSimulateInput { object_id: string; event: string; source_level: DevLevel }

async function devFetch<T>(path: string, body: unknown, token?: string | null): Promise<T> {
  const res = await fetch(`${API_URL.replace(/\/$/, '')}/v1/dev${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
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
  return (await res.json()) as T;
}

export const devApi = {
  login: (role: DevRole) => devFetch<DevLoginResult>('/login', { role }),
  simulate: (input: DevSimulateInput, token: string | null) => devFetch<{ source_id: string; reference: string; alert_id: string | null }>('/simulate', input, token),
};
