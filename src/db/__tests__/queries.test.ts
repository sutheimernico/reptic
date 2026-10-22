/**
 * Integration tests for the load-bearing SQL in `@/db`, run against real
 * SQLite (node:sqlite via the shared adapter). The migration suite covers the
 * schema; this one covers the queries the screens depend on — counts that must
 * not double-count, the gym-aware "last time" lookup, the archive-vs-delete
 * decision, and the backup round-trip.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  addWorkoutExercise,
  createExercise,
  createGym,
  createPlan,
  deleteWorkout,
  exerciseHasHistory,
  exportAllData,
  finishWorkout,
  getExerciseHistoryAll,
  getRecentTopWeights,
  getExerciseSessionHistory,
  getExerciseBests,
  getFinishedWorkoutSummaries,
  getLastSetsForExercise,
  getPlanExerciseIds,
  getPreviousSamePlanWorkout,
  getSessionMuscleTotals,
  getSessionRecordInputs,
  getSessionTotals,
  getSetProgressForWorkout,
  getWorkoutExercises,
  getWeekOverview,
  getWeekProgress,
  getWorkout,
  getSetting,
  gymHasWorkouts,
  importAllData,
  insertSet,
  reorderWorkoutExercises,
  setExerciseArchived,
  setPlanExercises,
  setSetting,
  startWorkout,
} from '@/db';
import { migrateDbIfNeeded } from '@/db/schema';
import { openDb, type QueryCounter } from '@/db/test-support/sqlite-adapter';
import { parseBackup, serializeBackup } from '@/domain/backup';
import { breakAppliedKey, breakDismissedKey } from '@/domain/break';

async function freshDb(): Promise<SQLiteDatabase> {
  const { db } = openDb();
  await migrateDbIfNeeded(db);
  return db;
}

/** Like `freshDb`, but hands back the statement counter too. */
async function countedDb(): Promise<{ db: SQLiteDatabase; queries: QueryCounter }> {
  const { db, queries } = openDb();
  await migrateDbIfNeeded(db);
  return { db, queries };
}

/** A finished session in `gymId` containing `exerciseId`, with the given sets. */
async function loggedSession(
  db: SQLiteDatabase,
  {
    gymId,
    exerciseId,
    startedAt,
    finishedAt,
    sets,
  }: {
    gymId: number;
    exerciseId: number;
    startedAt: string;
    finishedAt: string | null;
    sets: Partial<{
      weightKg: number | null;
      reps: number | null;
      distanceKm: number | null;
      durationSec: number | null;
      level: number | null;
      done: boolean;
    }>[];
  },
): Promise<number> {
  const workoutId = await startWorkout(db, [], gymId, startedAt);
  const workoutExerciseId = await addWorkoutExercise(db, workoutId, exerciseId);
  let setNumber = 1;
  for (const s of sets) {
    await insertSet(db, {
      workoutId,
      workoutExerciseId,
      exerciseId,
      setNumber: setNumber++,
      weightKg: s.weightKg ?? null,
      reps: s.reps ?? null,
      distanceKm: s.distanceKm ?? null,
      durationSec: s.durationSec ?? null,
      level: s.level ?? null,
      done: s.done ?? true,
    });
  }
  if (finishedAt) await finishWorkout(db, workoutId, finishedAt);
  return workoutId;
}

describe('getFinishedWorkoutSummaries', () => {
  it('counts only performed sets and never double-counts across joins', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Quakenbrück');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    const rows = await createExercise(db, 'Rudern', 'Rücken');

    const workoutId = await startWorkout(db, [], gym, '2026-08-01T10:00:00.000Z');
    const benchWe = await addWorkoutExercise(db, workoutId, bench);
    const rowsWe = await addWorkoutExercise(db, workoutId, rows);
    for (const [n, weight, reps] of [
      [1, 80, 8],
      [2, 80, 8],
      [3, 82.5, 6],
    ] as const) {
      await insertSet(db, {
        workoutId,
        workoutExerciseId: benchWe,
        exerciseId: bench,
        setNumber: n,
        weightKg: weight,
        reps,
        done: true,
      });
    }
    // Carried over but never touched (no reps) — must not count as work done.
    await insertSet(db, {
      workoutId,
      workoutExerciseId: rowsWe,
      exerciseId: rows,
      setNumber: 1,
      weightKg: 60,
      reps: null,
      done: false,
    });
    await finishWorkout(db, workoutId, '2026-08-01T11:00:00.000Z');

    const [summary] = await getFinishedWorkoutSummaries(db);
    expect(summary.setCount).toBe(3);
    expect(summary.exerciseCount).toBe(1); // only Bankdrücken was actually performed
    expect(summary.volume).toBe(80 * 8 + 80 * 8 + 82.5 * 6);
    expect(summary.gymName).toBe('Quakenbrück');
  });

  it('counts a cardio-only session and reports zero volume', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Zuhause');
    const bike = await createExercise(db, 'Ergometer', 'Cardio');
    await loggedSession(db, {
      gymId: gym,
      exerciseId: bike,
      startedAt: '2026-08-02T10:00:00.000Z',
      finishedAt: '2026-08-02T10:40:00.000Z',
      sets: [{ distanceKm: 12.5, durationSec: 2400, level: 8 }],
    });

    const [summary] = await getFinishedWorkoutSummaries(db);
    expect(summary.setCount).toBe(1);
    expect(summary.exerciseCount).toBe(1);
    expect(summary.volume).toBe(0);
  });

  it('excludes the running session and orders newest first', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Kniebeuge', 'Beine');
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 100, reps: 5 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-05T10:00:00.000Z', finishedAt: '2026-08-05T11:00:00.000Z',
      sets: [{ weightKg: 105, reps: 5 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-06T10:00:00.000Z', finishedAt: null, // still running
      sets: [{ weightKg: 110, reps: 3 }],
    });

    const summaries = await getFinishedWorkoutSummaries(db);
    expect(summaries.map((s) => s.finishedAt)).toEqual([
      '2026-08-05T11:00:00.000Z',
      '2026-08-01T11:00:00.000Z',
    ]);
  });

  it('restricts to the requested range (calendar)', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Kniebeuge', 'Beine');
    for (const day of ['2026-07-31', '2026-08-01', '2026-08-31', '2026-09-01']) {
      await loggedSession(db, {
        gymId: gym, exerciseId: ex,
        startedAt: `${day}T10:00:00.000Z`, finishedAt: `${day}T11:00:00.000Z`,
        sets: [{ weightKg: 100, reps: 5 }],
      });
    }

    const august = await getFinishedWorkoutSummaries(db, {
      from: '2026-08-01T00:00:00.000Z',
      to: '2026-09-01T00:00:00.000Z',
    });
    expect(august.map((s) => s.finishedAt?.slice(0, 10))).toEqual(['2026-08-31', '2026-08-01']);
  });
});

