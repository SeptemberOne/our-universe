import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { CelestialInput } from '@/components/CelestialInput';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';
import { decodeOpenWhenCategory, validateLoveLetterInput } from './loveLetterLogic';
import {
  LOVE_LETTER_TYPES,
  MAX_LETTER_BODY_LENGTH,
  MAX_LETTER_TITLE_LENGTH,
  MAX_OPEN_WHEN_CUSTOM_LENGTH,
  OPEN_WHEN_PRESETS,
  type LoveLetterRecord,
  type LoveLetterType,
  type OpenWhenPresetKey,
} from './types';

interface LetterEditorModalProps {
  readonly visible: boolean;
  readonly mode: 'create' | 'edit';
  readonly initialLetter: LoveLetterRecord | null;
  readonly isSaving: boolean;
  readonly serverError: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (input: {
    readonly title: string;
    readonly body: string;
    readonly letterType: LoveLetterType;
    readonly openWhenSelection: OpenWhenPresetKey | 'custom' | null;
    readonly customOccasion: string;
  }) => Promise<void>;
}

export function LetterEditorModal({
  visible,
  mode,
  initialLetter,
  isSaving,
  serverError,
  onClose,
  onSubmit,
}: LetterEditorModalProps) {
  const { t } = useTranslation();

  const initialDecoded = decodeOpenWhenCategory(initialLetter?.openWhenCategory);

  const [letterType, setLetterType] = useState<LoveLetterType>(
    () => initialLetter?.letterType ?? 'love_letter',
  );
  const [openWhenSelection, setOpenWhenSelection] = useState<OpenWhenPresetKey | 'custom'>(() => {
    if (initialDecoded.kind === 'preset') {
      return initialDecoded.preset;
    }
    if (initialDecoded.kind === 'custom') {
      return 'custom';
    }
    return 'miss_me';
  });
  const [customOccasion, setCustomOccasion] = useState<string>(() =>
    initialDecoded.kind === 'custom' ? initialDecoded.label : '',
  );
  const [title, setTitle] = useState<string>(() => initialLetter?.title ?? '');
  const [body, setBody] = useState<string>(() => initialLetter?.body ?? '');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSelectType = useCallback((nextType: LoveLetterType) => {
    setLetterType(nextType);
    setValidationError(null);
  }, []);

  const handleSelectPreset = useCallback((choice: OpenWhenPresetKey | 'custom') => {
    setOpenWhenSelection(choice);
    setValidationError(null);
  }, []);

  const handleSave = useCallback(async () => {
    const validation = validateLoveLetterInput({
      title,
      body,
      letterType,
      openWhenSelection: letterType === 'open_when' ? openWhenSelection : null,
      customOccasion,
    });

    if (!validation.ok) {
      setValidationError(t(`loveLetters.validation.${validation.errorKey}`));
      return;
    }

    await onSubmit({
      title: validation.value.title,
      body: validation.value.body,
      letterType: validation.value.letterType,
      openWhenSelection: letterType === 'open_when' ? openWhenSelection : null,
      customOccasion,
    });
  }, [body, customOccasion, letterType, onSubmit, openWhenSelection, t, title]);

  const activeError = validationError ?? serverError;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.shell}>
          <CelestialCard highlighted style={styles.card}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollContent}
            >
              <View style={styles.headerRow}>
                <Text style={styles.title} accessibilityRole="header">
                  {mode === 'create'
                    ? t('loveLetters.editor.createTitle')
                    : t('loveLetters.editor.editTitle')}
                </Text>
                <Pressable
                  onPress={onClose}
                  disabled={isSaving}
                  accessibilityRole="button"
                  accessibilityLabel={t('loveLetters.editor.cancel')}
                  style={({ pressed }) => [styles.closePill, pressed && styles.pressed]}
                >
                  <Text style={styles.closeText}>{t('loveLetters.editor.cancel')}</Text>
                </Pressable>
              </View>

              {activeError ? (
                <View style={styles.errorBanner} accessibilityLiveRegion="polite">
                  <Text style={styles.errorText}>{activeError}</Text>
                </View>
              ) : null}

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('loveLetters.editor.typeLabel')}</Text>
                <View style={styles.chipRow}>
                  {LOVE_LETTER_TYPES.map((typeOption) => {
                    const selected = letterType === typeOption;
                    return (
                      <Pressable
                        key={typeOption}
                        onPress={() => handleSelectType(typeOption)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.chip,
                          selected && styles.chipSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {t(`loveLetters.types.${typeOption}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {letterType === 'open_when' ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>{t('loveLetters.editor.occasionLabel')}</Text>
                  <View style={styles.chipRow}>
                    {OPEN_WHEN_PRESETS.map((preset) => {
                      const selected = openWhenSelection === preset;
                      return (
                        <Pressable
                          key={preset}
                          onPress={() => handleSelectPreset(preset)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          style={({ pressed }) => [
                            styles.chip,
                            selected && styles.chipTealSelected,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[styles.chipText, selected && styles.chipTealTextSelected]}
                          >
                            {t(`loveLetters.openWhenPresets.${preset}`)}
                          </Text>
                        </Pressable>
                      );
                    })}
                    <Pressable
                      onPress={() => handleSelectPreset('custom')}
                      accessibilityRole="button"
                      accessibilityState={{ selected: openWhenSelection === 'custom' }}
                      style={({ pressed }) => [
                        styles.chip,
                        openWhenSelection === 'custom' && styles.chipTealSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          openWhenSelection === 'custom' && styles.chipTealTextSelected,
                        ]}
                      >
                        {t('loveLetters.editor.customOccasionChip')}
                      </Text>
                    </Pressable>
                  </View>

                  {openWhenSelection === 'custom' ? (
                    <View style={styles.customInputWrap}>
                      <CelestialInput
                        label={t('loveLetters.editor.customOccasionLabel')}
                        placeholder={t('loveLetters.editor.customOccasionPlaceholder')}
                        value={customOccasion}
                        onChangeText={(text) => {
                          setCustomOccasion(text);
                          setValidationError(null);
                        }}
                        maxLength={MAX_OPEN_WHEN_CUSTOM_LENGTH}
                      />
                    </View>
                  ) : null}
                </View>
              ) : null}

              <CelestialInput
                label={t('loveLetters.editor.titleLabel')}
                placeholder={t('loveLetters.editor.titlePlaceholder')}
                value={title}
                onChangeText={(text) => {
                  setTitle(text);
                  setValidationError(null);
                }}
                maxLength={MAX_LETTER_TITLE_LENGTH}
                helperText={t('loveLetters.editor.charCount', {
                  count: title.trim().length,
                  max: MAX_LETTER_TITLE_LENGTH,
                })}
              />

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('loveLetters.editor.bodyLabel')}</Text>
                <TextInput
                  placeholder={t('loveLetters.editor.bodyPlaceholder')}
                  placeholderTextColor={colors.text.muted}
                  selectionColor={colors.accent.starlight}
                  accessibilityLabel={t('loveLetters.editor.bodyLabel')}
                  value={body}
                  onChangeText={(text) => {
                    setBody(text);
                    setValidationError(null);
                  }}
                  multiline
                  maxLength={MAX_LETTER_BODY_LENGTH}
                  textAlignVertical="top"
                  style={styles.bodyInput}
                />
                <Text style={styles.helperText}>
                  {t('loveLetters.editor.charCount', {
                    count: body.trim().length,
                    max: MAX_LETTER_BODY_LENGTH,
                  })}
                </Text>
              </View>

              <View style={styles.actionRow}>
                <CelestialButton
                  label={t('loveLetters.editor.cancel')}
                  onPress={onClose}
                  disabled={isSaving}
                  variant="subtle"
                  style={styles.actionButton}
                />
                <CelestialButton
                  label={
                    mode === 'create'
                      ? t('loveLetters.editor.saveCreate')
                      : t('loveLetters.editor.saveEdit')
                  }
                  onPress={() => void handleSave()}
                  loading={isSaving}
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
    backgroundColor: 'rgba(7, 11, 26, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  shell: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    maxHeight: '92%',
  },
  card: {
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
  closePill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.surface.pill,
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
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  chip: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.surface.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipSelected: {
    backgroundColor: colors.surface.pillActive,
    borderColor: colors.border.accent,
  },
  chipTealSelected: {
    backgroundColor: 'rgba(114, 214, 201, 0.16)',
    borderColor: 'rgba(114, 214, 201, 0.55)',
  },
  chipText: {
    ...typography.caption,
    color: colors.text.secondary,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: colors.text.accent,
    fontWeight: '700',
  },
  chipTealTextSelected: {
    color: colors.accent.teal,
    fontWeight: '700',
  },
  customInputWrap: {
    marginTop: spacing.xs,
  },
  bodyInput: {
    minHeight: 168,
    maxHeight: 260,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: 'rgba(7, 11, 26, 0.68)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text.primary,
    fontSize: 15,
    lineHeight: 22,
  },
  helperText: {
    ...typography.caption,
    color: colors.text.muted,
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
