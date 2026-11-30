import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/features/auth/AuthContext';
import type { CoupleLoadStatus } from '@/features/auth/routeGuard';
import { useCouple } from '@/features/couple/CoupleContext';
import { createScopedRequestTracker } from '@/features/couple/coupleStateGuard';
import type { MemoryPromptResult } from './memoryPromptLogic';
import {
  createMemoryPrompt,
  deleteMemoryPrompt,
  listMemoryPrompts,
  updateMemoryPrompt,
} from './memoryPromptService';
import type { MemoryPromptErrorKey, MemoryPromptRecord } from './types';

interface ScopedMemoryState {
  readonly scopeKey: string;
  readonly status: CoupleLoadStatus;
  readonly memories: readonly MemoryPromptRecord[];
  readonly errorKey: MemoryPromptErrorKey | null;
  readonly mutatingId: string | null;
}

export function useMemoryPrompts() {
  const { isConfigured, status: authStatus, user, sessionGeneration } = useAuth();
  const { snapshot } = useCouple();
  const coupleId = snapshot?.couple?.id ?? null;
  const userId = user?.id ?? null;

  const activeScopeKey =
    isConfigured && authStatus === 'authenticated' && userId && coupleId
      ? `${userId}:${sessionGeneration}:${coupleId}`
      : null;

  const [scopedState, setScopedState] = useState<ScopedMemoryState | null>(null);
  const trackerRef = useRef(createScopedRequestTracker());

  const loadMemories = useCallback(async (targetCoupleId: string, scopeKey: string) => {
    const token = trackerRef.current.beginRequest(scopeKey);
    if (!token) {
      return;
    }

    setScopedState((prev) => ({
      scopeKey,
      status: 'loading',
      memories: prev?.scopeKey === scopeKey ? prev.memories : [],
      errorKey: null,
      mutatingId: prev?.scopeKey === scopeKey ? prev.mutatingId : null,
    }));

    const result = await listMemoryPrompts(targetCoupleId);
    if (!trackerRef.current.isCurrent(token)) {
      return;
    }

    if (result.ok) {
      setScopedState((prev) => ({
        scopeKey,
        status: 'loaded',
        memories: result.data,
        errorKey: null,
        mutatingId: prev?.scopeKey === scopeKey ? prev.mutatingId : null,
      }));
    } else {
      setScopedState((prev) => ({
        scopeKey,
        status: 'error',
        memories: prev?.scopeKey === scopeKey ? prev.memories : [],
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
      const result = await listMemoryPrompts(targetCoupleId);
      if (!tracker.isCurrent(token)) {
        return;
      }

      if (result.ok) {
        setScopedState({
          scopeKey: targetScopeKey,
          status: 'loaded',
          memories: result.data,
          errorKey: null,
          mutatingId: null,
        });
      } else {
        setScopedState({
          scopeKey: targetScopeKey,
          status: 'error',
          memories: [],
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
    await loadMemories(coupleId, activeScopeKey);
  }, [activeScopeKey, coupleId, loadMemories]);

  const createMemory = useCallback(
    async (input: {
      readonly photoPath: string;
      readonly question: string;
      readonly answer: string;
    }): Promise<MemoryPromptResult<MemoryPromptRecord>> => {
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
        memories: prev?.scopeKey === targetScopeKey ? prev.memories : [],
        errorKey: prev?.scopeKey === targetScopeKey ? prev.errorKey : null,
        mutatingId: 'new',
      }));

      const result = await createMemoryPrompt({
        coupleId: targetCoupleId,
        userId: targetUserId,
        photoPath: input.photoPath,
        question: input.question,
        answer: input.answer,
      });

      if (!trackerRef.current.isActiveScope(targetScopeKey)) {
        return result;
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey
          ? {
              ...prev,
              status: result.ok ? 'loaded' : prev.status,
              memories: result.ok ? [result.data, ...prev.memories] : prev.memories,
              mutatingId: null,
            }
          : prev,
      );

      return result;
    },
    [activeScopeKey, coupleId, userId],
  );

  const updateMemory = useCallback(
    async (input: {
      readonly id: string;
      readonly photoPath: string;
      readonly question: string;
      readonly answer: string;
    }): Promise<MemoryPromptResult<MemoryPromptRecord>> => {
      const targetCoupleId = coupleId;
      const targetScopeKey = activeScopeKey;

      if (!targetCoupleId || !targetScopeKey) {
        return { ok: false, errorKey: 'coupleRequired' };
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey ? { ...prev, mutatingId: input.id } : prev,
      );

      const result = await updateMemoryPrompt({
        id: input.id,
        coupleId: targetCoupleId,
        photoPath: input.photoPath,
        question: input.question,
        answer: input.answer,
      });

      if (!trackerRef.current.isActiveScope(targetScopeKey)) {
        return result;
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey
          ? {
              ...prev,
              memories: result.ok
                ? prev.memories.map((item) => (item.id === result.data.id ? result.data : item))
                : prev.memories,
              mutatingId: null,
            }
          : prev,
      );

      return result;
    },
    [activeScopeKey, coupleId],
  );

  const deleteMemory = useCallback(
    async (id: string): Promise<MemoryPromptResult<null>> => {
      const targetCoupleId = coupleId;
      const targetScopeKey = activeScopeKey;

      if (!targetCoupleId || !targetScopeKey) {
        return { ok: false, errorKey: 'coupleRequired' };
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey ? { ...prev, mutatingId: id } : prev,
      );

      const result = await deleteMemoryPrompt({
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
              memories: result.ok
                ? prev.memories.filter((item) => item.id !== id)
                : prev.memories,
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
        memories: [] as readonly MemoryPromptRecord[],
        errorKey: null as MemoryPromptErrorKey | null,
        mutatingId: null as string | null,
        refresh,
        createMemory,
        updateMemory,
        deleteMemory,
      };
    }

    const matchesScope = scopedState?.scopeKey === activeScopeKey;
    return {
      status: matchesScope ? scopedState.status : ('loading' as CoupleLoadStatus),
      memories: matchesScope ? scopedState.memories : ([] as readonly MemoryPromptRecord[]),
      errorKey: matchesScope ? scopedState.errorKey : null,
      mutatingId: matchesScope ? scopedState.mutatingId : null,
      refresh,
      createMemory,
      updateMemory,
      deleteMemory,
    };
  }, [activeScopeKey, createMemory, deleteMemory, refresh, scopedState, updateMemory]);
}
