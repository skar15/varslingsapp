import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

// One env file for the whole repo: load the repo-root .env so EXPO_PUBLIC_* values can live there.
// Values that are already set (shell, EAS) win; a missing file is fine.
try {
  // Resolve from this file, not the working directory, so Expo started elsewhere (and EAS) still finds it.
  // Falls back to the cwd-based path when __dirname is not available.
  const rootEnv = typeof __dirname !== 'undefined'
    ? path.resolve(__dirname, '../../.env')
    : path.resolve(process.cwd(), '../../.env');
  process.loadEnvFile(rootEnv);
} catch {
  /* no root .env */
}

/** Environment-specific values are injected at build time (EAS env), never committed. */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  extra: {
    ...config.extra,
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? config.extra?.apiUrl,
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? config.extra?.supabaseUrl,
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? config.extra?.supabaseAnonKey,
    eas: { projectId: process.env.EAS_PROJECT_ID ?? config.extra?.eas?.projectId },
  },
});
