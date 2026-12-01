import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Line, RadialGradient, Rect, Stop } from 'react-native-svg';

/**
 * Aged walnut wooden table surface rendered beneath the open scrapbook.
 */
export const WoodTableBackdrop = memo(function WoodTableBackdrop() {
  return (
    <View style={styles.root} pointerEvents="none" accessible={false} accessibilityElementsHidden>
      <LinearGradient
        colors={['#1F130D', '#352116', '#2B1A11', '#180E09']}
        locations={[0, 0.34, 0.72, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <Svg width="100%" height="100%" viewBox="0 0 400 800" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="tableWarmGlow" cx="50%" cy="46%" r="58%">
            <Stop offset="0%" stopColor="#9E6E42" stopOpacity={0.22} />
            <Stop offset="55%" stopColor="#5C3B22" stopOpacity={0.08} />
            <Stop offset="100%" stopColor="#0E0704" stopOpacity={0.55} />
          </RadialGradient>
        </Defs>

        {/* Plank seams & subtle aged grain striations */}
        {[58, 134, 218, 306, 372].map((x) => (
          <Line
            key={`seam-${x}`}
            x1={x}
            y1={0}
            x2={x}
            y2={800}
            stroke="rgba(16, 8, 4, 0.45)"
            strokeWidth={1.2}
          />
        ))}
        {[18, 40, 88, 112, 162, 195, 245, 278, 336, 355].map((x, idx) => (
          <Line
            key={`grain-${x}`}
            x1={x}
            y1={0}
            x2={x + (idx % 2 === 0 ? 4 : -4)}
            y2={800}
            stroke={idx % 2 === 0 ? 'rgba(186, 134, 88, 0.05)' : 'rgba(22, 11, 6, 0.18)'}
            strokeWidth={idx % 3 === 0 ? 2 : 1}
          />
        ))}

        {/* Ambient warm desk light vignette */}
        <Rect x="0" y="0" width="400" height="800" fill="url(#tableWarmGlow)" />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#1E120C',
  },
});
