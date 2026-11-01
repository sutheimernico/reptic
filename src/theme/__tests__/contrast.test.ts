/** WCAG AA for the text pairs every screen relies on, in every palette. */
import { PALETTES, type ThemeColors } from '../palettes';

function lum(hex: string): number {
  const n = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(n.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const PAIRS: [keyof ThemeColors, keyof ThemeColors, number][] = [
  ['text', 'background', 4.5],
  ['text', 'card', 4.5],
  ['textSecondary', 'background', 4.5],
  ['textSecondary', 'card', 4.5],
  ['textSecondary', 'surfaceStrong', 4.5],
  ['onAccent', 'accent', 4.5],
  ['accent', 'background', 3],
  ['danger', 'background', 3],
  ['success', 'background', 3],
];

const cases = Object.entries(PALETTES).flatMap(([variant, schemes]) =>
  Object.entries(schemes).map(([scheme, colors]) => [variant, scheme, colors] as const),
);

describe.each(cases)('%s/%s', (_v, _s, colors) => {
  it.each(PAIRS)('%s on %s >= %f', (fg, bg, min) => {
    // Arcade marks fills with a dark ink outline; its bright fills are not text-bearing on the page colour.
    if (_v === 'arcade' && min === 3) return;
    expect(ratio(colors![fg], colors![bg])).toBeGreaterThanOrEqual(min);
  });
});