describe('getFinishedWorkoutSummaries at scale', () => {
  it('reports zero totals for a finished session without any sets', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const workoutId = await startWorkout(db, [], gym, '2026-08-01T10:00:00.000Z');
    await finishWorkout(db, workoutId, '2026-08-01T10:05:00.000Z');

    const [summary] = await getFinishedWorkoutSummaries(db);
    expect(summary).toMatchObject({ exerciseCount: 0, setCount: 0, volume: 0, distanceKm: 0 });
  });

  it('sums the cardio distance per session', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bike = await createExercise(db, 'Ergometer', 'Cardio');
    await loggedSession(db, {
      gymId: gym, exerciseId: bike,
      startedAt: '2026-08-02T10:00:00.000Z', finishedAt: '2026-08-02T10:40:00.000Z',
      sets: [{ distanceKm: 5 }, { distanceKm: 2.5, durationSec: 600 }],
    });

    const [summary] = await getFinishedWorkoutSummaries(db);
    expect(summary.distanceKm).toBe(7.5);
  });

  it('aggregates the sets in one pass instead of re-scanning them per session', async () => {
    // Regression guard for the 2.3 s Verlauf query: SQLite reports a scalar
    // sub-select that re-runs per history row as CORRELATED. Without an index
    // on workout_id each of those runs scanned the whole set table.
    const { raw, db, queries } = openDb();
    await migrateDbIfNeeded(db);
    const before = queries.count;
    await getFinishedWorkoutSummaries(db);
    expect(queries.count - before).toBe(1);

    const sql = queries.statements.at(-1) as string;
    const plan = raw.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[];
    expect(plan.map((row) => row.detail).join('\n')).not.toMatch(/CORRELATED/);
  });
});

describe('getLastSetsForExercise', () => {
  it('prefers the same gym over a more recent session elsewhere', async () => {
    const db = await freshDb();
    const home = await createGym(db, 'Quakenbrück');
    const away = await createGym(db, 'Bramsche');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');

    await loggedSession(db, {
      gymId: home, exerciseId: bench,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 7 }],
    });
    await loggedSession(db, {
      gymId: away, exerciseId: bench,
      startedAt: '2026-08-05T10:00:00.000Z', finishedAt: '2026-08-05T11:00:00.000Z',
      sets: [{ weightKg: 60, reps: 10 }],
    });

    const result = await getLastSetsForExercise(db, bench, home);
    expect(result.sourceGymName).toBeNull(); // same gym → no source label
    expect(result.sets.map((s) => s.weightKg)).toEqual([80, 80]);
  });

  it('falls back to any gym and names the source', async () => {
    const db = await freshDb();
    const away = await createGym(db, 'Bramsche');
    const newGym = await createGym(db, 'Neues Studio');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');

    await loggedSession(db, {
      gymId: away, exerciseId: bench,
      startedAt: '2026-08-05T10:00:00.000Z', finishedAt: '2026-08-05T11:00:00.000Z',
      sets: [{ weightKg: 60, reps: 10 }],
    });

    const result = await getLastSetsForExercise(db, bench, newGym);
    expect(result.sourceGymName).toBe('Bramsche');
    expect(result.sets.map((s) => s.weightKg)).toEqual([60]);
  });

  it('ignores unfinished sessions and the session being logged right now', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');

    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: 8 }],
    });
    const running = await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-05T10:00:00.000Z', finishedAt: null,
      sets: [{ weightKg: 999, reps: 1 }],
    });

    expect((await getLastSetsForExercise(db, bench, gym)).sets.map((s) => s.weightKg)).toEqual([80]);
    // Even once it is finished, excluding it must fall back to the older one.
    await finishWorkout(db, running, '2026-08-05T11:00:00.000Z');
    const excluded = await getLastSetsForExercise(db, bench, gym, running);
    expect(excluded.sets.map((s) => s.weightKg)).toEqual([80]);
  });

  it('carries the cardio columns through', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bike = await createExercise(db, 'Ergometer', 'Cardio');
    await loggedSession(db, {
      gymId: gym, exerciseId: bike,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ distanceKm: 12.5, durationSec: 2400, level: 8 }],
    });

    const [set] = (await getLastSetsForExercise(db, bike, gym)).sets;
    expect(set).toMatchObject({ distanceKm: 12.5, durationSec: 2400, level: 8 });
  });

  it('returns nothing when the exercise was never logged', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const fresh = await createExercise(db, 'Neu', 'Bauch');
    expect(await getLastSetsForExercise(db, fresh, gym)).toEqual({ sets: [], sourceGymName: null });
  });
});

