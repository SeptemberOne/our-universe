import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { useAuth } from '@/features/auth/AuthContext';
import { useCompanionContext } from '@/features/companions/CompanionContext';
import type { CompanionAnimationState, CompanionId } from '@/features/companions/types';
import { claimGameStarReward } from '@/features/dreamGarden/dreamGardenService';
import type { StarRewardBannerState } from '@/features/dreamGarden/StarRewardBanner';
import { MahjongBoard, type MahjongBoardFloatingScore } from '@/features/mahjong/MahjongBoard';
import {
  getSpiritTurnDurations,
  type MahjongTurnPhase,
  pickSpiritMoveReactionKey,
} from '@/features/mahjong/mahjongCompanion';
import { MahjongGardenBackdrop } from '@/features/mahjong/MahjongGardenBackdrop';
import { MahjongHowToPlayModal } from '@/features/mahjong/MahjongHowToPlayModal';
import { MahjongScoreboardHud } from '@/features/mahjong/MahjongScoreboardHud';
import {
  fetchMahjongStats,
  fetchMahjongTutorialCompleted,
  recordMahjongStatsResult,
  saveMahjongTutorialCompleted,
} from '@/features/mahjong/mahjongStatsService';
import {
  advanceTutorialStep,
  createInitialTutorialProgress,
  createTutorialGameState,
  evaluateTutorialEvent,
  getTutorialStep,
  type MahjongPlayMode,
  type TutorialProgressState,
} from '@/features/mahjong/mahjongTutorial';
import {
  chooseHintPairForDifficulty,
  createInitialGardenSpiritState,
  createMahjongGameState,
  createPracticeGameState,
  determineMahjongWinner,
  diagnosePracticeSelectionIssue,
  isTileFree,
  requestMahjongHint,
  selectGardenSpiritMove,
  selectMahjongTile,
  shuffleRemainingMahjongTiles,
  stepGardenSpiritAi,
  undoMahjongMove,
} from '@/features/mahjong/mahjongEngine';
import {
  formatMahjongDuration,
  MahjongVictoryModal,
} from '@/features/mahjong/MahjongVictoryModal';
import type {
  GardenSpiritState,
  MahjongDifficulty,
  MahjongGameState,
  MahjongStatsRecord,
  MahjongTileKind,
} from '@/features/mahjong/types';
import { colors, fonts, layout, radius, spacing } from '@/theme/tokens';

const DIFFICULTIES: readonly MahjongDifficulty[] = ['gentle', 'clever', 'master'];

function makeSeed(): number {
  return Math.floor(Date.now() % 2147483647) || 1337;
}

