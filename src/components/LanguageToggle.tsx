import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SUPPORTED_LANGUAGES, type AppLanguage } from '@/i18n';
import { triggerHaptic } from '@/lib/haptics';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

interface LanguageToggleProps {
  readonly currentLanguage: AppLanguage;
  readonly onSelectLanguage: (language: AppLanguage) => void;
  readonly groupAccessibilityLabel: string;
}

export function LanguageToggle({
  currentLanguage,
  onSelectLanguage,
  groupAccessibilityLabel,
}: LanguageToggleProps) {
  return (
    <View
      style={styles.container}
      accessible={false}
      accessibilityLabel={groupAccessibilityLabel}
    >
      {SUPPORTED_LANGUAGES.map((option) => {
        const isSelected = option.code === currentLanguage;
        return (
          <Pressable
            key={option.code}
            onPress={() => {
              triggerHaptic('selection');
              onSelectLanguage(option.code);
            }}
            accessibilityRole="button"
            accessibilityLabel={option.accessibilityLabel}
            accessibilityState={{ selected: isSelected }}
            style={({ pressed }) => [
              styles.option,
              isSelected && styles.optionSelected,
              pressed && styles.optionPressed,
            ]}
          >
            <Text style={[styles.label, isSelected && styles.labelSelected]}>
              {option.nativeLabel}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface.card,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    padding: 3,
    gap: 2,
  },
  option: {
    minHeight: layout.minTouchTarget - 8,
    minWidth: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.pill,
  },
  optionSelected: {
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: colors.border.accent,
  },
  optionPressed: {
    opacity: 0.8,
  },
  label: {
    ...typography.caption,
    fontSize: 12,
    color: colors.text.muted,
  },
  labelSelected: {
    color: colors.text.accent,
    fontWeight: '600',
  },
});
