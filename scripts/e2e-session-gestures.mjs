// Gesture click-through of a running session: drag-to-reorder (grip, long press, quick re-drags,
// with an exercise open) and delete (swipe both ways, the visible button). A drop used to crash
// the app (TypeError in the reorder library, see patches/), which only showed as a page error.
//   npx expo start --web   then   INPUT=mouse node scripts/e2e-session-gestures.mjs
// INPUT=touch (default) sends CDP touch events; in Chromium the page scroll takes a touch drag
// on the grip, so the drag steps only pass with INPUT=mouse — taps and swipes pass with both.
import { BASE, createKit } from './lib/e2e-kit.mjs';

const kit = await createKit();
const { page, step, check, expectVisible, expectGone, button, text, field, click, row, goTab, startPlan, settle, typeInto, doneBox, problems } =
  kit;
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });

const GYM = 'Touch Gym';
const PLAN = 'Touch Plan';
// Seeded starter exercises (src/db/schema.ts), so the setup needs no exercise screen.
const NAMES = ['Brustpresse', 'Seitheben', 'Beinpresse', 'Hammer-Curls'];

const touch = (type, x, y) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: 4, radiusY: 4, force: 1, id: 1 }],
  });

/** A finger stroke from (x0,y0) to (x1,y1): optional hold, then small steps like a real finger. */
async function stroke(x0, y0, x1, y1, { holdMs = 0, steps = 16, stepMs = 16 } = {}) {
  if (process.env.INPUT === 'mouse') {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    if (holdMs) await page.waitForTimeout(holdMs);
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
      await page.waitForTimeout(stepMs);
    }
    await page.waitForTimeout(80);
    await page.mouse.up();
    return;
  }
  await touch('touchStart', x0, y0);
  if (holdMs) await page.waitForTimeout(holdMs);
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
    await page.waitForTimeout(stepMs);
  }
  await page.waitForTimeout(80);
  await touch('touchEnd', x1, y1);
}

const rowButton = (name) => row(new RegExp(`^${name}, Sätze`));
async function order() {
  const labels = await page
    .getByRole('button', { name: /, Sätze (auf|zu)klappen$/ })
    .filter({ visible: true })
    .evaluateAll((els) =>
      els
        .map((e) => ({ y: e.getBoundingClientRect().y, n: e.getAttribute('aria-label').split(',')[0] }))
        .sort((a, b) => a.y - b.y)
        .map((e) => e.n),
    );
  return labels;
}

