/**
 * The keyboard's "done" key and the save button both call the same handler; a
 * fast double trigger must create one row and navigate back once.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

jest.mock('react-native-reorderable-list', () => ({
  __esModule: true,
  NestedReorderableList: require('react-native').FlatList,
  ScrollViewContainer: require('react-native').ScrollView,
  reorderItems: <T,>(items: T[]) => items,
  useReorderableDrag: () => () => {},
}));

import type { SQLiteDatabase } from 'expo-sqlite';

import ExerciseEditScreen from '@/app/exercise/edit';
import GymEditScreen from '@/app/gym/edit';
import GymSelectScreen from '@/app/gym/select';
import PlanEditScreen from '@/app/plan/edit';
import { getExercises, getGyms, getPlans } from '@/db';
import { createTestDb } from '@/test-support/db';
import { act, fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, routerMock, setRouteParams } from '@/test-support/router';

let db: SQLiteDatabase;
beforeEach(async () => {
  resetRouter();
  setRouteParams({});
  db = await createTestDb();
});

/**
 * Two keyboard submits in the same tick (the second arrives before the first
 * save has awaited anything), then the button. Handlers are called directly
 * because overlapping fireEvent acts are not supported.
 */
async function submitThrice(
  view: Awaited<ReturnType<typeof renderWithProviders>>,
  field: string,
  button: string,
) {
  const input = view.getByLabelText(field);
  await act(async () => {
    input.props.onSubmitEditing();
    input.props.onSubmitEditing();
  });
  await fireEvent.press(view.getByText(button));
}

async function type(
  view: Awaited<ReturnType<typeof renderWithProviders>>,
  field: string,
  text: string,
) {
  await waitFor(() => expect(view.getByLabelText(field)).toBeTruthy());
  await fireEvent.changeText(view.getByLabelText(field), text);
}

describe('double submit', () => {
  it('creates one exercise', async () => {
    const before = (await getExercises(db)).length;
    const view = await renderWithProviders(<ExerciseEditScreen />);
    await type(view, 'Name', 'Klimmzüge');
    await submitThrice(view, 'Name', 'Speichern');
    await waitFor(() => expect(routerMock.back).toHaveBeenCalled());
    expect(await getExercises(db)).toHaveLength(before + 1);
    expect(routerMock.back).toHaveBeenCalledTimes(1);
  });

  it('creates one plan', async () => {
    const view = await renderWithProviders(<PlanEditScreen />);
    await type(view, 'Name', 'Push');
    await submitThrice(view, 'Name', 'Speichern');
    await waitFor(() => expect(routerMock.back).toHaveBeenCalled());
    expect(await getPlans(db)).toHaveLength(1);
    expect(routerMock.back).toHaveBeenCalledTimes(1);
  });

  it('creates one gym in the editor', async () => {
    const before = (await getGyms(db)).length;
    const view = await renderWithProviders(<GymEditScreen />);
    await type(view, 'Name', 'FitX');
    await submitThrice(view, 'Name', 'Speichern');
    await waitFor(() => expect(routerMock.back).toHaveBeenCalled());
    expect(await getGyms(db)).toHaveLength(before + 1);
    expect(routerMock.back).toHaveBeenCalledTimes(1);
  });

  it('creates one gym from the picker', async () => {
    const before = (await getGyms(db)).length;
    const view = await renderWithProviders(<GymSelectScreen />);
    await type(view, 'Neues Gym', 'FitX');
    await submitThrice(view, 'Neues Gym', 'Gym anlegen');
    await waitFor(() => expect(routerMock.back).toHaveBeenCalled());
    expect(await getGyms(db)).toHaveLength(before + 1);
    expect(routerMock.back).toHaveBeenCalledTimes(1);
  });
});
