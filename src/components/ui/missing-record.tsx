import { Link, Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Shown when a link points at a row that does not exist (deleted elsewhere, stale deep link):
 * a notice with a way out instead of an empty form that would UPDATE nothing.
 */
export function MissingRecord({ title, noun }: { title: string; noun: string }) {
  const c = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Stack.Screen options={{ headerShown: true, title }} />
      <EmptyState
        icon="alert-circle-outline"
        title={`${noun} nicht gefunden`}
        message="Der Eintrag wurde gelöscht oder es gibt ihn nicht."
      />
      <Link href="/" replace style={styles.link} accessibilityRole="link">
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
