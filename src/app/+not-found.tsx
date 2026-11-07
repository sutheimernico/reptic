import { Link, Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/ui/empty-state';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** German replacement for expo-router's English default for links that match no route. */
export default function NotFoundScreen() {
  const c = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <EmptyState
        icon="compass-outline"
        title="Seite nicht gefunden"
        message="Diesen Link gibt es in Repz nicht."
      />
      <Link href="/" replace style={styles.link}>
        <ThemedText type="small" themeColor="accent">
          Zur Startseite
        </ThemedText>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.three },
  link: { padding: Spacing.three },
});
