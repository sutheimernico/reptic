/**
 * A session starts on the first exercise that still has open sets, and ticking the last open set
 * of the open exercise opens the next one. Folding an exercise by hand is never undone.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));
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
  insertSet,
  setSetting,
  startWorkout,
} from '@/db';
import { breakDismissedKey } from '@/domain/break';
import { createTestDb } from '@/test-support/db';
import { fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, setRouteParams } from '@/test-support/router';

let db: SQLiteDatabase;
let workoutId: number;
let ids: { bench: number; row: number; squat: number };
let wes: { bench: number; row: number; squat: number };

beforeEach(async () => {
  resetRouter();
  db = await createTestDb();
  const gymId = await createGym(db, 'Gym');
  ids = {
    bench: await createExercise(db, 'Bankdrücken', 'Brust'),
    row: await createExercise(db, 'Rudern', 'Rücken'),
    squat: await createExercise(db, 'Kniebeugen', 'Beine'),
  };
  workoutId = await startWorkout(db, [], gymId, new Date().toISOString());
  await setSetting(db, breakDismissedKey(workoutId), '1');
  wes = {
    bench: await addWorkoutExercise(db, workoutId, ids.bench),
    row: await addWorkoutExercise(db, workoutId, ids.row),
    squat: await addWorkoutExercise(db, workoutId, ids.squat),
  };
  setRouteParams({ id: String(workoutId) });
});

const isOpen = (view: { queryByLabelText: (l: string) => unknown }, name: string) =>
  view.queryByLabelText(`${name}, Sätze zuklappen`) !== null;

async function doneSet(key: keyof typeof ids) {
  await insertSet(db, {
    workoutId,
    workoutExerciseId: wes[key],
    exerciseId: ids[key],
    setNumber: 1,
    weightKg: 50,
    reps: 8,
    done: true,
  });
}

it('opens the first exercise on start', async () => {
  const view = await renderWithProviders(<SessionScreen />);
  await waitFor(() => expect(isOpen(view, 'Bankdrücken')).toBe(true));
  expect(isOpen(view, 'Rudern')).toBe(false);
});

it('skips exercises that are already done when the session is resumed', async () => {
  await doneSet('bench');
  const view = await renderWithProviders(<SessionScreen />);
  await waitFor(() => expect(isOpen(view, 'Rudern')).toBe(true));
  expect(isOpen(view, 'Bankdrücken')).toBe(false);
});

it('opens the next exercise after the last set of the open one is ticked', async () => {
  const view = await renderWithProviders(<SessionScreen />);
  await waitFor(() => expect(view.getByLabelText('Satz 1 erledigt')).toBeTruthy());

  await fireEvent.changeText(view.getByLabelText('KG'), '60');
  await fireEvent.changeText(view.getByLabelText('WDH'), '8');
  await fireEvent.press(view.getByLabelText('Satz 1 erledigt'));

  await waitFor(() => expect(isOpen(view, 'Rudern')).toBe(true));
  expect(isOpen(view, 'Bankdrücken')).toBe(false);
});

it('does not bounce away when a finished exercise is reopened by hand', async () => {
  await doneSet('bench');
  const view = await renderWithProviders(<SessionScreen />);
  await waitFor(() => expect(isOpen(view, 'Rudern')).toBe(true));

  await fireEvent.press(view.getByLabelText('Bankdrücken, Sätze aufklappen'));
  await waitFor(() => expect(isOpen(view, 'Bankdrücken')).toBe(true));
  expect(isOpen(view, 'Rudern')).toBe(false);
});
