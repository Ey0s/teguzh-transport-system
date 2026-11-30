import { Platform } from 'react-native';

// Font size scale
export const fontSize = {
  xs:   11,
  sm:   13,
  base: 15,
  md:   17,
  lg:   20,
  xl:   24,
  xxl:  30,
  hero: 38,
};

// Line-height scale (1.4× font size, rounded)
export const lineHeight = {
  xs:   16,
  sm:   18,
  base: 22,
  md:   24,
  lg:   28,
  xl:   32,
  xxl:  40,
};

// Font weight (cross-platform safe strings)
export const fontWeight = {
  regular:    '400',
  medium:     '500',
  semibold:   '600',
  bold:       '700',
  extrabold:  '800',
};

// Letter spacing
export const letterSpacing = {
  tight:  -0.3,
  normal:  0,
  wide:    0.5,
  wider:   1.2,
  widest:  2.0,
};