describe('archive-vs-delete membership', () => {
  it('reports an exercise as used once it is in a session, before any set exists', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Kniebeuge', 'Beine');
    expect(await exerciseHasHistory(db, ex)).toBe(false);

    const workoutId = await startWorkout(db, [], gym, '2026-08-01T10:00:00.000Z');
    await addWorkoutExercise(db, workoutId, ex);
    // Sets are created lazily on first open — the exercise is still "in use".
    expect(await exerciseHasHistory(db, ex)).toBe(true);
  });

  it('reports a gym as used exactly while a session references it', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Kniebeuge', 'Beine');
    expect(await gymHasWorkouts(db, gym)).toBe(false);

    const workoutId = await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 100, reps: 5 }],
    });
    expect(await gymHasWorkouts(db, gym)).toBe(true);

    await deleteWorkout(db, workoutId);
    expect(await gymHasWorkouts(db, gym)).toBe(false);
  });
});

describe('backup round-trip', () => {
  it('restores every entity type byte-for-byte, cardio fields included', async () => {
    const source = await freshDb();
    const home = await createGym(source, 'Quakenbrück');
    const away = await createGym(source, 'Bramsche');
    const bench = await createExercise(source, 'Bankdrücken', 'Brust');
    const bike = await createExercise(source, 'Ergometer', 'Cardio');
    const push = await createPlan(source, 'Push', '#FF0000');
    await setPlanExercises(source, push, [bench, bike]);

    await loggedSession(source, {
      gymId: home, exerciseId: bench,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: 8, done: true }, { weightKg: 82.5, reps: null, done: false }],
    });
    await loggedSession(source, {
      gymId: away, exerciseId: bike,
      startedAt: '2026-08-03T10:00:00.000Z', finishedAt: '2026-08-03T10:45:00.000Z',
      sets: [{ distanceKm: 12.5, durationSec: 2700, level: 8, done: true }],
    });

    const exported = await exportAllData(source, '2026-08-30T12:00:00.000Z');
    // Through the real serialize/parse path, not the in-memory object.
    const parsed = parseBackup(serializeBackup(exported));

    const target = await freshDb();
    await importAllData(target, parsed);
    const reExported = await exportAllData(target, '2026-08-30T12:00:00.000Z');

    expect(reExported).toEqual(exported);
    // Guard against a vacuously passing round trip.
    expect(exported.workoutSets).toHaveLength(3);
    expect(exported.workoutSets.find((s) => s.distanceKm === 12.5)).toMatchObject({
      durationSec: 2700,
      level: 8,
    });
    expect(exported.planExercises).toHaveLength(2);
  });

  it('replaces existing data instead of merging into it', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Alt');
    const ex = await createExercise(db, 'Alt-Übung', 'Bauch');
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 10, reps: 10 }],
    });

    const other = await freshDb();
    const otherGym = await createGym(other, 'Neu');
    const otherEx = await createExercise(other, 'Neu-Übung', 'Brust');
    await loggedSession(other, {
      gymId: otherGym, exerciseId: otherEx,
      startedAt: '2026-08-02T10:00:00.000Z', finishedAt: '2026-08-02T11:00:00.000Z',
      sets: [{ weightKg: 20, reps: 5 }],
    });

    await importAllData(
      db,
      parseBackup(serializeBackup(await exportAllData(other, '2026-08-30T12:00:00.000Z'))),
    );

    const after = await exportAllData(db, '2026-08-30T12:00:00.000Z');
    expect(after.gyms.map((g) => g.name)).toEqual(['Neu']);
    expect(after.workouts).toHaveLength(1);
    expect(after.workoutSets.map((s) => s.weightKg)).toEqual([20]);
  });
});

describe('setPlanExercises', () => {
  it('keeps archived exercises at the end when the plan is saved again', async () => {
    const db = await freshDb();
    const a = await createExercise(db, 'A', 'Brust');
    const b = await createExercise(db, 'B', 'Brust');
    const c = await createExercise(db, 'C', 'Brust');
    const plan = await createPlan(db, 'Push', '#FF0000');
    await setPlanExercises(db, plan, [a, b, c]);
    await setExerciseArchived(db, b, true);

    await setPlanExercises(db, plan, [c, a]); // what the editor sends: visible ones only
    expect(await getPlanExerciseIds(db, plan)).toEqual([c, a]);

    await setExerciseArchived(db, b, false);
    expect(await getPlanExerciseIds(db, plan)).toEqual([c, a, b]);
  });
});

describe('import and id-bound settings', () => {
  it('drops settings keyed by row ids but keeps device-local ones', async () => {
    const db = await freshDb();
    for (const key of ['last_gym_id', 'break_applied_3', 'break_dismissed_3', 'progress_gyms_7', 'theme_mode', 'breakXapplied_1']) {
      await setSetting(db, key, '1');
    }
    await importAllData(
      db,
      parseBackup(serializeBackup(await exportAllData(await freshDb(), '2026-08-30T12:00:00.000Z'))),
    );
    const left = (await db.getAllAsync<{ key: string }>('SELECT key FROM settings')).map((r) => r.key);
    expect(left.sort()).toEqual(['breakXapplied_1', 'theme_mode']);
  });
});

