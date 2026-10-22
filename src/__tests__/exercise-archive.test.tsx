/**
 * Delete-vs-archive: the decision that has to be right, because getting it
 * wrong either loses history or leaves dead entries in the picker. Runs
 * against real SQLite, so the membership query is exercised, not stubbed.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import type { SQLiteDatabase } from 'expo-sqlite';

import ExercisesScreen from '@/app/(tabs)/exercises';
import ExerciseEditScreen from '@/app/exercise/edit';
import GymEditScreen from '@/app/gym/edit';
import {
  addWorkoutExercise,
  createExercise,
  createGym,
  finishWorkout,
  getExercise,
  getExercises,
  getGym,
  insertSet,
  setExerciseArchived,
  startWorkout,
} from '@/db';
import { pressAlertButton, spyOnAlert } from '@/test-support/alert';
import { createTestDb } from '@/test-support/db';
import { fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, setRouteParams } from '@/test-support/router';

let db: SQLiteDatabase;
let alert: jest.SpyInstance;

async function openEditor(exerciseId: number) {
  setRouteParams({ id: String(exerciseId) });
  const view = await renderWithProviders(<ExerciseEditScreen />);
  await waitFor(() => expect(view.getByLabelText('Name')).toBeTruthy());
  return view;
}

beforeEach(async () => {
  resetRouter();
  db = await createTestDb();
  alert = spyOnAlert();
});

afterEach(() => {
  alert.mockRestore();
});

describe('exercise editor', () => {
  it('deletes an exercise that was never used', async () => {
    const id = await createExercise(db, 'Fehlkauf', 'Bauch');
    const view = await openEditor(id);

    await fireEvent.press(view.getByText('Löschen'));
    await pressAlertButton(alert, 'Löschen');

    await waitFor(async () => expect(await getExercise(db, id)).toBeNull());
  });

  it('archives instead of deleting once the exercise sits in a session', async () => {
    const gymId = await createGym(db, 'Gym');
    const id = await createExercise(db, 'Bankdrücken', 'Brust');
    const workoutId = await startWorkout(db, [], gymId, '2026-08-01T10:00:00.000Z');
    // In the session but never opened, so no sets exist yet — the case that
    // used to hit a raw foreign-key error.
    await addWorkoutExercise(db, workoutId, id);

    const view = await openEditor(id);
    await fireEvent.press(view.getByText('Archivieren'));
    await pressAlertButton(alert, 'Archivieren');

    await waitFor(async () => expect((await getExercise(db, id))?.archived).toBe(true));
  });

  it('archives when history appeared after the editor loaded (no raw foreign-key error)', async () => {
    const gymId = await createGym(db, 'Gym');
    const id = await createExercise(db, 'Bankdrücken', 'Brust');
    const view = await openEditor(id); // loaded while the exercise had no history
    const workoutId = await startWorkout(db, [], gymId, '2026-08-01T10:00:00.000Z');
    await addWorkoutExercise(db, workoutId, id);

    await fireEvent.press(view.getByText('Löschen'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls.at(-1)?.[0]).toBe('Übung archivieren?');
    await pressAlertButton(alert, 'Archivieren');
    await waitFor(async () => expect((await getExercise(db, id))?.archived).toBe(true));
  });

  it('reactivates an archived exercise', async () => {
    const id = await createExercise(db, 'Alt', 'Beine');
    await setExerciseArchived(db, id, true);

    const view = await openEditor(id);
    await fireEvent.press(view.getByText('Reaktivieren'));

    await waitFor(async () => expect((await getExercise(db, id))?.archived).toBe(false));
  });

  it('creates a new exercise from an empty editor', async () => {
    setRouteParams({});
    const view = await renderWithProviders(<ExerciseEditScreen />);
    await waitFor(() => expect(view.getByLabelText('Name')).toBeTruthy());

    await fireEvent.changeText(view.getByLabelText('Name'), 'Klimmzüge');
    await fireEvent.press(view.getByText('Speichern'));

    await waitFor(async () => {
      const names = (await getExercises(db)).map((e) => e.name);
      expect(names).toContain('Klimmzüge');
    });
  });
});

describe('muscle group with history', () => {
  async function usedExercise(group: 'Brust' | 'Cardio') {
    const gymId = await createGym(db, 'Gym');
    const id = await createExercise(db, 'Übung', group);
    const workoutId = await startWorkout(db, [], gymId, '2026-08-01T10:00:00.000Z');
    await addWorkoutExercise(db, workoutId, id);
    return id;
  }

  it('does not let a used strength exercise become Cardio', async () => {
    const id = await usedExercise('Brust');
    const view = await openEditor(id);
    await waitFor(() => expect(view.getByText(/Kraft ↔ Cardio lässt sich nicht mehr ändern/)).toBeTruthy());
    await fireEvent.press(view.getByLabelText('Cardio'));
    await fireEvent.press(view.getByText('Speichern'));
    await waitFor(async () => expect((await getExercise(db, id))?.muscleGroup).toBe('Brust'));
  });

  it('does not let a used Cardio exercise become strength, but allows moves within strength', async () => {
    const cardio = await usedExercise('Cardio');
    const view = await openEditor(cardio);
    await waitFor(() => expect(view.getByText(/Kraft ↔ Cardio/)).toBeTruthy());
    await fireEvent.press(view.getByLabelText('Rücken'));
    await fireEvent.press(view.getByText('Speichern'));
    await waitFor(async () => expect((await getExercise(db, cardio))?.muscleGroup).toBe('Cardio'));

    const strength = await usedExercise('Brust');
    const again = await openEditor(strength);
    await waitFor(() => expect(again.getAllByText(/Kraft ↔ Cardio/).length).toBeGreaterThan(0));
    await fireEvent.press(again.getAllByLabelText('Rücken').at(-1)!);
    await fireEvent.press(again.getAllByText('Speichern').at(-1)!);
    await waitFor(async () => expect((await getExercise(db, strength))?.muscleGroup).toBe('Rücken'));
  });

  it('still allows switching an unused exercise to Cardio', async () => {
    const id = await createExercise(db, 'Neu', 'Brust');
    const view = await openEditor(id);
    await fireEvent.press(view.getByLabelText('Cardio'));
    await fireEvent.press(view.getByText('Speichern'));
    await waitFor(async () => expect((await getExercise(db, id))?.muscleGroup).toBe('Cardio'));
  });
});

describe('gym editor', () => {
  it('archives when a workout appeared after the editor loaded', async () => {
    const id = await createGym(db, 'Studio');
    setRouteParams({ id: String(id) });
    const view = await renderWithProviders(<GymEditScreen />);
    await waitFor(() => expect(view.getByLabelText('Name')).toBeTruthy());
    await startWorkout(db, [], id, '2026-08-01T10:00:00.000Z');

    await fireEvent.press(view.getByText('Löschen'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls.at(-1)?.[0]).toBe('Gym archivieren?');
    await pressAlertButton(alert, 'Archivieren');
    await waitFor(async () => expect((await getGym(db, id))?.archived).toBe(true));
  });
});

describe('exercise list', () => {
  it('separates archived exercises into their own section so they stay reachable', async () => {
    // Clear the seeded starter library: the list is virtualized, so with 18
    // extra rows the archived section below them is not rendered yet.
    await db.runAsync('DELETE FROM exercises');
    await createExercise(db, 'Aktiv', 'Brust');
    const archivedId = await createExercise(db, 'Stillgelegt', 'Beine');
    await setExerciseArchived(db, archivedId, true);

    const view = await renderWithProviders(<ExercisesScreen />);

    await waitFor(() => expect(view.getByText('Aktiv')).toBeTruthy());
    expect(view.getByText('Archiviert')).toBeTruthy();
    expect(view.getByText('Stillgelegt')).toBeTruthy();
    // The archived one is not counted — "2 Übungen" would mean archiving does
    // not remove it from the picker.
    expect(view.getByText('1 Übung')).toBeTruthy();
  });

  it('shows the last top weight on exercises with history', async () => {
    await db.runAsync('DELETE FROM exercises');
    const gymId = await createGym(db, 'Gym');
    const id = await createExercise(db, 'Bankdrücken', 'Brust');
    await createExercise(db, 'Neu', 'Brust');
    for (const [day, kg] of [['01', 60], ['08', 62.5]] as const) {
      const at = `2026-08-${day}T10:00:00.000Z`;
      const workoutId = await startWorkout(db, [], gymId, at);
      const workoutExerciseId = await addWorkoutExercise(db, workoutId, id);
      await insertSet(db, {
        workoutId, workoutExerciseId, exerciseId: id, setNumber: 1, weightKg: kg, reps: 8, done: true,
      });
      await finishWorkout(db, workoutId, at);
    }

    const view = await renderWithProviders(<ExercisesScreen />);

    await waitFor(() => expect(view.getByText('62,5 kg')).toBeTruthy());
    expect(view.getByLabelText('Bankdrücken, zuletzt 62,5 kg')).toBeTruthy();
    expect(view.getByText('Neu')).toBeTruthy(); // no history: plain row, no weight
  });
});
