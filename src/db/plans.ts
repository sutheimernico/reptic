/**
 * Trainingspläne: named, colored groups of exercises that seed a session.
 *
 * Part of the `@/db` data layer: screens import from `@/db`, never from here
 * directly. Rows come back snake_case and are mapped to camelCase domain types
 * in `./rows`; pure transformations live in `@/domain`.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { mapPlan, mapWorkout, type PlanRow, type WorkoutRow } from '@/db/rows';
import type { Plan, PlanWithExercises } from '@/domain/types';

export async function getPlans(db: SQLiteDatabase): Promise<Plan[]> {
  const rows = await db.getAllAsync<PlanRow>('SELECT * FROM plans ORDER BY sort_order, name');
  return rows.map(mapPlan);
}

export async function getPlan(db: SQLiteDatabase, id: number): Promise<Plan | null> {
  const row = await db.getFirstAsync<PlanRow>('SELECT * FROM plans WHERE id = ?', id);
  return row ? mapPlan(row) : null;
}

/**
 * A plan's active exercises in order. Archived ones are left out everywhere —
 * the archive dialog promises they leave the selection, so they must not seed
 * a session or count towards "3 Übungen" either.
 */
export async function getPlanExerciseIds(db: SQLiteDatabase, planId: number): Promise<number[]> {
  const rows = await db.getAllAsync<{ exercise_id: number }>(
    `SELECT pe.exercise_id FROM plan_exercises pe
     JOIN exercises e ON e.id = pe.exercise_id AND e.archived = 0
     WHERE pe.plan_id = ? ORDER BY pe.sort_order`,
    planId,
  );
  return rows.map((r) => r.exercise_id);
}

export async function getPlansWithExercises(db: SQLiteDatabase): Promise<PlanWithExercises[]> {
  const plans = await getPlans(db);
  const result: PlanWithExercises[] = [];
  for (const plan of plans) {
    result.push({ ...plan, exerciseIds: await getPlanExerciseIds(db, plan.id) });
  }
  return result;
}

/** Per plan id, the start time of the latest finished session that included it. */
export async function getPlanLastTrained(db: SQLiteDatabase): Promise<Record<number, string>> {
  const rows = await db.getAllAsync<WorkoutRow>(
    'SELECT * FROM workouts WHERE finished_at IS NOT NULL ORDER BY started_at',
  );
  const last: Record<number, string> = {};
  for (const w of rows.map(mapWorkout)) {
    for (const planId of w.planIds) last[planId] = w.startedAt;
  }
  return last;
}

export async function createPlan(db: SQLiteDatabase, name: string, color: string): Promise<number> {
  // Single statement so the MAX read and the insert can't interleave.
  const res = await db.runAsync(
    `INSERT INTO plans (name, color, sort_order)
     VALUES (?, ?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM plans))`,
    name,
    color,
  );
  return res.lastInsertRowId;
}

export async function updatePlan(
  db: SQLiteDatabase,
  id: number,
  name: string,
  color: string,
): Promise<void> {
  await db.runAsync('UPDATE plans SET name = ?, color = ? WHERE id = ?', name, color, id);
}

export async function deletePlan(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM plans WHERE id = ?', id);
}

/**
 * Replace a plan's exercise list, preserving the given order. The editor only
 * knows the non-archived exercises (`getPlanExerciseIds` hides archived ones),
 * so archived rows are carried over after the given ones instead of being lost
 * when the plan is saved; they come back when the exercise is restored.
 */
export async function setPlanExercises(
  db: SQLiteDatabase,
  planId: number,
  exerciseIds: number[],
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const archived = (
      await db.getAllAsync<{ exercise_id: number }>(
        `SELECT pe.exercise_id FROM plan_exercises pe
         JOIN exercises e ON e.id = pe.exercise_id AND e.archived = 1
         WHERE pe.plan_id = ? ORDER BY pe.sort_order`,
        planId,
      )
    )
      .map((r) => r.exercise_id)
      .filter((id) => !exerciseIds.includes(id));
    await db.runAsync('DELETE FROM plan_exercises WHERE plan_id = ?', planId);
    let sort = 0;
    for (const exerciseId of [...exerciseIds, ...archived]) {
      await db.runAsync(
        'INSERT INTO plan_exercises (plan_id, exercise_id, sort_order) VALUES (?, ?, ?)',
        planId,
        exerciseId,
        sort,
      );
      sort += 1;
    }
  });
}
