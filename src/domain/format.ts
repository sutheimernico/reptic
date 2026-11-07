/**
 * Pure formatting helpers for weights and the "last time" reference line.
 */

/**
 * Render a weight without trailing zeros, German decimal comma: 80 -> "80",
 * 82.5 -> "82,5". Returns "" for null so inputs can bind to it directly —
 * `parseWeight` reads the comma back.
 */
export function formatWeight(weightKg: number | null): string {
  if (weightKg === null || Number.isNaN(weightKg)) return '';
  // Avoid "80.0"; keep up to one useful decimal (gym plates are .25 steps at most,
  // but we don't force precision here — just drop trailing zeros).
  return String(Number(weightKg.toFixed(2))).replace('.', ',');
}

/** A weight rounded to one decimal with unit, German comma: 107.66 -> "107,7 kg". */
export function formatKg(kg: number): string {
  return `${formatWeight(Math.round(kg * 10) / 10)} kg`;
}

/** Upper bounds that keep a slipped finger ("9999999") out of volume, records and charts. */
export const MAX_WEIGHT_KG = 1000;
export const MAX_REPS = 999;

// "82," is a number being typed, not a typo.
const DECIMAL_INPUT = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

/**
 * Parse a weight input ("82,5" or "82.5") to kg. Returns null for anything
 * that is not one plain non-negative number up to MAX_WEIGHT_KG — "1,5,5",
 * "82kg" and "1e3" are typos, not 1.5, 82 and 1000. 0 stays valid
 * (bodyweight-only set).
 */
export function parseWeight(text: string): number | null {
  const n = parseDecimal(text);
  return n !== null && n <= MAX_WEIGHT_KG ? n : null;
}

/** One plain non-negative number, comma or point, without an upper bound (week goals reach 5 digits). */
export function parseDecimal(text: string): number | null {
  const t = text.trim();
  return DECIMAL_INPUT.test(t) ? parseFloat(t.replace(',', '.')) : null;
}

/**
 * Parse a reps input to a whole number. Returns null for anything that is
 * not a plain non-negative integer up to MAX_REPS.
 */
export function parseReps(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = parseInt(t, 10);
  return n <= MAX_REPS ? n : null;
}

/** How a set's load reads: `80 kg`, or `Eigengewicht` when no weight (or a typed 0) was entered. */
function formatLoad(weightKg: number | null): string {
  return weightKg === null || weightKg <= 0 ? 'Eigengewicht' : `${formatWeight(weightKg)} kg`;
}

/**
 * The grey per-set reference: `80 kg × 8`, `Eigengewicht × 12` for a set
 * logged without a weight (pull-ups). Returns null without reps — then the
 * set was never done and the caller omits the line.
 */
export function formatReference(weightKg: number | null, reps: number | null): string | null {
  if (reps === null) return null;
  return `${formatLoad(weightKg)} × ${reps}`;
}

/**
 * Parse a cardio time input to seconds. Accepts "mm:ss" ("32:30" -> 1950) or a
 * bare minutes value ("32" -> 1920, "32,5" -> 1950). Returns null for anything
 * negative or unparseable.
 */
export function parseDuration(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  if (t.includes(':')) {
    const [mm, ss] = t.split(':');
    const m = parseInt(mm, 10);
    const s = parseInt(ss, 10);
    if (![m, s].every(Number.isFinite) || m < 0 || s < 0 || s >= 60) return null;
    return m * 60 + s;
  }
  const minutes = parseFloat(t.replace(',', '.'));
  return Number.isFinite(minutes) && minutes >= 0 ? Math.round(minutes * 60) : null;
}

/** Render seconds as "m:ss" (1950 -> "32:30"). Returns "" for null so inputs bind to it. */
export function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec < 0) return '';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * The grey per-set reference for a cardio exercise: `5 km · 32:30 · Stufe 8`.
 * Each part is optional; returns null when nothing is set.
 */