describe('session helpers', () => {
  it('reports per-exercise set progress in one query', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const a = await createExercise(db, 'A', 'Brust');
    const b = await createExercise(db, 'B', 'Rücken');

    const workoutId = await startWorkout(db, [], gym, '2026-08-01T10:00:00.000Z');
    const aWe = await addWorkoutExercise(db, workoutId, a);
    const bWe = await addWorkoutExercise(db, workoutId, b);
    await insertSet(db, { workoutId, workoutExerciseId: aWe, exerciseId: a, setNumber: 1, weightKg: 50, reps: 10, done: true });
    await insertSet(db, { workoutId, workoutExerciseId: aWe, exerciseId: a, setNumber: 2, weightKg: 50, reps: 9, done: false });
    await insertSet(db, { workoutId, workoutExerciseId: bWe, exerciseId: b, setNumber: 1, weightKg: 40, reps: 12, done: true });
    // A carried-over weight alone is not work.
    await insertSet(db, { workoutId, workoutExerciseId: bWe, exerciseId: b, setNumber: 2, weightKg: 40, reps: null, done: false });

    const progress = await getSetProgressForWorkout(db, workoutId);
    // A's second set has reps typed but is not ticked: still work a delete would lose.
    expect(progress.get(aWe)).toEqual({ total: 2, done: 1, worked: 2 });
    expect(progress.get(bWe)).toEqual({ total: 2, done: 1, worked: 1 });
  });

  it('reorders a session in one statement, also when two drops overlap', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ids = [];
    const workoutId = await startWorkout(db, [], gym, '2026-08-01T10:00:00.000Z');
    for (const name of ['A', 'B', 'C']) {
      ids.push(await addWorkoutExercise(db, workoutId, await createExercise(db, name, 'Brust')));
    }
    const [a, b, c] = ids;

    await Promise.all([
      reorderWorkoutExercises(db, [c, a, b]),
      reorderWorkoutExercises(db, [b, c, a]),
    ]);

    const order = (await getWorkoutExercises(db, workoutId)).map((we) => we.id);
    expect(order).toEqual([b, c, a]);
  });

  it('returns a session history limited to performed sets, newest first', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Bankdrücken', 'Brust');

    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: null }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-05T10:00:00.000Z', finishedAt: '2026-08-05T11:00:00.000Z',
      sets: [{ weightKg: 85, reps: 6 }],
    });

    const history = await getExerciseSessionHistory(db, ex);
    expect(history.map((h) => h.date)).toEqual([
      '2026-08-05T11:00:00.000Z',
      '2026-08-01T11:00:00.000Z',
    ]);
    expect(history[0].sets).toHaveLength(1);
    expect(history[1].sets).toHaveLength(1); // the untouched carry-over is skipped
    expect(history[0].gymName).toBe('Gym');
  });

  it('keeps sets ordered and carries cardio columns through the history', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    const bike = await createExercise(db, 'Ergometer', 'Cardio');

    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [
        { weightKg: 80, reps: 8 },
        { weightKg: 80, reps: 7 },
        { weightKg: 82.5, reps: 5 },
      ],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: bike,
      startedAt: '2026-08-02T10:00:00.000Z', finishedAt: '2026-08-02T10:45:00.000Z',
      sets: [{ distanceKm: 12.5, durationSec: 2700, level: 8 }],
    });

    const [strength] = await getExerciseSessionHistory(db, bench);
    expect(strength.sets).toEqual([
      { setNumber: 1, weightKg: 80, reps: 8, distanceKm: null, durationSec: null, level: null },
      { setNumber: 2, weightKg: 80, reps: 7, distanceKm: null, durationSec: null, level: null },
      { setNumber: 3, weightKg: 82.5, reps: 5, distanceKm: null, durationSec: null, level: null },
    ]);

    const [cardio] = await getExerciseSessionHistory(db, bike);
    expect(cardio.sets).toEqual([
      { setNumber: 1, weightKg: null, reps: null, distanceKm: 12.5, durationSec: 2700, level: 8 },
    ]);
  });

  it('falls back to started_at and survives a session whose gym row is gone', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Bankdrücken', 'Brust');
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: 8 }],
    });
    // Foreign keys are ON, so this is only reachable on a database that
    // predates enforcement — the query must not drop the session either way.
    await db.execAsync('PRAGMA foreign_keys = OFF');
    await db.runAsync('DELETE FROM gyms WHERE id = ?', gym);
    await db.execAsync('PRAGMA foreign_keys = ON');

    const [entry] = await getExerciseSessionHistory(db, ex);
    expect(entry).toBeDefined();
    expect(entry.sets).toHaveLength(1);
  });

  it('reads the history in one query, however long it is (no N+1)', async () => {
    const { db, queries } = await countedDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Bankdrücken', 'Brust');
    for (let day = 1; day <= 9; day++) {
      await loggedSession(db, {
        gymId: gym, exerciseId: ex,
        startedAt: `2026-08-0${day}T10:00:00.000Z`, finishedAt: `2026-08-0${day}T11:00:00.000Z`,
        sets: [{ weightKg: 80 + day, reps: 5 }, { weightKg: 80 + day, reps: 4 }],
      });
    }

    const before = queries.count;
    const history = await getExerciseSessionHistory(db, ex);
    expect(history).toHaveLength(9);
    expect(history[0].sets).toHaveLength(2);
    expect(queries.count - before).toBe(1);
  });

  it('honors the history limit', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Bankdrücken', 'Brust');
    for (let day = 1; day <= 5; day++) {
      await loggedSession(db, {
        gymId: gym, exerciseId: ex,
        startedAt: `2026-08-0${day}T10:00:00.000Z`, finishedAt: `2026-08-0${day}T11:00:00.000Z`,
        sets: [{ weightKg: 80 + day, reps: 5 }],
      });
    }
    expect(await getExerciseSessionHistory(db, ex, 3)).toHaveLength(3);
  });
});

