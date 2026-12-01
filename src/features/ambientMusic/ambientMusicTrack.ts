export const AMBIENT_WEB_TRACK_PATH = '/audio/our-universe-ambient.mp3';
export const AMBIENT_WEB_TRACK_VERSION = 'd258802c';
export const AMBIENT_WEB_TRACK_URL = `${AMBIENT_WEB_TRACK_PATH}?v=${AMBIENT_WEB_TRACK_VERSION}`;
export const AMBIENT_NATIVE_ASSET_DOC_PATH = 'assets/audio/our-universe-ambient.mp3';

export const AMBIENT_TRACK_REQUIREMENTS = {
  style: 'Chinese-inspired calming instrumental',
  instruments: ['guzheng', 'bamboo flute (dizi)', 'soft strings', 'subtle atmospheric pads'],
  vocals: false,
  seamlessLoop: true,
  recommendedVolume: 0.5,
  webDropInPath: `public${AMBIENT_WEB_TRACK_PATH}`,
  nativeDropInPath: AMBIENT_NATIVE_ASSET_DOC_PATH,
} as const;

/**
 * Resolves the native audio source for Expo / React Native (`expo-audio`).
 *
 * Connected assets:
 *   - Web:    public/audio/our-universe-ambient.mp3 (served at /audio/our-universe-ambient.mp3)
 *   - Native: assets/audio/our-universe-ambient.mp3
 */
export function resolveAmbientNativeSource(): string | number {
  const remoteUrl = process.env.EXPO_PUBLIC_AMBIENT_MUSIC_URL?.trim();
  if (remoteUrl) {
    return remoteUrl;
  }

  return require('../../../assets/audio/our-universe-ambient.mp3') as number;
}
