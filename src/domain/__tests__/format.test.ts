import {
  formatCardioReference,
  formatCardioSetSummary,
  formatDuration,
  formatReference,
  formatSessionDate,
  formatSetSummary,
  formatVolume,
  formatWeight,
  joinMeta,
  parseDuration,
  parseReps,
  parseWeight,
  plural,
  formatDistance,
  formatElapsed,
  formatSessionDuration,
  formatSigned,
} from '@/domain/format';

describe('parseWeight', () => {
  it('parses dot and comma decimals', () => {
    expect(parseWeight('82.5')).toBe(82.5);
    expect(parseWeight('82,5')).toBe(82.5);
    expect(parseWeight('0')).toBe(0);
  });

  it('returns null for empty, non-numeric and negative input', () => {
    expect(parseWeight('')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
    expect(parseWeight('-5')).toBeNull();
  });
});

describe('parseReps', () => {
  it('parses whole numbers', () => {
    expect(parseReps('8')).toBe(8);
    expect(parseReps('0')).toBe(0);
  });

  it('returns null for empty, non-numeric and negative input', () => {
    expect(parseReps('')).toBeNull();
    expect(parseReps('x')).toBeNull();
    expect(parseReps('-3')).toBeNull();
  });
});

describe('formatWeight', () => {
  it('drops trailing zeros and keeps useful decimals', () => {
    expect(formatWeight(80)).toBe('80');
    expect(formatWeight(80.0)).toBe('80');
    expect(formatWeight(82.5)).toBe('82,5');
    expect(formatWeight(82.25)).toBe('82,25');
  });

  it('round-trips through parseWeight, since inputs bind to it', () => {
    expect(parseWeight(formatWeight(82.5))).toBe(82.5);
    expect(parseWeight(formatWeight(1.25))).toBe(1.25);
  });

  it('returns empty string for null', () => {
    expect(formatWeight(null)).toBe('');
  });
});

describe('formatReference', () => {
  it('renders weight × reps', () => {
    expect(formatReference(80, 8)).toBe('80 kg × 8');
    expect(formatReference(82.5, 6)).toBe('82,5 kg × 6');
  });

  it('returns null without reps — the set was never done', () => {
    expect(formatReference(80, null)).toBeNull();
  });
});

describe('parseDuration', () => {
  it('parses mm:ss', () => {
    expect(parseDuration('32:30')).toBe(1950);
    expect(parseDuration('0:45')).toBe(45);
  });

  it('parses bare minutes (dot or comma)', () => {
    expect(parseDuration('32')).toBe(1920);
    expect(parseDuration('32,5')).toBe(1950);
  });

  it('returns null for empty, negative or invalid seconds', () => {
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('-5')).toBeNull();
    expect(parseDuration('1:75')).toBeNull(); // seconds must be < 60
    expect(parseDuration('abc')).toBeNull();
  });
});

describe('formatDuration', () => {
  it('renders m:ss with zero-padded seconds', () => {
    expect(formatDuration(1950)).toBe('32:30');
    expect(formatDuration(45)).toBe('0:45');
    expect(formatDuration(0)).toBe('0:00');
  });

  it('returns empty string for null', () => {
    expect(formatDuration(null)).toBe('');
  });
});

describe('formatCardioReference', () => {
  it('joins the set parts', () => {
    expect(formatCardioReference(5, 1950, 8)).toBe('5 km · 32:30 · Stufe 8');
    expect(formatCardioReference(5, 1950, null)).toBe('5 km · 32:30');
    expect(formatCardioReference(null, 1200, null)).toBe('20:00');
  });

  it('returns null when nothing is set', () => {
    expect(formatCardioReference(null, null, null)).toBeNull();
  });
});

describe('formatSetSummary', () => {
  it('groups consecutive sets of equal weight', () => {
    expect(
      formatSetSummary([
        { weightKg: 80, reps: 8 },
        { weightKg: 80, reps: 8 },
        { weightKg: 80, reps: 7 },
      ]),
    ).toBe('80 kg × 8, 8, 7');
  });

  it('splits groups when the weight changes', () => {
    expect(
      formatSetSummary([
        { weightKg: 80, reps: 8 },
        { weightKg: 82.5, reps: 6 },
      ]),
    ).toBe('80 kg × 8 · 82,5 kg × 6');
  });

  it('ignores unfinished sets and returns empty for none', () => {
    expect(formatSetSummary([{ weightKg: null, reps: null }])).toBe('');
    expect(formatSetSummary([])).toBe('');
  });
});

describe('formatCardioSetSummary', () => {
  it('renders one segment per set with values', () => {
    expect(formatCardioSetSummary([{ distanceKm: 5, durationSec: 1950, level: 8 }])).toBe(
      '5 km · 32:30 · Stufe 8',
    );
    expect(
      formatCardioSetSummary([
        { distanceKm: 5, durationSec: 1950, level: 8 },
        { distanceKm: 3, durationSec: null, level: null },
      ]),
    ).toBe('5 km · 32:30 · Stufe 8 — 3 km');
  });

  it('skips value-less sets and returns empty for none', () => {
    expect(formatCardioSetSummary([{ distanceKm: null, durationSec: null, level: null }])).toBe('');
    expect(formatCardioSetSummary([])).toBe('');
  });
});

describe('plural', () => {
  it('picks the singular form only for exactly 1', () => {
    expect(plural(1, 'Übung', 'Übungen')).toBe('1 Übung');
    expect(plural(3, 'Satz', 'Sätze')).toBe('3 Sätze');
    expect(plural(0, 'Satz', 'Sätze')).toBe('0 Sätze');
  });
});

