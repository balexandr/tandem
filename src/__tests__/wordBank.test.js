import { describe, it, expect } from 'vitest';
import { WORD_BANK, EASY_PAIRS, isValidCompound, selectDailyPool, seedFromString, mulberry32, shuffleInPlace } from '../data/wordBank';
import SCHEDULE from '../data/schedule.json';
import { POOL_SIZE, poolFingerprint } from '../utils/game';

const key = ([a, b]) => `${a}|${b}`;
const bankKeys = new Set(WORD_BANK.map(key));

describe('WORD_BANK integrity', () => {
  it('every entry is two uppercase words', () => {
    for (const pair of WORD_BANK) {
      expect(pair).toHaveLength(2);
      for (const w of pair) expect(w).toMatch(/^[A-Z]+$/);
    }
  });
  it('has no duplicate pairs', () => {
    expect(bankKeys.size).toBe(WORD_BANK.length);
  });
  it('EASY_PAIRS are all real WORD_BANK entries', () => {
    for (const pair of EASY_PAIRS) expect(bankKeys.has(key(pair))).toBe(true);
  });
  it('isValidCompound is order-sensitive', () => {
    expect(isValidCompound('PENCIL', 'CASE')).toBe(true);
    expect(isValidCompound('CASE', 'PENCIL')).toBe(false);
  });
});

describe('schedule.json integrity', () => {
  const dates = Object.keys(SCHEDULE).sort();
  it('covers consecutive days with no gaps', () => {
    for (let i = 1; i < dates.length; i++) {
      expect(Date.parse(dates[i]) - Date.parse(dates[i - 1])).toBe(86400000);
    }
  });
  it('each day has 40 bank pairs, 8 easy openers, no word reused', () => {
    const easy = new Set(EASY_PAIRS.map(key));
    for (const d of dates) {
      const day = SCHEDULE[d];
      expect(day).toHaveLength(40);
      const words = day.flatMap((s) => s.split('|'));
      expect(new Set(words).size).toBe(words.length);
      for (const s of day) expect(bankKeys.has(s)).toBe(true);
      for (const s of day.slice(0, 8)) expect(easy.has(s)).toBe(true);
    }
  });
});

describe('selectDailyPool', () => {
  it('is deterministic and never reuses a word within a day', () => {
    for (let i = 0; i < 120; i++) {
      const d = new Date(Date.UTC(2026, 8, 15 + i * 7)).toISOString().slice(0, 10);
      const pool = selectDailyPool(d, POOL_SIZE);
      expect(pool).toHaveLength(POOL_SIZE);
      expect(selectDailyPool(d, POOL_SIZE)).toEqual(pool);
      const words = pool.flat();
      expect(new Set(words).size).toBe(words.length);
    }
  });
  it('serves scheduled pairs first on scheduled days', () => {
    const pool = selectDailyPool('2026-12-04', POOL_SIZE);
    expect(pool.slice(0, 40).map(key)).toEqual(SCHEDULE['2026-12-04']);
  });
  // Guards against an edit to the bank or schedule silently changing a day
  // players may already have played (and invalidating their saves).
  it('pools for known dates are unchanged', () => {
    const expected = {
      '2026-09-15': '2830039216',
      '2026-12-02': '2864884453',
      '2026-12-04': '1266003699',
      '2027-06-30': '793980442',
      '2028-03-31': '4033905814',
    };
    for (const [d, fp] of Object.entries(expected)) {
      expect(poolFingerprint(selectDailyPool(d, POOL_SIZE))).toBe(fp);
    }
  });
});

describe('PRNG helpers', () => {
  it('seedFromString and mulberry32 are deterministic', () => {
    expect(seedFromString('abc')).toBe(seedFromString('abc'));
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 5; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
  it('shuffleInPlace permutes in place', () => {
    const arr = [1, 2, 3, 4, 5, 6];
    const out = shuffleInPlace(arr, mulberry32(3));
    expect(out).toBe(arr);
    expect([...arr].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
