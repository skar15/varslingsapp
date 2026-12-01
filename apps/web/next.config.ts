import { fileURLToPath } from 'node:url';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

// One env file for the whole repo: Next itself only reads apps/web/.env*, so load the repo-root .env instead.
// - Next has already called loadEnvConfig for apps/web before it loads this file and @next/env caches that
//   result, so forceReload (4th argument) is required for the root files to be read. It re-reads from the
//   root directory only, so the repo-root .env replaces any apps/web/.env* files (keep one env file).
// - Variables already set in the shell, CI or e2e scripts are never overridden (they are in Next's initial env).
// - This file runs as an ES module (package.json has "type": "module"), so resolve the root from import.meta.url;
//   process.cwd() is apps/web only when started through the package scripts.
loadEnvConfig(fileURLToPath(new URL('../..', import.meta.url)), process.env.NODE_ENV !== 'production', undefined, true);

const config: NextConfig = {
  transpilePackages: ['@varsling/shared', '@varsling/api-client'],
  reactStrictMode: true,
  poweredByHeader: false,
  agentRules: false, // stops `next dev` from writing AGENTS.md into the repo
  async headers() {
    return [{ source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] }];
  },
};
export default config;
