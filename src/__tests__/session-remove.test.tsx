/**
 * Removing exercises from a running session and guarding typed work. On the phone the
 * swipe was the only way to delete and was not found; reps typed without the tick were
 * thrown away by "Verwerfen" and by the swipe without a question. Runs against real SQLite.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));
// Reanimated's worklet runtime does not exist under Jest (see session-finish.test.tsx).
jest.mock('react-native-reorderable-list', () => ({
  __esModule: true,
  default: require('react-native').FlatList,
  reorderItems: <T,>(items: T[]) => items,
  useReorderableDrag: () => () => {},
}));
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
  __esModule: true,
  default: ({ children }: { children: unknown }) => children,
}));

import type { SQLiteDatabase } from 'expo-sqlite';

import SessionScreen from '@/app/session/[id]';
import {
  addWorkoutExercise,
  createExercise,
  createGym,
  getWorkout,
  getWorkoutExercises,
  insertSet,
  startWorkout,
} from '@/db';
import { pressAlertButton, spyOnAlert } from '@/test-support/alert';
import { createTestDb } from '@/test-support/db';
import { fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, setRouteParams } from '@/test-support/router';

let db: SQLiteDatabase;

beforeEach(async () => {
  resetRouter();
  db = await createTestDb();
});

/** A session with one exercise whose only set has reps typed but is not ticked. */
async function sessionWithTypedReps() {
  const gymId = await createGym(db, 'Quakenbrück');
  const workoutId = await startWorkout(db, [], gymId, new Date().toISOString());
  const exerciseId = await createExercise(db, 'Bankdrücken', 'Brust');
  const workoutExerciseId = await addWorkoutExercise(db, workoutId, exerciseId);
  await insertSet(db, {
    workoutId,
    workoutExerciseId,
    exerciseId,
    setNumber: 1,
    weightKg: 60,
    reps: 10,
    done: false,
  });
  setRouteParams({ id: String(workoutId) });
  return workoutId;
}

it('offers a visible "Übung entfernen" in the opened exercise', async () => {
  const gymId = await createGym(db, 'Quakenbrück');
  const workoutId = await startWorkout(db, [], gymId, new Date().toISOString());
  await addWorkoutExercise(db, workoutId, await createExercise(db, 'Bankdrücken', 'Brust'));
  setRouteParams({ id: String(workoutId) });

  const view = await renderWithProviders(<SessionScreen />);
  await fireEvent.press(await view.findByLabelText('Bankdrücken, Sätze aufklappen'));
  await fireEvent.press(await view.findByLabelText('„Bankdrücken" entfernen'));

  await waitFor(async () => expect(await getWorkoutExercises(db, workoutId)).toHaveLength(0));
  await waitFor(() => expect(view.queryByText('Bankdrücken')).toBeNull());
});

it('asks before removing an exercise whose reps are typed but not ticked', async () => {
  const workoutId = await sessionWithTypedReps();
  const alert = spyOnAlert();

  const view = await renderWithProviders(<SessionScreen />);
  await view.findByText('0/1 Sätze');
  await fireEvent.press(view.getByLabelText('Bankdrücken, Sätze aufklappen'));
  await fireEvent.press(await view.findByLabelText('„Bankdrücken" entfernen'));

  expect(alert).toHaveBeenCalledWith('Übung entfernen?', expect.any(String), expect.any(Array));
  await pressAlertButton(alert, 'Abbrechen');
  expect(await getWorkoutExercises(db, workoutId)).toHaveLength(1);
  alert.mockRestore();
});

it('does not offer "Verwerfen" when reps are typed but nothing is ticked', async () => {
  await sessionWithTypedReps();
  const alert = spyOnAlert();

  const view = await renderWithProviders(<SessionScreen />);
  await view.findByText('0/1 Sätze');
  await fireEvent.press(view.getByText('Einheit beenden'));

  expect(alert).toHaveBeenCalledWith('Einheit beenden?', expect.any(String), expect.any(Array));
  alert.mockRestore();
});

it('still offers "Verwerfen" for a session without any work', async () => {
  const gymId = await createGym(db, 'Quakenbrück');
  const workoutId = await startWorkout(db, [], gymId, new Date().toISOString());
  setRouteParams({ id: String(workoutId) });
  const alert = spyOnAlert();

  const view = await renderWithProviders(<SessionScreen />);
  await fireEvent.press(view.getByText('Einheit beenden'));
  await pressAlertButton(alert, 'Verwerfen');

  await waitFor(async () => expect(await getWorkout(db, workoutId)).toBeNull());
  alert.mockRestore();
});
