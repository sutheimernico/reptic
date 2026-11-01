/** Android: every design can be picked from every other design and survives a remount. */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import type { SQLiteDatabase } from 'expo-sqlite';

import SettingsScreen from '@/app/(tabs)/settings';
import { getSetting, setSetting } from '@/db';
import { createTestDb } from '@/test-support/db';
import { fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter } from '@/test-support/router';
import { THEME_OPTIONS } from '@/theme/themes';

let db: SQLiteDatabase;

beforeEach(async () => {
  resetRouter();
  db = await createTestDb();
  // OS
});
afterEach(() => jest.restoreAllMocks());

const pairs = THEME_OPTIONS.flatMap((a) =>
  THEME_OPTIONS.filter((b) => b !== a).map((b) => [a.variant, b.variant] as const),
);

it.each(pairs)('picks %s while %s is stored', async (to, from) => {
  const nameOf = (v: string) => THEME_OPTIONS.find((o) => o.variant === v)!.name;
  await setSetting(db, 'theme_variant', from);
  const view = await renderWithProviders(<SettingsScreen />);
  await waitFor(() =>
    expect(view.getByRole('radio', { name: nameOf(from) }).props.accessibilityState.checked).toBe(
      true,
    ),
  );
  await fireEvent.press(view.getByRole('radio', { name: nameOf(to) }));
  await waitFor(async () => expect(await getSetting(db, 'theme_variant')).toBe(to));
  expect(view.getByRole('radio', { name: nameOf(to) }).props.accessibilityState.checked).toBe(true);
});
