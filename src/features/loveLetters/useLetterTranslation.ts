import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  detectLetterLanguage,
  getOppositeLanguage,
  isTranslationFresh,
  resolveDefaultReaderViewMode,
  resolveDisplayedLetterContent,
  resolveRetryForceRegenerate,
} from './letterTranslationLogic';
import { requestLetterTranslation } from './letterTranslationService';
import type {
  LetterLanguage,
  LetterViewMode,
  LoveLetterRecord,
  LoveLetterTranslationErrorKey,
  LoveLetterTranslationRecord,
} from './types';

interface CacheEntry {
  readonly status: 'ready' | 'error';
  readonly translation: LoveLetterTranslationRecord | null;
  readonly errorKey: LoveLetterTranslationErrorKey | null;
}

export function useLetterTranslation(input: {
  readonly letter: LoveLetterRecord;
  readonly appLanguage: LetterLanguage;
}) {
  const { letter, appLanguage } = input;

  const originalLanguage = useMemo(() => detectLetterLanguage(letter), [letter]);
  const targetLanguage = useMemo(
    () => getOppositeLanguage(originalLanguage),
    [originalLanguage],
  );
  const defaultViewMode = useMemo(
    () => resolveDefaultReaderViewMode(originalLanguage, appLanguage),
    [appLanguage, originalLanguage],
  );

  const scopeKey = `${letter.id}:${letter.updatedAt}:${appLanguage}`;
  const cacheKey = `${letter.id}:${targetLanguage}:${letter.updatedAt}`;

  const [userOverride, setUserOverride] = useState<{
    readonly scopeKey: string;
    readonly mode: LetterViewMode;
  } | null>(null);
  const [entries, setEntries] = useState<Readonly<Record<string, CacheEntry>>>({});
  const [retryingKey, setRetryingKey] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const inFlightKeysRef = useRef(new Set<string>());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const viewMode =
    userOverride?.scopeKey === scopeKey ? userOverride.mode : defaultViewMode;

  const setViewMode = useCallback(
    (nextMode: LetterViewMode) => {
      setUserOverride({ scopeKey, mode: nextMode });
    },
    [scopeKey],
  );

  const fetchAndStore = useCallback(
    async (
      targetCacheKey: string,
      targetLetter: LoveLetterRecord,
      targetLang: LetterLanguage,
      forceRegenerate: boolean,
    ) => {
      if (inFlightKeysRef.current.has(targetCacheKey)) {
        return;
      }

      inFlightKeysRef.current.add(targetCacheKey);
      let result: Awaited<ReturnType<typeof requestLetterTranslation>>;
      try {
        result = await requestLetterTranslation({
          letter: targetLetter,
          targetLanguage: targetLang,
          forceRegenerate,
        });
      } finally {
        inFlightKeysRef.current.delete(targetCacheKey);
      }

      if (!mountedRef.current) {
        return;
      }

      setRetryingKey((current) => (current === targetCacheKey ? null : current));

      if (result.ok) {
        setEntries((prev) => ({
          ...prev,
          [targetCacheKey]: {
            status: 'ready',
            translation: result.data,
            errorKey: null,
          },
        }));
      } else {
        setEntries((prev) => ({
          ...prev,
          [targetCacheKey]: {
            status: 'error',
            translation: null,
            errorKey: result.errorKey,
          },
        }));
      }
    },
    [],
  );

  const currentEntry = entries[cacheKey];

  useEffect(() => {
    if (viewMode !== 'translated' || currentEntry) {
      return;
    }

    const activeInFlight = inFlightKeysRef.current;
    if (activeInFlight.has(cacheKey)) {
      return;
    }

    activeInFlight.add(cacheKey);
    const targetKey = cacheKey;
    const targetLetter = letter;
    const targetLang = targetLanguage;

    void (async () => {
      try {
        const result = await requestLetterTranslation({
          letter: targetLetter,
          targetLanguage: targetLang,
          forceRegenerate: false,
        });

        if (!mountedRef.current) {
          return;
        }

        if (result.ok) {
          setEntries((prev) => ({
            ...prev,
            [targetKey]: {
              status: 'ready',
              translation: result.data,
              errorKey: null,
            },
          }));
        } else {
          setEntries((prev) => ({
            ...prev,
            [targetKey]: {
              status: 'error',
              translation: null,
              errorKey: result.errorKey,
            },
          }));
        }
      } finally {
        activeInFlight.delete(targetKey);
      }
    })();
  }, [cacheKey, currentEntry, letter, targetLanguage, viewMode]);

  const retryTranslation = useCallback(() => {
    if (inFlightKeysRef.current.has(cacheKey)) {
      return;
    }
    const forceRegenerate = resolveRetryForceRegenerate(currentEntry?.translation);
    setRetryingKey(cacheKey);
    void fetchAndStore(cacheKey, letter, targetLanguage, forceRegenerate);
  }, [cacheKey, currentEntry?.translation, fetchAndStore, letter, targetLanguage]);

  const freshTranslation =
    currentEntry?.status === 'ready' &&
    isTranslationFresh(currentEntry.translation, { updatedAt: letter.updatedAt })
      ? currentEntry.translation
      : null;

  const isTranslating =
    viewMode === 'translated' &&
    (retryingKey === cacheKey || currentEntry === undefined);

  const errorKey =
    viewMode === 'translated' && !isTranslating && currentEntry?.status === 'error'
      ? currentEntry.errorKey
      : null;

  const displayed = useMemo(
    () =>
      resolveDisplayedLetterContent({
        letter,
        viewMode,
        translation: freshTranslation,
      }),
    [freshTranslation, letter, viewMode],
  );

  return {
    originalLanguage,
    targetLanguage,
    viewMode,
    setViewMode,
    isTranslating,
    errorKey,
    retryTranslation,
    displayed,
  };
}