describe('getExerciseBests', () => {
  it('reports the bests to beat and counts only other sessions', async () => {
    const { db, queries } = await countedDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');

    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: 8 }, { weightKg: 85, reps: 3 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-03T10:00:00.000Z', finishedAt: '2026-08-03T11:00:00.000Z',
      // A carried-over row: heavier than anything lifted, but never performed.
      sets: [{ weightKg: 82.5, reps: 6 }, { weightKg: 200, reps: null }],
    });
    const running = await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-05T10:00:00.000Z', finishedAt: null,
      sets: [{ weightKg: 90, reps: 2 }],
    });

    const before = queries.count;
    const bests = await getExerciseBests(db, bench, running);
    expect(queries.count - before).toBe(1);

    expect(bests.priorSessions).toBe(2); // the running session does not count itself
    // Nor do its sets — the set editor folds in the ones ticked right now.
    expect(bests.topWeightKg).toBe(85);
    // The best estimate is not the heaviest set: 80 × 8 estimates 101.3,
    // above 85 × 3 (93.5) — which is exactly why both records are tracked.
    expect(bests.topE1rm).toBeCloseTo(80 * (1 + 8 / 30), 5);
    expect(bests.topDistanceKm).toBeNull();
    expect(bests.topPaceKmh).toBeNull();
  });

  it('ignores reps above the Epley limit for the estimate but not for the weight', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Beinpresse', 'Beine');
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 100, reps: 20 }],
    });

    const bests = await getExerciseBests(db, ex);
    expect(bests.topWeightKg).toBe(100);
    expect(bests.topE1rm).toBeNull();
  });

  it('reports cardio bests', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bike = await createExercise(db, 'Ergometer', 'Cardio');
    await loggedSession(db, {
      gymId: gym, exerciseId: bike,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ distanceKm: 10, durationSec: 3600 }, { distanceKm: 5, durationSec: 1200 }],
    });

    const bests = await getExerciseBests(db, bike);
    expect(bests.topDistanceKm).toBe(10);
    expect(bests.topPaceKmh).toBe(15); // 5 km in 20 min beats 10 km in 60 min
    expect(bests.topWeightKg).toBeNull();
  });

  it('returns empty bests for an exercise that was never logged', async () => {
    const db = await freshDb();
    const ex = await createExercise(db, 'Neu', 'Bauch');
    expect(await getExerciseBests(db, ex)).toEqual({
      priorSessions: 0,
      topWeightKg: null,
      topE1rm: null,
      topDistanceKm: null,
      topPaceKmh: null,
    });
  });
});

describe('getSessionMuscleTotals', () => {
  it('aggregates volume and distance per session and muscle group in one query', async () => {
    const { db, queries } = await countedDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    const squat = await createExercise(db, 'Kniebeuge', 'Beine');
    const bike = await createExercise(db, 'Ergometer', 'Cardio');

    const workoutId = await startWorkout(db, [], gym, '2026-08-24T10:00:00.000Z');
    const benchWe = await addWorkoutExercise(db, workoutId, bench);
    const squatWe = await addWorkoutExercise(db, workoutId, squat);
    const bikeWe = await addWorkoutExercise(db, workoutId, bike);
    await insertSet(db, { workoutId, workoutExerciseId: benchWe, exerciseId: bench, setNumber: 1, weightKg: 80, reps: 8, done: true });
    await insertSet(db, { workoutId, workoutExerciseId: benchWe, exerciseId: bench, setNumber: 2, weightKg: 80, reps: 7, done: true });
    // Carried over, never performed: contributes nothing.
    await insertSet(db, { workoutId, workoutExerciseId: benchWe, exerciseId: bench, setNumber: 3, weightKg: 80, reps: null, done: false });
    await insertSet(db, { workoutId, workoutExerciseId: squatWe, exerciseId: squat, setNumber: 1, weightKg: 100, reps: 5, done: true });
    await insertSet(db, { workoutId, workoutExerciseId: bikeWe, exerciseId: bike, setNumber: 1, weightKg: null, reps: null, distanceKm: 5, durationSec: 1200, level: 6, done: true });
    await finishWorkout(db, workoutId, '2026-08-24T11:00:00.000Z');

    const before = queries.count;
    const totals = await getSessionMuscleTotals(db, '2026-06-01T00:00:00.000Z');
    expect(queries.count - before).toBe(1);

    expect(totals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ muscleGroup: 'Brust', volumeKg: 80 * 8 + 80 * 7, distanceKm: 0 }),
        expect.objectContaining({ muscleGroup: 'Beine', volumeKg: 500, distanceKm: 0 }),
        expect.objectContaining({ muscleGroup: 'Cardio', volumeKg: 0, distanceKm: 5 }),
      ]),
    );
    expect(totals).toHaveLength(3);
  });

  it('excludes unfinished sessions and anything before the cutoff', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Kniebeuge', 'Beine');

    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-05-01T10:00:00.000Z', finishedAt: '2026-05-01T11:00:00.000Z',
      sets: [{ weightKg: 100, reps: 5 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-24T10:00:00.000Z', finishedAt: null,
      sets: [{ weightKg: 100, reps: 5 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-25T10:00:00.000Z', finishedAt: '2026-08-25T11:00:00.000Z',
      sets: [{ weightKg: 110, reps: 5 }],
    });

    const totals = await getSessionMuscleTotals(db, '2026-06-01T00:00:00.000Z');
    expect(totals).toHaveLength(1);
    expect(totals[0]).toMatchObject({ volumeKg: 550, muscleGroup: 'Beine' });
  });
});

