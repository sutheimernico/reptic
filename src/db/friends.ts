/**
 * Friends' week cards for the duel, kept in the settings table (device-local, no schema, not part
 * of a backup — a friend can simply send a new code).
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { getSetting, setSetting } from '@/db/settings';
import { isWeekCard, type WeekCard } from '@/domain/week-card';
import { isoWeekKey, lastIsoWeeks } from '@/domain/weeks';

export const NAME_SETTING = 'display_name';
const FRIENDS_SETTING = 'friend_cards';
const KEEP_WEEKS = 8;

export interface FriendCard {
  card: WeekCard;
  /** ISO timestamp of the import. */
  importedAt: string;
}

/** `stale`: older than the retention window, so it is not stored (it would be hidden on read). */
export type ImportResult = 'added' | 'replaced' | 'own' | 'stale';

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** First ISO week (key) still kept; anything older is dropped on import and hidden on read. */
const cutoffWeek = (now: Date) => isoWeekKey(lastIsoWeeks(now, KEEP_WEEKS)[0]);

/**
 * Stored friend cards from the last 8 weeks. Old ones are only purged when a new card is
 * imported, so reading filters them too — otherwise Heute would show a stale card forever.
 */
export async function getFriendCards(
  db: SQLiteDatabase,
  now: Date = new Date(),
): Promise<FriendCard[]> {
  const cutoff = cutoffWeek(now);
  const raw = await getSetting(db, FRIENDS_SETTING);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is FriendCard =>
        typeof entry === 'object' &&
        entry !== null &&
        isWeekCard((entry as FriendCard).card) &&
        typeof (entry as FriendCard).importedAt === 'string' &&
        (entry as FriendCard).card.w >= cutoff,
    );
  } catch {
    return []; // a damaged setting must not break Heute; friends can re-send
  }
}

export async function importFriendCard(
  db: SQLiteDatabase,
  card: WeekCard,
  me: { name: string; card: WeekCard },
  now: Date,
): Promise<ImportResult> {
  // My own code coming back: same name, week and numbers. A friend who happens to share my name
  // has different numbers, so name + week alone would wrongly turn them away as "own".
  const isOwn =
    sameName(card.n, me.name) &&
    card.w === me.card.w &&
    card.kg === me.card.kg &&
    card.km === me.card.km &&
    card.s === me.card.s;
  if (isOwn) return 'own';

  if (card.w < cutoffWeek(now)) return 'stale';

  const existing = await getFriendCards(db, now);
  const entry: FriendCard = { card, importedAt: now.toISOString() };
  const index = existing.findIndex((f) => sameName(f.card.n, card.n) && f.card.w === card.w);
  const kept = existing.filter((_, i) => i !== index);
  await setSetting(db, FRIENDS_SETTING, JSON.stringify([...kept, entry]));
  return index >= 0 ? 'replaced' : 'added';
}

/** Cards for `weekKey` first (newest import first), older/newer weeks after. */
export function sortFriendCards(cards: FriendCard[], weekKey: string): FriendCard[] {
  const rank = (f: FriendCard) => (f.card.w === weekKey ? 0 : 1);
  return [...cards].sort(
    (a, b) => rank(a) - rank(b) || b.importedAt.localeCompare(a.importedAt),
  );
}
