import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

interface CelestialInputProps extends Omit<TextInputProps, 'style'> {
  readonly label: string;
  readonly helperText?: string;
}

export function CelestialInput({
  label,
  helperText,
  onFocus,
  onBlur,
  ...inputProps
}: CelestialInputProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.text.muted}
        selectionColor={colors.accent.starlight}
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[styles.input, focused && styles.inputFocused]}
        {...inputProps}
      />
      {helperText ? <Text style={styles.helper}>{helperText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs + 2,
  },
  label: {
    ...typography.caption,
    color: colors.text.secondary,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  input: {
    minHeight: layout.minTouchTarget + 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.surface.input,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 4,
    color: colors.text.primary,
    fontSize: 15,
    lineHeight: 21,
  },
  inputFocused: {
    borderColor: colors.border.accent,
    backgroundColor: 'rgba(17, 21, 43, 0.92)',
  },
  helper: {
    ...typography.caption,
    color: colors.text.muted,
  },
});
