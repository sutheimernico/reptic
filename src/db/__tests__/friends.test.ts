/** Friend-card store: retention, own-card rule, damaged settings. */
jest.mock('expo-sqlite', () => require('@/test-support/expo-sqlite-mock'));

import type { SQLiteDatabase } from 'expo-sqlite';

import { getFriendCards, importFriendCard, setSetting } from '@/db';
import type { WeekCard } from '@/domain/week-card';
import { createTestDb } from '@/test-support/db';

let db: SQLiteDatabase;
beforeEach(async () => {
  db = await createTestDb();
});

const card = (n: string, w: string, kg = 1000): WeekCard => ({ v: 1, n, w, kg, km: 0, s: 1 });
// Monday of 2026-W43; 8 weeks window = W36..W43.
const now = new Date(2026, 9, 19, 12, 0);
const me = { name: 'Nico', card: card('Nico', '2026-W43', 5000) };

describe('importFriendCard', () => {
  it('keeps the last 8 weeks and drops older cards', async () => {
    for (const w of ['2026-W34', '2026-W35', '2026-W36', '2026-W40']) {
      await importFriendCard(db, card(`F${w}`, w), me, now);
    }
    const kept = (await getFriendCards(db, now)).map((f) => f.card.w).sort();
    expect(kept).toEqual(['2026-W36', '2026-W40']);
  });

  it('treats the own card (same name, week and numbers) as own', async () => {
    expect(await importFriendCard(db, { ...me.card, n: ' nico ' }, me, now)).toBe('own');
    expect(await getFriendCards(db, now)).toHaveLength(0);
  });

  it('accepts a friend who shares my name when the numbers differ', async () => {
    expect(await importFriendCard(db, card('Nico', '2026-W43', 1), me, now)).toBe('added');
    expect(await getFriendCards(db, now)).toHaveLength(1);
  });

  it('does not store a card older than the window', async () => {
    expect(await importFriendCard(db, card('Alt', '2026-W30'), me, now)).toBe('stale');
    expect(await getFriendCards(db, now)).toHaveLength(0);
  });

  it('accepts the own name for another week as a normal card', async () => {
    expect(await importFriendCard(db, card('Nico', '2026-W42'), me, now)).toBe('added');
  });
});

describe('getFriendCards', () => {
  it('hides cards older than the retention window even though nothing purged them', async () => {
    const stored = [
      { card: card('Alt', '2026-W30'), importedAt: '2026-07-27T10:00:00.000Z' },
      { card: card('Neu', '2026-W42'), importedAt: '2026-10-13T10:00:00.000Z' },
    ];
    await setSetting(db, 'friend_cards', JSON.stringify(stored));
    expect((await getFriendCards(db, now)).map((f) => f.card.n)).toEqual(['Neu']);
  });

  it.each(['not json', '{"a":1}', '[1,"x",null,{"card":{"v":1}}]'])(
    'survives garbage %j',
    async (raw) => {
      await setSetting(db, 'friend_cards', raw);
      await expect(getFriendCards(db)).resolves.toEqual([]);
    },
  );
});
