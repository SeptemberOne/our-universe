import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { CelestialInput } from '@/components/CelestialInput';
import type { PhotoLibraryItem } from '@/features/photos/types';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';
import { validateMemoryPromptInput } from './memoryPromptLogic';
import {
  MAX_MEMORY_ANSWER_LENGTH,
  MAX_MEMORY_QUESTION_LENGTH,
  type MemoryPromptRecord,
} from './types';

interface PhotoChoiceTileProps {
  readonly path: string;
  readonly signedUrl: string;
  readonly selected: boolean;
  readonly accessibilityLabel: string;
  readonly onSelect: (path: string) => void;
}

const PhotoChoiceTile = memo(function PhotoChoiceTile({
  path,
  signedUrl,
  selected,
  accessibilityLabel,
  onSelect,
}: PhotoChoiceTileProps) {
  const imageSource = useMemo(() => ({ uri: signedUrl }), [signedUrl]);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const handlePress = useCallback(() => {
    onSelect(path);
  }, [onSelect, path]);

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.photoOption,
        selected && styles.photoOptionSelected,
        pressed && styles.pressed,
      ]}
    >
      {failedUrl === signedUrl ? (
        <View style={styles.photoOptionFallback}>
          <Text style={styles.photoOptionGlyph} accessibilityElementsHidden>
            ✵
          </Text>
        </View>
      ) : (
        <Image
          source={imageSource}
          resizeMode="cover"
          style={styles.photoOptionImage}
          accessible={false}
          onError={() => setFailedUrl(signedUrl)}
        />
      )}
      {selected ? (
        <View style={styles.selectedBadge} pointerEvents="none">
          <Text style={styles.selectedBadgeText} accessibilityElementsHidden>
            ✦
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
});

interface MemoryEditorModalProps {
  readonly visible: boolean;
  readonly mode: 'create' | 'edit';
  readonly coupleId: string;
  readonly photos: readonly PhotoLibraryItem[];
  readonly initialMemory: MemoryPromptRecord | null;
  readonly isSaving: boolean;
  readonly serverError: string | null;
  readonly onClose: () => void;
  readonly onOpenPhotoLibrary: () => void;
  readonly onSubmit: (input: {
    readonly photoPath: string;
    readonly question: string;
    readonly answer: string;
  }) => Promise<void>;
}

