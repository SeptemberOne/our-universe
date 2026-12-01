import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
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
import { AppState, type AppStateStatus } from 'react-native';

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
import { resolveAmbientNativeSource } from './ambientMusicTrack';
import type { AmbientMusicContextValue } from './ambientMusicTypes';

const FADE_TICK_MS = 35;

const AmbientMusicContext = createContext<AmbientMusicContextValue | null>(null);

export function AmbientMusicProvider({ children }: { children: ReactNode }) {
  const [preferredEnabled, setPreferredEnabled] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [assetStatus, setAssetStatus] = useState<AmbientAssetStatus>('idle');

  const playerRef = useRef<AudioPlayer | null>(null);
  const fadeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioModeConfiguredRef = useRef(false);
  const operationIdRef = useRef(0);
  const mountedRef = useRef(true);
  const isPlayingRef = useRef(false);
  const preferredEnabledRef = useRef(false);
  const pausedForBackgroundRef = useRef(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    preferredEnabledRef.current = preferredEnabled;
  }, [isPlaying, preferredEnabled]);

  const cancelFade = useCallback(() => {
    if (fadeTimerRef.current !== null) {
      clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  }, []);

  const animateVolume = useCallback(
    (player: AudioPlayer, from: number, to: number, durationMs: number, onDone?: () => void) => {
      cancelFade();
      const startedAt = Date.now();

      fadeTimerRef.current = setInterval(() => {
        if (!mountedRef.current || playerRef.current !== player) {
          cancelFade();
          return;
        }

        const elapsedMs = Date.now() - startedAt;
        try {
          player.volume = computeFadeVolume({ from, to, elapsedMs, durationMs });
        } catch {
          cancelFade();
          return;
        }

        if (elapsedMs >= durationMs) {
          cancelFade();
          onDone?.();
        }
      }, FADE_TICK_MS);
    },
    [cancelFade],
  );

  const ensureAudioMode = useCallback(async () => {
    if (audioModeConfiguredRef.current) {
      return;
    }

    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        interruptionMode: 'mixWithOthers',
      });
      audioModeConfiguredRef.current = true;
    } catch {
      // Ignore if native audio mode configuration is unavailable in an environment.
    }
  }, []);

  const ensurePlayer = useCallback((): AudioPlayer | null => {
    if (playerRef.current) {
      return playerRef.current;
    }

    const source = resolveAmbientNativeSource();
    if (!source) {
      return null;
    }

    try {
      const player = createAudioPlayer(source, {
        updateInterval: 1000,
        keepAudioSessionActive: false,
      });
      player.loop = true;
      player.volume = 0;
      playerRef.current = player;
      return player;
    } catch {
      return null;
    }
  }, []);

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

    const appStateSubscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const player = playerRef.current;
      if (!player) {
        return;
      }

      if (nextState !== 'active') {
        if (isPlayingRef.current) {
          pausedForBackgroundRef.current = true;
          cancelFade();
          try {
            player.volume = 0;
            player.pause();
          } catch {
            // Ignore transient pause errors on backgrounding.
          }
        }
        return;
      }

      if (pausedForBackgroundRef.current && isPlayingRef.current) {
        pausedForBackgroundRef.current = false;
        try {
          player.volume = 0;
          player.play();
          animateVolume(player, 0, AMBIENT_MUSIC_TARGET_VOLUME, AMBIENT_MUSIC_FADE_IN_MS);
        } catch {
          setIsPlaying(false);
        }
      }
    });

    return () => {
      active = false;
      mountedRef.current = false;
      appStateSubscription.remove();
      cancelFade();
      if (playerRef.current) {
        try {
          playerRef.current.pause();
          playerRef.current.remove();
        } catch {
          // Ignore cleanup errors during root unmount.
        }
        playerRef.current = null;
      }
    };
  }, [animateVolume, cancelFade]);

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

    if (!nextPlaying) {
      pausedForBackgroundRef.current = false;
      isPlayingRef.current = false;
      setIsPlaying(false);
      const player = playerRef.current;
      if (player) {
        const startVolume = Math.min(player.volume, AMBIENT_MUSIC_TARGET_VOLUME);
        animateVolume(player, startVolume, 0, AMBIENT_MUSIC_FADE_OUT_MS, () => {
          if (operationIdRef.current === operationId) {
            try {
              player.pause();
            } catch {
              // Ignore pause errors on shutdown.
            }
          }
        });
      }
      return assetStatus;
    }

    setAssetStatus('loading');
    await ensureAudioMode();

    if (!mountedRef.current || operationIdRef.current !== operationId) {
      return 'idle';
    }

    const player = ensurePlayer();
    if (!player) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      setAssetStatus('missing');
      return 'missing';
    }

    cancelFade();
    pausedForBackgroundRef.current = false;

    try {
      player.loop = true;
      player.volume = 0;
      player.play();
      isPlayingRef.current = true;
      setAssetStatus('ready');
      setIsPlaying(true);
      animateVolume(player, 0, AMBIENT_MUSIC_TARGET_VOLUME, AMBIENT_MUSIC_FADE_IN_MS);
      return 'ready';
    } catch {
      cancelFade();
      isPlayingRef.current = false;
      setIsPlaying(false);
      setAssetStatus('error');
      return 'error';
    }
  }, [animateVolume, assetStatus, cancelFade, ensureAudioMode, ensurePlayer]);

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
