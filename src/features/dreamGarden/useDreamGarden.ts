import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/features/auth/AuthContext';
import type { CoupleLoadStatus } from '@/features/auth/routeGuard';
import { useCouple } from '@/features/couple/CoupleContext';
import { createScopedRequestTracker } from '@/features/couple/coupleStateGuard';

import { normalizePlacementsToGrid } from './dreamGardenLogic';
import {
  fetchDreamGardenSnapshot,
  purchaseGardenDecoration,
  saveGardenPlacements,
  type DreamGardenResult,
} from './dreamGardenService';
import type {
  DreamGardenErrorKey,
  DreamGardenSnapshot,
  GardenDecorationId,
  GardenPlacement,
  PurchaseDecorationOutcome,
} from './types';

interface ScopedGardenState {
  readonly scopeKey: string;
  readonly status: CoupleLoadStatus;
  readonly snapshot: DreamGardenSnapshot | null;
  readonly errorKey: DreamGardenErrorKey | null;
  readonly purchasingId: GardenDecorationId | null;
  readonly isSavingPlacements: boolean;
}

export function useDreamGarden() {
  const { isConfigured, status: authStatus, user, sessionGeneration } = useAuth();
  const { snapshot: coupleSnapshot } = useCouple();
  const coupleId = coupleSnapshot?.couple?.id ?? null;

  const activeScopeKey =
    isConfigured && authStatus === 'authenticated' && user?.id && coupleId
      ? `${user.id}:${sessionGeneration}:${coupleId}`
      : null;

  const [scopedState, setScopedState] = useState<ScopedGardenState | null>(null);
  const trackerRef = useRef(createScopedRequestTracker());

  const loadGarden = useCallback(async (targetCoupleId: string, scopeKey: string) => {
    const token = trackerRef.current.beginRequest(scopeKey);
    if (!token) {
      return;
    }

    setScopedState((prev) => ({
      scopeKey,
      status: 'loading',
      snapshot: prev?.scopeKey === scopeKey ? prev.snapshot : null,
      errorKey: null,
      purchasingId: prev?.scopeKey === scopeKey ? prev.purchasingId : null,
      isSavingPlacements: prev?.scopeKey === scopeKey ? prev.isSavingPlacements : false,
    }));

    const result = await fetchDreamGardenSnapshot(targetCoupleId);
    if (!trackerRef.current.isCurrent(token)) {
      return;
    }

    if (result.ok) {
      const normalizedSnapshot: DreamGardenSnapshot = {
        ...result.data,
        placements: normalizePlacementsToGrid(result.data.placements),
      };
      setScopedState((prev) => ({
        scopeKey,
        status: 'loaded',
        snapshot: normalizedSnapshot,
        errorKey: null,
        purchasingId: prev?.scopeKey === scopeKey ? prev.purchasingId : null,
        isSavingPlacements: prev?.scopeKey === scopeKey ? prev.isSavingPlacements : false,
      }));
    } else {
      setScopedState((prev) => ({
        scopeKey,
        status: 'error',
        snapshot: prev?.scopeKey === scopeKey ? prev.snapshot : null,
        errorKey: result.errorKey,
        purchasingId: prev?.scopeKey === scopeKey ? prev.purchasingId : null,
        isSavingPlacements: prev?.scopeKey === scopeKey ? prev.isSavingPlacements : false,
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
      const result = await fetchDreamGardenSnapshot(targetCoupleId);
      if (!tracker.isCurrent(token)) {
        return;
      }

      if (result.ok) {
        setScopedState({
          scopeKey: targetScopeKey,
          status: 'loaded',
          snapshot: result.data,
          errorKey: null,
          purchasingId: null,
          isSavingPlacements: false,
        });
      } else {
        setScopedState({
          scopeKey: targetScopeKey,
          status: 'error',
          snapshot: null,
          errorKey: result.errorKey,
          purchasingId: null,
          isSavingPlacements: false,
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
    await loadGarden(coupleId, activeScopeKey);
  }, [activeScopeKey, coupleId, loadGarden]);

  const purchaseDecoration = useCallback(
    async (
      decorationId: GardenDecorationId,
    ): Promise<DreamGardenResult<PurchaseDecorationOutcome>> => {
      const targetCoupleId = coupleId;
      const targetScopeKey = activeScopeKey;
      if (!targetCoupleId || !targetScopeKey) {
        return { ok: false, errorKey: 'coupleRequired' };
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey ? { ...prev, purchasingId: decorationId } : prev,
      );

      const res = await purchaseGardenDecoration(decorationId);
      if (!trackerRef.current.isActiveScope(targetScopeKey)) {
        return res;
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey ? { ...prev, purchasingId: null } : prev,
      );

      if (res.ok) {
        await loadGarden(targetCoupleId, targetScopeKey);
      }

      return res;
    },
    [activeScopeKey, coupleId, loadGarden],
  );

  const savePlacements = useCallback(
    async (
      placements: readonly GardenPlacement[],
    ): Promise<DreamGardenResult<{ readonly count: number }>> => {
      const targetCoupleId = coupleId;
      const targetScopeKey = activeScopeKey;
      if (!targetCoupleId || !targetScopeKey) {
        return { ok: false, errorKey: 'coupleRequired' };
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey ? { ...prev, isSavingPlacements: true } : prev,
      );

      const res = await saveGardenPlacements(placements);
      if (!trackerRef.current.isActiveScope(targetScopeKey)) {
        return res;
      }

      setScopedState((prev) =>
        prev?.scopeKey === targetScopeKey ? { ...prev, isSavingPlacements: false } : prev,
      );

      if (res.ok) {
        await loadGarden(targetCoupleId, targetScopeKey);
      }

      return res;
    },
    [activeScopeKey, coupleId, loadGarden],
  );

  return useMemo(() => {
    if (!activeScopeKey) {
      return {
        status: 'idle' as CoupleLoadStatus,
        snapshot: null as DreamGardenSnapshot | null,
        errorKey: null as DreamGardenErrorKey | null,
        purchasingId: null as GardenDecorationId | null,
        isSavingPlacements: false,
        refresh,
        purchaseDecoration,
        savePlacements,
      };
    }

    const matchesScope = scopedState?.scopeKey === activeScopeKey;
    return {
      status: matchesScope ? scopedState.status : ('loading' as CoupleLoadStatus),
      snapshot: matchesScope ? scopedState.snapshot : null,
      errorKey: matchesScope ? scopedState.errorKey : null,
      purchasingId: matchesScope ? scopedState.purchasingId : null,
      isSavingPlacements: matchesScope ? scopedState.isSavingPlacements : false,
      refresh,
      purchaseDecoration,
      savePlacements,
    };
  }, [activeScopeKey, purchaseDecoration, refresh, savePlacements, scopedState]);
}
