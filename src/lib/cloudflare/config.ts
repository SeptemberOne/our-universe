export type BackendProvider = 'supabase' | 'cloudflare';

export interface CloudflareBackendConfig {
  readonly provider: BackendProvider;
  readonly apiBaseUrl: string | null;
}

export function readCloudflareBackendConfig(): CloudflareBackendConfig {
  const rawProvider = (process.env.EXPO_PUBLIC_BACKEND_PROVIDER ?? '').trim().toLowerCase();
  const rawUrl = (process.env.EXPO_PUBLIC_CLOUDFLARE_API_URL ?? '').trim().replace(/\/+$/, '');

  if (rawProvider === 'cloudflare' && rawUrl.startsWith('https://')) {
    return { provider: 'cloudflare', apiBaseUrl: rawUrl };
  }

  return { provider: 'supabase', apiBaseUrl: null };
}

export function isCloudflareBackendEnabled(): boolean {
  const cfg = readCloudflareBackendConfig();
  return cfg.provider === 'cloudflare' && cfg.apiBaseUrl !== null;
}
