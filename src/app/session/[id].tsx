import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import ReorderableList, {
  reorderItems,
  useReorderableDrag,
  type ReorderableListReorderEvent,
} from 'react-native-reorderable-list';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BreakBanner } from '@/components/break-banner';
import { Celebration } from '@/components/celebration';
import { RestTimerBanner, useRestTimer } from '@/components/rest-timer';
import { SessionClock } from '@/components/session-clock';
import { SetEditor } from '@/components/set-editor';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { MissingRecord } from '@/components/ui/missing-record';
import { ListRow } from '@/components/ui/list-row';
import { SwipeToDelete } from '@/components/ui/swipe-to-delete';
import { Spacing } from '@/constants/theme';
import {
  deleteWorkout,
  finishWorkout,
  getGym,
  getLastFinishedWorkoutDate,
  getSetProgressForWorkout,
  getSetting,
  getWeekProgress,
  getWorkout,
  getWorkoutExercises,
  lowerUntouchedWeights,
  removeWorkoutExercise,
  reorderWorkoutExercises,
  type SetProgress,
  setSetting,
  type WorkoutExerciseWithExercise,
} from '@/db';
import {
  breakAppliedKey,
  breakDismissedKey,
  breakFactor,
  daysBetween,
  lowerWeight,
} from '@/domain/break';
import { plural } from '@/domain/format';
import { parsePlateSetup, PLATE_SETUP_SETTING } from '@/domain/plates';
import { INCREMENT_SETTING, parseIncrement } from '@/domain/progression';
import { isExerciseComplete, nextOpenExerciseId } from '@/domain/session';
import { isoWeekKey, isoWeekOf } from '@/domain/weeks';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useTheme } from '@/hooks/use-theme';
import { showLoadError, showSaveError } from '@/lib/alerts';
import { allGoalsCelebrated, markGoalCelebrated, shouldCelebrateGoal } from '@/lib/celebrations';
import { haptic } from '@/lib/haptics';
import { goBack } from '@/lib/navigation';

/**
 * One exercise row. Rendered inside ReorderableList, so it can call
 * useReorderableDrag: the grip starts a drag at once (a long press on the row
 * too, but only after 400 ms), a swipe to either side deletes, tap folds the
 * sets open right underneath — with a plain "Übung entfernen" at their end, so
 * deleting never depends on finding the swipe. The long press waits that long
 * because a mouse click or a firm tap is often held past 150 ms — that
 * swallowed the tap and opened nothing.
 *
 * No entrance animation here: the list remounts moved cells after a drop, and
 * a replayed fade made them blink.
 */
