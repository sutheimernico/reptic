/**
 * A session opens its first exercise with open sets on its own. Tests that only need an exercise's
 * sets on screen call this: it waits for the row and taps it only if it is still folded.
 */
import { fireEvent, waitFor } from '@/test-support/render';

interface Queries {
  queryByLabelText: (label: string) => unknown;
}

export async function ensureExerciseOpen(view: Queries, name: string): Promise<void> {
  const folded = `${name}, Sätze aufklappen`;
  const open = `${name}, Sätze zuklappen`;
  await waitFor(() => expect(view.queryByLabelText(folded) ?? view.queryByLabelText(open)).toBeTruthy());
  const row = view.queryByLabelText(folded);
  if (row) await fireEvent.press(row as Parameters<typeof fireEvent.press>[0]);
}
