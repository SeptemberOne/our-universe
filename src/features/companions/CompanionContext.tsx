import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type {
  MahjongCompanionAnchors,
  MahjongDialogueMessage,
} from '../mahjong/mahjongCompanion';
import type { ExclusionZone } from './types';

interface CompanionContextValue {
  readonly exclusionZones: readonly ExclusionZone[];
  readonly registerExclusionZone: (zone: ExclusionZone) => void;
  readonly unregisterExclusionZone: (id: string) => void;
  readonly mahjongAnchors: MahjongCompanionAnchors | null;
  readonly setMahjongAnchors: (anchors: MahjongCompanionAnchors | null) => void;
  readonly mahjongDialogue: MahjongDialogueMessage | null;
  readonly setMahjongDialogue: (dialogue: MahjongDialogueMessage | null) => void;
}

const CompanionContext = createContext<CompanionContextValue>({
  exclusionZones: [],
  registerExclusionZone: () => {},
  unregisterExclusionZone: () => {},
  mahjongAnchors: null,
  setMahjongAnchors: () => {},
  mahjongDialogue: null,
  setMahjongDialogue: () => {},
});

/**
 * Root-level provider holding optional screen exclusion zones so Luna & Sol
 * avoid overlapping critical interactive surfaces without coupling screens.
 */
export function CompanionProvider({ children }: { readonly children: ReactNode }) {
  const [zonesById, setZonesById] = useState<Readonly<Record<string, ExclusionZone>>>({});
  const [mahjongAnchors, setMahjongAnchorsState] = useState<MahjongCompanionAnchors | null>(null);
  const [mahjongDialogue, setMahjongDialogue] = useState<MahjongDialogueMessage | null>(null);

  const setMahjongAnchors = useCallback((anchors: MahjongCompanionAnchors | null) => {
    setMahjongAnchorsState((prev) => {
      if (
        prev &&
        anchors &&
        Math.abs(prev.boardTopY - anchors.boardTopY) < 2 &&
        Math.abs(prev.boardBottomY - anchors.boardBottomY) < 2 &&
        Math.abs(prev.hudBottomY - anchors.hudBottomY) < 2 &&
        Math.abs(prev.controlsTopY - anchors.controlsTopY) < 2
      ) {
        return prev;
      }
      if (!prev && !anchors) {
        return prev;
      }
      return anchors;
    });
  }, []);

  const registerExclusionZone = useCallback((zone: ExclusionZone) => {
    setZonesById((prev) => {
      const existing = prev[zone.id];
      if (
        existing &&
        existing.x === zone.x &&
        existing.y === zone.y &&
        existing.width === zone.width &&
        existing.height === zone.height
      ) {
        return prev;
      }
      return { ...prev, [zone.id]: zone };
    });
  }, []);

  const unregisterExclusionZone = useCallback((id: string) => {
    setZonesById((prev) => {
      if (!(id in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const exclusionZones = useMemo(() => Object.values(zonesById), [zonesById]);

  const value = useMemo<CompanionContextValue>(
    () => ({
      exclusionZones,
      registerExclusionZone,
      unregisterExclusionZone,
      mahjongAnchors,
      setMahjongAnchors,
      mahjongDialogue,
      setMahjongDialogue,
    }),
    [
      exclusionZones,
      mahjongAnchors,
      mahjongDialogue,
      registerExclusionZone,
      setMahjongAnchors,
      unregisterExclusionZone,
    ],
  );

  return <CompanionContext.Provider value={value}>{children}</CompanionContext.Provider>;
}

export function useCompanionContext(): CompanionContextValue {
  return useContext(CompanionContext);
}

/**
 * Optional hook for screens to declare an interactive exclusion rectangle that
 * Luna and Sol should steer clear of.
 */
export function useCompanionExclusionZone(
  id: string,
  rect: Omit<ExclusionZone, 'id'> | null,
): void {
  const { registerExclusionZone, unregisterExclusionZone } = useCompanionContext();

  useEffect(() => {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      unregisterExclusionZone(id);
      return;
    }
    registerExclusionZone({ id, ...rect });
    return () => {
      unregisterExclusionZone(id);
    };
  }, [id, rect, registerExclusionZone, unregisterExclusionZone]);
}