describe('session summary queries', () => {
  /** A finished session on the given plans with one exercise logged at weight × reps. */
  async function planSession(
    db: SQLiteDatabase,
    opts: { gym: number; plans: number[]; exercise: number; day: string; sets: [number, number][] },
  ): Promise<number> {
    const workoutId = await startWorkout(db, opts.plans, opts.gym, `${opts.day}T10:00:00.000Z`);
    const we = await addWorkoutExercise(db, workoutId, opts.exercise);
    let n = 1;
    for (const [weightKg, reps] of opts.sets) {
      await insertSet(db, {
        workoutId, workoutExerciseId: we, exerciseId: opts.exercise,
        setNumber: n++, weightKg, reps, done: true,
      });
    }
    await finishWorkout(db, workoutId, `${opts.day}T11:00:00.000Z`);
    return workoutId;
  }

  it('reads the totals of several sessions in one query', async () => {
    const { db, queries } = await countedDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Brustpresse', 'Brust');
    const a = await planSession(db, { gym, plans: [], exercise: ex, day: '2026-09-01', sets: [[50, 10], [50, 8]] });
    const b = await planSession(db, { gym, plans: [], exercise: ex, day: '2026-09-02', sets: [[60, 5]] });

    const before = queries.count;
    const totals = await getSessionTotals(db, [a, b]);
    expect(queries.count - before).toBe(1);
    expect(totals.get(a)).toEqual({ exerciseCount: 1, setCount: 2, volume: 900, distanceKm: 0 });
    expect(totals.get(b)?.volume).toBe(300);
    expect(await getSessionTotals(db, [])).toEqual(new Map());
  });

  it('finds the latest earlier session with exactly the same plans', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Brustpresse', 'Brust');
    const push = await createPlan(db, 'Push', '#f00');
    const legs = await createPlan(db, 'Beine', '#0f0');

    const older = await planSession(db, { gym, plans: [legs, push], exercise: ex, day: '2026-09-01', sets: [[50, 10]] });
    await planSession(db, { gym, plans: [push], exercise: ex, day: '2026-09-03', sets: [[50, 10]] }); // subset
    const current = await planSession(db, { gym, plans: [push, legs], exercise: ex, day: '2026-09-05', sets: [[50, 10]] });
    await planSession(db, { gym, plans: [push, legs], exercise: ex, day: '2026-09-07', sets: [[50, 10]] }); // later

    const workout = await getWorkout(db, current);
    const previous = await getPreviousSamePlanWorkout(db, workout!);
    expect(previous?.id).toBe(older);
  });

  it('has no previous session for an empty session or a first-time plan set', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Brustpresse', 'Brust');
    const push = await createPlan(db, 'Push', '#f00');
    await planSession(db, { gym, plans: [], exercise: ex, day: '2026-09-01', sets: [[50, 10]] });
    const empty = await planSession(db, { gym, plans: [], exercise: ex, day: '2026-09-02', sets: [[50, 10]] });
    const first = await planSession(db, { gym, plans: [push], exercise: ex, day: '2026-09-03', sets: [[50, 10]] });

    expect(await getPreviousSamePlanWorkout(db, (await getWorkout(db, empty))!)).toBeNull();
    expect(await getPreviousSamePlanWorkout(db, (await getWorkout(db, first))!)).toBeNull();
  });

  it('reports session bests against only the sessions that came before', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const press = await createExercise(db, 'Brustpresse', 'Brust');
    const row = await createExercise(db, 'Rudern', 'Rücken');
    for (const day of ['2026-09-01', '2026-09-02', '2026-09-03']) {
      await planSession(db, { gym, plans: [], exercise: press, day, sets: [[80, 8]] });
    }
    // The session under review: Brustpresse beats 80 kg; Rudern only opened, never lifted.
    const workoutId = await startWorkout(db, [], gym, '2026-09-04T10:00:00.000Z');
    const pressWe = await addWorkoutExercise(db, workoutId, press);
    const rowWe = await addWorkoutExercise(db, workoutId, row);
    await insertSet(db, { workoutId, workoutExerciseId: pressWe, exerciseId: press, setNumber: 1, weightKg: 85, reps: 6, done: true });
    await insertSet(db, { workoutId, workoutExerciseId: rowWe, exerciseId: row, setNumber: 1, weightKg: 60, reps: null, done: false });
    await finishWorkout(db, workoutId, '2026-09-04T11:00:00.000Z');
    // A later, heavier session must not un-record the one under review.
    await planSession(db, { gym, plans: [], exercise: press, day: '2026-09-05', sets: [[100, 5]] });

    const inputs = await getSessionRecordInputs(db, (await getWorkout(db, workoutId))!);
    expect(inputs).toHaveLength(1); // Rudern had no performed set
    expect(inputs[0]).toMatchObject({
      exerciseId: press,
      name: 'Brustpresse',
      session: { topWeightKg: 85 },
      before: { priorSessions: 3, topWeightKg: 80 },
    });
    expect(inputs[0].session.topE1rm).toBeCloseTo(85 * (1 + 6 / 30), 6);
  });
});

