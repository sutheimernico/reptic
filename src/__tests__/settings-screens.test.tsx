/**
 * Einstellungen is reached from the gear on Heute (no tab any more), and the four backup actions
 * live on their own "Sicherung" screen.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import HeuteScreen from '@/app/(tabs)/index';
import SettingsScreen from '@/app/settings';
import BackupScreen from '@/app/settings/backup';
import { createTestDb } from '@/test-support/db';
import { fireEvent, renderWithProviders, waitFor } from '@/test-support/render';
import { resetRouter, routerMock } from '@/test-support/router';

beforeEach(async () => {
  resetRouter();
  await createTestDb();
});

it('opens Einstellungen from the gear in the Heute header', async () => {
  const view = await renderWithProviders(<HeuteScreen />);
  await fireEvent.press(view.getByLabelText('Einstellungen'));
  expect(routerMock.push).toHaveBeenCalledWith('/settings');
});

it('shows one Sicherung row instead of the backup actions', async () => {
  const view = await renderWithProviders(<SettingsScreen />);
  expect(view.getByText('Sicherung')).toBeTruthy();
  expect(view.queryByText('Jetzt sichern')).toBeNull();
  expect(view.queryByText('Backup exportieren')).toBeNull();
  expect(view.queryByText('Backup importieren')).toBeNull();

  await fireEvent.press(view.getByText('Sicherung'));
  expect(routerMock.push).toHaveBeenCalledWith('/settings/backup');
});

it('keeps all backup actions on the Sicherung screen', async () => {
  const view = await renderWithProviders(<BackupScreen />);
  await waitFor(() => expect(view.getByText('Letztes Auto-Backup')).toBeTruthy());
  expect(view.getByText('Jetzt sichern')).toBeTruthy();
  expect(view.getByText('Backup exportieren')).toBeTruthy();
  expect(view.getByText('Backup importieren')).toBeTruthy();
});
