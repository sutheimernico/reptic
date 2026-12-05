import { mergePlanExercises, pickTodaysPlan } from '@/domain/plans';

describe('mergePlanExercises', () => {
  it('concatenates plans in order', () => {
    expect(
      mergePlanExercises([
        { planId: 1, exerciseIds: [10, 11] },
        { planId: 2, exerciseIds: [20, 21] },
      ]),
    ).toEqual([10, 11, 20, 21]);
  });

  it('de-duplicates, keeping the earliest position', () => {
    expect(
      mergePlanExercises([
        { planId: 1, exerciseIds: [10, 11, 12] },
        { planId: 2, exerciseIds: [12, 11, 30] },
      ]),
    ).toEqual([10, 11, 12, 30]);
  });

  it('handles an empty selection', () => {
    expect(mergePlanExercises([])).toEqual([]);
  });
});

describe('pickTodaysPlan', () => {
  const plans = [{ id: 1 }, { id: 2 }, { id: 3 }];

  it('returns null without plans', () => {
    expect(pickTodaysPlan([], {})).toBeNull();
  });

  it('prefers a plan that was never trained', () => {
    expect(pickTodaysPlan(plans, { 1: '2026-12-01', 3: '2026-12-02' })).toBe(2);
  });

  it('takes the plan trained longest ago', () => {
    expect(pickTodaysPlan(plans, { 1: '2026-12-03', 2: '2026-11-20', 3: '2026-12-01' })).toBe(2);
  });

  it('breaks ties by list order', () => {
    expect(pickTodaysPlan(plans, {})).toBe(1);
  });
});
