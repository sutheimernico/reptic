/**
 * Adding an exercise to a running session. A second tap during the back animation added it
 * twice and the second router.back() closed the session as well. Runs against real SQLite.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import type { SQLiteDatabase } from 'expo-sqlite';

import AddExerciseScreen from '@/app/session/add-exercise';
import { createExercise, createGym, getWorkoutExercises, startWorkout } from '@/db';
import { createTestDb } from '@/test-support/db';
import { fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, routerMock, setRouteParams } from '@/test-support/router';

let db: SQLiteDatabase;

beforeEach(async () => {
  resetRouter();
  db = await createTestDb();
});

it('adds the exercise once and goes back once on a double tap', async () => {
  const gymId = await createGym(db, 'Quakenbrück');
  const workoutId = await startWorkout(db, [], gymId, new Date().toISOString());
  await createExercise(db, 'Bankdrücken', 'Brust');
  setRouteParams({ workoutId: String(workoutId) });

  const view = await renderWithProviders(<AddExerciseScreen />);
  const row = await view.findByText('Bankdrücken');
  await Promise.all([fireEvent.press(row), fireEvent.press(row)]);

  await waitFor(() => expect(routerMock.back).toHaveBeenCalledTimes(1));
  expect(await getWorkoutExercises(db, workoutId)).toHaveLength(1);
});