export default function MahjongScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const { width: viewportWidth } = useWindowDimensions();
  const isNarrow = viewportWidth < 520;
  const reduceMotion = useReducedMotion() ?? false;
  const { setMahjongAnchors, setMahjongDialogue } = useCompanionContext();

  const [difficulty, setDifficulty] = useState<MahjongDifficulty>('clever');
  const [playMode, setPlayMode] = useState<MahjongPlayMode>('standard');
  const [turnPhase, setTurnPhase] = useState<MahjongTurnPhase>('player_turn');
  const [spiritSelectionStage, setSpiritSelectionStage] = useState<0 | 1 | 2>(0);
  const [spiritPreviewKinds, setSpiritPreviewKinds] = useState<
    readonly [MahjongTileKind, MahjongTileKind] | null
  >(null);
  const [spiritScoreEventId, setSpiritScoreEventId] = useState(0);
  const [playerFloatingScore, setPlayerFloatingScore] =
    useState<MahjongBoardFloatingScore | null>(null);
  const [comparedResults, setComparedResults] = useState(false);
  const [howToPlayVisible, setHowToPlayVisible] = useState(false);
  const [isFirstTimeIntro, setIsFirstTimeIntro] = useState(false);
  const [tutorialCompleted, setTutorialCompleted] = useState(true);
  const [tutorialProgress, setTutorialProgress] = useState<TutorialProgressState>(() =>
    createInitialTutorialProgress(),
  );
  const [roundGeneration, setRoundGeneration] = useState(0);
  const [roundCompletionId, setRoundCompletionId] = useState<string>(() => Crypto.randomUUID());
  const [game, setGame] = useState<MahjongGameState>(() =>
    createMahjongGameState({ seed: makeSeed(), difficulty: 'clever' }),
  );
  const [spirit, setSpirit] = useState<GardenSpiritState>(() =>
    createInitialGardenSpiritState(game.tiles, 'clever'),
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [rewardState, setRewardState] = useState<StarRewardBannerState>({ status: 'idle' });
  const [stats, setStats] = useState<MahjongStatsRecord | null>(null);
  const [stageHeight, setStageHeight] = useState(0);

  const claimedRoundRef = useRef<number | null>(null);
  const recordedStatsRoundRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const gameRef = useRef(game);
  const spiritRef = useRef(spirit);
  const dialogueSeqRef = useRef(0);
  const dialogueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spiritThinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spiritSelect2TimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spiritMoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scoreEventSeqRef = useRef(0);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    spiritRef.current = spirit;
  }, [spirit]);

  const clearSpiritTimers = useCallback(() => {
    if (spiritThinkTimerRef.current !== null) {
      clearTimeout(spiritThinkTimerRef.current);
      spiritThinkTimerRef.current = null;
    }
    if (spiritSelect2TimerRef.current !== null) {
      clearTimeout(spiritSelect2TimerRef.current);
      spiritSelect2TimerRef.current = null;
    }
    if (spiritMoveTimerRef.current !== null) {
      clearTimeout(spiritMoveTimerRef.current);
      spiritMoveTimerRef.current = null;
    }
  }, []);
  const layoutMetricsRef = useRef({
    safeY: 0,
    hudBottom: 0,
    stageY: 0,
    boardRelY: 0,
    boardH: 0,
    controlsTop: 0,
  });

  const speakCompanion = useCallback(
    (
      speaker: CompanionId,
      textKey: string,
      animation: CompanionAnimationState,
      persistent = false,
    ) => {
      if (dialogueTimerRef.current !== null) {
        clearTimeout(dialogueTimerRef.current);
        dialogueTimerRef.current = null;
      }
      dialogueSeqRef.current += 1;
      const id = dialogueSeqRef.current;
      setMahjongDialogue({ id, speaker, textKey, animation, persistent });
      if (!persistent) {
        dialogueTimerRef.current = setTimeout(() => {
          if (dialogueSeqRef.current === id) {
            setMahjongDialogue(null);
          }
        }, 3600);
      }
    },
    [setMahjongDialogue],
  );

  const syncMahjongAnchors = useCallback(() => {
    const m = layoutMetricsRef.current;
    if (m.boardH <= 0 || m.controlsTop <= 0) {
      return;
    }
    const boardTopY = m.safeY + m.stageY + m.boardRelY;
    setMahjongAnchors({
      hudBottomY: m.safeY + m.hudBottom,
      boardTopY,
      boardBottomY: boardTopY + m.boardH,
      controlsTopY: m.safeY + m.controlsTop,
    });
  }, [setMahjongAnchors]);

  const handleSafeLayout = useCallback(
    (e: LayoutChangeEvent) => {
      layoutMetricsRef.current.safeY = e.nativeEvent.layout.y;
      syncMahjongAnchors();
    },
    [syncMahjongAnchors],
  );

  const handleHudLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout;
      layoutMetricsRef.current.hudBottom = y + height;
      syncMahjongAnchors();
    },
    [syncMahjongAnchors],
  );

  const handleStageLayout = useCallback(
    (e: LayoutChangeEvent) => {
      layoutMetricsRef.current.stageY = e.nativeEvent.layout.y;
      const nextH = Math.round(e.nativeEvent.layout.height);
      setStageHeight((prev) => (Math.abs(prev - nextH) > 2 ? nextH : prev));
      syncMahjongAnchors();
    },
    [syncMahjongAnchors],
  );

  const handleBoardLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout;
      layoutMetricsRef.current.boardRelY = y;
      layoutMetricsRef.current.boardH = height;
      syncMahjongAnchors();
    },
    [syncMahjongAnchors],
  );

  const handleControlsLayout = useCallback(
    (e: LayoutChangeEvent) => {
      layoutMetricsRef.current.controlsTop = e.nativeEvent.layout.y;
      syncMahjongAnchors();
    },
    [syncMahjongAnchors],
  );

  useEffect(() => {
    return () => {
      if (dialogueTimerRef.current !== null) {
        clearTimeout(dialogueTimerRef.current);
      }
      clearSpiritTimers();
      setMahjongAnchors(null);
      setMahjongDialogue(null);
    };
  }, [clearSpiritTimers, setMahjongAnchors, setMahjongDialogue]);

  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    let active = true;
    void fetchMahjongStats(user?.id ?? null).then((loaded) => {
      if (active) {
        setStats(loaded);
      }
    });
    void fetchMahjongTutorialCompleted(user?.id ?? null).then((completed) => {
      if (!active) {
        return;
      }
      setTutorialCompleted(completed);
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Elapsed timer ticks once per second only during active standard play
  useEffect(() => {
    if (playMode !== 'standard' || game.status !== 'playing' || howToPlayVisible) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [game.status, howToPlayVisible, playMode]);

  // Clear pending AI turn timers if paused or leaving standard mode
  useEffect(() => {
    if (playMode !== 'standard' || game.status !== 'playing' || howToPlayVisible) {
      clearSpiritTimers();
    }
  }, [clearSpiritTimers, game.status, howToPlayVisible, playMode]);

  const triggerSpiritTurn = useCallback(
    (
      nextPlayerScore: number,
      nextPlayerMoves: number,
      lastBreakdown: MahjongGameState['lastMoveBreakdown'],
    ) => {
      const currentSpirit = spiritRef.current;
      if (currentSpirit.completed || currentSpirit.stuck) {
        setTurnPhase('player_turn');
        return;
      }

      clearSpiritTimers();
      setTurnPhase('spirit_thinking');
      const plannedPair = selectGardenSpiritMove(
        currentSpirit.tiles,
        currentSpirit.difficulty,
        currentSpirit.moves,
      );
      setSpiritPreviewKinds(plannedPair ? [plannedPair.tileA.kind, plannedPair.tileB.kind] : null);
      setSpiritSelectionStage(plannedPair ? 1 : 0);

      // Luna explains notable player scoring events or announces Spirit's turn
      if (lastBreakdown && lastBreakdown.revealBonus > 0) {
        speakCompanion('luna', 'mahjong.reactions.lunaUncoveredBonus', 'happy');
      } else if (lastBreakdown && lastBreakdown.baseReason !== 'pair') {
        speakCompanion('luna', 'mahjong.reactions.lunaSpecialPair', 'happy');
      } else if (nextPlayerMoves === 1) {
        speakCompanion('luna', 'mahjong.reactions.lunaMatched100', 'happy');
      } else {
        speakCompanion(
          'luna',
          nextPlayerMoves % 2 === 1
            ? 'mahjong.reactions.spiritTurnStart'
            : 'mahjong.reactions.spiritTurnWatch',
          'looking_at_partner',
        );
      }

      const { thinkingMs, moveDisplayMs } = getSpiritTurnDurations(difficulty, reduceMotion);
      const select2Delay = Math.max(80, Math.floor(thinkingMs * 0.55));

      spiritSelect2TimerRef.current = setTimeout(() => {
        if (plannedPair) {
          setSpiritSelectionStage(2);
        }
      }, select2Delay);

      spiritThinkTimerRef.current = setTimeout(() => {
        setSpiritSelectionStage(0);
        setSpiritPreviewKinds(null);
        const nextSpirit = stepGardenSpiritAi(spiritRef.current, elapsedRef.current);
        spiritRef.current = nextSpirit;
        setSpirit(nextSpirit);
        setSpiritScoreEventId((prev) => prev + 1);
        setTurnPhase('spirit_moving');

        const nextRemaining = nextSpirit.tiles.reduce((acc, t) => acc + (t.removed ? 0 : 1), 0);
        const playerRem = gameRef.current.tiles.reduce((acc, t) => acc + (t.removed ? 0 : 1), 0);
        const reactionKey =
          nextSpirit.completed
            ? 'mahjong.reactions.spiritCompletedBoard'
            : !nextSpirit.stuck && nextRemaining < playerRem && nextSpirit.moves % 3 === 0
              ? 'mahjong.reactions.solSpiritFewerTiles'
              : nextPlayerScore >= nextSpirit.score + 200 && nextSpirit.moves % 3 === 0
                ? 'mahjong.reactions.solPlayerAhead'
                : pickSpiritMoveReactionKey({
                    playerScore: nextPlayerScore,
                    spiritScore: nextSpirit.score,
                    spiritMoves: nextSpirit.moves,
                    spiritRemaining: nextRemaining,
                    spiritCompleted: nextSpirit.completed,
                    spiritStuck: nextSpirit.stuck,
                  });
        speakCompanion('sol', reactionKey, nextSpirit.completed ? 'surprised' : 'playful');

        spiritMoveTimerRef.current = setTimeout(() => {
          setTurnPhase('player_turn');
          if (gameRef.current.status === 'playing' && !nextSpirit.completed) {
            speakCompanion(
              'luna',
              nextPlayerMoves % 3 === 0
                ? 'mahjong.reactions.thinkCarefully'
                : 'mahjong.reactions.yourTurn',
              'gentle_floating',
            );
          }
        }, moveDisplayMs);
      }, thinkingMs);
    },
    [clearSpiritTimers, difficulty, reduceMotion, speakCompanion],
  );

  // Sync Luna & Sol tutorial dialogue directly to the active speech bubble
  useEffect(() => {
    if (playMode !== 'tutorial' || howToPlayVisible) {
      return;
    }
    const anim: CompanionAnimationState = tutorialProgress.completedAll
      ? 'happy'
      : tutorialProgress.actionCompleted
        ? 'happy'
        : 'interacting';
    speakCompanion(tutorialProgress.speaker, tutorialProgress.spiritMessageKey, anim, true);
  }, [
    howToPlayVisible,
    playMode,
    speakCompanion,
    tutorialProgress.actionCompleted,
    tutorialProgress.completedAll,
    tutorialProgress.speaker,
    tutorialProgress.spiritMessageKey,
  ]);

  // Claim repeatable +5 ★ reward & record statistics ONLY for standard 144-tile victories
  useEffect(() => {
    if (playMode !== 'standard') {
      return;
    }
    if (game.status === 'stuck') {
      speakCompanion('sol', 'mahjong.reactions.outOfMoves', 'surprised');
      return;
    }
    if (game.status !== 'won') {
      return;
    }

    const winnerRes = determineMahjongWinner({
      playerTiles: game.tiles,
      spiritTiles: spirit.tiles,
      playerScore: game.score,
      spiritScore: spirit.score,
      playerCompleted: true,
      spiritCompleted: spirit.completed,
    });
    const beatSpirit = winnerRes.winner !== 'spirit';
    speakCompanion(
      'sol',
      beatSpirit ? 'mahjong.reactions.beatSpirit' : 'mahjong.reactions.lostToSpirit',
      beatSpirit ? 'happy' : 'looking_at_partner',
    );

    if (claimedRoundRef.current !== roundGeneration) {
      claimedRoundRef.current = roundGeneration;
      let active = true;
      void (async () => {
        setRewardState({ status: 'claiming' });
        const res = await claimGameStarReward('mahjong', roundCompletionId);
        if (!active) {
          return;
        }
        if (res.ok) {
          setRewardState({ status: 'claimed', outcome: res.data });
        } else {
          setRewardState({ status: 'error', errorKey: res.errorKey });
        }
      })();
    }

    if (recordedStatsRoundRef.current !== roundGeneration) {
      recordedStatsRoundRef.current = roundGeneration;
      void recordMahjongStatsResult({
        userId: user?.id ?? null,
        completed: true,
        beatSpirit,
        timeSeconds: elapsedRef.current,
        score: game.score,
        difficulty,
        botScore: spirit.score,
        botCompleted: spirit.completed,
      }).then((updated) => {
        setStats(updated);
      });
    }
  }, [
    difficulty,
    game.score,
    game.status,
    game.tiles,
    playMode,
    roundCompletionId,
    roundGeneration,
    speakCompanion,
    spirit.completed,
    spirit.score,
    spirit.tiles,
    user?.id,
  ]);

  const markTutorialSeen = useCallback(() => {
    setTutorialCompleted(true);
    setIsFirstTimeIntro(false);
    void saveMahjongTutorialCompleted(user?.id ?? null, true);
  }, [user?.id]);

  const startFreshRound = useCallback(
    (nextDiff: MahjongDifficulty) => {
      clearSpiritTimers();
      const nextSeed = makeSeed();
      const nextGame = createMahjongGameState({ seed: nextSeed, difficulty: nextDiff });
      setPlayMode('standard');
      setTurnPhase('player_turn');
      setSpiritSelectionStage(0);
      setSpiritPreviewKinds(null);
      setSpiritScoreEventId(0);
      setPlayerFloatingScore(null);
      setComparedResults(false);
      setMahjongDialogue(null);
      setDifficulty(nextDiff);
      setGame(nextGame);
      setSpirit(createInitialGardenSpiritState(nextGame.tiles, nextDiff));
      setElapsedSeconds(0);
      setRewardState({ status: 'idle' });
      setRoundGeneration((prev) => prev + 1);
      setRoundCompletionId(Crypto.randomUUID());
    },
    [clearSpiritTimers, setMahjongDialogue],
  );

  const startTutorialMode = useCallback(() => {
    setHowToPlayVisible(false);
    setPlayMode('tutorial');
    setGame(createTutorialGameState());
    setTutorialProgress(createInitialTutorialProgress());
  }, []);

  const startPracticeMode = useCallback(() => {
    setHowToPlayVisible(false);
    markTutorialSeen();
    setPlayMode('practice');
    setGame(createPracticeGameState(makeSeed()));
    speakCompanion('luna', 'mahjong.practice.defaultSpirit', 'happy');
  }, [markTutorialSeen, speakCompanion]);

  const handleCloseHowToPlay = useCallback(() => {
    setHowToPlayVisible(false);
    if (isFirstTimeIntro) {
      markTutorialSeen();
    }
  }, [isFirstTimeIntro, markTutorialSeen]);

  const handleSelectTile = useCallback(
    (tileId: string) => {
      const prev = gameRef.current;

      if (playMode === 'tutorial') {
        const target = prev.tiles.find((t) => t.id === tileId);
        const tileIsFree = target ? isTileFree(target, prev.tiles) : false;
        const outcome = selectMahjongTile(prev, tileId);
        setGame(outcome.state);
        setTutorialProgress((tp) =>
          evaluateTutorialEvent(tp, {
            type: 'tile_tapped',
            tileId,
            isFree: tileIsFree,
            matchedPairIds: outcome.matchedPair
              ? [outcome.matchedPair[0].id, outcome.matchedPair[1].id]
              : undefined,
          }),
        );
        return;
      }

      if (playMode === 'standard' && turnPhase !== 'player_turn') {
        return;
      }

      const issue = diagnosePracticeSelectionIssue(prev.tiles, prev.selectedTileId, tileId);
      if (issue === 'blocked_above') {
        speakCompanion('luna', 'mahjong.reactions.blockedAbove', 'surprised');
        return;
      }
      if (issue === 'blocked_sides') {
        speakCompanion('luna', 'mahjong.reactions.blockedSides', 'looking_around');
        return;
      }

      const outcome = selectMahjongTile(prev, tileId);
      setGame(outcome.state);

      if (outcome.event === 'selected' && prev.moves === 0) {
        speakCompanion('luna', 'mahjong.reactions.tileSelected', 'looking_at_partner');
      } else if (outcome.event === 'mismatch') {
        speakCompanion('sol', 'mahjong.reactions.mismatch', 'surprised');
      } else if (outcome.event === 'matched' || outcome.event === 'won') {
        if (outcome.matchedPair && outcome.state.lastMoveBreakdown) {
          scoreEventSeqRef.current += 1;
          setPlayerFloatingScore({
            id: scoreEventSeqRef.current,
            tileAId: outcome.matchedPair[0].id,
            tileBId: outcome.matchedPair[1].id,
            breakdown: outcome.state.lastMoveBreakdown,
          });
        }
        if (outcome.event === 'matched') {
          if (playMode === 'standard') {
            triggerSpiritTurn(
              outcome.state.score,
              outcome.state.moves,
              outcome.state.lastMoveBreakdown,
            );
          } else {
            const uncoveredLayer =
              outcome.matchedPair &&
              (outcome.matchedPair[0].layer > 0 || outcome.matchedPair[1].layer > 0);
            speakCompanion(
              'sol',
              uncoveredLayer
                ? 'mahjong.reactions.layerUncovered'
                : 'mahjong.reactions.pairMatched',
              'happy',
            );
          }
        } else if (playMode === 'practice') {
          speakCompanion('sol', 'mahjong.reactions.boardCompleted', 'happy');
        }
      } else if (outcome.event === 'stuck' && playMode === 'practice') {
        speakCompanion('sol', 'mahjong.reactions.outOfMoves', 'surprised');
      }
    },
    [playMode, speakCompanion, triggerSpiritTurn, turnPhase],
  );

  const handleTogglePause = useCallback(() => {
    setGame((prev) => {
      if (prev.status === 'playing') {
        return { ...prev, status: 'paused' };
      }
      if (prev.status === 'paused') {
        return { ...prev, status: 'playing' };
      }
      return prev;
    });
  }, []);

  const handleHint = useCallback(() => {
    setGame((prev) =>
      requestMahjongHint(prev, (tiles) => chooseHintPairForDifficulty(tiles, prev.difficulty)),
    );
    if (playMode === 'tutorial') {
      setTutorialProgress((tp) => evaluateTutorialEvent(tp, { type: 'hint' }));
    } else {
      speakCompanion('sol', 'mahjong.reactions.hintUsed', 'playful');
    }
  }, [playMode, speakCompanion]);

  const handleUndo = useCallback(() => {
    setGame((prev) => undoMahjongMove(prev));
    if (playMode === 'tutorial') {
      setTutorialProgress((tp) => evaluateTutorialEvent(tp, { type: 'undo' }));
    } else {
      speakCompanion('sol', 'mahjong.reactions.undoUsed', 'looking_at_partner');
    }
  }, [playMode, speakCompanion]);

  const handleShuffle = useCallback(() => {
    setGame((prev) => shuffleRemainingMahjongTiles(prev, prev.shufflesUsed + 1));
    if (playMode === 'tutorial') {
      setTutorialProgress((tp) => evaluateTutorialEvent(tp, { type: 'shuffle' }));
    }
  }, [playMode]);

  const handleNextTutorialStep = useCallback(() => {
    setTutorialProgress((prev) => {
      const next = advanceTutorialStep(prev);
      if (next.completedAll) {
        markTutorialSeen();
      }
      return next;
    });
  }, [markTutorialSeen]);

  const handleReturnMenu = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const remainingTiles = useMemo(
    () => game.tiles.reduce((acc, tile) => acc + (tile.removed ? 0 : 1), 0),
    [game.tiles],
  );

  const spiritRemaining = useMemo(
    () => spirit.tiles.reduce((acc, tile) => acc + (tile.removed ? 0 : 1), 0),
    [spirit.tiles],
  );

  const spiritLastMatchedKinds = useMemo<
    readonly [MahjongTileKind, MahjongTileKind] | null
  >(() => {
    if (!spirit.lastMatchedTileIds) {
      return null;
    }
    const [idA, idB] = spirit.lastMatchedTileIds;
    const tileA = spirit.tiles.find((t) => t.id === idA);
    const tileB = spirit.tiles.find((t) => t.id === idB);
    return tileA && tileB ? [tileA.kind, tileB.kind] : null;
  }, [spirit.lastMatchedTileIds, spirit.tiles]);

  const winnerResult = useMemo(
    () =>
      determineMahjongWinner({
        playerTiles: game.tiles,
        spiritTiles: spirit.tiles,
        playerScore: game.score,
        spiritScore: spirit.score,
        playerCompleted: game.status === 'won',
        spiritCompleted: spirit.completed,
      }),
    [game.score, game.status, game.tiles, spirit.completed, spirit.score, spirit.tiles],
  );

  const isStandard = playMode === 'standard';
  const isTutorial = playMode === 'tutorial';
  const isPractice = playMode === 'practice';
  const effectiveTurnPhase: MahjongTurnPhase =
    isStandard && game.status === 'stuck'
      ? 'stuck'
      : isStandard && game.status === 'won'
        ? winnerResult.winner === 'spirit'
          ? 'spirit_won'
          : 'player_won'
        : isStandard && spirit.completed
          ? 'spirit_won'
          : turnPhase;
  const isSpiritTurn =
    isStandard &&
    !spirit.completed &&
    (effectiveTurnPhase === 'spirit_thinking' || effectiveTurnPhase === 'spirit_moving');
  const currentTutorialStep = isTutorial ? getTutorialStep(tutorialProgress.stepIndex) : null;
  const isPaused = isStandard && game.status === 'paused';
  const showModal =
    isStandard &&
    (game.status === 'won' ||
      spirit.completed ||
      comparedResults ||
      game.status === 'stuck');
  const modalMode: 'won' | 'spirit_won' | 'compared' | 'stuck' =
    game.status === 'won'
      ? 'won'
      : spirit.completed
        ? 'spirit_won'
        : comparedResults || (game.status === 'stuck' && spirit.stuck)
          ? 'compared'
          : 'stuck';
  const showPracticeWon = isPractice && game.status === 'won';
  const winRatePct =
    stats && stats.gamesPlayed > 0
      ? Math.round((stats.gamesCompleted / stats.gamesPlayed) * 100)
      : 0;

  return (
    <View style={styles.root}>
      <MahjongGardenBackdrop />
      <SafeAreaView
        style={[styles.safeArea, isNarrow && styles.safeAreaNarrow]}
        edges={['top', 'bottom']}
        onLayout={handleSafeLayout}
      >
        {/* Top Bar: Back | How to Play | Music On/Off | Gentle / Clever / Master */}
        <View style={[styles.topBar, isNarrow && styles.topBarNarrow]}>
          <Pressable
            onPress={handleReturnMenu}
            accessibilityRole="button"
            accessibilityLabel={t('mahjong.controls.backAccessibility')}
            style={({ pressed }) => [
              styles.pillButton,
              isNarrow && styles.pillButtonNarrow,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.pillText, isNarrow && styles.pillTextNarrow]} numberOfLines={1}>
              ← {t('mahjong.controls.back')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setIsFirstTimeIntro(false);
              setHowToPlayVisible(true);
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.howToPlayPill,
              isNarrow && styles.howToPlayPillNarrow,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.howToPlayText, isNarrow && styles.howToPlayTextNarrow]} numberOfLines={1}>
              {t('mahjong.controls.howToPlay')}
            </Text>
          </Pressable>

          <AmbientMusicButton />

          {isStandard ? (
            <View style={[styles.difficultyRow, isNarrow && styles.difficultyRowNarrow]}>
              {DIFFICULTIES.map((diff) => {
                const active = difficulty === diff;
                return (
                  <Pressable
                    key={diff}
                    onPress={() => startFreshRound(diff)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.diffChip,
                      isNarrow && styles.diffChipNarrow,
                      active && styles.diffChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.diffChipText,
                        isNarrow && styles.diffChipTextNarrow,
                        active && styles.diffChipTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {t(`mahjong.difficulty.${diff}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={styles.modeBadge}>
              <Text style={styles.modeBadgeText} numberOfLines={1}>
                {isTutorial ? t('mahjong.coach.spiritTeacher') : t('mahjong.practice.modeTitle')}
              </Text>
            </View>
          )}
        </View>

        {/* Clearly Labelled Scoreboard HUD or Tutorial / Practice Control Strip */}
        {isStandard ? (
          <View onLayout={handleHudLayout} style={styles.hudOuter}>
            <MahjongScoreboardHud
              playerScore={game.score}
              playerMoves={game.moves}
              playerRemaining={remainingTiles}
              playerLastMove={game.lastMoveBreakdown}
              spiritScore={spirit.score}
              spiritMoves={spirit.moves}
              spiritRemaining={spiritRemaining}
              spiritCompleted={spirit.completed}
              spiritStuck={spirit.stuck}
              spiritLastMove={spirit.lastMoveBreakdown}
              spiritScoreEventId={spiritScoreEventId}
              spiritPreviewKinds={spiritPreviewKinds}
              spiritSelectionStage={spiritSelectionStage}
              spiritLastMatchedKinds={spiritLastMatchedKinds}
              elapsedSeconds={elapsedSeconds}
              turnPhase={effectiveTurnPhase}
            />
          </View>
        ) : (
          <View onLayout={handleHudLayout} style={styles.modeStrip}>
            <View style={styles.modeStripLeft}>
              <Text style={styles.modeStripBadge}>
                {isTutorial
                  ? t('mahjong.tutorial.stepCounter', {
                      current: tutorialProgress.stepIndex + 1,
                      total: 8,
                    })
                  : t('mahjong.practice.noRewardsBadge')}
              </Text>
              {isTutorial && !tutorialProgress.completedAll && currentTutorialStep ? (
                <Text style={styles.modeStripText} numberOfLines={1}>
                  {t(`mahjong.tutorial.steps.${currentTutorialStep.id}.instruction`)}
                </Text>
              ) : null}
            </View>
            <View style={styles.modeStripActions}>
              <Pressable
                onPress={() => startFreshRound(difficulty)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.modeExitBtn, pressed && styles.pressed]}
              >
                <Text style={styles.modeExitText}>{t('mahjong.coach.backToStandard')}</Text>
              </Pressable>
              {isTutorial && !tutorialProgress.completedAll ? (
                <Pressable
                  onPress={handleNextTutorialStep}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.modeNextBtn,
                    tutorialProgress.actionCompleted && styles.modeNextBtnReady,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.modeNextText}>
                    {tutorialProgress.stepIndex === 7
                      ? t('mahjong.tutorial.finish')
                      : t('mahjong.tutorial.next')}
                  </Text>
                </Pressable>
              ) : null}
              {isTutorial && tutorialProgress.completedAll ? (
                <Pressable
                  onPress={startPracticeMode}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.modeNextBtn, styles.modeNextBtnReady, pressed && styles.pressed]}
                >
                  <Text style={styles.modeNextText}>{t('mahjong.tutorial.tryPractice')}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        )}

        {/* Central Board Stage */}
        <View style={styles.boardStage} onLayout={handleStageLayout}>
          <View onLayout={handleBoardLayout}>
            <MahjongBoard
              tiles={game.tiles}
              selectedTileId={game.selectedTileId}
              hintPairIds={game.hintPairIds}
              spiritMatchedKindIds={isStandard ? spirit.lastMatchedKindIds : null}
              floatingScore={playerFloatingScore}
              tutorialHighlightIds={
                isTutorial && !tutorialProgress.completedAll && currentTutorialStep
                  ? currentTutorialStep.highlightTileIds
                  : null
              }
              allowBlockedPress
              gridColsHalf={isTutorial ? 12 : isPractice ? 12 : undefined}
              gridRowsHalf={isTutorial ? 8 : isPractice ? 6 : undefined}
              availableHeight={stageHeight > 0 ? stageHeight : undefined}
              isPaused={isPaused || isSpiritTurn || showModal || showPracticeWon}
              onSelectTile={handleSelectTile}
            />
          </View>

          {isPaused ? (
            <View style={styles.pauseOverlay}>
              <Text style={styles.pauseTitle}>{t('mahjong.paused.title')}</Text>
              <Pressable
                onPress={handleTogglePause}
                style={({ pressed }) => [styles.resumeButton, pressed && styles.pressed]}
              >
                <Text style={styles.resumeButtonText}>{t('mahjong.controls.resume')}</Text>
              </Pressable>
            </View>
          ) : null}

          {showPracticeWon ? (
            <View style={styles.pauseOverlay}>
              <Text style={styles.pauseTitle}>{t('mahjong.practice.wonTitle')}</Text>
              <View style={styles.practiceWonActions}>
                <Pressable
                  onPress={startPracticeMode}
                  style={({ pressed }) => [styles.resumeButton, pressed && styles.pressed]}
                >
                  <Text style={styles.resumeButtonText}>{t('mahjong.practice.playAgain')}</Text>
                </Pressable>
                <Pressable
                  onPress={() => startFreshRound(difficulty)}
                  style={({ pressed }) => [styles.practiceSecondaryBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.actionPillText}>{t('mahjong.practice.playStandard')}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        {/* Controls Bar */}
        <View onLayout={handleControlsLayout} style={[styles.controlsBar, isNarrow && styles.controlsBarNarrow]}>
          {isStandard ? (
            <Pressable
              onPress={handleTogglePause}
              accessibilityRole="button"
              style={({ pressed }) => [styles.actionPill, isNarrow && styles.actionPillNarrow, pressed && styles.pressed]}
            >
              <Text style={styles.actionPillText}>
                {isPaused ? t('mahjong.controls.resume') : t('mahjong.controls.pause')}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleHint}
            disabled={isPaused || game.status !== 'playing'}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.actionPill,
              isNarrow && styles.actionPillNarrow,
              currentTutorialStep?.highlightControl === 'hint' && styles.actionPillHighlighted,
              (isPaused || game.status !== 'playing') && styles.disabledBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.actionPillText}>{t('mahjong.controls.hint')}</Text>
          </Pressable>

          <Pressable
            onPress={handleUndo}
            disabled={game.undoStack.length === 0 || isPaused}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.actionPill,
              isNarrow && styles.actionPillNarrow,
              currentTutorialStep?.highlightControl === 'undo' && styles.actionPillHighlighted,
              (game.undoStack.length === 0 || isPaused) && styles.disabledBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.actionPillText}>{t('mahjong.controls.undo')}</Text>
          </Pressable>

          {isTutorial ? (
            <Pressable
              onPress={handleShuffle}
              disabled={game.status !== 'playing'}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionPill,
                isNarrow && styles.actionPillNarrow,
                currentTutorialStep?.highlightControl === 'shuffle' && styles.actionPillHighlighted,
                game.status !== 'playing' && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.actionPillText}>{t('mahjong.controls.shuffle')}</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => (isPractice ? startPracticeMode() : startFreshRound(difficulty))}
              accessibilityRole="button"
              style={({ pressed }) => [styles.actionPill, isNarrow && styles.actionPillNarrow, pressed && styles.pressed]}
            >
              <Text style={styles.actionPillText}>{t('mahjong.controls.restart')}</Text>
            </Pressable>
          )}
        </View>

        {/* Compact Persistent Statistics Strip (Standard mode only) */}
        {isStandard && stats ? (
          <View style={styles.statsStrip}>
            <Text style={styles.statsStripText} numberOfLines={1}>
              {t('mahjong.stats.summary', {
                played: stats.gamesPlayed,
                winRate: winRatePct,
                bestTime:
                  stats.bestTimeSeconds !== null
                    ? formatMahjongDuration(stats.bestTimeSeconds)
                    : '—',
                highScore: stats.highestScore,
              })}
            </Text>
          </View>
        ) : null}
      </SafeAreaView>

      <MahjongHowToPlayModal
        visible={howToPlayVisible}
        isFirstTime={isFirstTimeIntro}
        tutorialCompleted={tutorialCompleted}
        onStartTutorial={startTutorialMode}
        onStartPractice={startPracticeMode}
        onClose={handleCloseHowToPlay}
      />

      <MahjongVictoryModal
        visible={showModal}
        mode={modalMode}
        playerScore={game.score}
        playerMoves={game.moves}
        playerBreakdown={game.scoreBreakdown}
        spiritScore={spirit.score}
        spiritMoves={spirit.moves}
        spiritBreakdown={spirit.scoreBreakdown}
        winnerResult={winnerResult}
        elapsedSeconds={elapsedSeconds}
        remainingTiles={remainingTiles}
        canUndo={game.undoStack.length > 0}
        rewardState={rewardState}
        onReplay={() => startFreshRound(difficulty)}
        onReturnMenu={handleReturnMenu}
        onUndo={handleUndo}
        onShuffle={handleShuffle}
        onCompareResults={() => setComparedResults(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#091222',
    overflow: 'hidden',
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: layout.bottomNavClearance - 8,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  safeAreaNarrow: {
    paddingHorizontal: 1,
    paddingTop: 2,
    paddingBottom: layout.bottomNavHeight + 4,
  },
  topBar: {
    width: '100%',
    maxWidth: 960,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  topBarNarrow: {
    gap: 3,
  },
  howToPlayPill: {
    minHeight: 36,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(247, 208, 138, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  howToPlayPillNarrow: {
    minHeight: 30,
    paddingHorizontal: 7,
  },
  howToPlayText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '700',
    color: '#F7D08A',
  },
  howToPlayTextNarrow: {
    fontSize: 11,
  },
  modeBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(30, 111, 86, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(122, 222, 194, 0.4)',
  },
  modeBadgeText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '700',
    color: '#EAF7F0',
  },
  modeStrip: {
    width: '100%',
    maxWidth: 920,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    backgroundColor: 'rgba(10, 24, 24, 0.88)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(130, 198, 168, 0.3)',
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
  },
  modeStripLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  modeStripBadge: {
    fontFamily: fonts.sans,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#F7D08A',
    backgroundColor: 'rgba(247, 208, 138, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  modeStripText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 11.5,
    color: 'rgba(218, 238, 228, 0.9)',
  },
  modeStripActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modeExitBtn: {
    minHeight: 30,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(160, 204, 186, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeExitText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(224, 240, 232, 0.9)',
  },
  modeNextBtn: {
    minHeight: 30,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(30, 111, 86, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(122, 222, 194, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeNextBtnReady: {
    backgroundColor: '#1E6F56',
    borderColor: '#7ADEC2',
  },
  modeNextText: {
    fontFamily: fonts.sans,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFDF5',
  },
  pillButton: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(11, 26, 24, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(128, 206, 176, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillButtonNarrow: {
    minHeight: 30,
    paddingHorizontal: 7,
  },
  pillText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '600',
    color: '#EAF7F0',
  },
  pillTextNarrow: {
    fontSize: 11.5,
  },
  difficultyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(10, 22, 24, 0.8)',
    borderRadius: radius.pill,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(130, 198, 168, 0.24)',
  },
  difficultyRowNarrow: {
    gap: 2,
    padding: 2,
  },
  diffChip: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  diffChipNarrow: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  diffChipActive: {
    backgroundColor: '#1E6F56',
  },
  diffChipText: {
    fontFamily: fonts.sans,
    fontSize: 11.5,
    fontWeight: '600',
    color: 'rgba(204, 228, 216, 0.78)',
  },
  diffChipTextNarrow: {
    fontSize: 10.5,
  },
  diffChipTextActive: {
    color: '#FFFDF5',
  },
  hudOuter: {
    width: '100%',
    maxWidth: 940,
  },
  hudCard: {
    width: '100%',
    maxWidth: 920,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: 'rgba(10, 24, 24, 0.84)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(130, 198, 168, 0.28)',
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
  },
  hudItem: {
    alignItems: 'center',
    flex: 1,
  },
  hudLabel: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: 'rgba(182, 214, 198, 0.78)',
  },
  hudValue: {
    fontFamily: fonts.serif,
    fontSize: 15,
    fontWeight: '700',
    color: colors.accent.starlight,
  },
  spiritValue: {
    color: '#7ADEC2',
  },
  hudSub: {
    fontFamily: fonts.sans,
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(210, 228, 220, 0.72)',
  },
  hudDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(130, 198, 168, 0.2)',
  },
  boardStage: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  pauseOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(6, 13, 20, 0.86)',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    zIndex: 50,
  },
  pauseTitle: {
    fontFamily: fonts.serif,
    fontSize: 22,
    fontWeight: '700',
    color: '#F7EBD3',
  },
  resumeButton: {
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    backgroundColor: '#1E6F56',
    borderWidth: 1,
    borderColor: '#7ADEC2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeButtonText: {
    fontFamily: fonts.serif,
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFDF5',
  },
  controlsBar: {
    width: '100%',
    maxWidth: 640,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  controlsBarNarrow: {
    gap: 6,
    paddingHorizontal: 4,
  },
  actionPill: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(13, 32, 28, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(128, 206, 176, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  actionPillNarrow: {
    minHeight: 36,
  },
  actionPillHighlighted: {
    borderColor: '#F7D08A',
    backgroundColor: 'rgba(247, 208, 138, 0.2)',
    borderWidth: 1.5,
  },
  practiceWonActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  practiceSecondaryBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(160, 204, 186, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPillText: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#EAF7F0',
  },
  statsStrip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(8, 18, 22, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(128, 206, 176, 0.18)',
  },
  statsStripText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: 'rgba(202, 224, 214, 0.84)',
    textAlign: 'center',
  },
  disabledBtn: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
});
