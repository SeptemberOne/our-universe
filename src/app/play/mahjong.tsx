import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { useAuth } from '@/features/auth/AuthContext';
import { claimGameStarReward } from '@/features/dreamGarden/dreamGardenService';
import type { StarRewardBannerState } from '@/features/dreamGarden/StarRewardBanner';
import { MahjongBoard } from '@/features/mahjong/MahjongBoard';
import { MahjongGardenBackdrop } from '@/features/mahjong/MahjongGardenBackdrop';
import { MahjongHowToPlayModal } from '@/features/mahjong/MahjongHowToPlayModal';
import { MahjongSpiritCoachBar } from '@/features/mahjong/MahjongSpiritCoachBar';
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
  diagnosePracticeSelectionIssue,
  getGardenSpiritMoveIntervalMs,
  isTileFree,
  requestMahjongHint,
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

  const [difficulty, setDifficulty] = useState<MahjongDifficulty>('clever');
  const [playMode, setPlayMode] = useState<MahjongPlayMode>('standard');
  const [howToPlayVisible, setHowToPlayVisible] = useState(false);
  const [isFirstTimeIntro, setIsFirstTimeIntro] = useState(false);
  const [tutorialCompleted, setTutorialCompleted] = useState(true);
  const [tutorialProgress, setTutorialProgress] = useState<TutorialProgressState>(() =>
    createInitialTutorialProgress(),
  );
  const [practiceMessageKey, setPracticeMessageKey] = useState<string | null>(null);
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

  const claimedRoundRef = useRef<number | null>(null);
  const recordedStatsRoundRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);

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
      if (!completed) {
        setIsFirstTimeIntro(true);
        setHowToPlayVisible(true);
      }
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

  // Garden Spirit AI independent decision loop (standard mode only)
  useEffect(() => {
    if (
      playMode !== 'standard' ||
      game.status !== 'playing' ||
      howToPlayVisible ||
      spirit.completed ||
      spirit.stuck
    ) {
      return;
    }
    const intervalMs = getGardenSpiritMoveIntervalMs(difficulty);
    const botTimer = setInterval(() => {
      setSpirit((prev) => stepGardenSpiritAi(prev, elapsedRef.current));
    }, intervalMs);
    return () => clearInterval(botTimer);
  }, [difficulty, game.status, howToPlayVisible, playMode, spirit.completed, spirit.stuck]);

  // Claim repeatable +5 ★ reward & record statistics ONLY for standard 144-tile victories
  useEffect(() => {
    if (playMode !== 'standard' || game.status !== 'won') {
      return;
    }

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
      const beatSpirit = !spirit.completed || game.score >= spirit.score;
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
    playMode,
    roundCompletionId,
    roundGeneration,
    spirit.completed,
    spirit.score,
    user?.id,
  ]);

  const markTutorialSeen = useCallback(() => {
    setTutorialCompleted(true);
    setIsFirstTimeIntro(false);
    void saveMahjongTutorialCompleted(user?.id ?? null, true);
  }, [user?.id]);

  const startFreshRound = useCallback((nextDiff: MahjongDifficulty) => {
    const nextSeed = makeSeed();
    const nextGame = createMahjongGameState({ seed: nextSeed, difficulty: nextDiff });
    setPlayMode('standard');
    setPracticeMessageKey(null);
    setDifficulty(nextDiff);
    setGame(nextGame);
    setSpirit(createInitialGardenSpiritState(nextGame.tiles, nextDiff));
    setElapsedSeconds(0);
    setRewardState({ status: 'idle' });
    setRoundGeneration((prev) => prev + 1);
    setRoundCompletionId(Crypto.randomUUID());
  }, []);

  const startTutorialMode = useCallback(() => {
    setHowToPlayVisible(false);
    setPlayMode('tutorial');
    setPracticeMessageKey(null);
    setGame(createTutorialGameState());
    setTutorialProgress(createInitialTutorialProgress());
  }, []);

  const startPracticeMode = useCallback(() => {
    setHowToPlayVisible(false);
    markTutorialSeen();
    setPlayMode('practice');
    setPracticeMessageKey(null);
    setGame(createPracticeGameState(makeSeed()));
  }, [markTutorialSeen]);

  const handleCloseHowToPlay = useCallback(() => {
    setHowToPlayVisible(false);
    if (isFirstTimeIntro) {
      markTutorialSeen();
    }
  }, [isFirstTimeIntro, markTutorialSeen]);

  const handleSelectTile = useCallback(
    (tileId: string) => {
      if (playMode === 'tutorial') {
        setGame((prev) => {
          const target = prev.tiles.find((t) => t.id === tileId);
          const tileIsFree = target ? isTileFree(target, prev.tiles) : false;
          const outcome = selectMahjongTile(prev, tileId);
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
          return outcome.state;
        });
        return;
      }

      if (playMode === 'practice') {
        setGame((prev) => {
          const issue = diagnosePracticeSelectionIssue(prev.tiles, prev.selectedTileId, tileId);
          if (issue === 'blocked_above') {
            setPracticeMessageKey('mahjong.practice.blockedAboveSpirit');
            return prev;
          }
          if (issue === 'blocked_sides') {
            setPracticeMessageKey('mahjong.practice.blockedSidesSpirit');
            return prev;
          }
          const outcome = selectMahjongTile(prev, tileId);
          if (outcome.event === 'mismatch') {
            setPracticeMessageKey('mahjong.practice.mismatchSpirit');
          } else if (outcome.event === 'matched') {
            setPracticeMessageKey(
              outcome.matchedPair &&
                (outcome.matchedPair[0].layer > 0 || outcome.matchedPair[1].layer > 0)
                ? 'mahjong.practice.uncoveredSpirit'
                : 'mahjong.practice.encouragingSpirit',
            );
          } else if (outcome.event === 'selected') {
            setPracticeMessageKey(null);
          }
          return outcome.state;
        });
        return;
      }

      setGame((prev) => selectMahjongTile(prev, tileId).state);
    },
    [playMode],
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
    }
  }, [playMode]);

  const handleUndo = useCallback(() => {
    setGame((prev) => undoMahjongMove(prev));
    if (playMode === 'tutorial') {
      setTutorialProgress((tp) => evaluateTutorialEvent(tp, { type: 'undo' }));
    }
  }, [playMode]);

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

  const isStandard = playMode === 'standard';
  const isTutorial = playMode === 'tutorial';
  const isPractice = playMode === 'practice';
  const currentTutorialStep = isTutorial ? getTutorialStep(tutorialProgress.stepIndex) : null;
  const isPaused = isStandard && game.status === 'paused';
  const showModal = isStandard && (game.status === 'won' || game.status === 'stuck');
  const showPracticeWon = isPractice && game.status === 'won';
  const winRatePct =
    stats && stats.gamesPlayed > 0
      ? Math.round((stats.gamesCompleted / stats.gamesPlayed) * 100)
      : 0;

  return (
    <View style={styles.root}>
      <MahjongGardenBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <Pressable
            onPress={handleReturnMenu}
            accessibilityRole="button"
            accessibilityLabel={t('mahjong.controls.backAccessibility')}
            style={({ pressed }) => [styles.pillButton, pressed && styles.pressed]}
          >
            <Text style={styles.pillText}>← {t('mahjong.controls.back')}</Text>
          </Pressable>

          {isStandard ? (
            <View style={styles.difficultyRow}>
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
                      active && styles.diffChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.diffChipText, active && styles.diffChipTextActive]}>
                      {t(`mahjong.difficulty.${diff}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={styles.modeBadge}>
              <Text style={styles.modeBadgeText}>
                {isTutorial ? t('mahjong.coach.spiritTeacher') : t('mahjong.practice.modeTitle')}
              </Text>
            </View>
          )}

          <View style={styles.topRightGroup}>
            <Pressable
              onPress={() => {
                setIsFirstTimeIntro(false);
                setHowToPlayVisible(true);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.howToPlayPill, pressed && styles.pressed]}
            >
              <Text style={styles.howToPlayText}>? {t('mahjong.controls.howToPlay')}</Text>
            </Pressable>
            <AmbientMusicButton />
          </View>
        </View>

        {/* Compact HUD or Garden Spirit Coach Bar */}
        {isStandard ? (
          <View style={styles.hudCard}>
            <View style={styles.hudItem}>
              <Text style={styles.hudLabel}>{t('mahjong.hud.yourScore')}</Text>
              <Text style={styles.hudValue}>
                {game.score} <Text style={styles.hudSub}>({game.moves})</Text>
              </Text>
            </View>

            <View style={styles.hudDivider} />

            <View style={styles.hudItem}>
              <Text style={styles.hudLabel}>{t('mahjong.hud.time')}</Text>
              <Text style={styles.hudValue}>{formatMahjongDuration(elapsedSeconds)}</Text>
            </View>

            <View style={styles.hudDivider} />

            <View style={styles.hudItem}>
              <Text style={styles.hudLabel}>{t('mahjong.hud.tilesLeft')}</Text>
              <Text style={styles.hudValue}>{remainingTiles}</Text>
            </View>

            <View style={styles.hudDivider} />

            <View style={styles.hudItem}>
              <Text style={styles.hudLabel}>{t('mahjong.hud.spiritScore')}</Text>
              <Text style={[styles.hudValue, styles.spiritValue]}>
                {spirit.score}{' '}
                <Text style={styles.hudSub}>
                  ({spirit.moves} · {spiritRemaining})
                </Text>
              </Text>
            </View>
          </View>
        ) : (
          <MahjongSpiritCoachBar
            mode={isTutorial ? 'tutorial' : 'practice'}
            tutorialProgress={isTutorial ? tutorialProgress : undefined}
            practiceMessageKey={practiceMessageKey}
            practiceWon={showPracticeWon}
            onNextTutorialStep={handleNextTutorialStep}
            onFinishTutorialToPractice={startPracticeMode}
            onExitMode={() => startFreshRound(difficulty)}
          />
        )}

        {/* Central Board Stage */}
        <View style={styles.boardStage}>
          <MahjongBoard
            tiles={game.tiles}
            selectedTileId={game.selectedTileId}
            hintPairIds={game.hintPairIds}
            spiritMatchedKindIds={isStandard ? spirit.lastMatchedKindIds : null}
            tutorialHighlightIds={
              isTutorial && !tutorialProgress.completedAll && currentTutorialStep
                ? currentTutorialStep.highlightTileIds
                : null
            }
            allowBlockedPress={!isStandard}
            gridColsHalf={isTutorial ? 12 : isPractice ? 12 : undefined}
            gridRowsHalf={isTutorial ? 8 : isPractice ? 6 : undefined}
            isPaused={isPaused || showModal || showPracticeWon}
            onSelectTile={handleSelectTile}
          />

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
        <View style={styles.controlsBar}>
          {isStandard ? (
            <Pressable
              onPress={handleTogglePause}
              accessibilityRole="button"
              style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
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
              style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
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
        mode={game.status === 'won' ? 'won' : 'stuck'}
        playerScore={game.score}
        playerMoves={game.moves}
        spiritScore={spirit.score}
        spiritMoves={spirit.moves}
        spiritCompleted={spirit.completed}
        elapsedSeconds={elapsedSeconds}
        remainingTiles={remainingTiles}
        canUndo={game.undoStack.length > 0}
        rewardState={rewardState}
        onReplay={() => startFreshRound(difficulty)}
        onReturnMenu={handleReturnMenu}
        onUndo={handleUndo}
        onShuffle={handleShuffle}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#091222',
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: layout.bottomNavClearance - 8,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topBar: {
    width: '100%',
    maxWidth: 960,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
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
  howToPlayText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '700',
    color: '#F7D08A',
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
  pillText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '600',
    color: '#EAF7F0',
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
  diffChip: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.pill,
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
  diffChipTextActive: {
    color: '#FFFDF5',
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
    paddingVertical: 4,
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
