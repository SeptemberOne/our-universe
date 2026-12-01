export const AMBIENT_MUSIC_STORAGE_KEY = 'our-universe:ambient-music-enabled';
export const AMBIENT_MUSIC_TARGET_VOLUME = 0.28;
export const AMBIENT_MUSIC_FADE_IN_MS = 1400;
export const AMBIENT_MUSIC_FADE_OUT_MS = 700;

export type AmbientMusicPreference = 'enabled' | 'disabled';

export type AmbientAssetStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error';

export type AmbientMusicVisualState = 'playing' | 'pending_tap' | 'muted';

export interface AmbientMusicToggleInput {
  isPlaying: boolean;
  preferredEnabled: boolean;
}

export interface AmbientMusicToggleResult {
  nextPlaying: boolean;
  nextPreference: AmbientMusicPreference;
}

export interface FadeVolumeInput {
  from: number;
  to: number;
  elapsedMs: number;
  durationMs: number;
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

export function parseAmbientMusicPreference(raw: string | null): AmbientMusicPreference {
  if (raw === 'enabled') {
    return 'enabled';
  }
  return 'disabled';
}

export function serializeAmbientMusicPreference(preference: AmbientMusicPreference): string {
  return preference === 'enabled' ? 'enabled' : 'disabled';
}

/**
 * Smooth ease-in-out cubic interpolation between two volume levels in [0, 1].
 */
export function computeFadeVolume({ from, to, elapsedMs, durationMs }: FadeVolumeInput): number {
  const safeFrom = clampVolume(from);
  const safeTo = clampVolume(to);

  if (durationMs <= 0 || elapsedMs >= durationMs) {
    return safeTo;
  }
  if (elapsedMs <= 0) {
    return safeFrom;
  }

  const progress = Math.max(0, Math.min(1, elapsedMs / durationMs));
  const eased =
    progress < 0.5
      ? 4 * progress * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 3) / 2;

  return clampVolume(safeFrom + (safeTo - safeFrom) * eased);
}

/**
 * Resolves the next playback and saved preference state on an explicit user tap.
 * Saved preference `'enabled'` does not auto-play on startup (respecting autoplay rules),
 * so tapping while paused explicitly starts playback rather than silently disabling it.
 */
export function resolveAmbientToggleAction({
  isPlaying,
}: AmbientMusicToggleInput): AmbientMusicToggleResult {
  if (isPlaying) {
    return {
      nextPlaying: false,
      nextPreference: 'disabled',
    };
  }

  return {
    nextPlaying: true,
    nextPreference: 'enabled',
  };
}

export function resolveAmbientVisualState({
  isPlaying,
  preferredEnabled,
}: AmbientMusicToggleInput): AmbientMusicVisualState {
  if (isPlaying) {
    return 'playing';
  }
  if (preferredEnabled) {
    return 'pending_tap';
  }
  return 'muted';
}