describe('carried-over and abandoned rows (2026-10-16 bug sweep)', () => {
  it('does not count an untouched cardio row with a carried-over distance as work', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const treadmill = await createExercise(db, 'Laufband', 'Cardio');
    // Opened, distance + level carried over from last time, never run.
    await loggedSession(db, {
      gymId: gym, exerciseId: treadmill,
      startedAt: '2026-08-02T10:00:00.000Z', finishedAt: '2026-08-02T10:40:00.000Z',
      sets: [{ distanceKm: 5, level: 8, done: false }],
    });

    const [summary] = await getFinishedWorkoutSummaries(db);
    expect(summary).toMatchObject({ setCount: 0, exerciseCount: 0, distanceKm: 0 });
    expect((await getExerciseBests(db, treadmill)).topDistanceKm).toBeNull();
    expect(await getExerciseSessionHistory(db, treadmill)).toEqual([]);
  });

  it('takes "last time" from the session where the exercise was done, not merely opened', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: 8 }],
    });
    // Opened next time, weight carried over, skipped.
    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-03T10:00:00.000Z', finishedAt: '2026-08-03T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: null, done: false }],
    });

    const { sets } = await getLastSetsForExercise(db, bench, gym);
    expect(sets).toEqual([expect.objectContaining({ weightKg: 80, reps: 8 })]);
  });

  it('leaves an abandoned session out of the bests to beat', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-01T10:00:00.000Z', finishedAt: '2026-08-01T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: 8 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-02T10:00:00.000Z', finishedAt: null, // never finished
      sets: [{ weightKg: 140, reps: 8 }],
    });

    const bests = await getExerciseBests(db, bench);
    expect(bests).toMatchObject({ priorSessions: 1, topWeightKg: 80 });
  });

  it('keeps archived exercises out of plans and the sessions they seed', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    const flys = await createExercise(db, 'Butterfly', 'Brust');
    const plan = await createPlan(db, 'Push', '#6366F1');
    await setPlanExercises(db, plan, [bench, flys]);
    await setExerciseArchived(db, flys, true);

    const workoutId = await startWorkout(db, [plan], gym, '2026-08-01T10:00:00.000Z');
    const progress = await getSetProgressForWorkout(db, workoutId);
    const rows = await db.getAllAsync<{ exercise_id: number }>(
      'SELECT exercise_id FROM workout_exercises WHERE workout_id = ?',
      workoutId,
    );
    expect(rows.map((r) => r.exercise_id)).toEqual([bench]);
    expect(progress.size).toBe(0);
  });
});

describe('break answers and reused workout ids', () => {
  it('does not carry a dismissed or applied break over to a new session that reuses the id', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Quakenbrück');
    const first = await startWorkout(db, [], gym, '2026-08-01T10:00:00.000Z');
    await setSetting(db, breakDismissedKey(first), '1');
    await setSetting(db, breakAppliedKey(first), '0.9');
    await deleteWorkout(db, first); // a discarded empty session

    const second = await startWorkout(db, [], gym, '2026-08-02T10:00:00.000Z');

    expect(second).toBe(first); // SQLite hands out the freed rowid again
    expect(await getSetting(db, breakDismissedKey(second))).toBeNull();
    expect(await getSetting(db, breakAppliedKey(second))).toBeNull();
  });
});

describe('getWeekOverview', () => {
  const now = new Date(2026, 9, 21, 12); // Wednesday of 2026-W43
  const at = (m0: number, d: number, h = 10) => new Date(2026, m0, d, h).toISOString();

  it('shows sane zeros on a brand-new install', async () => {
    const db = await freshDb();
    const o = await getWeekOverview(db, now);
    expect(o.progress).toEqual({ weekKey: '2026-W43', volumeKg: 0, distanceKm: 0, sessions: 0 });
    expect(o.weeks).toHaveLength(12);
    expect(o.streak).toBe(0);
    expect(o.xp).toBe(0);
    expect(o.days).toEqual(Array.from({ length: 7 }, () => ({ volumeKg: 0, trained: false })));
    expect(o.goal).toMatchObject({ kg: 10000, km: null, kgIsSuggestion: true });
  });

  it('adds the running workout to this week and feeds streak, goal and XP', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 19, 9), finishedAt: at(9, 19, 10),
      sets: [{ weightKg: 100, reps: 10 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 20, 9), finishedAt: at(9, 20, 10),
      sets: [{ weightKg: 50, reps: 10 }, { weightKg: 60, reps: 5, done: false }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 12, 9), finishedAt: at(9, 12, 10),
      sets: [{ weightKg: 80, reps: 10 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 21, 9), finishedAt: null,
      sets: [{ weightKg: 40, reps: 10 }, { weightKg: 90 }], // second row: carried over, not performed
    });

    const o = await getWeekOverview(db, now);
    expect(o.progress.sessions).toBe(2);
    // finished this week 1000 + 800 (reps entered count even if unticked), live 400
    expect(o.progress.volumeKg).toBe(2200);
    expect(o.days.map((d) => d.volumeKg)).toEqual([1000, 800, 400, 0, 0, 0, 0]);
    expect(o.days.map((d) => d.trained)).toEqual([true, true, true, false, false, false, false]);
    expect(o.streak).toBe(2);
    expect(o.goal).toMatchObject({ kg: 1000, kgIsSuggestion: true }); // W42 = 800 → up to 500s
    expect(o.xp).toBe(10 * 5); // five performed sets, no record yet (< 3 prior sessions)
  });

  it('counts only the active workout, never abandoned unfinished ones', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 20, 8), finishedAt: null, // abandoned, older
      sets: [{ weightKg: 200, reps: 10 }, { weightKg: 200, reps: 10 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 21, 9), finishedAt: null, // active
      sets: [{ weightKg: 40, reps: 10 }],
    });
    const o = await getWeekOverview(db, now);
    expect(o.progress.volumeKg).toBe(400);
    expect(o.xp).toBe(10);
  });

  it('keeps an active workout from last week out of this week\'s progress', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 18, 23), finishedAt: null,
      sets: [{ weightKg: 40, reps: 10 }],
    });
    const o = await getWeekOverview(db, now);
    expect(o.progress.volumeKg).toBe(0);
    expect(o.xp).toBe(10);
  });

  it('counts XP records only after three prior sessions, like the badge', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    for (const [i, kg] of [50, 50, 50, 60].entries()) {
      await loggedSession(db, {
        gymId: gym, exerciseId: bench, startedAt: at(8, 1 + i, 9), finishedAt: at(8, 1 + i, 10),
        sets: [{ weightKg: kg, reps: 5 }],
      });
    }
    const o = await getWeekOverview(db, now);
    expect(o.xp).toBe(10 * 4 + 50 * 1);
  });
});

