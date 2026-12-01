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
import {
  fetchMahjongStats,
  recordMahjongStatsResult,
} from '@/features/mahjong/mahjongStatsService';
import {
  chooseHintPairForDifficulty,
  createInitialGardenSpiritState,
  createMahjongGameState,
  getGardenSpiritMoveIntervalMs,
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
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Elapsed timer ticks once per second while actively playing
  useEffect(() => {
    if (game.status !== 'playing') {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [game.status]);

  // Garden Spirit AI independent decision loop
  useEffect(() => {
    if (game.status !== 'playing' || spirit.completed || spirit.stuck) {
      return;
    }
    const intervalMs = getGardenSpiritMoveIntervalMs(difficulty);
    const botTimer = setInterval(() => {
      setSpirit((prev) => stepGardenSpiritAi(prev, elapsedRef.current));
    }, intervalMs);
    return () => clearInterval(botTimer);
  }, [difficulty, game.status, spirit.completed, spirit.stuck]);

  // Claim repeatable +5 ★ reward & record statistics exactly once on valid victory
  useEffect(() => {
    if (game.status !== 'won') {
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
    roundCompletionId,
    roundGeneration,
    spirit.completed,
    spirit.score,
    user?.id,
  ]);

  const startFreshRound = useCallback((nextDiff: MahjongDifficulty) => {
    const nextSeed = makeSeed();
    const nextGame = createMahjongGameState({ seed: nextSeed, difficulty: nextDiff });
    setDifficulty(nextDiff);
    setGame(nextGame);
    setSpirit(createInitialGardenSpiritState(nextGame.tiles, nextDiff));
    setElapsedSeconds(0);
    setRewardState({ status: 'idle' });
    setRoundGeneration((prev) => prev + 1);
    setRoundCompletionId(Crypto.randomUUID());
  }, []);

  const handleSelectTile = useCallback((tileId: string) => {
    setGame((prev) => selectMahjongTile(prev, tileId).state);
  }, []);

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
  }, []);

  const handleUndo = useCallback(() => {
    setGame((prev) => undoMahjongMove(prev));
  }, []);

  const handleShuffle = useCallback(() => {
    setGame((prev) => shuffleRemainingMahjongTiles(prev, prev.shufflesUsed + 1));
  }, []);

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

  const isPaused = game.status === 'paused';
  const showModal = game.status === 'won' || game.status === 'stuck';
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

          <AmbientMusicButton />
        </View>

        {/* Compact HUD: Player vs Garden Spirit + Timer + Remaining */}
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

        {/* Central 144-Tile 4-Layer Turtle Board */}
        <View style={styles.boardStage}>
          <MahjongBoard
            tiles={game.tiles}
            selectedTileId={game.selectedTileId}
            hintPairIds={game.hintPairIds}
            spiritMatchedKindIds={spirit.lastMatchedKindIds}
            isPaused={isPaused || showModal}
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
        </View>

        {/* Controls Bar */}
        <View style={styles.controlsBar}>
          <Pressable
            onPress={handleTogglePause}
            accessibilityRole="button"
            style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
          >
            <Text style={styles.actionPillText}>
              {isPaused ? t('mahjong.controls.resume') : t('mahjong.controls.pause')}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleHint}
            disabled={isPaused || game.status !== 'playing'}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.actionPill,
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
              (game.undoStack.length === 0 || isPaused) && styles.disabledBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.actionPillText}>{t('mahjong.controls.undo')}</Text>
          </Pressable>

          <Pressable
            onPress={() => startFreshRound(difficulty)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
          >
            <Text style={styles.actionPillText}>{t('mahjong.controls.restart')}</Text>
          </Pressable>
        </View>

        {/* Compact Persistent Statistics Strip */}
        {stats ? (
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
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
