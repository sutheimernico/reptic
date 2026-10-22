// Renders every app-icon asset from one SVG source: `node scripts/render-icons.mjs`.
// The mark is an "R" whose bowl is a weight plate seen end-on (ring, hub, sleeve), white on the
// indigo→violet accent gradient. Changing an asset changes the runtime fingerprint, so the phone
// needs a new APK afterwards; an OTA update will not carry it.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const OUT = new URL('../assets/images/', import.meta.url).pathname;

// Drawn on the 108×108 adaptive-icon grid: Android masks to the inner 72, launchers may crop to
// the inner 66 (21..87), so the glyph stays inside that.
const GLYPH = `
  <g transform="translate(54 54) scale(0.9) translate(-55 -54.5)">
    <rect x="33" y="31" width="11" height="47" rx="5.5"/>
    <rect x="38" y="31" width="18" height="26"/>
    <circle cx="56" cy="44" r="13"/>
    <path d="M52 52 h10 l14 22 a3 3 0 0 1 -2.5 4.5 h-7 a3 3 0 0 1 -2.6 -1.5 z"/>
  </g>`;
// The plate's hole is cut out, not painted, so the gradient shows through on every layer.
const HOLE = `
  <g transform="translate(54 54) scale(0.9) translate(-55 -54.5)">
    <circle cx="56" cy="44" r="5.2" fill="#000"/>
    <circle cx="56" cy="44" r="2" fill="#fff"/>
  </g>`;

const defs = `
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#6D5BFF"/><stop offset="1" stop-color="#A855F7"/>
  </linearGradient>
  <mask id="cut"><rect width="108" height="108" fill="#fff"/>${HOLE}</mask>`;

const mark = (fill) => `<g fill="${fill}" mask="url(#cut)">${GLYPH}</g>`;
const svg = (body, viewBox = '0 0 108 108') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><defs>${defs}</defs>${body}</svg>`;

const background = '<rect width="108" height="108" fill="url(#bg)"/>';
// Square tile for the splash and favicon: the inner 72 of the grid with rounded corners.
const tile = `<rect x="18" y="18" width="72" height="72" rx="18" fill="url(#bg)"/>${mark('#fff')}`;

const assets = [
  // Legacy/iOS icon: the full square, the system rounds it.
  ['icon.png', 1024, svg(background + mark('#fff'))],
  ['android-icon-background.png', 1024, svg(background)],
  ['android-icon-foreground.png', 1024, svg(mark('#fff'))],
  // Themed icons (Android 13+) read only the alpha channel.
  ['android-icon-monochrome.png', 1024, svg(mark('#000'))],
  ['splash-icon.png', 512, svg(tile, '18 18 72 72')],
  ['favicon.png', 64, svg(tile, '18 18 72 72')],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, markup] of assets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${markup.replace('<svg', `<svg width="${size}" height="${size}" style="display:block"`)}</body></html>`,
  );
  writeFileSync(OUT + file, await page.screenshot({ omitBackground: true }));
  console.log(`${file} ${size}×${size}`);
}
await browser.close();
