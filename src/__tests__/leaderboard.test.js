import { describe, it, expect, vi } from 'vitest';

// Never touch the real Supabase client in tests.
vi.mock('../lib/supabase', () => ({
  supabase: null,
  getDeviceId: (ns) => `device-${ns}`,
}));

const {
  sortRows, wouldQualify, findMyRow, findMyAllTimeRow, fetchTodayBoard, fetchAllTimeBoard,
  submitScore, submitAllTimeScore, LEADERBOARD_SIZE,
} = await import('../utils/leaderboard');

const desc = { sort_direction: 'desc', tiebreak_direction: 'asc' };

describe('sortRows', () => {
  it('sorts by score, then tiebreak', () => {
    const rows = [{ score: 5, tiebreak: 90 }, { score: 9, tiebreak: 80 }, { score: 5, tiebreak: 60 }];
    expect(sortRows(rows, desc)).toEqual([{ score: 9, tiebreak: 80 }, { score: 5, tiebreak: 60 }, { score: 5, tiebreak: 90 }]);
  });
  it('does not mutate the input', () => {
    const rows = [{ score: 1 }, { score: 2 }];
    sortRows(rows, desc);
    expect(rows[0].score).toBe(1);
  });
});

describe('wouldQualify', () => {
  it('qualifies while the board has room or without config', () => {
    expect(wouldQualify(0, [], desc)).toBe(true);
    expect(wouldQualify(0, [{ score: 9 }], null)).toBe(true);
  });
  it('needs to beat the cutoff on a full board', () => {
    const rows = Array.from({ length: LEADERBOARD_SIZE }, (_, i) => ({ score: 10 - i }));
    expect(wouldQualify(5, rows, desc)).toBe(false);
    expect(wouldQualify(8, rows, desc)).toBe(true);
  });
});

describe('row lookup', () => {
  it('finds this device and this user', () => {
    expect(findMyRow('tandem', [{ device_id: 'x' }, { device_id: 'device-tandem' }])).toEqual({ device_id: 'device-tandem' });
    expect(findMyRow('tandem', [{ device_id: 'x' }])).toBeNull();
    expect(findMyAllTimeRow('u1', [{ user_id: 'u1' }])).toEqual({ user_id: 'u1' });
    expect(findMyAllTimeRow(null, [{ user_id: 'u1' }])).toBeNull();
  });
});

describe('offline (no Supabase configured)', () => {
  it('fails safe without network', async () => {
    expect(await fetchTodayBoard('tandem', '2026-12-04')).toEqual({ rows: [], config: null });
    expect(await fetchAllTimeBoard('tandem')).toEqual({ rows: [], config: null, error: null });
    expect(await submitScore('tandem', { score: 1, scoreDisplay: '1', initials: 'AB' })).toEqual({ accepted: false, rank: null, error: 'offline' });
    expect(await submitAllTimeScore('tandem', { score: 1, scoreDisplay: '1' })).toEqual({ accepted: false, rank: null, error: 'offline' });
  });
});
