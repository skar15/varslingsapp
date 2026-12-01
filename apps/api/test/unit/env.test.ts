import { describe, expect, it } from 'vitest';
import { assertDevEnv, assertNotDevMode } from '../../src/bootstrap';
import { devModeEnabled, EnvSchema, loadDbCliEnv, loadEnv } from '../../src/env';

describe('loadEnv', () => {
  it('treats empty values as unset so defaults apply (.env.example placeholders)', () => {
    const env = loadEnv({ APP_ENV: 'development', CLAIM_TOKEN_SECRET: '', SUPABASE_URL: '' });
    expect(env.CLAIM_TOKEN_SECRET).toBe(EnvSchema.parse({ APP_ENV: 'development' }).CLAIM_TOKEN_SECRET);
    expect(env.SUPABASE_URL).toBeUndefined();
  });

  it('treats whitespace-only values as unset', () => {
    const env = loadEnv({ APP_ENV: 'development', ADMIN_API_KEY: '   ' });
    expect(env.ADMIN_API_KEY).toBeUndefined();
  });

  it('still fails in production when required variables are missing', () => {
    expect(() => loadEnv({ APP_ENV: 'production' })).toThrow(/Missing required environment variables in production/);
  });

  it('fails closed: with nothing set it is production and throws on missing variables', () => {
    expect(() => loadEnv({})).toThrow(/Missing required environment variables in production/);
  });

  it('enables dev mode only for an explicit APP_ENV=development', () => {
    expect(devModeEnabled(loadEnv({ APP_ENV: 'development' }))).toBe(true);
    expect(devModeEnabled(loadEnv({ APP_ENV: 'development', SUPABASE_URL: 'https://x.supabase.co' }))).toBe(false);
  });

  it('defaults HOST to localhost in development and 0.0.0.0 elsewhere', () => {
    expect(loadEnv({ APP_ENV: 'development' }).HOST).toBe('localhost');
    expect(loadEnv({ APP_ENV: 'development', HOST: '0.0.0.0' }).HOST).toBe('0.0.0.0');
    expect(EnvSchema.parse({ APP_ENV: 'test' }).HOST).toBe('0.0.0.0');
  });

  it('db CLIs need only DATABASE_URL', () => {
    expect(loadDbCliEnv({ DATABASE_URL: 'postgres://x/y' }).DATABASE_URL).toBe('postgres://x/y');
    expect(() => loadDbCliEnv({})).not.toThrow();
  });
});

describe('start guards', () => {
  it('assertNotDevMode refuses dev mode (server and worker)', () => {
    expect(() => assertNotDevMode(loadEnv({ APP_ENV: 'development' }))).toThrow(/pnpm dev/);
    expect(() => assertNotDevMode(loadEnv({ APP_ENV: 'development', SUPABASE_URL: 'https://x.supabase.co' }))).not.toThrow();
    expect(() => assertNotDevMode(EnvSchema.parse({ APP_ENV: 'staging' }))).not.toThrow();
  });

  it('assertDevEnv demands an explicit APP_ENV=development', () => {
    expect(() => assertDevEnv({})).toThrow(/APP_ENV=development/);
    expect(() => assertDevEnv({ APP_ENV: 'development' })).not.toThrow();
  });
});
