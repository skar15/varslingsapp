import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { type DevRole, devApi } from './dev';
import { secureStorage } from './secure-storage';

export const supabase = createClient(SUPABASE_URL || 'https://not-configured.invalid', SUPABASE_ANON_KEY || 'not-configured', {
  auth: { storage: secureStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

/** Dev mode: no Supabase configured, so sign in with the API's demo accounts (decision 014). */
export const devMode = SUPABASE_URL === '';

const DEV_TOKEN_KEY = 'varsling.dev-token';
const listeners = new Set<() => void>();

/** Notifies the session gate when the dev token changes (Supabase has its own listener). */
export function onDevSessionChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export async function accessToken(): Promise<string | null> {
  if (devMode) return secureStorage.getItem(DEV_TOKEN_KEY);
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function devSignIn(role: DevRole): Promise<void> {
  const { token } = await devApi.login(role);
  await secureStorage.setItem(DEV_TOKEN_KEY, token);
  listeners.forEach((fn) => fn());
}

export async function signOut(): Promise<void> {
  if (devMode) {
    await secureStorage.removeItem(DEV_TOKEN_KEY);
    listeners.forEach((fn) => fn());
    return;
  }
  await supabase.auth.signOut();
}

export function toE164(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '').replace(/^0047/, '+47');
  const withCc = digits.startsWith('+') ? digits : `+47${digits}`;
  return /^\+47\d{8}$/.test(withCc) ? withCc : null;
}
