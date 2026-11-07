/** A link to a workout that does not exist shows a notice instead of an empty, finishable session. */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

// Reanimated's worklet runtime does not exist under Jest (see session-remove.test.tsx).
jest.mock('react-native-reorderable-list', () => ({
  __esModule: true,
  default: require('react-native').FlatList,
  NestedReorderableList: require('react-native').FlatList,
  ScrollViewContainer: require('react-native').ScrollView,
  reorderItems: <T,>(items: T[]) => items,
  useReorderableDrag: () => () => {},
}));
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
  __esModule: true,
  default: ({ children }: { children: unknown }) => children,
}));

import SessionScreen from '@/app/session/[id]';
import ExerciseEditScreen from '@/app/exercise/edit';
import GymEditScreen from '@/app/gym/edit';
import PlanEditScreen from '@/app/plan/edit';
import WorkoutSummaryScreen from '@/app/workout/summary';
import WorkoutDetailScreen from '@/app/workout/[id]';
import { createTestDb } from '@/test-support/db';
import { renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, setRouteParams } from '@/test-support/router';

beforeEach(async () => {
  resetRouter();
  await createTestDb();
  setRouteParams({ id: '999' });
});

it('workout detail says the workout was not found', async () => {
  const view = await renderWithProviders(<WorkoutDetailScreen />);
  await waitFor(() => expect(view.getByText('Einheit nicht gefunden')).toBeTruthy());
  expect(view.queryByText('Zusammenfassung')).toBeNull();
});

it('a running-session link to a missing workout offers no "Einheit beenden"', async () => {
  const view = await renderWithProviders(<SessionScreen />);
  await waitFor(() => expect(view.getByText('Einheit nicht gefunden')).toBeTruthy());
  expect(view.queryByText('Einheit beenden')).toBeNull();
});

it.each([
  ['workout summary', WorkoutSummaryScreen, 'Einheit nicht gefunden'],
  ['plan editor', PlanEditScreen, 'Plan nicht gefunden'],
  ['gym editor', GymEditScreen, 'Gym nicht gefunden'],
  ['exercise editor', ExerciseEditScreen, 'Übung nicht gefunden'],
])('%s shows a notice with a way out for an unknown id', async (_name, Screen, title) => {
  const view = await renderWithProviders(<Screen />);
  await waitFor(() => expect(view.getByText(title)).toBeTruthy());
  expect(view.getByText('Zur Startseite')).toBeTruthy();
  expect(view.queryByText('Speichern')).toBeNull();
  expect(view.queryByText('Löschen')).toBeNull();
});
