import { describe, it, expect } from 'vitest';
import { getDefaultStats, parseStats, isConsecutiveDay, applyGameResult, refreshStreak } from '../hooks/useStats';

describe('isConsecutiveDay', () => {
  it('is true only for dates exactly one day apart', () => {
    expect(isConsecutiveDay('2026-12-03', '2026-12-04')).toBe(true);
    expect(isConsecutiveDay('2026-12-04', '2026-12-04')).toBe(false);
    expect(isConsecutiveDay('2026-12-02', '2026-12-04')).toBe(false);
    expect(isConsecutiveDay(null, '2026-12-04')).toBe(false);
  });
  it('crosses month and DST boundaries', () => {
    expect(isConsecutiveDay('2026-11-30', '2026-12-01')).toBe(true);
    expect(isConsecutiveDay('2026-11-01', '2026-11-02')).toBe(true);
  });
});

describe('applyGameResult', () => {
  it('records a first game', () => {
    const s = applyGameResult(getDefaultStats(), '2026-12-01', 9);
    expect(s).toEqual({
      gamesPlayed: 1, currentStreak: 1, maxStreak: 1, bestScore: 9, totalScore: 9,
      lastCompletedDate: '2026-12-01', distribution: [0, 0, 1, 0],
    });
  });

  it('extends a streak on consecutive days and resets after a gap', () => {
    let s = applyGameResult(getDefaultStats(), '2026-12-01', 2);
    s = applyGameResult(s, '2026-12-02', 13);
    expect(s.currentStreak).toBe(2);
    expect(s.bestScore).toBe(13);
    s = applyGameResult(s, '2026-12-05', 5);
    expect(s.currentStreak).toBe(1);
    expect(s.maxStreak).toBe(2);
    expect(s.bestScore).toBe(13);
    expect(s.totalScore).toBe(20);
    expect(s.distribution).toEqual([1, 1, 0, 1]);
  });

  it('is a no-op for a date already recorded', () => {
    const s = applyGameResult(getDefaultStats(), '2026-12-01', 2);
    expect(applyGameResult(s, '2026-12-01', 20)).toBe(s);
  });

  it('does not mutate the previous stats', () => {
    const prev = getDefaultStats();
    applyGameResult(prev, '2026-12-01', 12);
    expect(prev).toEqual(getDefaultStats());
  });
});

describe('parseStats', () => {
  it('falls back to defaults for missing or corrupt data', () => {
    expect(parseStats(null)).toEqual(getDefaultStats());
    expect(parseStats('{oops')).toEqual(getDefaultStats());
  });
  it('merges saved fields over defaults', () => {
    expect(parseStats('{"gamesPlayed":3}')).toEqual({ ...getDefaultStats(), gamesPlayed: 3 });
  });
});

describe('parseStats corruption', () => {
  it('drops wrongly typed fields field by field', () => {
    const raw = JSON.stringify({ gamesPlayed: 5, currentStreak: 'x', distribution: { a: 1 }, bestScore: -3, lastCompletedDate: 7 });
    expect(parseStats(raw)).toEqual({ ...getDefaultStats(), gamesPlayed: 5 });
    expect(parseStats('[]')).toEqual(getDefaultStats());
    expect(parseStats('null')).toEqual(getDefaultStats());
    expect(parseStats(JSON.stringify({ distribution: [1, 2, 3] }))).toEqual(getDefaultStats());
  });
});

describe('refreshStreak', () => {
  const base = { ...getDefaultStats(), gamesPlayed: 9, currentStreak: 4, maxStreak: 7 };
  it('keeps the streak if the last finish was today or yesterday', () => {
    const today = { ...base, lastCompletedDate: '2026-12-04' };
    const yesterday = { ...base, lastCompletedDate: '2026-12-03' };
    expect(refreshStreak(today, '2026-12-04')).toBe(today);
    expect(refreshStreak(yesterday, '2026-12-04')).toBe(yesterday);
    const monthEdge = { ...base, lastCompletedDate: '2026-11-30' };
    expect(refreshStreak(monthEdge, '2026-12-01')).toBe(monthEdge);
  });
  it('zeroes a stale streak but never touches maxStreak', () => {
    const stale = { ...base, lastCompletedDate: '2026-12-01' };
    expect(refreshStreak(stale, '2026-12-04')).toEqual({ ...stale, currentStreak: 0 });
  });
  it('then the next game starts a fresh streak of 1', () => {
    const reset = refreshStreak({ ...base, lastCompletedDate: '2026-12-01' }, '2026-12-04');
    const next = applyGameResult(reset, '2026-12-04', 5);
    expect(next.currentStreak).toBe(1);
    expect(next.maxStreak).toBe(7);
  });
});
