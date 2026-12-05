/**
 * The exercise list opens an exercise's progress; editing moved into that screen's header.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import ExercisesScreen from '@/app/(tabs)/exercises';
import ExerciseProgressScreen from '@/app/exercise/progress';
import { createExercise } from '@/db';
import { createTestDb } from '@/test-support/db';
import { fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, routerMock, setRouteParams } from '@/test-support/router';

beforeEach(() => resetRouter());

it('opens the progress of a tapped exercise, not the editor', async () => {
  const db = await createTestDb();
  await db.runAsync('DELETE FROM exercises');
  const id = await createExercise(db, 'Bankdrücken', 'Brust');
  const view = await renderWithProviders(<ExercisesScreen />);

  await fireEvent.press(await view.findByText('Bankdrücken'));

  expect(routerMock.push).toHaveBeenCalledWith({
    pathname: '/exercise/progress',
    params: { id: String(id), name: 'Bankdrücken' },
  });
});

it('offers editing from the progress header, also without history', async () => {
  const db = await createTestDb();
  const id = await createExercise(db, 'Rudern', 'Rücken');
  setRouteParams({ id: String(id), name: 'Rudern' });
  const view = await renderWithProviders(<ExerciseProgressScreen />);
  await waitFor(() => expect(view.getByText('Noch kein Fortschritt')).toBeTruthy());

  await fireEvent.press(view.getByLabelText('Übung bearbeiten'));

  expect(routerMock.push).toHaveBeenCalledWith({
    pathname: '/exercise/edit',
    params: { id: String(id) },
  });
});
