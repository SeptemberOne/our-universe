import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CelestialBackdrop } from '@/components/CelestialBackdrop';
import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { OrbitBadge } from '@/components/OrbitBadge';
import { useAuth } from '@/features/auth/AuthContext';
import { useCouple } from '@/features/couple/CoupleContext';
import { claimGameStarReward } from '@/features/dreamGarden/dreamGardenService';
import {
  StarRewardBanner,
  type StarRewardBannerState,
} from '@/features/dreamGarden/StarRewardBanner';
import { MemoryEditorModal } from '@/features/guessTheMemory/MemoryEditorModal';
import { MemoryPlayCard } from '@/features/guessTheMemory/MemoryPlayCard';
import {
  advanceToNextMemory,
  createGuessGameState,
  getCurrentMemoryId,
  goToPreviousMemory,
  reconcileGuessGameState,
  revealMemoryAnswer,
  shuffleGuessGame,
} from '@/features/guessTheMemory/memoryPromptLogic';
import type { GuessGameState, MemoryPromptRecord } from '@/features/guessTheMemory/types';
import { useMemoryPrompts } from '@/features/guessTheMemory/useMemoryPrompts';
import { usePhotoLibrary } from '@/features/photos/usePhotoLibrary';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

interface ManagedMemoryCardProps {
  readonly memory: MemoryPromptRecord;
  readonly signedUrl?: string;
  readonly index: number;
  readonly isDeleting: boolean;
  readonly confirmingDelete: boolean;
  readonly playLabel: string;
  readonly editLabel: string;
  readonly deleteLabel: string;
  readonly confirmDeleteLabel: string;
  readonly cancelDeleteLabel: string;
  readonly questionLabel: string;
  readonly answerLabel: string;
  readonly photoMissingLabel: string;
  readonly onPlay: (memoryId: string) => void;
  readonly onEdit: (memory: MemoryPromptRecord) => void;
  readonly onRequestDelete: (memoryId: string) => void;
  readonly onCancelDelete: () => void;
  readonly onConfirmDelete: (memoryId: string) => void;
}

const ManagedMemoryCard = memo(function ManagedMemoryCard({
  memory,
  signedUrl,
  index,
  isDeleting,
  confirmingDelete,
  playLabel,
  editLabel,
  deleteLabel,
  confirmDeleteLabel,
  cancelDeleteLabel,
  questionLabel,
  answerLabel,
  photoMissingLabel,
  onPlay,
  onEdit,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: ManagedMemoryCardProps) {
  const { t } = useTranslation();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageSource = useMemo(() => (signedUrl ? { uri: signedUrl } : undefined), [signedUrl]);
  const hasPhotoError = !imageSource || (signedUrl !== undefined && failedUrl === signedUrl);

  return (
    <CelestialCard style={styles.manageCard}>
      <View style={styles.manageTopRow}>
        <View
          style={styles.thumbnailFrame}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t('guessTheMemory.manage.thumbnailAccessibility', {
            index: index + 1,
          })}
        >
          {hasPhotoError ? (
            <View style={styles.thumbnailFallback}>
              <Text style={styles.thumbnailFallbackGlyph} accessibilityElementsHidden>
                ✵
              </Text>
            </View>
          ) : (
            <Image
              source={imageSource}
              resizeMode="cover"
              style={styles.thumbnailImage}
              accessible={false}
              onError={() => {
                if (signedUrl) {
                  setFailedUrl(signedUrl);
                }
              }}
            />
          )}
        </View>

        <View style={styles.manageTextColumn}>
          <Text style={styles.manageLabel}>{questionLabel}</Text>
          <Text style={styles.manageQuestion}>{memory.question}</Text>
          <Text style={styles.manageLabel}>{answerLabel}</Text>
          <Text style={styles.manageAnswer}>{memory.answer}</Text>
          {!signedUrl ? <Text style={styles.missingPhotoNote}>{photoMissingLabel}</Text> : null}
        </View>
      </View>

      {confirmingDelete ? (
        <View style={styles.deleteConfirmBox}>
          <Text style={styles.deleteConfirmText}>{t('guessTheMemory.manage.confirmDeleteBody')}</Text>
          <View style={styles.manageActionRow}>
            <CelestialButton
              label={cancelDeleteLabel}
              onPress={onCancelDelete}
              disabled={isDeleting}
              variant="subtle"
              style={styles.manageActionButton}
            />
            <CelestialButton
              label={confirmDeleteLabel}
              onPress={() => onConfirmDelete(memory.id)}
              loading={isDeleting}
              variant="primary"
              style={styles.manageActionButton}
            />
          </View>
        </View>
      ) : (
        <View style={styles.manageActionRow}>
          <CelestialButton
            label={playLabel}
            onPress={() => onPlay(memory.id)}
            variant="secondary"
            style={styles.manageActionButton}
          />
          <CelestialButton
            label={editLabel}
            onPress={() => onEdit(memory)}
            variant="subtle"
            style={styles.manageActionButton}
          />
          <CelestialButton
            label={deleteLabel}
            onPress={() => onRequestDelete(memory.id)}
            variant="subtle"
            style={styles.manageActionButton}
          />
        </View>
      )}
    </CelestialCard>
  );
});

