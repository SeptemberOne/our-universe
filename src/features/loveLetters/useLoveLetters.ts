import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/features/auth/AuthContext';
import type { CoupleLoadStatus } from '@/features/auth/routeGuard';
import { useCouple } from '@/features/couple/CoupleContext';
import { createScopedRequestTracker } from '@/features/couple/coupleStateGuard';
import type { LoveLetterResult } from './loveLetterLogic';
import {
  createLoveLetter,
  deleteLoveLetter,
  listLoveLetters,
  updateLoveLetter,
} from './loveLetterService';
import type { LoveLetterErrorKey, LoveLetterRecord, OpenWhenPresetKey } from './types';

interface ScopedLettersState {
  readonly scopeKey: string;
  readonly status: CoupleLoadStatus;
  readonly letters: readonly LoveLetterRecord[];
  readonly errorKey: LoveLetterErrorKey | null;
  readonly mutatingId: string | null;
}

export function useLoveLetters() {
  const { isConfigured, status: authStatus, user, sessionGeneration } = useAuth();
  const { snapshot } = useCouple();
  const coupleId = snapshot?.couple?.id ?? null;
  const userId = user?.id ?? null;

  const activeScopeKey =
    isConfigured && authStatus === 'authenticated' && userId && coupleId
      ? `${userId}:${sessionGeneration}:${coupleId}`
      : null;

  const [scopedState, setScopedState] = useState<ScopedLettersState | null>(null);
  const trackerRef = useRef(createScopedRequestTracker());

  const loadLetters = useCallback(async (targetCoupleId: string, scopeKey: string) => {
    const token = trackerRef.current.beginRequest(scopeKey);
    if (!token) {
      return;
    }

    setScopedState((prev) => ({
      scopeKey,
      status: 'loading',
      letters: prev?.scopeKey === scopeKey ? prev.letters : [],
      errorKey: null,
      mutatingId: prev?.scopeKey === scopeKey ? prev.mutatingId : null,
    }));

    const result = await listLoveLetters(targetCoupleId);
    if (!trackerRef.current.isCurrent(token)) {
      return;
    }

    if (result.ok) {
      setScopedState((prev) => ({
        scopeKey,
        status: 'loaded',
        letters: result.data,
        errorKey: null,
        mutatingId: prev?.scopeKey === scopeKey ? prev.mutatingId : null,
      }));
    } else {
      setScopedState((prev) => ({
        scopeKey,
        status: 'error',
        letters: prev?.scopeKey === scopeKey ? prev.letters : [],
        errorKey: result.errorKey,
        mutatingId: prev?.scopeKey === scopeKey ? prev.mutatingId : null,
      }));
    }
  }, []);

  useEffect(() => {
    const tracker = trackerRef.current;
    tracker.setActiveScope(activeScopeKey);

    if (!coupleId || !activeScopeKey) {
      return () => {
        tracker.setActiveScope(null);
        setScopedState(null);
      };
    }

    const token = tracker.beginRequest(activeScopeKey);
    if (!token) {
      return () => {
        tracker.setActiveScope(null);
        setScopedState(null);
      };
    }

    const targetCoupleId = coupleId;
    const targetScopeKey = activeScopeKey;

    void (async () => {
      const result = await listLoveLetters(targetCoupleId);
      if (!tracker.isCurrent(token)) {
        return;
      }

      if (result.ok) {
        setScopedState({
          scopeKey: targetScopeKey,
          status: 'loaded',
          letters: result.data,
          errorKey: null,
          mutatingId: null,
        });
      } else {
        setScopedState({
          scopeKey: targetScopeKey,
          status: 'error',
          letters: [],
          errorKey: result.errorKey,
          mutatingId: null,
        });
      }
    })();

    return () => {
      tracker.setActiveScope(null);
      setScopedState(null);
    };
  }, [activeScopeKey, coupleId]);

  const refresh = useCallback(async () => {
    if (!coupleId || !activeScopeKey) {
      return;
    }
    await loadLetters(coupleId, activeScopeKey);
  }, [activeScopeKey, coupleId, loadLetters]);

  const createLetter = useCallback(
    async (input: {
      readonly title: string;
      readonly body: string;
      readonly letterType: string;
      readonly openWhenSelection?: OpenWhenPresetKey | 'custom' | null;
      readonly customOccasion?: string;
    }): Promise<LoveLetterResult<LoveLetterRecord>> => {
      const targetCoupleId = coupleId;
      const targetUserId = userId;
      const targetScopeKey = activeScopeKey;

      if (!targetCoupleId || !targetScopeKey) {
        return { ok: false, errorKey: 'coupleRequired' };
      }
      if (!targetUserId) {
        return { ok: false, errorKey: 'notAuthenticated' };
      }

      setScopedState((prev) => ({
        scopeKey: targetScopeKey,
        status: prev?.scopeKey === targetScopeKey ? prev.status : 'loaded',
        letters: prev?.scopeKey === targetScopeKey ? prev.letters : [],
        errorKey: prev?.scopeKey === targetScopeKey ? prev.errorKey : null,
        mutatingId: 'new',
      }));

      const result = await createLoveLetter({
        coupleId: targetCoupleId,
        authorId: targetUserId,
        title: input.title,
        body: input.body,
        letterType: input.letterType,
        openWhenSelection: input.openWhenSelection,
        customOccasion: input.customOccasion,
      });

      if (!trackerRef.current.isActiveScope(targetScopeKey)) {
        return result;
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey
          ? {
              ...prev,
              status: result.ok ? 'loaded' : prev.status,
              letters: result.ok ? [result.data, ...prev.letters] : prev.letters,
              mutatingId: null,
            }
          : prev,
      );

      return result;
    },
    [activeScopeKey, coupleId, userId],
  );

  const updateLetter = useCallback(
    async (input: {
      readonly id: string;
      readonly title: string;
      readonly body: string;
      readonly letterType: string;
      readonly openWhenSelection?: OpenWhenPresetKey | 'custom' | null;
      readonly customOccasion?: string;
    }): Promise<LoveLetterResult<LoveLetterRecord>> => {
      const targetCoupleId = coupleId;
      const targetScopeKey = activeScopeKey;

      if (!targetCoupleId || !targetScopeKey) {
        return { ok: false, errorKey: 'coupleRequired' };
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey ? { ...prev, mutatingId: input.id } : prev,
      );

      const result = await updateLoveLetter({
        id: input.id,
        coupleId: targetCoupleId,
        title: input.title,
        body: input.body,
        letterType: input.letterType,
        openWhenSelection: input.openWhenSelection,
        customOccasion: input.customOccasion,
      });

      if (!trackerRef.current.isActiveScope(targetScopeKey)) {
        return result;
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey
          ? {
              ...prev,
              letters: result.ok
                ? prev.letters.map((item) => (item.id === result.data.id ? result.data : item))
                : prev.letters,
              mutatingId: null,
            }
          : prev,
      );

      return result;
    },
    [activeScopeKey, coupleId],
  );

  const deleteLetter = useCallback(
    async (id: string): Promise<LoveLetterResult<null>> => {
      const targetCoupleId = coupleId;
      const targetScopeKey = activeScopeKey;

      if (!targetCoupleId || !targetScopeKey) {
        return { ok: false, errorKey: 'coupleRequired' };
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey ? { ...prev, mutatingId: id } : prev,
      );

      const result = await deleteLoveLetter({
        id,
        coupleId: targetCoupleId,
      });

      if (!trackerRef.current.isActiveScope(targetScopeKey)) {
        return result;
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey
          ? {
              ...prev,
              letters: result.ok
                ? prev.letters.filter((item) => item.id !== id)
                : prev.letters,
              mutatingId: null,
            }
          : prev,
      );

      return result;
    },
    [activeScopeKey, coupleId],
  );

  return useMemo(() => {
    if (!activeScopeKey) {
      return {
        status: 'idle' as CoupleLoadStatus,
        letters: [] as readonly LoveLetterRecord[],
        errorKey: null as LoveLetterErrorKey | null,
        mutatingId: null as string | null,
        refresh,
        createLetter,
        updateLetter,
        deleteLetter,
      };
    }

    const matchesScope = scopedState?.scopeKey === activeScopeKey;
    return {
      status: matchesScope ? scopedState.status : ('loading' as CoupleLoadStatus),
      letters: matchesScope ? scopedState.letters : ([] as readonly LoveLetterRecord[]),
      errorKey: matchesScope ? scopedState.errorKey : null,
      mutatingId: matchesScope ? scopedState.mutatingId : null,
      refresh,
      createLetter,
      updateLetter,
      deleteLetter,
    };
  }, [activeScopeKey, createLetter, deleteLetter, refresh, scopedState, updateLetter]);
}
