import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CelestialCard } from '@/components/CelestialCard';
import { OrbitBadge } from '@/components/OrbitBadge';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';
import type { LoveLetterRecord } from './types';

interface LetterEnvelopeCardProps {
  readonly letter: LoveLetterRecord;
  readonly typeLabel: string;
  readonly openWhenLabel: string | null;
  readonly authorLabel: string;
  readonly dateLabel: string;
  readonly openHintLabel: string;
  readonly accessibilityLabel: string;
  readonly onOpen: (letter: LoveLetterRecord) => void;
}

function accentColorForType(type: LoveLetterRecord['letterType']): string {
  switch (type) {
    case 'open_when':
      return colors.accent.teal;
    case 'love_note':
      return colors.accent.starlight;
    case 'love_letter':
      return colors.accent.rose;
  }
}

function symbolForType(type: LoveLetterRecord['letterType']): string {
  switch (type) {
    case 'open_when':
      return '✦';
    case 'love_note':
      return '✧';
    case 'love_letter':
      return '♡';
  }
}

function LetterEnvelopeCardComponent({
  letter,
  typeLabel,
  openWhenLabel,
  authorLabel,
  dateLabel,
  openHintLabel,
  accessibilityLabel,
  onOpen,
}: LetterEnvelopeCardProps) {
  const accent = accentColorForType(letter.letterType);
  const symbol = symbolForType(letter.letterType);

  const handlePress = useCallback(() => {
    onOpen(letter);
  }, [letter, onOpen]);

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={openHintLabel}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      <CelestialCard highlighted={letter.letterType === 'open_when'} style={styles.envelope}>
        <View style={styles.flapLine} pointerEvents="none" />

        <View style={styles.topRow}>
          <View style={[styles.sealBadge, { borderColor: accent }]}>
            <Text style={[styles.sealSymbol, { color: accent }]} accessibilityElementsHidden>
              {symbol}
            </Text>
          </View>

          <View style={styles.topBadges}>
            <OrbitBadge
              label={typeLabel}
              tone={letter.letterType === 'open_when' ? 'accent' : 'subtle'}
            />
          </View>
        </View>

        {openWhenLabel ? (
          <View style={styles.occasionBanner}>
            <Text style={styles.occasionText} numberOfLines={2}>
              {openWhenLabel}
            </Text>
          </View>
        ) : null}

        <Text style={styles.title} numberOfLines={2}>
          {letter.title}
        </Text>

        <Text style={styles.preview} numberOfLines={2}>
          {letter.body}
        </Text>

        <View style={styles.footerRow}>
          <Text style={styles.metaText}>{authorLabel}</Text>
          {dateLabel ? <Text style={styles.dateText}>{dateLabel}</Text> : null}
        </View>
      </CelestialCard>
    </Pressable>
  );
}

export const LetterEnvelopeCard = memo(LetterEnvelopeCardComponent);

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.99 }],
  },
  envelope: {
    gap: spacing.sm,
    minHeight: layout.minTouchTarget,
    overflow: 'hidden',
  },
  flapLine: {
    height: 1,
    backgroundColor: 'rgba(247, 208, 138, 0.22)',
    marginHorizontal: -spacing.lg,
    marginBottom: spacing.xs,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sealBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sealSymbol: {
    fontSize: 16,
  },
  topBadges: {
    flexShrink: 1,
    alignItems: 'flex-end',
  },
  occasionBanner: {
    alignSelf: 'flex-start',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'rgba(114, 214, 201, 0.35)',
    backgroundColor: 'rgba(114, 214, 201, 0.1)',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
  },
  occasionText: {
    ...typography.caption,
    color: colors.accent.teal,
    fontWeight: '600',
  },
  title: {
    ...typography.cardTitle,
    color: colors.text.primary,
  },
  preview: {
    ...typography.body,
    color: colors.text.secondary,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: 'rgba(214, 224, 255, 0.1)',
  },
  metaText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '600',
    flex: 1,
  },
  dateText: {
    ...typography.caption,
    color: colors.text.muted,
  },
});
