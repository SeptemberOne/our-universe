import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { triggerHaptic } from '@/lib/haptics';
import { colors, layout, radius, shadows, spacing, typography } from '@/theme/tokens';

export type CelestialButtonVariant = 'primary' | 'secondary' | 'subtle';

interface CelestialButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: CelestialButtonVariant;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly style?: StyleProp<ViewStyle>;
}

export function CelestialButton({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  style,
}: CelestialButtonProps) {
  const isDisabled = disabled || loading;

  const handlePress = () => {
    if (!isDisabled) {
      triggerHaptic('selection');
      onPress();
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && styles.secondary,
        variant === 'subtle' && styles.subtle,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' ? colors.text.inverse : colors.accent.starlight}
        />
      ) : (
        <Text
          style={[
            styles.label,
            variant === 'primary' && styles.primaryLabel,
            variant === 'secondary' && styles.secondaryLabel,
            variant === 'subtle' && styles.subtleLabel,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: layout.minTouchTarget + 4,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm + 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  primary: {
    backgroundColor: colors.accent.starlight,
    borderColor: colors.accent.starlight,
    ...shadows.champagneGlow,
  },
  secondary: {
    backgroundColor: colors.surface.violetTint,
    borderColor: colors.border.violet,
  },
  subtle: {
    backgroundColor: colors.surface.pill,
    borderColor: colors.border.subtle,
  },
  disabled: {
    opacity: 0.48,
  },
  pressed: {
    opacity: 0.86,
    transform: [{ scale: 0.985 }],
  },
  label: {
    ...typography.body,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  primaryLabel: {
    color: colors.text.inverse,
    fontWeight: '700',
  },
  secondaryLabel: {
    color: colors.text.primary,
  },
  subtleLabel: {
    color: colors.text.secondary,
  },
});