try {
  await step('setup: gym, plan with 4 exercises, session started', async () => {
    await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
    await click(button('Gym wählen'));
    await field('Neues Gym').fill(GYM);
    await click(button('Gym anlegen'));
    await goTab('Pläne');
    await click(button('Plan hinzufügen'));
    await field('Name').fill(PLAN);
    for (const n of NAMES) await click(page.getByText(n, { exact: true }).filter({ visible: true }).last());
    await expectVisible(text(`Übungen (${NAMES.length})`), 'all exercises selected');
    await click(button('Speichern'));
    await goTab('Heute');
    await startPlan(PLAN);
    await expectVisible(text(`Einheit · ${GYM}`), 'session open');
    await settle(1200);
    check(JSON.stringify(await order()) === JSON.stringify(NAMES), `initial order ${await order()}`);
    // The first exercise opens on arrival; fold it so every row has the same height for the drags.
    await expectVisible(button(`${NAMES[0]}, Sätze zuklappen`), 'first exercise auto-opened');
    await click(button(`${NAMES[0]}, Sätze zuklappen`));
    await expectVisible(button(`${NAMES[0]}, Sätze aufklappen`), 'first exercise folded');
    await settle(600);
  });

  await step('drag first row by its grip below the third', async () => {
    const grip = page.getByRole('button', { name: `„${NAMES[0]}" verschieben` }).filter({ visible: true }).last();
    const g = await grip.boundingBox();
    const third = await rowButton(NAMES[2]).boundingBox();
    await stroke(g.x + g.width / 2, g.y + g.height / 2, g.x + g.width / 2, third.y + third.height * 0.9, { holdMs: 60, steps: 24 });
    await settle(900);
    const now = await order();
    check(now[0] !== NAMES[0], `order changed after touch drag (got ${now})`);
  });

  await step('long-press drag on the row itself', async () => {
    const before = await order();
    const r = await rowButton(before[0]).boundingBox();
    const last = await rowButton(before[before.length - 1]).boundingBox();
    await stroke(r.x + 60, r.y + r.height / 2, r.x + 60, last.y + last.height * 0.9, { holdMs: 550, steps: 24 });
    await settle(900);
    const now = await order();
    check(JSON.stringify(now) !== JSON.stringify(before), `order changed after long-press drag (before ${before}, now ${now})`);
  });

  await step('drag again right after a drop (two writes in flight)', async () => {
    const before = await order();
    for (let k = 0; k < 2; k++) {
      const grip = page.getByRole('button', { name: `„${before[k]}" verschieben` }).filter({ visible: true }).last();
      const g = await grip.boundingBox();
      await stroke(g.x + g.width / 2, g.y + g.height / 2, g.x + g.width / 2, g.y + g.height / 2 + 140, { holdMs: 40, steps: 12, stepMs: 10 });
      await settle(450);
    }
    await settle(800);
    check(problems.length === 0, `no errors after quick re-drags: ${problems.join(' | ')}`);
  });

  await step('expanded exercise with a ticked set survives a drag of another row', async () => {
    const cur = await order();
    await click(rowButton(cur[1]));
    await typeInto(field('KG'), '50');
    await typeInto(field('WDH'), '10');
    await click(doneBox(1));
    const grip = page.getByRole('button', { name: `„${cur[0]}" verschieben` }).filter({ visible: true }).last();
    const g = await grip.boundingBox();
    await stroke(g.x + g.width / 2, g.y + g.height / 2, g.x + g.width / 2, g.y + 400, { holdMs: 60, steps: 24 });
    await settle(900);
    check(problems.length === 0, `no errors: ${problems.join(' | ')}`);
    await expectVisible(text('1/1 Sätze'), 'ticked set still counted');
  });

  await step('swipe a row right deletes it', async () => {
    const cur = await order();
    const victim = cur.find((n) => n !== cur[1]) ?? cur[0];
    const r = await rowButton(victim).boundingBox();
    const y = r.y + r.height / 2;
    await stroke(r.x + 30, y, r.x + 300, y + 4, { steps: 14 });
    await settle(900);
    await expectGone(page.getByRole('button', { name: `${victim}, Sätze aufklappen` }), `"${victim}" removed by touch swipe`);
  });

  await step('swipe a row left deletes it too', async () => {
    const cur = await order();
    const victim = cur.find((n) => n !== cur[1]) ?? cur[0];
    const r = await rowButton(victim).boundingBox();
    const y = r.y + r.height / 2;
    await stroke(r.x + r.width - 60, y, r.x + r.width - 330, y + 4, { steps: 14 });
    await settle(900);
    await expectGone(page.getByRole('button', { name: `${victim}, Sätze aufklappen` }), `"${victim}" removed by left swipe`);
  });

  await step('a visible delete action exists without any swipe', async () => {
    const cur = await order();
    await click(rowButton(cur[0]));
    await click(button(`„${cur[0]}" entfernen`));
    await settle(800);
    check(!(await order()).includes(cur[0]), `"${cur[0]}" removed via the button`);
  });

  await step('plan editor: long-press drag reorders without errors', async () => {
    await click(button('Einheit beenden'));
    await settle(800);
    await click(button('Fertig'));
    await goTab('Pläne');
    await click(row(PLAN));
    const handle = (n) =>
      page.getByLabel(`„${n}" zum Umsortieren gedrückt halten und ziehen`, { exact: true }).filter({ visible: true }).last();
    const names = async () => {
      const out = [];
      for (const n of NAMES) {
        const box = await handle(n).boundingBox();
        if (box) out.push({ n, y: box.y });
      }
      return out.sort((a, b) => a.y - b.y).map((e) => e.n);
    };
    const before = await names();
    const h = await handle(before[0]).boundingBox();
    const last = await handle(before[before.length - 1]).boundingBox();
    await stroke(h.x + 40, h.y + h.height / 2, h.x + 40, last.y + last.height * 0.9, { holdMs: 300, steps: 24 });
    await settle(900);
    const after = await names();
    check(JSON.stringify(after) !== JSON.stringify(before), `plan order changed (before ${before}, after ${after})`);
    check(problems.length === 0, `no errors: ${problems.join(' | ')}`);
  });

  await step('no console/page errors', async () => {
    check(problems.length === 0, problems.join(' | '));
  });
} finally {
  await kit.finish();
}
