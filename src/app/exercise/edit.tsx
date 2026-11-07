import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { MissingRecord } from '@/components/ui/missing-record';
import { BottomTabInset, Spacing } from '@/constants/theme';
import {
  createExercise,
  deleteExercise,
  exerciseHasHistory,
  getExercise,
  setExerciseArchived,
  updateExercise,
} from '@/db';
import { MUSCLE_GROUPS, type MuscleGroup } from '@/domain/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useTheme } from '@/hooks/use-theme';
import { showSaveError } from '@/lib/alerts';
import { goBack } from '@/lib/navigation';

export default function ExerciseEditScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const c = useTheme();
  const { shape } = useAppTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editingId = id ? Number(id) : null;
  const isEditing = editingId !== null;

  const [name, setName] = useState('');
  const [group, setGroup] = useState<MuscleGroup>('Brust');
  const [hasHistory, setHasHistory] = useState(false);
  // The group as stored: strength sets and cardio fields are different columns, so with history
  // the exercise may not cross between Cardio and the rest (its sets would vanish from the views).
  const [savedGroup, setSavedGroup] = useState<MuscleGroup | null>(null);
  const [archived, setArchived] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (editingId === null) return;
    let active = true;
    (async () => {
      const exercise = await getExercise(db, editingId);
      const history = await exerciseHasHistory(db, editingId);
      if (active && !exercise) setMissing(true);
      if (active && exercise) {
        setName(exercise.name);
        setGroup(exercise.muscleGroup);
        setSavedGroup(exercise.muscleGroup);
        setHasHistory(history);
        setArchived(exercise.archived);
      }
    })();
    return () => {
      active = false;
    };
  }, [db, editingId]);

  // Keyboard submit and the button can both fire before the first save has navigated away.
  const saving = useRef(false);

  const crossesCardio = (muscleGroup: MuscleGroup) =>
    hasHistory && savedGroup !== null && (muscleGroup === 'Cardio') !== (savedGroup === 'Cardio');

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving.current) return;
    saving.current = true;
    try {
      if (isEditing) {
        await updateExercise(db, editingId, trimmed, group);
      } else {
        await createExercise(db, trimmed, group);
      }
    } catch (error) {
      saving.current = false;
      showSaveError(error);
      return;
    }
    goBack(router);
  };

  const confirmRemove = async () => {
    if (editingId === null) return;
    // Re-read instead of trusting `hasHistory`: it starts false and a tap before the load
    // finished would offer a delete that the foreign key then rejects.
    let archive: boolean;
    try {
      archive = await exerciseHasHistory(db, editingId);
    } catch (error) {
      showSaveError(error);
      return;
    }
    Alert.alert(
      archive ? 'Übung archivieren?' : 'Übung löschen?',
      archive
        ? 'Diese Übung steckt in deiner Historie. Sie wird archiviert (aus der Auswahl entfernt, Verlauf bleibt erhalten).'
        : 'Diese Übung wird endgültig gelöscht. Steckt sie in einem Plan, wird sie auch daraus entfernt.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: archive ? 'Archivieren' : 'Löschen',
          style: 'destructive',
          onPress: async () => {
            try {
              if (archive) await setExerciseArchived(db, editingId, true);
              else await deleteExercise(db, editingId);
            } catch (error) {
              showSaveError(error);
              return;
            }
            goBack(router);
          },
        },
      ],
    );
  };

  const unarchive = async () => {
    if (editingId === null) return;
    try {
      await setExerciseArchived(db, editingId, false);
    } catch (error) {
      showSaveError(error);
      return;
    }
    goBack(router);
  };

  if (missing) return <MissingRecord title="Übung" noun="Übung" />;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Stack.Screen
        options={{ headerShown: true, title: isEditing ? 'Übung bearbeiten' : 'Neue Übung' }}
      />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="z. B. Bankdrücken"
          autoFocus={!isEditing}
          returnKeyType="done"
          onSubmitEditing={save}
        />

        <View style={styles.groupBlock}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.groupLabel}>
            Muskelgruppe
          </ThemedText>
          <View style={styles.chips}>
            {MUSCLE_GROUPS.map((muscleGroup) => {
              const active = muscleGroup === group;
              const locked = crossesCardio(muscleGroup);
              return (
                <Pressable
                  key={muscleGroup}
                  onPress={() => setGroup(muscleGroup)}
                  disabled={locked}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active, disabled: locked }}
                  accessibilityLabel={muscleGroup}
                  style={[
                    styles.chip,
                    {
                      borderRadius: shape.radius.md,
                      borderColor: active ? c.accent : c.border,
                      backgroundColor: active ? c.backgroundSelected : c.card,
                      opacity: locked ? 0.4 : 1,
                    },
                  ]}>
                  <ThemedText type="small" style={{ color: active ? c.accent : c.text }}>
                    {muscleGroup}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
          {hasHistory && savedGroup !== null ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.groupLabel}>
              Kraft ↔ Cardio lässt sich nicht mehr ändern, weil es schon Sätze gibt.
            </ThemedText>
          ) : null}
        </View>

        <Button label="Speichern" icon="checkmark" onPress={save} disabled={!name.trim()} />

        {isEditing && hasHistory ? (
          <Button
            label="Fortschritt ansehen"
            icon="trending-up"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/exercise/progress',
                params: { id: String(editingId), name: name.trim() },
              })
            }
          />
        ) : null}

        {isEditing && archived ? (
          <Button label="Reaktivieren" icon="refresh" variant="secondary" onPress={unarchive} />
        ) : null}

        {isEditing && !archived ? (
          <Button
            label={hasHistory ? 'Archivieren' : 'Löschen'}
            icon={hasHistory ? 'archive-outline' : 'trash-outline'}
            variant={hasHistory ? 'secondary' : 'danger'}
            onPress={confirmRemove}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    padding: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.four,
  },
  groupBlock: { gap: Spacing.two },
  groupLabel: { marginLeft: Spacing.half },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderWidth: 1,
  },
});
