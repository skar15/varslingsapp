import { describe, expect, it } from 'vitest';
import { assertDevEnv, assertNotDevMode } from '../../src/bootstrap';
import { apiUrlPortWarning, databasePort, devModeEnabled, EnvSchema, loadDbCliEnv, loadEnv, portConflictError } from '../../src/env';

describe('port guards', () => {
  it('reads the database port from DATABASE_URL, defaulting to 5432', () => {
    expect(databasePort('postgres://postgres:postgres@localhost:5433/varsling')).toBe(5433);
    expect(databasePort('postgres://postgres:postgres@localhost/varsling')).toBe(5432);
    expect(databasePort('not a url')).toBeUndefined();
  });

  it('refuses PORT equal to the database port', () => {
    expect(portConflictError(5433, 'postgres://postgres:postgres@localhost:5433/varsling')).toBe(
      'PORT (5433) is the same as the database port in DATABASE_URL',
    );
  });

  it('refuses PORT=5432 when DATABASE_URL has no port (default 5432)', () => {
    expect(portConflictError(5432, 'postgres://postgres:postgres@localhost/varsling')).toMatch(/PORT \(5432\) is the same as the database port/);
  });

  it('allows a PORT that differs from the database port', () => {
    expect(portConflictError(4000, 'postgres://postgres:postgres@localhost:5432/varsling')).toBeUndefined();
  });

  it('warns when NEXT_PUBLIC_API_URL names another port than the API listens on', () => {
    expect(apiUrlPortWarning('http://localhost:4000', 4420)).toBe(
      '⚠ NEXT_PUBLIC_API_URL (http://localhost:4000) points to port 4000, but the API listens on 4420. The web app will not reach the API. Make them match in .env.',
    );
  });

  it('uses the scheme default port (80 http, 443 https) when the URL has none', () => {
    expect(apiUrlPortWarning('https://api.example.no', 4000)).toMatch(/points to port 443, but the API listens on 4000/);
    expect(apiUrlPortWarning('http://localhost', 4000)).toMatch(/points to port 80, but the API listens on 4000/);
    expect(apiUrlPortWarning('https://api.example.no', 443)).toBeUndefined();
  });

  it('is silent when the ports match or NEXT_PUBLIC_API_URL is unset', () => {
    expect(apiUrlPortWarning('http://localhost:4000', 4000)).toBeUndefined();
    expect(apiUrlPortWarning(undefined, 4000)).toBeUndefined();
    expect(apiUrlPortWarning('  ', 4000)).toBeUndefined();
  });
});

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