describe('getWeekOverview lastWorkoutDaysAgo', () => {
  const now = new Date(2026, 9, 21, 12);

  it('is null before the first workout and counts local calendar days after', async () => {
    const db = await freshDb();
    expect((await getWeekOverview(db, now)).lastWorkoutDaysAgo).toBeNull();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: new Date(2026, 9, 18, 23, 30).toISOString(),
      finishedAt: new Date(2026, 9, 19, 0, 30).toISOString(), sets: [{ weightKg: 50, reps: 5 }],
    });
    expect((await getWeekOverview(db, now)).lastWorkoutDaysAgo).toBe(2);
    expect((await getWeekOverview(db, new Date(2026, 9, 19, 23))).lastWorkoutDaysAgo).toBe(0);
  });
});

describe('getWeekProgress', () => {
  const now = new Date(2026, 9, 21, 12);
  const at = (m0: number, d: number, h = 10) => new Date(2026, m0, d, h).toISOString();

  it('matches the overview progress and goal, and never replays the performed sets', async () => {
    const { db, queries } = await countedDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 19, 9), finishedAt: at(9, 19, 10),
      sets: [{ weightKg: 100, reps: 10 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: bench, startedAt: at(9, 21, 9), finishedAt: null,
      sets: [{ weightKg: 40, reps: 10 }],
    });
    const overview = await getWeekOverview(db, now);

    queries.statements.length = 0;
    const lean = await getWeekProgress(db, now);
    expect(lean).toEqual({ progress: overview.progress, goal: overview.goal });
    // The PR replay selects every performed set, ordered for the replay.
    expect(queries.statements.filter((sql) => sql.includes('ORDER BY w.finished_at, w.id, s.id'))).toEqual([]);
    expect(queries.statements.filter((sql) => sql.includes('COUNT(*)'))).toEqual([]);
  });
});

describe('getRecentTopWeights', () => {
  it('keeps the last N finished sessions per exercise, oldest first, lifted weight only', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const bench = await createExercise(db, 'Bankdrücken', 'Brust');
    const squat = await createExercise(db, 'Kniebeuge', 'Beine');
    for (let i = 1; i <= 5; i++) {
      await loggedSession(db, {
        gymId: gym, exerciseId: bench,
        startedAt: `2026-08-0${i}T10:00:00.000Z`, finishedAt: `2026-08-0${i}T11:00:00.000Z`,
        sets: [{ weightKg: 60 + i, reps: 5 }, { weightKg: 50, reps: 10 }, { weightKg: 200, reps: null }],
      });
    }
    await loggedSession(db, {
      gymId: gym, exerciseId: bench,
      startedAt: '2026-08-09T10:00:00.000Z', finishedAt: null, // still running
      sets: [{ weightKg: 150, reps: 5 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: squat,
      startedAt: '2026-08-02T10:00:00.000Z', finishedAt: '2026-08-02T11:00:00.000Z',
      sets: [{ weightKg: 0, reps: 10 }], // bodyweight only
    });

    const trends = await getRecentTopWeights(db, 3);
    expect(trends.get(bench)).toEqual([63, 64, 65]);
    expect(trends.has(squat)).toBe(false);
  });
});

describe('getExerciseHistoryAll', () => {
  it('returns every performed finished session oldest first with the gym id', async () => {
    const db = await freshDb();
    const gym = await createGym(db, 'Gym');
    const ex = await createExercise(db, 'Bankdrücken', 'Brust');
    for (let i = 1; i <= 15; i++) {
      const day = String(i).padStart(2, '0');
      await loggedSession(db, {
        gymId: gym, exerciseId: ex,
        startedAt: `2026-08-${day}T10:00:00.000Z`, finishedAt: `2026-08-${day}T11:00:00.000Z`,
        sets: [{ weightKg: 60 + i, reps: 5 }],
      });
    }
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-20T10:00:00.000Z', finishedAt: null, // still running
      sets: [{ weightKg: 200, reps: 5 }],
    });
    await loggedSession(db, {
      gymId: gym, exerciseId: ex,
      startedAt: '2026-08-21T10:00:00.000Z', finishedAt: '2026-08-21T11:00:00.000Z',
      sets: [{ weightKg: 80, reps: null }], // carried-over, not performed
    });

    const history = await getExerciseHistoryAll(db, ex);
    expect(history).toHaveLength(15);
    expect(history[0].date).toBe('2026-08-01T11:00:00.000Z');
    expect(history[14].date).toBe('2026-08-15T11:00:00.000Z');
    expect(history[0].gymId).toBe(gym);
    expect(history[0].sets).toHaveLength(1);
  });
});
