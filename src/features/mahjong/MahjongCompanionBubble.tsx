import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { fonts, radius, spacing } from '@/theme/tokens';

import type { CompanionPoint, ScreenBounds } from '../companions/types';
import {
  MAHJONG_COMPANION_SIZE,
  type MahjongCompanionAnchors,
  type MahjongDialogueMessage,
} from './mahjongCompanion';

export interface MahjongCompanionBubbleProps {
  readonly dialogue: MahjongDialogueMessage;
  readonly speakerPos: CompanionPoint;
  readonly bounds: ScreenBounds;
  readonly anchors?: MahjongCompanionAnchors | null;
}

/**
 * Elegant, non-blocking speech bubble visually anchored beside the speaking
 * companion (Luna at the top, Sol at the bottom) without obscuring tiles or controls.
 */
export const MahjongCompanionBubble = memo(function MahjongCompanionBubble({
  dialogue,
  speakerPos,
  bounds,
  anchors = null,
}: MahjongCompanionBubbleProps) {
  const { t } = useTranslation();
  const isLuna = dialogue.speaker === 'luna';

  const maxBubbleWidth = Math.min(248, Math.max(176, bounds.width - MAHJONG_COMPANION_SIZE - 44));
  const speakerCenterX = speakerPos.x + MAHJONG_COMPANION_SIZE / 2;
  const placeOnRight = speakerCenterX < bounds.width * 0.52;

  const rawLeft = placeOnRight
    ? speakerPos.x + MAHJONG_COMPANION_SIZE + 8
    : speakerPos.x - maxBubbleWidth - 8;
  const bubbleLeft = Math.max(10, Math.min(bounds.width - maxBubbleWidth - 10, rawLeft));
  const rawTop = speakerPos.y + 2;
  const minTop = isLuna
    ? Math.max(bounds.topInset + 40, anchors ? anchors.hudBottomY + 2 : 0)
    : anchors
      ? anchors.boardBottomY + 2
      : bounds.topInset + 40;
  const maxTop = isLuna
    ? anchors
      ? Math.max(minTop, anchors.boardTopY - 56)
      : bounds.height - bounds.bottomInset - 110
    : anchors
      ? Math.max(minTop, anchors.controlsTopY - 56)
      : bounds.height - bounds.bottomInset - 110;
  const bubbleTop = Math.max(minTop, Math.min(maxTop, rawTop));

  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[
        styles.bubbleWrap,
        {
          left: bubbleLeft,
          top: bubbleTop,
          maxWidth: maxBubbleWidth,
        },
        isLuna ? styles.lunaBubble : styles.solBubble,
      ]}
    >
      {/* Tail pointing directly toward Luna or Sol */}
      <View
        style={[
          styles.tail,
          isLuna ? styles.lunaTail : styles.solTail,
          placeOnRight ? styles.tailLeft : styles.tailRight,
        ]}
      />
      <Text style={[styles.speakerTag, isLuna ? styles.lunaTag : styles.solTag]}>
        {isLuna ? t('mahjong.companions.lunaName') : t('mahjong.companions.solName')}
      </Text>
      <Text style={styles.messageText} numberOfLines={3}>
        {t(dialogue.textKey)}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  bubbleWrap: {
    position: 'absolute',
    zIndex: 20,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 7,
    borderWidth: 1.25,
    shadowColor: '#02070F',
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  lunaBubble: {
    backgroundColor: 'rgba(14, 24, 46, 0.94)',
    borderColor: 'rgba(182, 204, 255, 0.6)',
  },
  solBubble: {
    backgroundColor: 'rgba(26, 22, 14, 0.94)',
    borderColor: 'rgba(247, 208, 138, 0.65)',
  },
  tail: {
    position: 'absolute',
    top: 16,
    width: 9,
    height: 9,
    transform: [{ rotate: '45deg' }],
    borderWidth: 1,
  },
  lunaTail: {
    backgroundColor: 'rgba(14, 24, 46, 0.94)',
    borderColor: 'rgba(182, 204, 255, 0.6)',
  },
  solTail: {
    backgroundColor: 'rgba(26, 22, 14, 0.94)',
    borderColor: 'rgba(247, 208, 138, 0.65)',
  },
  tailLeft: {
    left: -5,
    borderTopWidth: 0,
    borderRightWidth: 0,
  },
  tailRight: {
    right: -5,
    borderBottomWidth: 0,
    borderLeftWidth: 0,
  },
  speakerTag: {
    fontFamily: fonts.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 1,
  },
  lunaTag: {
    color: '#B8CEFF',
  },
  solTag: {
    color: '#F7D08A',
  },
  messageText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '600',
    color: '#FFFDF5',
  },
});