export function MemoryEditorModal({
  visible,
  mode,
  coupleId,
  photos,
  initialMemory,
  isSaving,
  serverError,
  onClose,
  onOpenPhotoLibrary,
  onSubmit,
}: MemoryEditorModalProps) {
  const { t } = useTranslation();
  const [selectedPhotoPath, setSelectedPhotoPath] = useState<string>(
    () => initialMemory?.photoPath ?? photos[0]?.path ?? '',
  );
  const [question, setQuestion] = useState<string>(() => initialMemory?.question ?? '');
  const [answer, setAnswer] = useState<string>(() => initialMemory?.answer ?? '');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSelectPhoto = useCallback((path: string) => {
    setSelectedPhotoPath(path);
    setValidationError(null);
  }, []);

  const handleQuestionChange = useCallback((text: string) => {
    setQuestion(text);
    setValidationError(null);
  }, []);

  const handleAnswerChange = useCallback((text: string) => {
    setAnswer(text);
    setValidationError(null);
  }, []);

  const handleSave = useCallback(async () => {
    const validation = validateMemoryPromptInput({
      coupleId,
      photoPath: selectedPhotoPath,
      question,
      answer,
    });

    if (!validation.ok) {
      setValidationError(t(`guessTheMemory.validation.${validation.errorKey}`));
      return;
    }

    await onSubmit(validation.value);
  }, [answer, coupleId, onSubmit, question, selectedPhotoPath, t]);

  const activeError = validationError ?? serverError;
  const canSave = photos.length > 0 || mode === 'edit';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.modalShell}>
          <CelestialCard highlighted style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollContent}
            >
              <View style={styles.headerRow}>
                <Text style={styles.title} accessibilityRole="header">
                  {mode === 'create'
                    ? t('guessTheMemory.editor.createTitle')
                    : t('guessTheMemory.editor.editTitle')}
                </Text>
                <Pressable
                  onPress={onClose}
                  disabled={isSaving}
                  accessibilityRole="button"
                  accessibilityLabel={t('guessTheMemory.editor.cancel')}
                  style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
                >
                  <Text style={styles.closeText}>{t('guessTheMemory.editor.cancel')}</Text>
                </Pressable>
              </View>

              {activeError ? (
                <View style={styles.errorBanner} accessibilityLiveRegion="polite">
                  <Text style={styles.errorText}>{activeError}</Text>
                </View>
              ) : null}

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('guessTheMemory.editor.photoLabel')}</Text>
                {photos.length === 0 ? (
                  <View style={styles.noPhotosBox}>
                    <Text style={styles.noPhotosBody}>
                      {t('guessTheMemory.editor.noPhotosBody')}
                    </Text>
                    <CelestialButton
                      label={t('guessTheMemory.emptyNoPhotos.action')}
                      onPress={onOpenPhotoLibrary}
                      variant="secondary"
                    />
                  </View>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.photoStrip}
                  >
                    {photos.map((photo, index) => (
                      <PhotoChoiceTile
                        key={photo.path}
                        path={photo.path}
                        signedUrl={photo.signedUrl}
                        selected={photo.path === selectedPhotoPath}
                        accessibilityLabel={t('guessTheMemory.editor.photoChoiceAccessibility', {
                          index: index + 1,
                        })}
                        onSelect={handleSelectPhoto}
                      />
                    ))}
                  </ScrollView>
                )}
              </View>

              <CelestialInput
                label={t('guessTheMemory.editor.questionLabel')}
                placeholder={t('guessTheMemory.editor.questionPlaceholder')}
                value={question}
                onChangeText={handleQuestionChange}
                maxLength={MAX_MEMORY_QUESTION_LENGTH}
                multiline
                helperText={t('guessTheMemory.editor.charCount', {
                  count: question.trim().length,
                  max: MAX_MEMORY_QUESTION_LENGTH,
                })}
              />

              <CelestialInput
                label={t('guessTheMemory.editor.answerLabel')}
                placeholder={t('guessTheMemory.editor.answerPlaceholder')}
                value={answer}
                onChangeText={handleAnswerChange}
                maxLength={MAX_MEMORY_ANSWER_LENGTH}
                multiline
                helperText={t('guessTheMemory.editor.charCount', {
                  count: answer.trim().length,
                  max: MAX_MEMORY_ANSWER_LENGTH,
                })}
              />

              <View style={styles.actionRow}>
                <CelestialButton
                  label={t('guessTheMemory.editor.cancel')}
                  onPress={onClose}
                  disabled={isSaving}
                  variant="subtle"
                  style={styles.actionButton}
                />
                <CelestialButton
                  label={
                    mode === 'create'
                      ? t('guessTheMemory.editor.saveCreate')
                      : t('guessTheMemory.editor.saveEdit')
                  }
                  onPress={() => void handleSave()}
                  loading={isSaving}
                  disabled={!canSave || isSaving}
                  variant="primary"
                  style={styles.actionButton}
                />
              </View>
            </ScrollView>
          </CelestialCard>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 11, 26, 0.86)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalShell: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    maxHeight: '90%',
  },
  modalCard: {
    maxHeight: '100%',
  },
  scrollContent: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  title: {
    ...typography.cardTitle,
    color: colors.text.primary,
    flex: 1,
  },
  closeButton: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
  errorBanner: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(242, 167, 198, 0.5)',
    backgroundColor: 'rgba(242, 167, 198, 0.12)',
    padding: spacing.md,
  },
  errorText: {
    ...typography.caption,
    color: colors.accent.rose,
  },
  fieldGroup: {
    gap: spacing.xs + 2,
  },
  fieldLabel: {
    ...typography.caption,
    color: colors.text.secondary,
    fontWeight: '600',
  },
  noPhotosBox: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: 'rgba(7, 11, 26, 0.5)',
  },
  noPhotosBody: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  photoStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  photoOption: {
    width: 84,
    height: 84,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.midnight,
    overflow: 'hidden',
  },
  photoOptionSelected: {
    borderWidth: 2,
    borderColor: colors.accent.starlight,
  },
  photoOptionImage: {
    width: '100%',
    height: '100%',
  },
  photoOptionFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoOptionGlyph: {
    fontSize: 18,
    color: colors.accent.teal,
  },
  selectedBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(7, 11, 26, 0.84)',
    borderWidth: 1,
    borderColor: colors.accent.starlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeText: {
    fontSize: 11,
    color: colors.accent.starlight,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionButton: {
    flex: 1,
  },
});
