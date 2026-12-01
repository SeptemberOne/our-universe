import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { ScrapbookDecoration, WashiTone } from './albumLayout';

const WASHI_PALETTE: Record<WashiTone, { fill: string; stripe: string; accent: string }> = {
  sage: { fill: 'rgba(170, 190, 158, 0.84)', stripe: 'rgba(246, 243, 232, 0.45)', accent: '#6F8263' },
  dusty_rose: { fill: 'rgba(218, 168, 174, 0.84)', stripe: 'rgba(252, 244, 242, 0.48)', accent: '#A6636C' },
  champagne: { fill: 'rgba(226, 204, 154, 0.84)', stripe: 'rgba(255, 250, 236, 0.48)', accent: '#9A7C44' },
  sky_linen: { fill: 'rgba(169, 191, 209, 0.84)', stripe: 'rgba(245, 249, 252, 0.45)', accent: '#5D7B92' },
  terracotta: { fill: 'rgba(212, 156, 126, 0.84)', stripe: 'rgba(252, 243, 235, 0.45)', accent: '#9A593B' },
  lavender: { fill: 'rgba(193, 178, 214, 0.84)', stripe: 'rgba(249, 245, 255, 0.48)', accent: '#756194' },
};

export const WashiTapeStrip = memo(function WashiTapeStrip({
  tone,
  rotationDeg,
  width = 44,
  height = 14,
}: {
  readonly tone: WashiTone;
  readonly rotationDeg: number;
  readonly width?: number;
  readonly height?: number;
}) {
  const palette = WASHI_PALETTE[tone];

  return (
    <View
      pointerEvents="none"
      style={[
        styles.tapeContainer,
        {
          width,
          height,
          transform: [{ rotate: `${rotationDeg}deg` }],
        },
      ]}
    >
      <Svg width={width} height={height} viewBox="0 0 44 14">
        <Path
          d="M1.5 1 L42.5 0.5 L40.8 4 L43 7.5 L41 11 L42.5 13.5 L1.2 13.2 L2.8 9.8 L0.8 6.5 L2.6 3.2 Z"
          fill={palette.fill}
        />
        <Line x1="6" y1="3.5" x2="38" y2="3.2" stroke={palette.stripe} strokeWidth={1.1} strokeDasharray="3 3" />
        <Line x1="5" y1="10.2" x2="39" y2="10" stroke={palette.stripe} strokeWidth={1} strokeDasharray="2 3" />
      </Svg>
    </View>
  );
});

