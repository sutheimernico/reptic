/**
 * A double tap on "Speichern" or "Los geht's" created plans, exercises and sessions twice and
 * then popped one screen too many. An async onPress now holds the button until it settles.
 */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import { Button } from '@/components/ui/button';
import { createTestDb } from '@/test-support/db';
import { act, fireEvent, renderWithProviders } from '@/test-support/render';

beforeEach(async () => {
  await createTestDb();
});

it('ignores presses while an async onPress is still running', async () => {
  let release!: () => void;
  const onPress = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const view = await renderWithProviders(<Button label="Speichern" onPress={onPress} />);

  await fireEvent.press(view.getByText('Speichern'));
  await fireEvent.press(view.getByText('Speichern'));
  expect(onPress).toHaveBeenCalledTimes(1);

  await act(async () => release());
  await fireEvent.press(view.getByText('Speichern'));
  expect(onPress).toHaveBeenCalledTimes(2);
});

it('releases the button when the async onPress fails', async () => {
  const onPress = jest.fn(() => Promise.reject(new Error('disk full')));
  const view = await renderWithProviders(<Button label="Speichern" onPress={onPress} />);

  await fireEvent.press(view.getByText('Speichern'));
  await act(async () => {});
  await fireEvent.press(view.getByText('Speichern'));
  expect(onPress).toHaveBeenCalledTimes(2);
});

it('leaves synchronous handlers alone', async () => {
  const onPress = jest.fn();
  const view = await renderWithProviders(<Button label="Schließen" onPress={onPress} />);

  await fireEvent.press(view.getByText('Schließen'));
  await fireEvent.press(view.getByText('Schließen'));
  expect(onPress).toHaveBeenCalledTimes(2);
});
