import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  AMBIENT_MUSIC_FADE_IN_MS,
  AMBIENT_MUSIC_FADE_OUT_MS,
  AMBIENT_MUSIC_STORAGE_KEY,
  AMBIENT_MUSIC_TARGET_VOLUME,
  computeFadeVolume,
  parseAmbientMusicPreference,
  resolveAmbientToggleAction,
  resolveAmbientVisualState,
  serializeAmbientMusicPreference,
  type AmbientAssetStatus,
} from './ambientMusicLogic';
import { AMBIENT_WEB_TRACK_PATH } from './ambientMusicTrack';
import type { AmbientMusicContextValue } from './ambientMusicTypes';

const AmbientMusicContext = createContext<AmbientMusicContextValue | null>(null);

export function AmbientMusicProvider({ children }: { children: ReactNode }) {
  const [preferredEnabled, setPreferredEnabled] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [assetStatus, setAssetStatus] = useState<AmbientAssetStatus>('idle');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeRafRef = useRef<number | null>(null);
  const operationIdRef = useRef(0);
  const mountedRef = useRef(true);
  const isPlayingRef = useRef(false);
  const preferredEnabledRef = useRef(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    preferredEnabledRef.current = preferredEnabled;
  }, [isPlaying, preferredEnabled]);

  const cancelFade = useCallback(() => {
    if (fadeRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
  }, []);

  const animateVolume = useCallback(
    (audio: HTMLAudioElement, from: number, to: number, durationMs: number, onDone?: () => void) => {
      cancelFade();

      if (typeof requestAnimationFrame !== 'function' || typeof performance === 'undefined') {
        audio.volume = to;
        onDone?.();
        return;
      }

      const startedAt = performance.now();
      const step = (now: number) => {
        if (!mountedRef.current || audioRef.current !== audio) {
          fadeRafRef.current = null;
          return;
        }

        const elapsedMs = now - startedAt;
        audio.volume = computeFadeVolume({ from, to, elapsedMs, durationMs });

        if (elapsedMs < durationMs) {
          fadeRafRef.current = requestAnimationFrame(step);
        } else {
          fadeRafRef.current = null;
          onDone?.();
        }
      };

      fadeRafRef.current = requestAnimationFrame(step);
    },
    [cancelFade],
  );

  const ensureAudioElement = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return null;
    }

    if (audioRef.current) {
      return audioRef.current;
    }

    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = 0;

    audio.addEventListener('error', () => {
      if (!mountedRef.current) {
        return;
      }
      cancelFade();
      audio.volume = 0;
      setIsPlaying(false);
      setAssetStatus('missing');
    });

    audio.addEventListener('playing', () => {
      if (!mountedRef.current) {
        return;
      }
      setAssetStatus('ready');
    });

    audioRef.current = audio;
    return audio;
  }, [cancelFade]);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;

    async function hydratePreference() {
      try {
        const stored = await AsyncStorage.getItem(AMBIENT_MUSIC_STORAGE_KEY);
        if (!active) {
          return;
        }
        const parsed = parseAmbientMusicPreference(stored);
        setPreferredEnabled(parsed === 'enabled');
      } catch {
        // Keep disabled default if storage is unavailable.
      } finally {
        if (active) {
          setIsHydrated(true);
        }
      }
    }

    void hydratePreference();

    return () => {
      active = false;
      mountedRef.current = false;
      cancelFade();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
        audioRef.current = null;
      }
    };
  }, [cancelFade]);

  const toggleMusic = useCallback(async (): Promise<AmbientAssetStatus> => {
    const { nextPlaying, nextPreference } = resolveAmbientToggleAction({
      isPlaying: isPlayingRef.current,
      preferredEnabled: preferredEnabledRef.current,
    });

    const operationId = ++operationIdRef.current;
    preferredEnabledRef.current = nextPreference === 'enabled';
    setPreferredEnabled(nextPreference === 'enabled');

    try {
      await AsyncStorage.setItem(
        AMBIENT_MUSIC_STORAGE_KEY,
        serializeAmbientMusicPreference(nextPreference),
      );
    } catch {
      // Non-fatal: runtime toggle still works cleanly.
    }

    const audio = ensureAudioElement();
    if (!audio) {
      if (mountedRef.current) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        setAssetStatus('error');
      }
      return 'error';
    }

    if (!nextPlaying) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      const startVolume = Math.min(audio.volume, AMBIENT_MUSIC_TARGET_VOLUME);
      animateVolume(audio, startVolume, 0, AMBIENT_MUSIC_FADE_OUT_MS, () => {
        if (operationIdRef.current === operationId) {
          audio.pause();
        }
      });
      return assetStatus;
    }

    cancelFade();
    setAssetStatus('loading');

    const expectedSrcSuffix = AMBIENT_WEB_TRACK_PATH;
    if (!audio.getAttribute('src') || !audio.src.endsWith(expectedSrcSuffix)) {
      audio.src = AMBIENT_WEB_TRACK_PATH;
    }
    audio.loop = true;
    audio.volume = 0;

    try {
      await audio.play();
      if (!mountedRef.current || operationIdRef.current !== operationId) {
        return 'idle';
      }
      isPlayingRef.current = true;
      setAssetStatus('ready');
      setIsPlaying(true);
      animateVolume(audio, 0, AMBIENT_MUSIC_TARGET_VOLUME, AMBIENT_MUSIC_FADE_IN_MS);
      return 'ready';
    } catch {
      if (!mountedRef.current || operationIdRef.current !== operationId) {
        return 'idle';
      }
      cancelFade();
      audio.pause();
      audio.volume = 0;
      isPlayingRef.current = false;
      setIsPlaying(false);
      const mediaError = audio.error;
      const nextStatus: AmbientAssetStatus =
        mediaError && (mediaError.code === 4 || mediaError.code === 2) ? 'missing' : 'error';
      setAssetStatus(nextStatus);
      return nextStatus;
    }
  }, [animateVolume, assetStatus, cancelFade, ensureAudioElement]);

  const value = useMemo<AmbientMusicContextValue>(() => {
    const visualState = resolveAmbientVisualState({ isPlaying, preferredEnabled });
    return {
      isEnabled: isPlaying,
      isPlaying,
      preferredEnabled,
      isHydrated,
      assetStatus,
      visualState,
      toggleMusic,
    };
  }, [assetStatus, isHydrated, isPlaying, preferredEnabled, toggleMusic]);

  return <AmbientMusicContext.Provider value={value}>{children}</AmbientMusicContext.Provider>;
}

export function useAmbientMusic(): AmbientMusicContextValue {
  const ctx = useContext(AmbientMusicContext);
  if (!ctx) {
    throw new Error('useAmbientMusic must be used inside AmbientMusicProvider');
  }
  return ctx;
}