export default function GuessTheMemoryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isConfigured, status: authStatus } = useAuth();
  const {
    status: coupleStatus,
    snapshot,
    errorKey: coupleErrorKey,
    refresh: refreshCouple,
  } = useCouple();
  const {
    status: photoStatus,
    photos,
    errorKey: photoErrorKey,
    refresh: refreshPhotos,
  } = usePhotoLibrary();
  const {
    status: memoriesStatus,
    memories,
    errorKey: memoriesErrorKey,
    mutatingId,
    refresh: refreshMemories,
    createMemory,
    updateMemory,
    deleteMemory,
  } = useMemoryPrompts();

  const [activeTab, setActiveTab] = useState<'play' | 'manage'>('play');
  const [gameState, setGameState] = useState<GuessGameState>(() => createGuessGameState([]));
  const [editorState, setEditorState] = useState<{
    readonly mode: 'create' | 'edit';
    readonly initialMemory: MemoryPromptRecord | null;
    readonly key: number;
  } | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [failedImageByPath, setFailedImageByPath] = useState<Readonly<Record<string, string>>>({});
  const [rewardState, setRewardState] = useState<StarRewardBannerState>({ status: 'idle' });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const coupleId = snapshot?.couple?.id ?? null;

  const photoUrlByPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const photo of photos) {
      map.set(photo.path.toLowerCase(), photo.signedUrl);
    }
    return map;
  }, [photos]);

  const memoryById = useMemo(() => {
    const map = new Map<string, MemoryPromptRecord>();
    for (const memory of memories) {
      map.set(memory.id, memory);
    }
    return map;
  }, [memories]);

  const memoryIds = useMemo(() => memories.map((item) => item.id), [memories]);

  const effectiveGame = useMemo(
    () => reconcileGuessGameState(gameState, memoryIds),
    [gameState, memoryIds],
  );

  const currentMemoryId = getCurrentMemoryId(effectiveGame);
  const currentMemory = currentMemoryId ? (memoryById.get(currentMemoryId) ?? null) : null;

  // Avoid refetch loops: refresh photos only on genuine return from another screen when previously empty/errored.
  const focusContextRef = useRef({
    shouldRefreshPhotos: false,
    shouldRefreshMemories: false,
    refreshPhotos,
    refreshMemories,
  });
  useEffect(() => {
    focusContextRef.current = {
      shouldRefreshPhotos:
        isConfigured &&
        authStatus === 'authenticated' &&
        Boolean(coupleId) &&
        photoStatus !== 'loading' &&
        (photos.length === 0 || photoStatus === 'error'),
      shouldRefreshMemories:
        isConfigured &&
        authStatus === 'authenticated' &&
        Boolean(coupleId) &&
        memoriesStatus === 'error',
      refreshPhotos,
      refreshMemories,
    };
  }, [
    authStatus,
    coupleId,
    isConfigured,
    memoriesStatus,
    photoStatus,
    photos.length,
    refreshMemories,
    refreshPhotos,
  ]);

  const wasBlurredRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      const wasBlurred = wasBlurredRef.current;
      wasBlurredRef.current = false;
      if (wasBlurred) {
        const current = focusContextRef.current;
        if (current.shouldRefreshPhotos) {
          void current.refreshPhotos();
        }
        if (current.shouldRefreshMemories) {
          void current.refreshMemories();
        }
      }
      return () => {
        wasBlurredRef.current = true;
      };
    }, []),
  );

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const handleRefreshAll = useCallback(() => {
    setBannerError(null);
    void refreshPhotos();
    void refreshMemories();
  }, [refreshMemories, refreshPhotos]);

  const handleReloadPhotos = useCallback(() => {
    void refreshPhotos();
  }, [refreshPhotos]);

  const handleOpenPhotoLibrary = useCallback(() => {
    setEditorState(null);
    router.push('/photos');
  }, [router]);

  const handleOpenCreateEditor = useCallback(() => {
    setEditorError(null);
    setBannerError(null);
    setBannerSuccess(null);
    setEditorState({
      mode: 'create',
      initialMemory: null,
      key: Date.now(),
    });
  }, []);

  const handleOpenEditEditor = useCallback((memory: MemoryPromptRecord) => {
    setEditorError(null);
    setBannerError(null);
    setBannerSuccess(null);
    setEditorState({
      mode: 'edit',
      initialMemory: memory,
      key: Date.now(),
    });
  }, []);

  const handleCloseEditor = useCallback(() => {
    if (mutatingId) {
      return;
    }
    setEditorState(null);
    setEditorError(null);
  }, [mutatingId]);

  const handleSubmitEditor = useCallback(
    async (input: {
      readonly photoPath: string;
      readonly question: string;
      readonly answer: string;
    }) => {
      if (!editorState) {
        return;
      }

      setEditorError(null);

      if (editorState.mode === 'create') {
        const res = await createMemory(input);
        if (res.ok) {
          setGameState((prev) => createGuessGameState([res.data.id, ...prev.orderIds], res.data.id));
          setEditorState(null);
          setBannerSuccess(t('guessTheMemory.feedback.created'));
        } else {
          setEditorError(t(`guessTheMemory.errors.${res.errorKey}`));
        }
        return;
      }

      const target = editorState.initialMemory;
      if (!target) {
        return;
      }

      const res = await updateMemory({
        id: target.id,
        photoPath: input.photoPath,
        question: input.question,
        answer: input.answer,
      });

      if (res.ok) {
        setEditorState(null);
        setBannerSuccess(t('guessTheMemory.feedback.updated'));
      } else {
        setEditorError(t(`guessTheMemory.errors.${res.errorKey}`));
      }
    },
    [createMemory, editorState, t, updateMemory],
  );

  const handleConfirmDelete = useCallback(
    async (id: string) => {
      setBannerError(null);
      setBannerSuccess(null);
      const res = await deleteMemory(id);
      setConfirmDeleteId(null);
      if (res.ok) {
        setBannerSuccess(t('guessTheMemory.feedback.deleted'));
      } else {
        setBannerError(t(`guessTheMemory.errors.${res.errorKey}`));
      }
    },
    [deleteMemory, t],
  );

  const handleRevealAnswer = useCallback(() => {
    setGameState((prev) => revealMemoryAnswer(reconcileGuessGameState(prev, memoryIds)));

    if (isConfigured && authStatus === 'authenticated' && coupleId) {
      setRewardState({ status: 'claiming' });
      void claimGameStarReward('guess_the_memory').then((res) => {
        if (!mountedRef.current) {
          return;
        }
        if (res.ok) {
          setRewardState({ status: 'claimed', outcome: res.data });
        } else {
          setRewardState({ status: 'error', errorKey: res.errorKey });
        }
      });
    }
  }, [authStatus, coupleId, isConfigured, memoryIds]);

  const handlePreviousMemory = useCallback(() => {
    setGameState((prev) => goToPreviousMemory(reconcileGuessGameState(prev, memoryIds)));
  }, [memoryIds]);

  const handleNextMemory = useCallback(() => {
    setGameState((prev) => advanceToNextMemory(reconcileGuessGameState(prev, memoryIds)));
  }, [memoryIds]);

  const handleShuffleMemories = useCallback(() => {
    setGameState(shuffleGuessGame(memoryIds));
  }, [memoryIds]);

  const handlePlaySpecificMemory = useCallback(
    (memoryId: string) => {
      setGameState((prev) => {
        const reconciled = reconcileGuessGameState(prev, memoryIds);
        return createGuessGameState(reconciled.orderIds, memoryId);
      });
      setActiveTab('play');
    },
    [memoryIds],
  );

  const handlePlayImageError = useCallback((photoPath: string, failedUrl: string) => {
    const cleanPath = photoPath.toLowerCase();
    setFailedImageByPath((prev) => {
      if (prev[cleanPath] === failedUrl) {
        return prev;
      }
      return { ...prev, [cleanPath]: failedUrl };
    });
  }, []);

  const currentPhotoSignedUrl = currentMemory
    ? photoUrlByPath.get(currentMemory.photoPath.toLowerCase())
    : undefined;

  const hasCurrentImageError = Boolean(
    currentMemory &&
      currentPhotoSignedUrl &&
      failedImageByPath[currentMemory.photoPath.toLowerCase()] === currentPhotoSignedUrl,
  );

  const isCoupleInitialLoading =
    authStatus === 'loading' || coupleStatus === 'loading' || coupleStatus === 'idle';
  const isInitialContentLoading =
    (memoriesStatus === 'loading' || memoriesStatus === 'idle') && memories.length === 0;
  const isInitialPhotosLoading =
    (photoStatus === 'loading' || photoStatus === 'idle') && photos.length === 0 && memories.length === 0;

  let bodyContent: React.ReactNode;

  if (!isConfigured) {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('guessTheMemory.unconfigured.title')}
        </Text>
        <Text style={styles.statusBody}>{t('guessTheMemory.unconfigured.body')}</Text>
        <CelestialButton
          label={t('guessTheMemory.backLabel')}
          onPress={handleBack}
          variant="secondary"
        />
      </CelestialCard>
    );
  } else if (coupleStatus === 'error') {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('guessTheMemory.loadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`couple.errors.${coupleErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('guessTheMemory.retryLabel')}
          onPress={() => void refreshCouple()}
          variant="primary"
        />
      </CelestialCard>
    );
  } else if (isCoupleInitialLoading) {
    bodyContent = (
      <CelestialCard style={styles.loadingCard}>
        <View accessibilityLiveRegion="polite" style={styles.loadingContent}>
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.statusBody}>{t('guessTheMemory.loading')}</Text>
        </View>
      </CelestialCard>
    );
  } else if (!coupleId) {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('guessTheMemory.noCouple.title')}
        </Text>
        <Text style={styles.statusBody}>{t('guessTheMemory.noCouple.body')}</Text>
        <CelestialButton
          label={t('guessTheMemory.noCouple.action')}
          onPress={() => router.replace('/couple')}
          variant="primary"
        />
      </CelestialCard>
    );
  } else if (memoriesStatus === 'error' && memories.length === 0) {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('guessTheMemory.loadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`guessTheMemory.errors.${memoriesErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('guessTheMemory.retryLabel')}
          onPress={() => void refreshMemories()}
          variant="primary"
        />
      </CelestialCard>
    );
  } else if (isInitialContentLoading || isInitialPhotosLoading) {
    bodyContent = (
      <CelestialCard style={styles.loadingCard}>
        <View accessibilityLiveRegion="polite" style={styles.loadingContent}>
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.statusBody}>{t('guessTheMemory.loading')}</Text>
        </View>
      </CelestialCard>
    );
  } else if (photoStatus === 'error' && photos.length === 0 && memories.length === 0) {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('guessTheMemory.photoLoadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`photos.errors.${photoErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('guessTheMemory.retryLabel')}
          onPress={handleRefreshAll}
          variant="primary"
        />
      </CelestialCard>
    );
  } else {
    bodyContent = (
      <View style={styles.contentStack}>
        <View style={styles.modeSwitchRow}>
          <Pressable
            onPress={() => setActiveTab('play')}
            accessibilityRole="button"
            accessibilityState={{ selected: activeTab === 'play' }}
            style={({ pressed }) => [
              styles.modePill,
              activeTab === 'play' && styles.modePillActive,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.modePillText,
                activeTab === 'play' && styles.modePillTextActive,
              ]}
            >
              {t('guessTheMemory.tabs.play')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab('manage')}
            accessibilityRole="button"
            accessibilityState={{ selected: activeTab === 'manage' }}
            style={({ pressed }) => [
              styles.modePill,
              activeTab === 'manage' && styles.modePillActive,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.modePillText,
                activeTab === 'manage' && styles.modePillTextActive,
              ]}
            >
              {t('guessTheMemory.tabs.manage', { count: memories.length })}
            </Text>
          </Pressable>
        </View>

        {bannerError ? (
          <View style={styles.errorBanner} accessibilityLiveRegion="polite">
            <Text style={styles.errorBannerText}>{bannerError}</Text>
          </View>
        ) : null}

        {bannerSuccess ? (
          <View style={styles.successBanner} accessibilityLiveRegion="polite">
            <Text style={styles.successBannerText}>{bannerSuccess}</Text>
          </View>
        ) : null}

        {photoStatus === 'error' || hasCurrentImageError ? (
          <CelestialCard style={styles.photoWarningBanner}>
            <Text style={styles.errorBannerText}>{t('guessTheMemory.photoWarningBanner')}</Text>
            <CelestialButton
              label={t('guessTheMemory.reloadPhotosLabel')}
              onPress={handleReloadPhotos}
              loading={photoStatus === 'loading'}
              variant="secondary"
            />
          </CelestialCard>
        ) : null}

        {memories.length === 0 ? (
          photos.length === 0 ? (
            <CelestialCard highlighted style={styles.statusCard}>
              <Text style={styles.statusTitle} accessibilityRole="header">
                {t('guessTheMemory.emptyNoPhotos.title')}
              </Text>
              <Text style={styles.statusBody}>{t('guessTheMemory.emptyNoPhotos.body')}</Text>
              <View style={styles.emptyActions}>
                <CelestialButton
                  label={t('guessTheMemory.emptyNoPhotos.action')}
                  onPress={() => router.push('/photos')}
                  variant="primary"
                />
                <CelestialButton
                  label={t('guessTheMemory.refreshLabel')}
                  onPress={handleRefreshAll}
                  loading={photoStatus === 'loading'}
                  variant="secondary"
                />
              </View>
            </CelestialCard>
          ) : (
            <CelestialCard highlighted style={styles.statusCard}>
              <Text style={styles.statusTitle} accessibilityRole="header">
                {t('guessTheMemory.emptyMemories.title')}
              </Text>
              <Text style={styles.statusBody}>{t('guessTheMemory.emptyMemories.body')}</Text>
              <CelestialButton
                label={t('guessTheMemory.emptyMemories.action')}
                onPress={handleOpenCreateEditor}
                variant="primary"
              />
            </CelestialCard>
          )
        ) : activeTab === 'play' && currentMemory ? (
          <View style={styles.playStack}>
            <MemoryPlayCard
              key={currentMemory.id}
              memoryId={currentMemory.id}
              photoPath={currentMemory.photoPath}
              signedUrl={currentPhotoSignedUrl}
              question={currentMemory.question}
              answer={currentMemory.answer}
              currentPosition={effectiveGame.currentIndex + 1}
              totalCount={effectiveGame.orderIds.length}
              isAnswerRevealed={effectiveGame.isAnswerRevealed}
              photoMissingFromLibrary={
                photoStatus === 'loaded' && !currentPhotoSignedUrl
              }
              badgeLabel={t('guessTheMemory.play.cardBadge')}
              progressLabel={t('guessTheMemory.play.progress', {
                current: effectiveGame.currentIndex + 1,
                total: effectiveGame.orderIds.length,
              })}
              questionLabel={t('guessTheMemory.play.questionLabel')}
              promptHint={t('guessTheMemory.play.promptHint')}
              revealButtonLabel={t('guessTheMemory.play.revealAnswer')}
              answerLabel={t('guessTheMemory.play.answerLabel')}
              revealNote={t('guessTheMemory.play.revealNote')}
              previousLabel={t('guessTheMemory.play.previous')}
              nextLabel={t('guessTheMemory.play.next')}
              shuffleLabel={t('guessTheMemory.play.shuffle')}
              editLabel={t('guessTheMemory.play.editButton')}
              photoAccessibilityLabel={t('guessTheMemory.play.photoAccessibility', {
                current: effectiveGame.currentIndex + 1,
                total: effectiveGame.orderIds.length,
              })}
              photoUnavailableLabel={
                photoStatus === 'loaded' && !currentPhotoSignedUrl
                  ? t('guessTheMemory.play.photoMissing')
                  : t('guessTheMemory.play.photoUnavailable')
              }
              onReveal={handleRevealAnswer}
              onPrevious={handlePreviousMemory}
              onNext={handleNextMemory}
              onShuffle={handleShuffleMemories}
              onEdit={() => handleOpenEditEditor(currentMemory)}
              onImageError={handlePlayImageError}
            />

            {effectiveGame.isAnswerRevealed ? <StarRewardBanner state={rewardState} /> : null}

            <CelestialButton
              label={t('guessTheMemory.addMemoryButton')}
              onPress={handleOpenCreateEditor}
              variant="secondary"
            />
          </View>
        ) : (
          <View style={styles.manageStack}>
            <CelestialButton
              label={t('guessTheMemory.addMemoryButton')}
              onPress={handleOpenCreateEditor}
              variant="primary"
            />

            {memories.map((memory, index) => (
              <ManagedMemoryCard
                key={memory.id}
                memory={memory}
                signedUrl={photoUrlByPath.get(memory.photoPath.toLowerCase())}
                index={index}
                isDeleting={mutatingId === memory.id}
                confirmingDelete={confirmDeleteId === memory.id}
                playLabel={t('guessTheMemory.manage.playButton')}
                editLabel={t('guessTheMemory.manage.editButton')}
                deleteLabel={t('guessTheMemory.manage.deleteButton')}
                confirmDeleteLabel={t('guessTheMemory.manage.confirmDelete')}
                cancelDeleteLabel={t('guessTheMemory.manage.cancelDelete')}
                questionLabel={t('guessTheMemory.manage.questionLabel')}
                answerLabel={t('guessTheMemory.manage.answerLabel')}
                photoMissingLabel={t('guessTheMemory.manage.photoMissing')}
                onPlay={handlePlaySpecificMemory}
                onEdit={handleOpenEditEditor}
                onRequestDelete={(id) => setConfirmDeleteId(id)}
                onCancelDelete={() => setConfirmDeleteId(null)}
                onConfirmDelete={(id) => void handleConfirmDelete(id)}
              />
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <CelestialBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerColumn}>
            <View style={styles.topBar}>
              <Pressable
                onPress={handleBack}
                accessibilityRole="button"
                accessibilityLabel={t('guessTheMemory.backAccessibility')}
                style={({ pressed }) => [styles.pillButton, pressed && styles.pressed]}
              >
                <Text style={styles.pillButtonText}>← {t('guessTheMemory.backLabel')}</Text>
              </Pressable>

              {isConfigured && coupleId ? (
                <Pressable
                  onPress={handleRefreshAll}
                  disabled={memoriesStatus === 'loading' || photoStatus === 'loading'}
                  accessibilityRole="button"
                  accessibilityLabel={t('guessTheMemory.refreshAccessibility')}
                  style={({ pressed }) => [
                    styles.pillButton,
                    (memoriesStatus === 'loading' || photoStatus === 'loading') &&
                      styles.disabledPill,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.pillButtonText}>↻ {t('guessTheMemory.refreshLabel')}</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.header}>
              <OrbitBadge label={t('guessTheMemory.badge')} tone="subtle" />
              <Text style={styles.title} accessibilityRole="header">
                {t('guessTheMemory.title')}
              </Text>
              <Text style={styles.subtitle}>{t('guessTheMemory.subtitle')}</Text>
            </View>

            {bodyContent}
          </View>
        </ScrollView>
      </SafeAreaView>

      {editorState && coupleId ? (
        <MemoryEditorModal
          key={editorState.key}
          visible
          mode={editorState.mode}
          coupleId={coupleId}
          photos={photos}
          initialMemory={editorState.initialMemory}
          isSaving={Boolean(mutatingId)}
          serverError={editorError}
          onClose={handleCloseEditor}
          onOpenPhotoLibrary={handleOpenPhotoLibrary}
          onSubmit={handleSubmitEditor}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background.deepSpace,
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: layout.bottomNavClearance,
    alignItems: 'center',
  },
  innerColumn: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  pillButton: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillButtonText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  disabledPill: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.78,
  },
  header: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    color: colors.text.primary,
  },
  subtitle: {
    ...typography.body,
    color: colors.text.secondary,
  },
  contentStack: {
    gap: spacing.md,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: 'rgba(14, 21, 48, 0.8)',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    padding: 4,
  },
  modePill: {
    flex: 1,
    minHeight: layout.minTouchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  modePillActive: {
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: colors.border.accent,
  },
  modePillText: {
    ...typography.caption,
    color: colors.text.muted,
    fontWeight: '600',
  },
  modePillTextActive: {
    color: colors.text.accent,
    fontWeight: '700',
  },
  loadingCard: {
    paddingVertical: spacing.xxl,
  },
  loadingContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  statusCard: {
    gap: spacing.md,
  },
  statusTitle: {
    ...typography.cardTitle,
    color: colors.text.primary,
  },
  statusBody: {
    ...typography.body,
    color: colors.text.secondary,
  },
  emptyActions: {
    gap: spacing.sm,
  },
  errorBanner: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(242, 167, 198, 0.5)',
    backgroundColor: 'rgba(242, 167, 198, 0.12)',
    padding: spacing.md,
  },
  errorBannerText: {
    ...typography.caption,
    color: colors.accent.rose,
  },
  successBanner: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(114, 214, 201, 0.45)',
    backgroundColor: 'rgba(114, 214, 201, 0.12)',
    padding: spacing.md,
  },
  successBannerText: {
    ...typography.caption,
    color: colors.accent.teal,
  },
  photoWarningBanner: {
    gap: spacing.sm,
    borderColor: 'rgba(242, 167, 198, 0.5)',
    backgroundColor: 'rgba(242, 167, 198, 0.12)',
  },
  playStack: {
    gap: spacing.md,
  },
  manageStack: {
    gap: spacing.md,
  },
  manageCard: {
    gap: spacing.md,
  },
  manageTopRow: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  thumbnailFrame: {
    width: 82,
    height: 82,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.midnight,
    overflow: 'hidden',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  thumbnailFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailFallbackGlyph: {
    fontSize: 20,
    color: colors.accent.teal,
  },
  manageTextColumn: {
    flex: 1,
    gap: 2,
  },
  manageLabel: {
    ...typography.caption,
    color: colors.accent.teal,
    fontWeight: '600',
  },
  manageQuestion: {
    ...typography.body,
    color: colors.text.primary,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  manageAnswer: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  missingPhotoNote: {
    ...typography.caption,
    color: colors.accent.rose,
    marginTop: spacing.xs,
  },
  manageActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  manageActionButton: {
    flex: 1,
    minWidth: 92,
  },
  deleteConfirmBox: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(242, 167, 198, 0.45)',
    backgroundColor: 'rgba(242, 167, 198, 0.08)',
  },
  deleteConfirmText: {
    ...typography.caption,
    color: colors.accent.rose,
  },
});
