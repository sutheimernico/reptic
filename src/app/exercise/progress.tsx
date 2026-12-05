import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { StrengthInsights } from '@/components/strength-insights';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { type ExerciseSessionEntry, getExercise, getExerciseSessionHistory } from '@/db';
import {
  formatCardioSetSummary,
  formatDuration,
  formatSessionDate,
  formatSetSummary,
  formatWeight,
} from '@/domain/format';
import { topCardioMetrics, topSetReps, topSetWeight } from '@/domain/sets';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useTheme } from '@/hooks/use-theme';

export default function ExerciseProgressScreen() {
  const db = useSQLiteContext();
  const c = useTheme();
  const { shape } = useAppTheme();
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const exerciseId = Number(id);

  const [entries, setEntries] = useState<ExerciseSessionEntry[]>([]);
  const [gymWorkoutIds, setGymWorkoutIds] = useState<Set<number> | null>(null);
  const [isCardio, setIsCardio] = useState(false);

  const load = useCallback(() => {
    getExercise(db, exerciseId).then((e) => setIsCardio(e?.muscleGroup === 'Cardio'));
    getExerciseSessionHistory(db, exerciseId).then(setEntries);
  }, [db, exerciseId]);

  useFocusEffect(useCallback(() => load(), [load]));

  // Strength progresses by top weight; bodyweight work (no weight, or a typed 0)
  // by the most reps. Cardio has no weight — scale by the longest distance, or
  // by duration when the user only logs time.
  const cardioTops = entries.map((e) => topCardioMetrics(e.sets));
  const cardioByDistance = cardioTops.some((t) => t.distanceKm !== null);
  const byReps = !isCardio && entries.every((e) => (topSetWeight(e.sets) ?? 0) <= 0);
  const tops = entries.map((e, i) =>
    isCardio
      ? cardioByDistance
        ? cardioTops[i].distanceKm
        : cardioTops[i].durationSec
      : byReps
        ? topSetReps(e.sets)
        : topSetWeight(e.sets),
  );
  const maxTop = tops.reduce<number>((m, t) => (t !== null && t > m ? t : m), 0);
  const topLabel = (top: number) =>
    isCardio
      ? cardioByDistance
        ? `${formatWeight(top)} km`
        : formatDuration(top)
      : byReps
        ? `${top} Wdh.`
        : `${formatWeight(top)} kg`;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: name || 'Fortschritt',
          // Editing lives here now: the exercise list opens the progress first.
          headerRight: () => (
            // The web header leaves no inset on the right (native toolbars add their own).
            <View style={Platform.OS === 'web' ? styles.headerRightWeb : undefined}>
              <IconButton
                name="create-outline"
                accessibilityLabel="Übung bearbeiten"
                onPress={() => router.push({ pathname: '/exercise/edit', params: { id: String(exerciseId) } })}
              />
            </View>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {entries.length === 0 ? (
          <EmptyState
            icon="trending-up"
            title="Noch kein Fortschritt"
            message="Sobald du diese Übung in einer Einheit protokollierst, siehst du hier die Entwicklung."
          />
        ) : (
          <>
            {!isCardio && !byReps ? (
              <StrengthInsights exerciseId={exerciseId} onGymFilter={setGymWorkoutIds} />
            ) : null}
            {entries.map((entry, i) => {
              if (!isCardio && !byReps && gymWorkoutIds && !gymWorkoutIds.has(entry.workoutId)) {
                return null;
              }
              const top = tops[i];
              const summary = isCardio
                ? formatCardioSetSummary(entry.sets)
                : formatSetSummary(entry.sets);
              const widthPct = top !== null && maxTop > 0 ? Math.max(top / maxTop, 0.08) : 0;
              return (
                <Card key={entry.workoutId} style={styles.card}>
                  <View style={styles.header}>
                    <ThemedText type="smallBold" style={styles.headerTitle}>
                      {formatSessionDate(entry.date)} · {entry.gymName}
                    </ThemedText>
                    {top !== null ? (
                      <ThemedText type="small" themeColor="accent" style={styles.headerValue}>
                        {topLabel(top)}
                      </ThemedText>
                    ) : null}
                  </View>
                  <View
                    style={[
                      styles.track,
                      {
                        backgroundColor: c.backgroundSelected,
                        borderRadius: shape.radius.sm,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.fill,
                        {
                          backgroundColor: c.accent,
                          width: `${widthPct * 100}%`,
                          borderRadius: shape.radius.sm,
                        },
                      ]}
                    />
                  </View>
                  {summary ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {summary}
                    </ThemedText>
                  ) : null}
                </Card>
              );
            })}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRightWeb: { marginRight: Spacing.three },
  container: { flex: 1 },
  body: {
    padding: Spacing.four,
    gap: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  card: { gap: Spacing.two },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  // The date line may wrap, the value ("105 kg") must not: it keeps its width and the title shrinks.
  headerTitle: { flex: 1 },
  headerValue: { flexShrink: 0 },
  track: { height: 8, overflow: 'hidden' },
  fill: { height: 8 },
});
