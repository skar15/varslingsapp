export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
/** Kartverket topographic tiles (verify tile terms before launch). */
export const TILE_URL = process.env.NEXT_PUBLIC_TILE_URL ?? 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png';
/** Web dev mode: no Supabase configured. Sign-in then uses the API's /v1/dev/login (see lib/dev.ts). */
export const DEV_MODE = !SUPABASE_URL;
