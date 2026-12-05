// State-by-state screenshots for an all-states review of the Heute / session / exercises / settings flows.
//   REVIEW_OUT=scripts/shots/review-20261205 node scripts/review-shots.mjs      (needs `npx expo start --web`)
//   REVIEW_LOOKS=evolved,evolved-dark,warm,arcade,instrument   (subset while iterating)
// One fresh browser context per look (empty storage), phone viewport 390x844, Playwright clock like the e2e.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { BASE, createKit, daysBefore, TODAY } from './lib/e2e-kit.mjs';

const OUT = process.env.REVIEW_OUT ?? 'scripts/shots/review';
const LOOKS = {
  evolved: { variant: 'evolved', mode: 'Hell' },
  'evolved-dark': { variant: 'evolved', mode: 'Dunkel' },
  warm: { variant: 'warm' },
  arcade: { variant: 'arcade' },
  instrument: { variant: 'instrument' },
};
const wanted = (process.env.REVIEW_LOOKS ?? Object.keys(LOOKS).join(',')).split(',');
const GYM = 'Fitnessstudio Nord';
let failed = false;

for (const id of wanted) {
  const look = LOOKS[id];
  const dir = join(OUT, id);
  mkdirSync(dir, { recursive: true });
  const kit = await createKit({ viewport: { width: 390, height: 844 }, clockStart: daysBefore(61), shots: dir });
  const { page, step, check, expectVisible, vis, button, text, field, click, row, goTab, typeInto, settle,
    openSettings, startPlan, openExercise, longPress, logSession } = kit;
  let n = 0;
  const snap = async (name, wait = 700) => {
    await settle(wait);
    await page.screenshot({ path: join(dir, `${String(++n).padStart(2, '0')}-${name}.png`) });
  };
  const scrollEnd = () =>
    page.evaluate(() => {
      for (const e of document.querySelectorAll('*')) {
        if (e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible') e.scrollTop = e.scrollHeight;
      }
    });
  const pickPlanExercises = async (name, exercises) => {
    await goTab('Pläne');
    await click(button('Plan hinzufügen'));
    await field('Name').fill(name);
    for (const e of exercises) await click(vis(page.getByText(e, { exact: true })).last());
    await click(button('Speichern'));
    await expectVisible(text(name, { exact: true }), `plan ${name}`);
  };

  try {
    await step(`${id}: look + empty Heute`, async () => {
      await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
      await expectVisible(vis(page.getByText('Heute', { exact: true })), 'Heute title');
      await kit.selectTheme(look.variant);
      if (look.mode) await click(button(look.mode, { exact: true }));
      await goTab('Heute');
      await snap('heute-empty-no-gym-no-plans');
    });
    await step(`${id}: gym, plans, history`, async () => {
      await click(button('Gym wählen'));
      await field('Neues Gym').fill(GYM);
      await click(button('Gym anlegen'));
      await expectVisible(button(`Gym: ${GYM}`), 'gym selected');
      await snap('heute-empty-gym-no-plans');
      await pickPlanExercises('Push', ['Brustpresse', 'Schulterdrücken']);
      await pickPlanExercises('Pull', ['Hammer-Curls', 'Seitheben']);
      await pickPlanExercises('Beine', ['Beinpresse']);
      // Pull was trained long ago (so it is today's suggestion), Push and Beine recently.
      for (const [d, plan, exercise, kg] of [[41, 'Pull', 'Hammer-Curls', 20], [5, 'Push', 'Brustpresse', 80], [2, 'Beine', 'Beinpresse', 140]]) {
        await page.clock.setSystemTime(daysBefore(d));
        await logSession({ plan, exercise, weight: kg, reps: 8 });
      }
      await page.clock.setSystemTime(TODAY);
    });
    await step(`${id}: Heute with data`, async () => {
      await goTab('Verlauf'); // the mounted Heute tab only follows the jumped clock after a refocus
      await goTab('Heute');
      await expectVisible(text('HEUTE DRAN', { exact: true }), 'Heute dran');
      await snap('heute-data-several-plans', 1500);
      await page.evaluate(() => { for (const e of document.querySelectorAll('*')) e.scrollTop = e.scrollHeight; });
      await snap('heute-data-scrolled');
      await page.evaluate(() => { for (const e of document.querySelectorAll('*')) e.scrollTop = 0; });
    });
    if (look.variant === 'evolved' || process.env.REVIEW_FULL) {
      await step(`${id}: combination selection`, async () => {
        await goTab('Heute');
        const card = vis(page.getByLabel(/^Pull, /)).first();
        await longPress(card);
        await expectVisible(button("Los geht's"), "Los geht's");
        await snap('heute-combination-one-picked');
        await longPress(row('Push'));
        await snap('heute-combination-two-picked');
      });
      await step(`${id}: session start + advance`, async () => {
        await click(button("Los geht's"));
        await expectVisible(text(`Einheit · ${GYM}`), 'session');
        await settle(1200);
        await snap('session-start-first-exercise-open');
        const label = await vis(page.getByRole('button', { name: /, Sätze zuklappen$/ })).first().getAttribute('aria-label');
        const first = label.split(',')[0];
        const boxes = await vis(page.getByRole('checkbox', { name: /^Satz \d+ erledigt$/ })).count();
        for (let i = 0; i < boxes; i++) {
          await typeInto(vis(page.getByLabel('KG', { exact: true })).nth(i), '25');
          await typeInto(vis(page.getByLabel('WDH', { exact: true })).nth(i), '10');
          await click(vis(page.getByRole('checkbox', { name: `Satz ${i + 1} erledigt` })).first());
        }
        await expectVisible(button(`${first}, Sätze aufklappen`), 'finished exercise folded');
        await snap('session-after-first-exercise-finished-next-open', 1200);
        kit.dialogMode = 'accept';
        await click(button('Einheit beenden'));
        await expectVisible(text('Einheit beendet'), 'summary');
        await snap('session-summary');
        await click(button('Fertig'));
      });
      await step(`${id}: exercises`, async () => {
        await goTab('Übungen');
        await snap('exercise-list');
        await click(vis(page.getByText('Brustpresse', { exact: true })).first());
        await expectVisible(text('Brustpresse', { exact: false }), 'progress');
        await snap('exercise-progress-with-edit-in-header', 1500);
        await click(button('Übung bearbeiten'));
        await expectVisible(field('Name'), 'editor');
        await snap('exercise-edit');
        await page.goBack();
        await settle(500);
        await page.goBack();
      });
      await step(`${id}: settings + Sicherung`, async () => {
        await openSettings();
        await snap('settings-top');
        await scrollEnd();
        await snap('settings-bottom');
        await click(text('Auto-Backup, Export und Import', { exact: true }));
        await expectVisible(text('Letztes Auto-Backup'), 'Sicherung');
        await snap('sicherung');
      });
      await step(`${id}: Heute without gym (plans exist)`, async () => {
        await goTab('Heute');
        await click(button(/^Gym: /));
        await snap('gym-select');
        await page.goBack();
        await openSettings();
        await scrollEnd();
        await click(row(GYM));
        await click(button('Archivieren'));
        await settle(500);
        await goTab('Heute');
        await expectVisible(button('Gym wählen'), 'no gym');
        await snap('heute-no-gym-with-plans');
      });
    } else {
      await step(`${id}: session start + settings`, async () => {
        await startPlan('Pull');
        await settle(1200);
        await snap('session-start-first-exercise-open');
        kit.dialogMode = (m) => m.includes('OK = „Verwerfen“');
        await click(button('Einheit beenden'));
        await expectVisible(button(`Gym: ${GYM}`), 'Heute');
        kit.dialogMode = 'accept';
        await goTab('Übungen');
        await snap('exercise-list');
        await openSettings();
        await snap('settings-top');
      });
    }
  } catch (e) {
    failed = true;
    console.log(`  x ${id}: ${e.message}`);
  } finally {
    if (!(await kit.finish())) failed = true;
  }
}
process.exit(failed ? 1 : 0);
