import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, shadows, spacing } from '@/theme/tokens';

interface CelestialCardProps {
  readonly children: ReactNode;
  readonly highlighted?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}

export function CelestialCard({ children, highlighted = false, style }: CelestialCardProps) {
  return (
    <View style={[styles.card, highlighted && styles.highlighted, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    padding: spacing.lg + 2,
    ...shadows.card,
  },
  highlighted: {
    backgroundColor: colors.surface.cardElevated,
    borderColor: colors.border.accent,
    ...shadows.elevated,
  },
});
