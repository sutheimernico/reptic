/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import { Platform } from 'react-native';

// Palettes live in @/theme/palettes; re-exported here for the code that predates themes.
export { Colors, type ThemeColor } from '@/theme/palettes';

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

// Web (the preview and screenshots) draws the same floating tab bar as Android.
export const BottomTabInset = Platform.select({ ios: 50, android: 80, default: 80 });