export const ScrapbookEphemera = memo(function ScrapbookEphemera({
  decoration,
  pageWidth,
  pageHeight,
}: {
  readonly decoration: ScrapbookDecoration;
  readonly pageWidth: number;
  readonly pageHeight: number;
}) {
  const palette = WASHI_PALETTE[decoration.tone];
  const baseSize = decoration.kind === 'paper_scrap' ? 46 : 36;
  const left = decoration.xRatio * pageWidth - baseSize / 2;
  const top = decoration.yRatio * pageHeight - baseSize / 2;

  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[
        styles.ephemeraWrapper,
        {
          left,
          top,
          width: baseSize,
          height: baseSize,
          transform: [
            { rotate: `${decoration.rotationDeg}deg` },
            { scale: decoration.scale },
          ],
        },
      ]}
    >
      {decoration.kind === 'pressed_flower' ? (
        <Svg width={baseSize} height={baseSize} viewBox="0 0 40 40">
          <Path d="M20 35 C20 26 21 20 19 13" stroke="#75845C" strokeWidth={1.4} fill="none" strokeLinecap="round" />
          <Path d="M19.5 25 C15 23 13 20 12 18" stroke="#75845C" strokeWidth={1.2} fill="none" strokeLinecap="round" />
          <Path d="M20 22 C24 20 26 18 27 16" stroke="#75845C" strokeWidth={1.2} fill="none" strokeLinecap="round" />
          <G transform="translate(19, 12)">
            {[0, 60, 120, 180, 240, 300].map((angle) => (
              <Path
                key={angle}
                d="M0 0 C-2.6 -3.5 -2.2 -7.8 0 -9.2 C2.2 -7.8 2.6 -3.5 0 0 Z"
                fill={palette.fill}
                stroke={palette.accent}
                strokeWidth={0.45}
                transform={`rotate(${angle})`}
              />
            ))}
            <Circle cx={0} cy={0} r={2.4} fill="#D5A64A" />
          </G>
        </Svg>
      ) : decoration.kind === 'paper_scrap' ? (
        <Svg width={baseSize} height={baseSize} viewBox="0 0 48 48">
          <Path
            d="M4 10 L42 7 L44 16 L41 24 L43 34 L39 40 L7 42 L5 31 L8 22 Z"
            fill="rgba(229, 211, 179, 0.72)"
            stroke="rgba(160, 130, 92, 0.35)"
            strokeWidth={0.8}
          />
          <Line x1="10" y1="18" x2="36" y2="17" stroke="rgba(125, 96, 68, 0.25)" strokeWidth={0.9} />
          <Line x1="10" y1="25" x2="33" y2="24.5" stroke="rgba(125, 96, 68, 0.22)" strokeWidth={0.9} />
          <Line x1="10" y1="32" x2="27" y2="31.5" stroke="rgba(125, 96, 68, 0.2)" strokeWidth={0.9} />
        </Svg>
      ) : decoration.kind === 'vintage_stamp' ? (
        <Svg width={baseSize} height={baseSize} viewBox="0 0 40 40">
          <Rect
            x="4"
            y="6"
            width="32"
            height="28"
            rx="2"
            fill="rgba(246, 236, 214, 0.85)"
            stroke={palette.accent}
            strokeWidth={1.1}
            strokeDasharray="2.5 1.8"
          />
          <Circle cx="20" cy="20" r="9.5" stroke={palette.accent} strokeWidth={0.9} strokeOpacity={0.7} fill="none" />
          <SvgText
            x="20"
            y="22.5"
            textAnchor="middle"
            fontSize="8.5"
            fill={palette.accent}
            fontWeight="700"
          >
            ★
          </SvgText>
        </Svg>
      ) : decoration.kind === 'ribbon_bow' ? (
        <Svg width={baseSize} height={baseSize} viewBox="0 0 40 40">
          <Path
            d="M20 19 C13 11 6 12 7 19 C8 24 14 23 20 19 Z"
            fill={palette.fill}
            stroke={palette.accent}
            strokeWidth={0.8}
          />
          <Path
            d="M20 19 C27 11 34 12 33 19 C32 24 26 23 20 19 Z"
            fill={palette.fill}
            stroke={palette.accent}
            strokeWidth={0.8}
          />
          <Path d="M19 20 L13 33 L17 31 Z" fill={palette.fill} />
          <Path d="M21 20 L27 33 L23 31 Z" fill={palette.fill} />
          <Circle cx="20" cy="19" r="2.8" fill={palette.accent} />
        </Svg>
      ) : (
        <Svg width={baseSize} height={baseSize} viewBox="0 0 40 40">
          <Path
            d="M14 23 C10 18 13 13 18 16 C20 18 20 18 22 16 C27 13 30 18 26 23 L20 29 Z"
            fill="none"
            stroke="rgba(122, 86, 62, 0.52)"
            strokeWidth={1.25}
          />
          <Path d="M6 12 L9 12 M7.5 10.5 L7.5 13.5" stroke="rgba(148, 108, 66, 0.48)" strokeWidth={1} strokeLinecap="round" />
          <Path d="M31 28 L34 28 M32.5 26.5 L32.5 29.5" stroke="rgba(148, 108, 66, 0.48)" strokeWidth={1} strokeLinecap="round" />
        </Svg>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  tapeContainer: {
    zIndex: 8,
  },
  ephemeraWrapper: {
    position: 'absolute',
    zIndex: 2,
    opacity: 0.9,
  },
});
