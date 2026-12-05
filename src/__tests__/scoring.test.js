import { describe, it, expect } from 'vitest';
import { getTier, formatElapsed } from '../utils/scoring';
import { toLeaderboardScore } from '../utils/leaderboardScore';

describe('getTier', () => {
  it.each([[0, 0], [3, 0], [4, 1], [7, 1], [8, 2], [11, 2], [12, 3], [40, 3]])('score %i -> %i stars', (score, stars) => {
    expect(getTier(score)).toBe(stars);
  });
});

describe('formatElapsed', () => {
  it('shows seconds under a minute and m:ss above', () => {
    expect(formatElapsed(0)).toBe('0s');
    expect(formatElapsed(59)).toBe('59s');
    expect(formatElapsed(60)).toBe('1:00');
    expect(formatElapsed(187)).toBe('3:07');
  });
});

describe('toLeaderboardScore', () => {
  it('uses pairs as score and elapsed seconds as tiebreak', () => {
    expect(toLeaderboardScore(12, 187)).toEqual({ score: 12, tiebreak: 187, scoreDisplay: '12 pairs · 03:07' });
    expect(toLeaderboardScore(1, 5)).toEqual({ score: 1, tiebreak: 5, scoreDisplay: '1 pair · 00:05' });
  });
  it('omits the tiebreak when elapsed is unknown', () => {
    expect(toLeaderboardScore(3, null)).toEqual({ score: 3, tiebreak: null, scoreDisplay: '3 pairs' });
  });
});
