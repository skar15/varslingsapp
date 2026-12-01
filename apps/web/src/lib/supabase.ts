'use client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEV_MODE, SUPABASE_ANON_KEY, SUPABASE_URL } from './env';

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set');
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  }
  return client;
}

const DEV_TOKEN_KEY = 'varsling.dev.token';

/** Dev mode token from /v1/dev/login. localStorage can throw (private windows, blocked storage). */
export function getDevToken(): string | null {
  try {
    return window.localStorage.getItem(DEV_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setDevToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(DEV_TOKEN_KEY, token);
    else window.localStorage.removeItem(DEV_TOKEN_KEY);
  } catch {
    /* storage unavailable: the token only lives for this page load */
  }
}

export async function accessToken(): Promise<string | null> {
  if (DEV_MODE) return getDevToken();
  const { data } = await supabase().auth.getSession();
  return data.session?.access_token ?? null;
}

/** Signs out in both modes. In dev mode this clears the dev token and never touches Supabase. */
export async function signOut(): Promise<void> {
  if (DEV_MODE) setDevToken(null);
  else await supabase().auth.signOut();
}

/** Norwegian numbers only at launch: "912 34 567" -> "+4791234567". */
export function toE164(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '').replace(/^0047/, '+47');
  const withCc = digits.startsWith('+') ? digits : `+47${digits}`;
  return /^\+47\d{8}$/.test(withCc) ? withCc : null;
}
