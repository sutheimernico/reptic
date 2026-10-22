/**
 * Trends: a week counts as trained when it holds a session, even one that moves
 * neither volume nor distance (bodyweight reps, time-only cardio).
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import type { SQLiteDatabase } from 'expo-sqlite';

import TrendsScreen from '@/app/history/trends';
import { addWorkoutExercise, createExercise, createGym, finishWorkout, insertSet, startWorkout } from '@/db';
import { createTestDb } from '@/test-support/db';
import { renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter } from '@/test-support/router';

let db: SQLiteDatabase;
let gymId: number;
beforeEach(async () => {
  resetRouter();
  db = await createTestDb();
  gymId = await createGym(db, 'Gym');
});

async function finishedSession(exerciseId: number, daysAgo: number, set: Record<string, number | boolean | null>) {
  const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  const workoutId = await startWorkout(db, [], gymId, at);
  const workoutExerciseId = await addWorkoutExercise(db, workoutId, exerciseId);
  await insertSet(db, { workoutId, workoutExerciseId, exerciseId, setNumber: 1, weightKg: null, reps: null, done: true, ...set });
  await finishWorkout(db, workoutId, at);
}

describe('trends', () => {
  it('shows the empty state without sessions', async () => {
    const view = await renderWithProviders(<TrendsScreen />);
    await waitFor(() => expect(view.getByText('Noch keine Trends')).toBeTruthy());
  });

  it('counts a time-only cardio session as a trained week instead of showing the empty state', async () => {
    const bike = await createExercise(db, 'Ergometer', 'Cardio');
    await finishedSession(bike, 1, { durationSec: 1800 });
    const view = await renderWithProviders(<TrendsScreen />);
    await waitFor(() => expect(view.getByText(/In 1 der letzten 12 Wochen hast du trainiert/)).toBeTruthy());
    expect(view.queryByText('Noch keine Trends')).toBeNull();
  });

  it('counts a bodyweight session without any weight as a trained week', async () => {
    const pullups = await createExercise(db, 'Klimmzüge', 'Rücken');
    await finishedSession(pullups, 1, { reps: 10 });
    const view = await renderWithProviders(<TrendsScreen />);
    await waitFor(() => expect(view.getByText(/In 1 der letzten 12 Wochen hast du trainiert/)).toBeTruthy());
  });
});
