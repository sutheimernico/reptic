/**
 * Heute leads with one answer: the plan trained longest ago, one tap to start it. Other plans stay
 * one tap away; a long-press builds a combined session.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import type { SQLiteDatabase } from 'expo-sqlite';

import HeuteScreen from '@/app/(tabs)/index';
import {
  createGym,
  createPlan,
  finishWorkout,
  getActiveWorkout,
  LAST_GYM_SETTING,
  setSetting,
  startWorkout,
} from '@/db';
import { createTestDb } from '@/test-support/db';
import { fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, routerMock } from '@/test-support/router';

const reanimated = require('react-native-reanimated') as { __setReducedMotion: (v: boolean) => void };

let db: SQLiteDatabase;
let gymId: number;
let push: number, pull: number, legs: number;

beforeEach(async () => {
  resetRouter();
  reanimated.__setReducedMotion(true);
  db = await createTestDb();
  gymId = await createGym(db, 'Gym');
  await setSetting(db, LAST_GYM_SETTING, String(gymId));
  push = await createPlan(db, 'Push', '#ff0000');
  pull = await createPlan(db, 'Pull', '#00ff00');
  legs = await createPlan(db, 'Legs', '#0000ff');
});
afterEach(() => reanimated.__setReducedMotion(false));

async function train(planId: number, at: string) {
  const id = await startWorkout(db, [planId], gymId, at);
  await finishWorkout(db, id, at);
}

describe('Heute: today plan', () => {
  it('suggests the plan trained longest ago and starts it with one tap', async () => {
    await train(push, '2026-12-01T10:00:00.000Z');
    await train(legs, '2026-12-02T10:00:00.000Z');
    const view = await renderWithProviders(<HeuteScreen />);

    await waitFor(() => expect(view.getByText('HEUTE DRAN')).toBeTruthy());
    expect(view.getByText('Pull starten')).toBeTruthy(); // never trained
    expect(view.getByText('Push')).toBeTruthy(); // others stay below
    expect(view.getByText('Legs')).toBeTruthy();

    await fireEvent.press(view.getByText('Pull starten'));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalled());
    const open = await getActiveWorkout(db);
    expect(open?.planIds).toEqual([pull]);
  });

  it('starts another plan with a tap on its row', async () => {
    const view = await renderWithProviders(<HeuteScreen />);
    await waitFor(() => expect(view.getByText('Legs')).toBeTruthy());
    await fireEvent.press(view.getByText('Legs'));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalled());
    expect((await getActiveWorkout(db))?.planIds).toEqual([legs]);
  });

  it('combines plans via long-press without starting anything', async () => {
    const view = await renderWithProviders(<HeuteScreen />);
    await waitFor(() => expect(view.getByText('Legs')).toBeTruthy());
    expect(view.queryByText("Los geht's")).toBeNull();

    await fireEvent(view.getByText('Pull'), 'longPress');
    await fireEvent.press(view.getByText('Legs')); // adds to the combination
    expect(routerMock.push).not.toHaveBeenCalled();
    await fireEvent.press(view.getByText("Los geht's"));

    await waitFor(() => expect(routerMock.push).toHaveBeenCalled());
    expect((await getActiveWorkout(db))?.planIds).toEqual([pull, legs]);
  });

  it('shows the empty state without plans', async () => {
    db = await createTestDb(); // fresh database, no plans
    const view = await renderWithProviders(<HeuteScreen />);
    await waitFor(() => expect(view.getByText('Noch keine Pläne')).toBeTruthy());
    expect(view.queryByText('HEUTE DRAN')).toBeNull();
  });
});
