import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { BottomTabInset, Spacing } from '@/constants/theme';
import {
  deleteWorkout,
  getGym,
  getSetsForWorkoutExercise,
  getWorkout,
  getWorkoutExercises,
  type WorkoutExerciseWithExercise,
} from '@/db';
import { formatCardioSetSummary, formatSessionDate, formatSetSummary } from '@/domain/format';
import { isPerformed } from '@/domain/sets';
import type { Workout } from '@/domain/types';
import { useTheme } from '@/hooks/use-theme';
import { showSaveError } from '@/lib/alerts';

interface ExerciseWithSummary extends WorkoutExerciseWithExercise {
  summary: string;
}

export default function WorkoutDetailScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workoutId = Number(id);

  const [workout, setWorkout] = useState<Workout | null>(null);
  /** True once the workout row was looked up and does not exist (stale link, deleted elsewhere). */
  const [missing, setMissing] = useState(false);
  const [gymName, setGymName] = useState<string | null>(null);
  const [exercises, setExercises] = useState<ExerciseWithSummary[]>([]);

  const load = useCallback(() => {
    getWorkout(db, workoutId).then((w) => {
      setWorkout(w);
      setMissing(!w);
      if (w) getGym(db, w.gymId).then((g) => setGymName(g?.name ?? null));
    });
    getWorkoutExercises(db, workoutId).then(async (list) => {
      const withSummary = await Promise.all(
        list.map(async (we) => {
          const sets = await getSetsForWorkoutExercise(db, we.id);
          return {
            ...we,
            summary:
              we.exercise.muscleGroup === 'Cardio'
                ? formatCardioSetSummary(sets.filter(isPerformed))
                : formatSetSummary(sets),
          };
        }),
      );
      setExercises(withSummary);
    });
  }, [db, workoutId]);

  useFocusEffect(useCallback(() => load(), [load]));

  const confirmDelete = () => {
    Alert.alert('Einheit löschen?', 'Die Einheit und alle eingetragenen Sätze werden gelöscht.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteWorkout(db, workoutId);
          } catch (error) {
            showSaveError(error);
            return;
          }
          router.back();
        },
      },
    ]);
  };

  const dateLabel = workout ? formatSessionDate(workout.finishedAt ?? workout.startedAt) : 'Einheit';

  if (missing) {
    return (
      <View style={[styles.container, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ headerShown: true, title: 'Einheit' }} />
        <EmptyState
          icon="alert-circle-outline"
          title="Einheit nicht gefunden"
          message="Sie wurde gelöscht oder es gibt sie nicht."
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: gymName ? `${dateLabel} · ${gymName}` : dateLabel,
          headerRight: () => (
            <IconButton
              name="trash-outline"
              accessibilityLabel="Einheit löschen"
              color={c.danger}
              size={22}
              onPress={confirmDelete}
            />
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <ListRow
          title="Zusammenfassung"
          subtitle="Dauer, Volumen, Rekorde und der Vergleich zum letzten Mal"
          left={<Ionicons name="stats-chart-outline" size={20} color={c.accent} />}
          right={<Ionicons name="chevron-forward" size={18} color={c.textSecondary} />}
          onPress={() =>
            router.push({ pathname: '/workout/summary', params: { id: String(workoutId) } })
          }
        />
        {exercises.length === 0 ? (
          <EmptyState
            icon="barbell-outline"
            title="Keine Übungen"
            message="In dieser Einheit wurde nichts eingetragen."
          />
        ) : (
          exercises.map((we) => (
            <ListRow
              key={we.id}
              title={we.exercise.name}
              subtitle={we.summary || 'Keine Sätze eingetragen'}
              right={<Ionicons name="trending-up" size={18} color={c.textSecondary} />}
              accessibilityLabel={`${we.exercise.name}: Fortschritt ansehen`}
              onPress={() =>
                router.push({
                  pathname: '/exercise/progress',
                  params: { id: String(we.exerciseId), name: we.exercise.name },
                })
              }
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    padding: Spacing.four,
    gap: Spacing.two,
    paddingBottom: BottomTabInset + Spacing.four,
  },
});