describe('formatSessionDate', () => {
  it('renders weekday, day, month and year in German', () => {
    // Build from a local noon date so the ISO round-trip never crosses a day
    // boundary in any time zone; 2026-07-05 is a Sunday.
    const local = new Date(2026, 6, 5, 12, 0, 0);
    expect(formatSessionDate(local.toISOString())).toBe('So, 5. Juli 2026');
  });

  it('returns empty string for an unparseable input', () => {
    expect(formatSessionDate('not-a-date')).toBe('');
  });
});

describe('formatVolume', () => {
  it('rounds and groups thousands with a dot', () => {
    expect(formatVolume(0)).toBe('0 kg');
    expect(formatVolume(950)).toBe('950 kg');
    expect(formatVolume(4180)).toBe('4.180 kg');
    expect(formatVolume(1234567)).toBe('1.234.567 kg');
    expect(formatVolume(4179.6)).toBe('4.180 kg');
  });
});

describe('formatSessionDuration', () => {
  it('reads as minutes, then hours and minutes', () => {
    expect(formatSessionDuration(30)).toBe('< 1 min');
    expect(formatSessionDuration(42 * 60 + 20)).toBe('42 min');
    expect(formatSessionDuration(59 * 60 + 40)).toBe('1 h'); // rounds to the minute first
    expect(formatSessionDuration(65 * 60)).toBe('1 h 5 min');
    expect(formatSessionDuration(120 * 60)).toBe('2 h');
  });

  it('shows a dash when the duration is unknown', () => {
    expect(formatSessionDuration(null)).toBe('—');
    expect(formatSessionDuration(-5)).toBe('—');
  });
});

describe('formatSigned', () => {
  it('prefixes plus, a real minus sign, or ±0', () => {
    expect(formatSigned(320, formatVolume)).toBe('+320 kg');
    expect(formatSigned(-2, String)).toBe('−2');
    expect(formatSigned(0, (m) => `${m} min`)).toBe('±0 min');
  });
});

describe('formatDistance', () => {
  it('drops trailing zeros', () => {
    expect(formatDistance(5)).toBe('5 km');
    expect(formatDistance(7.5)).toBe('7,5 km');
  });
});

describe('formatElapsed', () => {
  it('shows minutes and seconds in the first hour, then hours', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(7)).toBe('0:07');
    expect(formatElapsed(42 * 60 + 7)).toBe('42:07');
    expect(formatElapsed(3600 + 2 * 60 + 7)).toBe('1:02:07');
  });

  it('never shows a negative or broken clock', () => {
    expect(formatElapsed(-3)).toBe('0:00');
    expect(formatElapsed(Number.NaN)).toBe('0:00');
  });
});

describe('sets without a weight (bodyweight)', () => {
  it('shows them as Eigengewicht in the summary instead of dropping them', () => {
    expect(
      formatSetSummary([
        { weightKg: null, reps: 12 },
        { weightKg: null, reps: 10 },
        { weightKg: 10, reps: 6 },
      ]),
    ).toBe('Eigengewicht × 12, 10 · 10 kg × 6');
  });

  it('gives them a reference line', () => {
    expect(formatReference(null, 12)).toBe('Eigengewicht × 12');
    expect(formatReference(80, null)).toBeNull();
  });
});


describe('bodyweight load', () => {
  it('reads a typed 0 kg like no weight', () => {
    expect(formatReference(0, 12)).toBe('Eigengewicht × 12');
    expect(formatSetSummary([{ weightKg: 0, reps: 12 }])).toBe('Eigengewicht × 12');
  });
});

describe('strict number input', () => {
  it('rejects typos instead of reading a prefix', () => {
    for (const bad of ['1,5,5', '82kg', '1e3', 'abc', '-5', '', ' ', '1.2.3']) {
      expect(parseWeight(bad)).toBeNull();
    }
    for (const bad of ['1e2', '8x', '-2', '3,5', '']) expect(parseReps(bad)).toBeNull();
  });

  it('still accepts the plain forms, comma or point, with stray spaces', () => {
    expect(parseWeight('82,5')).toBe(82.5);
    expect(parseWeight(' 82.5 ')).toBe(82.5);
    expect(parseWeight('0')).toBe(0);
    expect(parseWeight(',5')).toBe(0.5);
    expect(parseWeight('82,')).toBe(82);
    expect(parseReps('08')).toBe(8);
  });

  it('caps absurd values', () => {
    expect(parseWeight('1000')).toBe(1000);
    expect(parseWeight('1000,5')).toBeNull();
    expect(parseWeight('99999999')).toBeNull();
    expect(parseReps('999')).toBe(999);
    expect(parseReps('1000')).toBeNull();
  });
});

describe('joinMeta', () => {
  it('binds separators and units so a wrap cannot strand a dot', () => {
    const s = joinMeta('Gym Nord', '1 Übung', '1 Satz', '840 kg');
    expect(s).toBe('Gym Nord · 1 Übung · 1 Satz · 840 kg');
    expect(s).not.toMatch(/· /); // no breakable space after a dot
  });
});

describe('strict duration input', () => {
  it('rejects typos that parseFloat used to read as a prefix', () => {
    for (const bad of ['1,5,5', '1:2:3', '1:7x', 'x', '-3', '1:75']) expect(parseDuration(bad)).toBeNull();
  });

  it('still reads minutes and mm:ss', () => {
    expect(parseDuration('32')).toBe(1920);
    expect(parseDuration('32,5')).toBe(1950);
    expect(parseDuration('32:30')).toBe(1950);
  });
});