function ExerciseRow({
  we,
  workoutId,
  progress,
  expanded,
  onToggle,
  onRemove,
  onSetsChanged,
  breakOffer,
  breakApplyToken,
}: {
  we: WorkoutExerciseWithExercise;
  workoutId: number;
  progress?: SetProgress;
  expanded: boolean;
  onToggle: () => void;
  onRemove: (close: () => void) => void;
  onSetsChanged: () => void;
  breakOffer: boolean;
  breakApplyToken: number;
}) {
  const c = useTheme();
  const { shape, fonts } = useAppTheme();
  const drag = useReorderableDrag();
  return (
    <View style={styles.rowWrap}>
      <SwipeToDelete
        onDelete={onRemove}
        accessibilityLabel={`„${we.exercise.name}" aus der Einheit entfernen`}>
        {/* The grip sits beside the row, not inside it: a pressable inside the
            row's pressable is a <button> in a <button> on web, which is invalid
            and swallowed the clicks around it. */}
        <View>
          <ListRow
            title={we.exercise.name}
            subtitle={progress ? `${progress.done}/${progress.total} Sätze` : we.exercise.muscleGroup}
            onPress={onToggle}
            onLongPress={drag}
            delayLongPress={400}
            selected={expanded}
            accessibilityLabel={`${we.exercise.name}, Sätze ${expanded ? 'zuklappen' : 'aufklappen'}`}
            right={
              <View style={styles.rowIcons}>
                <Ionicons
                  name={expanded ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={c.textSecondary}
                />
                <View style={styles.gripSpace} />
              </View>
            }
          />
          <Pressable
            onPressIn={drag}
            style={styles.grip}
            accessibilityRole="button"
            accessibilityLabel={`„${we.exercise.name}" verschieben`}>
            <Ionicons name="reorder-three-outline" size={22} color={c.textSecondary} />
          </Pressable>
        </View>
      </SwipeToDelete>
      {expanded ? (
        <View
          style={[
            styles.sets,
            {
              backgroundColor: c.card,
              borderColor: c.border,
              borderWidth: shape.borderWidth,
              borderRadius: shape.radius.md,
            },
          ]}>
          <SetEditor
            workoutId={workoutId}
            workoutExerciseId={we.id}
            exerciseId={we.exerciseId}
            onChanged={onSetsChanged}
            breakOffer={breakOffer}
            breakApplyToken={breakApplyToken}
          />
          <Pressable
            onPress={() => onRemove(() => {})}
            hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
            style={styles.remove}
            accessibilityRole="button"
            accessibilityLabel={`„${we.exercise.name}" entfernen`}>
            <Ionicons name="trash-outline" size={16} color={c.danger} />
            <Text style={[styles.removeText, { color: c.danger, fontFamily: fonts.bodyBold }]}>
              Übung entfernen
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Height of the open soft keyboard, 0 while it is closed. With Android's edge-to-edge layout the
 * window is not reliably shrunk for the keyboard, so the list adds this much room at its end;
 * otherwise the last exercise's sets could not be scrolled above it.
 */
function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

export default function SessionScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const c = useTheme();
  const restTimer = useRestTimer();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workoutId = Number(id);

  const [exercises, setExercises] = useState<WorkoutExerciseWithExercise[]>([]);
  const keyboardHeight = useKeyboardHeight();
  const [progress, setProgress] = useState<Map<number, SetProgress>>(new Map());
  const [gymName, setGymName] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  /** The workout row does not exist (stale link, deleted elsewhere): show a notice, not an empty session. */
  const [missing, setMissing] = useState(false);
  /** The one exercise whose sets are folded open; opening another closes it. */
  const [openId, setOpenId] = useState<number | null>(null);
  /** Mirror of `openId` for async code that must see the exercise open *now*, not at call time. */
  const openIdRef = useRef<number | null>(null);
  useEffect(() => {
    openIdRef.current = openId;
  }, [openId]);
  /** Progress is known (an empty map before that would read as "everything open"). */
  const [progressLoaded, setProgressLoaded] = useState(false);
  const progressRef = useRef(progress);
  const exercisesRef = useRef(exercises);
  useEffect(() => {
    progressRef.current = progress;
    exercisesRef.current = exercises;
  }, [progress, exercises]);

  // The session starts on the first exercise with open sets, once; later reloads leave it alone.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || !progressLoaded || exercises.length === 0) return;
    autoOpened.current = true;
    setOpenId(
      nextOpenExerciseId(
        exercises.map((e) => e.id),
        progress,
        null,
      ),
    );
  }, [exercises, progress, progressLoaded]);

  const load = useCallback(() => {
    getWorkoutExercises(db, workoutId).then(setExercises).catch(showLoadError);
    getSetProgressForWorkout(db, workoutId)
      .then((p) => {
        setProgress(p);
        setProgressLoaded(true);
      })
      .catch(showLoadError);
    getWorkout(db, workoutId)
      .then((w) => {
        setStartedAt(w?.startedAt ?? null);
        setMissing(!w);
        return w ? getGym(db, w.gymId) : null;
      })
      .then((g) => setGymName(g?.name ?? null))
      // Only the header title depends on it; the session itself still works.
      .catch(() => setGymName(null));
  }, [db, workoutId]);

  useFocusEffect(useCallback(() => load(), [load]));

  /** Break detection: shown once per session, until answered with Übernehmen or Später. */
  const [breakOffer, setBreakOffer] = useState<{ days: number; factor: number } | null>(null);
  const [breakApplied, setBreakApplied] = useState(false);
  const [breakApplyToken, setBreakApplyToken] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      const last = await getLastFinishedWorkoutDate(db, workoutId);
      const days = last === null ? null : daysBetween(last, new Date());
      const factor = breakFactor(days);
      if (factor === null || days === null) return;
      const answered =
        (await getSetting(db, breakAppliedKey(workoutId))) !== null ||
        (await getSetting(db, breakDismissedKey(workoutId))) !== null;
      if (active && !answered) setBreakOffer({ days, factor });
    })().catch(() => {
      // The banner is a convenience; a failed lookup must not block the session.
    });
    return () => {
      active = false;
    };
  }, [db, workoutId]);

  const applyBreak = async () => {
    if (!breakOffer) return;
    try {
      const { factor } = breakOffer;
      const incrementKg = parseIncrement(await getSetting(db, INCREMENT_SETTING));
      const plates = parsePlateSetup(await getSetting(db, PLATE_SETUP_SETTING));
      // Stored first: exercises opened from now on seed lowered, even before the writes below end.
      await setSetting(db, breakAppliedKey(workoutId), String(factor));
      await lowerUntouchedWeights(db, workoutId, () => openIdRef.current, (kg) =>
        lowerWeight(kg, factor, incrementKg, plates),
      );
      setBreakApplied(true);
      setBreakApplyToken((n) => n + 1);
      load();
    } catch (error) {
      showSaveError(error);
    }
  };

  const postponeBreak = async () => {
    setBreakOffer(null);
    try {
      await setSetting(db, breakDismissedKey(workoutId), '1');
    } catch (error) {
      showSaveError(error);
    }
  };

  /** The goal celebration that is playing (its start time doubles as the key), or null. */
  const [goalShout, setGoalShout] = useState<{ key: number; label: string } | null>(null);
  const checkingGoals = useRef(false);
  const goalsDirty = useRef(false);

  /** A week goal reached by this tick is celebrated once per week and goal, then remembered. */
  const checkGoals = useCallback(async () => {
    // Two quick ticks must not both see "not celebrated yet". The second one is not dropped: the
    // in-flight run may have read totals before it, so one follow-up run covers it.
    if (checkingGoals.current) {
      goalsDirty.current = true;
      return;
    }
    checkingGoals.current = true;
    try {
      do {
        goalsDirty.current = false;
        await runGoalCheck();
      } while (goalsDirty.current);
    } finally {
      checkingGoals.current = false;
    }

    async function runGoalCheck() {
      try {
        const now = new Date();
        if (await allGoalsCelebrated(db, isoWeekKey(isoWeekOf(now)))) return;
        const { progress, goal } = await getWeekProgress(db, now);
        const labels: string[] = [];
        if (progress.volumeKg > 0 && progress.volumeKg >= goal.kg) {
          if (await shouldCelebrateGoal(db, 'kg', progress.weekKey)) {
            await markGoalCelebrated(db, 'kg', progress.weekKey);
            labels.push('Wochenziel geschafft');
          }
        }
        if (goal.km !== null && progress.distanceKm > 0 && progress.distanceKm >= goal.km) {
          if (await shouldCelebrateGoal(db, 'km', progress.weekKey)) {
            await markGoalCelebrated(db, 'km', progress.weekKey);
            labels.push('Cardio-Ziel geschafft');
          }
        }
        if (labels.length > 0) {
          haptic('record');
          setGoalShout({
            key: Date.now(),
            label: labels.length > 1 ? 'Beide Wochenziele geschafft' : labels[0],
          });
        }
      } catch {
        // A missed celebration is not worth an alert; the set itself is already saved.
      }
    }
  }, [db]);

  const refreshProgress = useCallback(() => {
    getSetProgressForWorkout(db, workoutId)
      .then((next) => {
        // Ticking the last open set of the open exercise moves on to the next one. Only on that
        // transition, so reopening a finished exercise by hand does not bounce away again.
        const openNow = openIdRef.current;
        if (
          openNow !== null &&
          !isExerciseComplete(progressRef.current.get(openNow)) &&
          isExerciseComplete(next.get(openNow))
        ) {
          const following = nextOpenExerciseId(
            exercisesRef.current.map((e) => e.id),
            next,
            openNow,
          );
          if (following !== null) setOpenId(following);
        }
        setProgress(next);
      })
      .catch(showLoadError);
    void checkGoals();
  }, [db, workoutId, checkGoals]);

  const removeExercise = async (we: WorkoutExerciseWithExercise) => {
    setExercises((prev) => prev.filter((x) => x.id !== we.id)); // reflow immediately
    if (openId === we.id) setOpenId(null);
    try {
      await removeWorkoutExercise(db, we.id);
    } catch (error) {
      showSaveError(error);
      load(); // re-sync on failure
    }
  };

  // An exercise without work goes on the swipe, as before. Once sets are ticked
  // or reps typed, the swipe would throw away real work in one brush of the
  // thumb — ask first.
  const askRemoveExercise = (we: WorkoutExerciseWithExercise, close: () => void) => {
    const worked = progress.get(we.id)?.worked ?? 0;
    if (worked === 0) {
      void removeExercise(we);
      return;
    }
    Alert.alert(
      'Übung entfernen?',
      `„${we.exercise.name}" und ${plural(worked, 'eingetragener Satz', 'eingetragene Sätze')} werden aus der Einheit gelöscht.`,
      [
        { text: 'Abbrechen', style: 'cancel', onPress: close },
        { text: 'Entfernen', style: 'destructive', onPress: () => void removeExercise(we) },
      ],
    );
  };

  const onReorder = ({ from, to }: ReorderableListReorderEvent) => {
    // A stray event with an index outside the list would splice the wrong rows.
    if (from === to || from < 0 || to < 0 || from >= exercises.length || to >= exercises.length) {
      return;
    }
    const next = reorderItems(exercises, from, to);
    setExercises(next);
    reorderWorkoutExercises(
      db,
      next.map((we) => we.id),
    ).catch((error) => {
      showSaveError(error);
      load(); // re-sync on failure, same as removeExercise
    });
  };

  const save = async () => {
    try {
      await finishWorkout(db, workoutId, new Date().toISOString());
    } catch (error) {
      showSaveError(error);
      return;
    }
    restTimer.dismiss(); // no "Pause vorbei" buzz after the session is over
    // Replace, not push: the summary takes the session's place, so its
    // "Fertig" (and the back gesture) lands on Heute, not on a closed session.
    router.replace({
      pathname: '/workout/summary',
      params: { id: String(workoutId), fresh: '1' },
    });
  };

  const discard = async () => {
    try {
      await deleteWorkout(db, workoutId);
    } catch (error) {
      showSaveError(error);
      return;
    }
    restTimer.dismiss();
    goBack(router);
  };

  const finish = () => {
    // Typed reps count as work even without the tick: "Verwerfen" must never be offered for them.
    const workedSets = [...progress.values()].reduce((sum, p) => sum + p.worked, 0);
    if (workedSets === 0) {
      // A session started by mistake would otherwise land in Verlauf and the
      // calendar as an empty entry, deletable only from its detail screen.
      Alert.alert('Noch kein Satz abgehakt', 'Einheit verwerfen oder trotzdem speichern?', [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Verwerfen', style: 'destructive', onPress: () => void discard() },
        { text: 'Speichern', onPress: () => void save() },
      ]);
      return;
    }
    Alert.alert('Einheit beenden?', 'Die Einheit wird abgeschlossen und im Verlauf gespeichert.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Beenden', onPress: () => void save() },
    ]);
  };

  if (missing) return <MissingRecord title="Einheit" noun="Einheit" />;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: gymName ? `Einheit · ${gymName}` : 'Einheit',
          headerRight: () => <SessionClock startedAt={startedAt} />,
        }}
      />
      <ReorderableList
        data={exercises}
        keyExtractor={(we) => String(we.id)}
        onReorder={onReorder}
        contentContainerStyle={[styles.body, { paddingBottom: Spacing.four + keyboardHeight }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <ExerciseRow
            we={item}
            workoutId={workoutId}
            progress={progress.get(item.id)}
            expanded={openId === item.id}
            onToggle={() => setOpenId((prev) => (prev === item.id ? null : item.id))}
            onRemove={(close) => askRemoveExercise(item, close)}
            onSetsChanged={refreshProgress}
            breakOffer={breakOffer !== null && !breakApplied}
            breakApplyToken={breakApplyToken}
          />
        )}
        ListHeaderComponent={
          breakOffer ? (
            <BreakBanner
              days={breakOffer.days}
              factor={breakOffer.factor}
              applied={breakApplied}
              onApply={() => void applyBreak()}
              onLater={() => void postponeBreak()}
            />
          ) : null
        }
        ListEmptyComponent={
          <EmptyState
            icon="barbell-outline"
            title="Noch keine Übungen"
            message="Füge unten eine Übung hinzu."
          />
        }
        ListFooterComponent={
          <Button
            label="Übung hinzufügen"
            icon="add"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/session/add-exercise',
                params: { workoutId: String(workoutId) },
              })
            }
          />
        }
      />

      {goalShout ? (
        <Celebration
          key={goalShout.key}
          kind="goal"
          label={goalShout.label}
          visible
          onDone={() => setGoalShout(null)}
        />
      ) : null}

      <SafeAreaView
        edges={['bottom']}
        style={[styles.footer, { borderTopColor: c.border, backgroundColor: c.background }]}>
        <RestTimerBanner />
        <Button label="Einheit beenden" icon="checkmark-done" onPress={finish} />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    padding: Spacing.four,
  },
  rowWrap: { marginBottom: Spacing.two },
  rowIcons: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  gripSpace: { width: 22 },
  grip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    // 40 px wide and flush against the chevron's gap, so its hit area never overlaps the row's own tap.
    right: Spacing.three - 10,
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sets: {
    marginTop: Spacing.one,
    padding: Spacing.three,
  },
  remove: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: Spacing.one,
    marginTop: Spacing.three,
    paddingVertical: Spacing.one,
  },
  removeText: { fontSize: 14 },
  footer: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    borderTopWidth: 1,
  },
});
