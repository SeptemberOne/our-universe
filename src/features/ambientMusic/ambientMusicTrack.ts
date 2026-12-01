export const AMBIENT_WEB_TRACK_PATH = '/audio/our-universe-ambient.mp3';
export const AMBIENT_NATIVE_ASSET_DOC_PATH = 'assets/audio/our-universe-ambient.mp3';

export const AMBIENT_TRACK_REQUIREMENTS = {
  style: 'Chinese-inspired calming instrumental',
  instruments: ['guzheng', 'bamboo flute (dizi)', 'soft strings', 'subtle atmospheric pads'],
  vocals: false,
  seamlessLoop: true,
  recommendedVolume: 0.28,
  webDropInPath: `public${AMBIENT_WEB_TRACK_PATH}`,
  nativeDropInPath: AMBIENT_NATIVE_ASSET_DOC_PATH,
} as const;

/**
 * Resolves the native audio source without breaking Metro bundling before the
 * original instrumental MP3 asset is added to the repository.
 *
 * Once you place an original/licensed file at:
 *   - Web:    public/audio/our-universe-ambient.mp3
 *   - Native: assets/audio/our-universe-ambient.mp3
 * uncomment the local require below (or configure EXPO_PUBLIC_AMBIENT_MUSIC_URL).
 */
export function resolveAmbientNativeSource(): string | number | null {
  const remoteUrl = process.env.EXPO_PUBLIC_AMBIENT_MUSIC_URL?.trim();
  if (remoteUrl) {
    return remoteUrl;
  }

  // Drop-in native asset hook (keep commented until assets/audio/our-universe-ambient.mp3 exists):
  // return require('../../../assets/audio/our-universe-ambient.mp3') as number;
  return null;
}