export function formatCardioReference(
  distanceKm: number | null,
  durationSec: number | null,
  level: number | null,
): string | null {
  const parts: string[] = [];
  if (distanceKm !== null) parts.push(`${formatWeight(distanceKm)} km`);
  if (durationSec !== null) parts.push(formatDuration(durationSec));
  if (level !== null) parts.push(`Stufe ${level}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * A compact summary of a cardio set list for history rows: one
 * `formatCardioReference` segment per set, joined with an em dash
 * (`5 km · 32:30 · Stufe 8 — 3 km`). Returns "" when no set has a value.
 */
export function formatCardioSetSummary(
  sets: { distanceKm: number | null; durationSec: number | null; level: number | null }[],
): string {
  return sets
    .map((s) => formatCardioReference(s.distanceKm, s.durationSec, s.level))
    .filter((s): s is string => s !== null)
    .join(' — ');
}

/** German count phrase: `plural(1, 'Satz', 'Sätze')` -> "1 Satz". */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * A compact summary of a set list for history rows: `80 kg × 8, 8, 7`.
 * Groups consecutive sets that share the same weight; sets without a weight
 * read `Eigengewicht × 12, 10`. Only sets with reps count. "" for none.
 */
export function formatSetSummary(sets: { weightKg: number | null; reps: number | null }[]): string {
  const usable = sets.filter((s) => s.reps !== null);
  if (usable.length === 0) return '';

  const groups: { weightKg: number | null; reps: number[] }[] = [];
  for (const set of usable) {
    const last = groups[groups.length - 1];
    if (last && last.weightKg === set.weightKg) {
      last.reps.push(set.reps as number);
    } else {
      groups.push({ weightKg: set.weightKg, reps: [set.reps as number] });
    }
  }

  return groups.map((g) => `${formatLoad(g.weightKg)} × ${g.reps.join(', ')}`).join(' · ');
}

const WEEKDAYS_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const MONTHS_DE = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

/**
 * A session date for history rows: `So, 5. Juli 2026`. Reads the device-local
 * calendar fields (getDay/getDate/…), which is what the user expects to see.
 * Returns "" for an unparseable timestamp.
 */
export function formatSessionDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${WEEKDAYS_DE[d.getDay()]}, ${d.getDate()}. ${MONTHS_DE[d.getMonth()]} ${d.getFullYear()}`;
}

/** Group thousands with a dot (German): 4180 -> "4.180". */
export function groupThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Total session volume (kg moved = Σ weight × reps), rounded: `4.180 kg`. */
export function formatVolume(kg: number): string {
  return `${groupThousands(Math.round(kg))} kg`;
}

/**
 * A meta line like "Gym · 1 Übung · 1 Satz · 840 kg". Each item stays in one piece and a separator
 * stays with the item after it, so a wrap never leaves a dangling "·" at the end of a line.
 */
export function joinMeta(head: string, ...items: string[]): string {
  return [head, ...items.map((i) => i.replace(/ /g, '\u00A0'))].join(' ·\u00A0');
}

/** A distance for summaries: `5,5 km`. */
export function formatDistance(km: number): string {
  return `${formatWeight(km)} km`;
}

/**
 * How long a session took, for the summary: `42 min`, `1 h 5 min`, `2 h`.
 * `—` when unknown (a session without an end).
 */
export function formatSessionDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec < 0) return '—';
  if (sec < 60) return '< 1 min';
  const minutes = Math.round(sec / 60);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * A change with its sign, formatted by `format` on the absolute value:
 * `+320 kg`, `−2`, `±0 min`. Uses the real minus sign so it lines up with plus.
 */
export function formatSigned(delta: number, format: (abs: number) => string): string {
  if (delta === 0) return `±${format(0)}`;
  return `${delta > 0 ? '+' : '−'}${format(Math.abs(delta))}`;
}

/**
 * A running clock: `42:07` within the first hour, `1:02:07` after. Seconds are
 * shown because the clock ticks live in the session header.
 */
export function formatElapsed(sec: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
