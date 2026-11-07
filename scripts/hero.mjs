// README hero shots: one realistic demo account (5-exercise Push plan, three weeks of history, a ~50 min
// session with records). Everything is seeded through the UI in a fresh browser profile, so it is demo data.
//   E2E_URL=http://localhost:<port> E2E_DPR=2 HERO_OUT=<dir> node scripts/hero.mjs
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { BASE, createKit, daysBefore, de, TODAY } from './lib/e2e-kit.mjs';

const OUT = process.env.HERO_OUT;
if (!OUT) throw new Error('set HERO_OUT');
mkdirSync(OUT, { recursive: true });

const GYM = 'Fitnessstudio Nord';
const PLAN = 'Push';
const EXERCISES = ['Brustpresse', 'Obere Brustpresse', 'Schulterdrücken', 'Seitheben', 'Trizepsdrücken'];

const kit = await createKit({ viewport: { width: 390, height: 844 }, clockStart: daysBefore(21), shots: OUT });
const { page, step, expectVisible, vis, button, text, field, click, row, goTab, typeInto, settle } = kit;
const snap = async (name) => {
  await settle(900);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
};
const firstGroup = (i) => vis(page.getByLabel(i, { exact: true }));

/** Log `sets` ([kg, reps]) on an exercise of the running session. */
async function logSets(exercise, sets, { keepOpen = false } = {}) {
  await click(button(new RegExp(`^${exercise}, Sätze aufklappen`)));
  await expectVisible(firstGroup('KG'), 'sets loaded');
  await settle(400);
  for (const [i, [kg, reps]] of sets.entries()) {
    // A repeat session starts with last time's rows; only add what is missing.
    if ((await firstGroup('KG').count()) <= i) await click(text('Satz', { exact: true }));
    await typeInto(firstGroup('KG').nth(i), de(kg));
    await typeInto(firstGroup('WDH').nth(i), String(reps));
    await click(vis(page.getByRole('checkbox', { name: `Satz ${i + 1} erledigt` })).first());
  }
  // Rows below an open exercise are virtualized away; fold it so the next one is reachable.
  if (!keepOpen) await click(button(new RegExp(`^${exercise}, Sätze zuklappen`)));
}

try {
  await step('setup: gym, exercise, plan, week goal', async () => {
    await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
    await goTab('Heute');
    await click(button('Gym wählen'));
    await field('Neues Gym').fill(GYM);
    await click(button('Gym anlegen'));
    await expectVisible(button(`Gym: ${GYM}`), 'gym selected');
    await goTab('Übungen');
    await click(button('Übung hinzufügen'));
    await field('Name').fill('Trizepsdrücken');
    await click(button('Trizeps', { exact: true }));
    await click(button('Speichern'));
    await goTab('Pläne');
    await click(button('Plan hinzufügen'));
    await field('Name').fill(PLAN);
    for (const e of EXERCISES) await click(vis(page.getByText(e, { exact: true })).last());
    await click(button('Speichern'));
    await expectVisible(text(PLAN, { exact: true }), 'plan in list');
    await goTab('Einstellungen');
    await typeInto(field('Wochenziel (kg)'), '9000');
    await field('Wochenziel (kg)').blur();
    await typeInto(field('Dein Name'), 'Nico');
    await field('Dein Name').blur();
  });

  await step('history: eight weeks of Push (rising, then a flat stretch)', async () => {
    // Brustpresse top weights climb for four weeks and then sit at 87,5 kg: the forecast flattens.
    const weeks = [
      [50, [[77.5, 10], [80, 8], [80, 8]], 47],
      [43, [[80, 10], [82.5, 8], [82.5, 8]], 52],
      [36, [[82.5, 10], [85, 8], [85, 8]], 49],
      [29, [[82.5, 10], [85, 8], [85, 8]], 55],
      [22, [[85, 10], [87.5, 8], [87.5, 8]], 51],
      [15, [[85, 10], [87.5, 8], [87.5, 8]], 48],
      [8, [[85, 10], [87.5, 8], [87.5, 8]], 54],
      [1, [[85, 10], [87.5, 8], [87.5, 8]], 50],
    ];
    for (const [d, chest, minutes] of weeks) {
      const start = daysBefore(d);
      await page.clock.setSystemTime(start);
      await goTab('Heute');
      await click(row(PLAN));
      await click(button("Los geht's"));
      await expectVisible(text('Einheit beenden'), 'session open');
      await settle(1200); // the workout row is stored before the clock jumps
      await logSets('Brustpresse', chest);
      await logSets('Obere Brustpresse', [[60, 10], [60, 10], [60, 9]]);
      await logSets('Schulterdrücken', [[60, 10], [60, 9], [60, 8]]);
      await logSets('Seitheben', [[12, 12], [12, 12], [12, 10]]);
      await logSets('Trizepsdrücken', [[30, 12], [30, 12]]);
      await page.clock.setSystemTime(new Date(start.getTime() + minutes * 60_000));
      kit.dialogMode = 'accept';
      await click(button('Einheit beenden'));
      await expectVisible(text('Einheit beendet'), 'summary');
      await click(button('Fertig'));
      await expectVisible(vis(page.getByRole('button', { name: /^Gym: / })), 'back on Heute');
    }
    await page.clock.setSystemTime(TODAY);
  });

  await step('hero: Heute with a week behind it', async () => {
    await goTab('Verlauf');
    await goTab('Heute');
    await click(row(PLAN)); // the plan is picked, so "Los geht's" is enabled in the shot
    await snap('1-heute');
  });

  await step('hero: today\'s session, ~50 minutes, records', async () => {
    await click(button("Los geht's"));
    await expectVisible(text('Einheit beenden'), 'session open');
    await settle(1500); // the workout row is inserted before the clock jumps
    const at = async (min) => {
      await page.clock.setSystemTime(new Date(TODAY.getTime() + min * 60_000));
      await page.clock.fastForward(1500);
    };
    await at(9);
    await logSets('Obere Brustpresse', [[60, 10], [60, 10], [62.5, 8]]);
    await at(22);
    await logSets('Schulterdrücken', [[60, 10], [60, 9], [60, 8]]);
    await at(33);
    await logSets('Seitheben', [[12, 12], [12, 12], [12, 10]]);
    await at(42);
    await logSets('Trizepsdrücken', [[30, 12], [30, 12], [30, 10]]);
    await at(48);
    await logSets('Brustpresse', [[87.5, 10], [90, 8], [90, 8]], { keepOpen: true });
    await at(49);
    await settle(3500); // let the record and goal pills finish
    await snap('2-session');
    await at(52);
    kit.dialogMode = 'accept';
    await click(button('Einheit beenden'));
    await expectVisible(text('Einheit beendet'), 'summary');
    await snap('3-summary');
    await click(button('Fertig'));
  });

  await step('hero: strength curve', async () => {
    await goTab('Übungen');
    await click(vis(page.getByText('Brustpresse', { exact: true })).first());
    await click(button('Fortschritt ansehen'));
    await click(button('1RM', { exact: true }));
    await expectVisible(text('geschätztes 1RM (e1RM)', { exact: false }), 'progress loaded');
    await snap('4-progress');
  });
} catch (e) {
  console.error(e.message);
}
const ok = await kit.finish();
process.exit(ok ? 0 : 1);
