import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SUPPORTED_LANGUAGES, type AppLanguage } from '@/i18n';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

interface LanguageToggleProps {
  readonly currentLanguage: AppLanguage;
  readonly onSelectLanguage: (language: AppLanguage) => void;
  readonly groupAccessibilityLabel: string;
  readonly compact?: boolean;
}

export function LanguageToggle({
  currentLanguage,
  onSelectLanguage,
  groupAccessibilityLabel,
  compact = false,
}: LanguageToggleProps) {
  return (
    <View
      style={[styles.container, compact && styles.containerCompact]}
      accessible={false}
      accessibilityLabel={groupAccessibilityLabel}
    >
      {SUPPORTED_LANGUAGES.map((option) => {
        const isSelected = option.code === currentLanguage;
        return (
          <Pressable
            key={option.code}
            onPress={() => {
              onSelectLanguage(option.code);
            }}
            accessibilityRole="button"
            accessibilityLabel={option.accessibilityLabel}
            accessibilityState={{ selected: isSelected }}
            style={({ pressed }) => [
              styles.option,
              compact && styles.optionCompact,
              isSelected && styles.optionSelected,
              pressed && styles.optionPressed,
            ]}
          >
            <Text
              style={[styles.label, compact && styles.labelCompact, isSelected && styles.labelSelected]}
              numberOfLines={1}
            >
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
    flexShrink: 0,
  },
  containerCompact: {
    padding: 2,
    gap: 1,
  },
  option: {
    minHeight: layout.minTouchTarget - 8,
    minWidth: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.pill,
  },
  optionCompact: {
    minHeight: 30,
    minWidth: 34,
    paddingHorizontal: 8,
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
  labelCompact: {
    fontSize: 11,
  },
  labelSelected: {
    color: colors.text.accent,
    fontWeight: '600',
  },
});
