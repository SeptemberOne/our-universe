import { Platform } from 'react-native';

export const fonts = {
  serif: Platform.select({
    ios: 'Georgia',
    android: 'serif',
    default: 'Georgia, "Noto Serif SC", "Songti SC", "STSong", serif',
  }),
  sans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif',
  }),
} as const;

export const colors = {
  background: {
    deepSpace: '#090B18',
    midnight: '#11152B',
    indigo: '#181E3D',
  },
  nebula: {
    violetGlow: 'rgba(121, 103, 201, 0.22)',
    roseGlow: 'rgba(220, 152, 192, 0.13)',
    goldGlow: 'rgba(232, 214, 174, 0.12)',
  },
  surface: {
    card: 'rgba(17, 21, 43, 0.78)',
    cardElevated: 'rgba(24, 30, 61, 0.88)',
    navBar: 'rgba(13, 16, 34, 0.94)',
    input: 'rgba(9, 11, 24, 0.72)',
    pill: 'rgba(185, 169, 242, 0.08)',
    pillActive: 'rgba(232, 214, 174, 0.16)',
    violetTint: 'rgba(121, 103, 201, 0.18)',
  },
  border: {
    subtle: 'rgba(185, 169, 242, 0.16)',
    accent: 'rgba(232, 214, 174, 0.44)',
    violet: 'rgba(121, 103, 201, 0.42)',
  },
  text: {
    primary: '#F4F0FF',
    secondary: '#C9C6DF',
    muted: '#9294AD',
    accent: '#E8D6AE',
    inverse: '#090B18',
  },
  accent: {
    starlight: '#E8D6AE',
    violet: '#7967C9',
    lavender: '#B9A9F2',
    rose: '#E6A8C5',
    sky: '#9DC4F5',
    teal: '#82CFC7',
  },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 44,
} as const;

export const radius = {
  sm: 12,
  md: 18,
  lg: 24,
  xl: 30,
  pill: 999,
} as const;

export const shadows = {
  card: {
    shadowColor: '#040510',
    shadowOpacity: 0.34,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  elevated: {
    shadowColor: '#040510',
    shadowOpacity: 0.48,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  champagneGlow: {
    shadowColor: '#E8D6AE',
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
} as const;

export const typography = {
  heroTitle: {
    fontFamily: fonts.serif,
    fontSize: 33,
    lineHeight: 41,
    fontWeight: '600' as const,
    letterSpacing: 0.3,
  },
  screenTitle: {
    fontFamily: fonts.serif,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: '600' as const,
    letterSpacing: 0.2,
  },
  tagline: {
    fontFamily: fonts.serif,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '500' as const,
    letterSpacing: 0.35,
  },
  sectionTitle: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600' as const,
    letterSpacing: 1.5,
  },
  cardTitle: {
    fontFamily: fonts.serif,
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '600' as const,
    letterSpacing: 0.15,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '400' as const,
  },
  caption: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500' as const,
  },
} as const;

export const layout = {
  minTouchTarget: 44,
  maxContentWidth: 560,
  bottomNavHeight: 68,
  bottomNavClearance: 104,
} as const;
