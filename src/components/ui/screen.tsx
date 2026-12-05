/**
 * Standard screen scaffold: themed background, safe-area top inset, a large title
 * with optional subtitle and a right-aligned action slot, and a scrolling body.
 * Feature screens compose this so headers and spacing stay consistent.
 */

import { type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface ScreenProps {
  /** Omit when a native stack header shows the title (pushed screens). */
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  /** Set false for screens that manage their own scrolling (e.g. FlatList). */
  scroll?: boolean;
  /**
   * Set false when the child is a virtualized list that applies
   * `SCREEN_BODY_PADDING` itself — otherwise the padding sits outside the
   * scrollable area and the last row cannot scroll clear of the tab bar.
   */
  padded?: boolean;
  children: ReactNode;
}

export function Screen({
  title,
  subtitle,
  headerRight,
  scroll = true,
  padded = true,
  children,
}: ScreenProps) {
  const c = useTheme();

  const body = scroll ? (
    <ScrollView
      contentContainerStyle={styles.body}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[padded && styles.body, styles.flex]}>{children}</View>
  );

  return (
    <SafeAreaView edges={title ? ['top'] : []} style={[styles.flex, { backgroundColor: c.background }]}>
      {title ? (
      <View style={styles.header}>
        <View style={styles.flex}>
          <ThemedText variant="display" style={styles.title}>{title}</ThemedText>
          {subtitle ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.subtitle}>
              {subtitle}
            </ThemedText>
          ) : null}
        </View>
        {headerRight}
      </View>
      ) : null}
      {body}
    </SafeAreaView>
  );
}

/**
 * The body's own spacing, so a list rendered with `padded={false}` can apply
 * exactly the same values to its content container.
 */
export const SCREEN_BODY_PADDING = {
  paddingHorizontal: Spacing.four,
  paddingTop: Spacing.two,
  paddingBottom: BottomTabInset + Spacing.four,
  gap: Spacing.three,
} as const;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 2,
  },
  body: SCREEN_BODY_PADDING,
});
