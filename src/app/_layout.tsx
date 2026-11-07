import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppBootstrap } from '@/components/app-bootstrap';
import { RestTimerProvider } from '@/components/rest-timer';
import { AnimatedSplashOverlay } from '@/components/splash-overlay';
import { DATABASE_NAME } from '@/constants/app';
import { migrateDbIfNeeded } from '@/db';
import { installWebAlert } from '@/lib/web-alert';
import { FONT_MAP } from '@/theme/fonts';
import { frameStyle } from '@/theme/frame';
import { stackHeaderOptions } from '@/theme/header';
import { ThemeProvider, useThemeMode } from '@/theme/theme-provider';

SplashScreen.preventAutoHideAsync();
installWebAlert();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_MAP);
  if (fontError) console.warn('Font loading failed, using system fonts', fontError);
  // The native splash stays up (preventAutoHideAsync) until fonts loaded or failed.
  if (!fontsLoaded && !fontError) return null;

  return (
    // Required for react-native-gesture-handler; without it swipe gestures
    // (e.g. swipe-to-delete in a session) silently do nothing.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDbIfNeeded}>
        <ThemeProvider>
          <RestTimerProvider>
            <AppBootstrap />
            <ThemedNavigation />
          </RestTimerProvider>
        </ThemeProvider>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}

function ThemedNavigation() {
  const { theme } = useThemeMode();
  const { scheme, colors } = theme;
  const { width } = useWindowDimensions();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.card,
      text: colors.text,
      border: colors.border,
    },
  };
  return (
    <NavThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={[frameStyle(width), { borderColor: colors.border }]}>
          <AnimatedSplashOverlay />
          <Stack screenOptions={{ headerShown: false, ...stackHeaderOptions(theme) }} />
        </View>
      </View>
    </NavThemeProvider>
  );
}
