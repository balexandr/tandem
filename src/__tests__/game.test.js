import { describe, it, expect } from 'vitest';
import { selectDailyPool, isValidCompound, mulberry32 } from '../data/wordBank';
import {
  GRID_SIZE, POOL_SIZE, getTodayKey, getPuzzleNumber, buildInitialBoard, poolFingerprint, addDays,
  msUntilNextEtMidnight, shouldRollOver, isValidSave,
  newGame, restoreGame, parseSavedState, selectCell, shuffleBoard, findMissedIndices, buildShareText,
} from '../utils/game';

const DATE = '2026-12-04';
const pool = selectDailyPool(DATE, POOL_SIZE);

const hasMove = (board) =>
  board.some((a, i) => a && board.some((b, j) => b && i !== j && isValidCompound(a.word, b.word)));

describe('getTodayKey', () => {
  it('rolls over at midnight America/New_York (EST)', () => {
    expect(getTodayKey(new Date('2026-12-05T04:59:59Z'))).toBe('2026-12-04');
    expect(getTodayKey(new Date('2026-12-05T05:00:00Z'))).toBe('2026-12-05');
  });
  it('respects daylight saving time (EDT)', () => {
    expect(getTodayKey(new Date('2026-07-01T03:59:59Z'))).toBe('2026-06-30');
    expect(getTodayKey(new Date('2026-07-01T04:00:00Z'))).toBe('2026-07-01');
  });
});

describe('addDays', () => {
  it('crosses month, year, and leap-day boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });
});

describe('msUntilNextEtMidnight', () => {
  const H = 3600000;
  it('counts to midnight ET under EST (05:00 UTC)', () => {
    expect(msUntilNextEtMidnight(new Date('2026-12-04T22:00:00Z'))).toBe(7 * H);
    expect(msUntilNextEtMidnight(new Date('2026-12-05T04:59:59Z'))).toBe(1000);
    expect(msUntilNextEtMidnight(new Date('2026-12-05T05:00:00Z'))).toBe(24 * H);
  });
  it('counts to midnight ET under EDT (04:00 UTC)', () => {
    expect(msUntilNextEtMidnight(new Date('2026-07-01T00:00:00Z'))).toBe(4 * H);
  });
  it('handles the 23h and 25h DST days', () => {
    // 2026-03-08 springs forward, 2026-11-01 falls back.
    expect(msUntilNextEtMidnight(new Date('2026-03-08T05:00:00Z'))).toBe(23 * H);
    expect(msUntilNextEtMidnight(new Date('2026-11-01T04:00:00Z'))).toBe(25 * H);
  });
  it('is independent of the viewer timezone (just after local midnight in Tokyo)', () => {
    // 2026-12-05 00:30 in Tokyo is 2026-12-04 10:30 ET: 13.5h to go.
    expect(msUntilNextEtMidnight(new Date('2026-12-04T15:30:00Z'))).toBe(13.5 * H);
  });
});

describe('shouldRollOver', () => {
  it('rolls to a new day unless a run is in progress', () => {
    expect(shouldRollOver('2026-12-04', '2026-12-05', 'ready')).toBe(true);
    expect(shouldRollOver('2026-12-04', '2026-12-05', 'ended')).toBe(true);
    expect(shouldRollOver('2026-12-04', '2026-12-05', 'playing')).toBe(false);
    expect(shouldRollOver('2026-12-04', '2026-12-04', 'ended')).toBe(false);
  });
});

describe('getPuzzleNumber', () => {
  it('counts days from the 2026-09-15 epoch, starting at 1', () => {
    expect(getPuzzleNumber('2026-09-15')).toBe(1);
    expect(getPuzzleNumber('2026-09-16')).toBe(2);
    expect(getPuzzleNumber('2026-12-04')).toBe(81);
    expect(getPuzzleNumber('2027-09-15')).toBe(366);
  });
});

describe('buildInitialBoard', () => {
  it('is deterministic per date', () => {
    expect(buildInitialBoard(pool, DATE)).toEqual(buildInitialBoard(pool, DATE));
  });
  it('deals the first 8 pool pairs, complete, into all 16 cells', () => {
    const { board, poolIndex } = buildInitialBoard(pool, DATE);
    expect(poolIndex).toBe(GRID_SIZE / 2);
    expect(board).toHaveLength(GRID_SIZE);
    expect(board.every(Boolean)).toBe(true);
    for (let id = 0; id < 8; id++) {
      const first = board.find((c) => c.pairId === id && c.role === 'first');
      const second = board.find((c) => c.pairId === id && c.role === 'second');
      expect([first.word, second.word]).toEqual(pool[id]);
    }
  });
  it('handles a pool smaller than the grid', () => {
    const { board, poolIndex } = buildInitialBoard(pool.slice(0, 3), DATE);
    expect(poolIndex).toBe(3);
    expect(board.filter(Boolean)).toHaveLength(6);
  });
});

describe('saved state', () => {
  const fp = poolFingerprint(pool);
  const saved = {
    dateKey: DATE, fingerprint: fp, board: buildInitialBoard(pool, DATE).board, poolIndex: 9, score: 4,
    gameStatus: 'playing', timeLeft: 30, elapsedSeconds: 40, orphanQueue: [{ pairId: 8, word: 'X' }],
  };

  it('accepts a save for the same date and pool', () => {
    expect(parseSavedState(JSON.stringify(saved), DATE, fp)).toEqual(saved);
  });
  it('rejects missing, corrupt, other-day, or other-pool saves', () => {
    expect(parseSavedState(null, DATE, fp)).toBeNull();
    expect(parseSavedState('{not json', DATE, fp)).toBeNull();
    expect(parseSavedState('null', DATE, fp)).toBeNull();
    expect(parseSavedState(JSON.stringify(saved), '2026-12-05', fp)).toBeNull();
    expect(parseSavedState(JSON.stringify(saved), DATE, 'other')).toBeNull();
  });
  it('rejects corrupt shapes instead of crashing', () => {
    const bad = [
      { board: 'nope' },
      { board: saved.board.slice(1) },
      { board: [{ word: 5 }, ...saved.board.slice(1)] },
      { poolIndex: -1 },
      { poolIndex: 1e9 },
      { score: 'many' },
      { orphanQueue: [null] },
      { gameStatus: 'won' },
      { timeLeft: 'x' },
    ];
    for (const patch of bad) {
      expect(isValidSave({ ...saved, ...patch })).toBe(false);
      expect(parseSavedState(JSON.stringify({ ...saved, ...patch }), DATE, fp)).toBeNull();
    }
    expect(isValidSave(saved)).toBe(true);
    expect(isValidSave({ ...saved, orphanQueue: undefined, timeLeft: undefined })).toBe(true);
  });
  it('restoreGame fills defaults and resets transient UI state', () => {
    const g = restoreGame({ ...saved, orphanQueue: undefined, gameStatus: 'playing' });
    expect(g).toMatchObject({ poolIndex: 9, score: 4, orphanQueue: [], boardCleared: false, selectedIndex: null, timeBonusToken: 0, finishRecorded: false });
  });
  it('treats legacy ended saves (no finishRecorded flag) as already recorded', () => {
    expect(restoreGame({ ...saved, gameStatus: 'ended' }).finishRecorded).toBe(true);
    expect(restoreGame({ ...saved, gameStatus: 'ended', finishRecorded: false }).finishRecorded).toBe(false);
    expect(newGame(pool, DATE).finishRecorded).toBe(false);
  });
  it('fingerprint changes when the pool changes', () => {
    expect(poolFingerprint(pool)).not.toBe(poolFingerprint(pool.slice(1)));
  });
});

describe('selectCell', () => {
  it('keeps dateKey and finishRecorded through a match (saves depend on dateKey)', () => {
    const game = { ...newGame(pool, DATE), dateKey: DATE, finishRecorded: false };
    const b = game.board;
    let pick = null;
    b.forEach((x, i) => b.forEach((y, j) => { if (!pick && x && y && i !== j && isValidCompound(x.word, y.word)) pick = [i, j]; }));
    const after = selectCell(selectCell(game, pick[0], pool), pick[1], pool);
    expect(after.score).toBe(1);
    expect(after.dateKey).toBe(DATE);
    expect(after.finishRecorded).toBe(false);
  });
  const game = newGame(pool, DATE);
  const firstIdx = game.board.findIndex((c) => c.pairId === 0 && c.role === 'first');
  const secondIdx = game.board.findIndex((c) => c.pairId === 0 && c.role === 'second');

  it('selects, then cancels on a second tap of the same tile', () => {
    const s1 = selectCell(game, firstIdx, pool);
    expect(s1.selectedIndex).toBe(firstIdx);
    expect(selectCell(s1, firstIdx, pool).selectedIndex).toBeNull();
  });

  it('ignores empty slots', () => {
    const board = game.board.slice();
    board[0] = null;
    const g = { ...game, board };
    expect(selectCell(g, 0, pool)).toBe(g);
  });

  it('flashes wrong for reversed order, with no score change', () => {
    const next = selectCell(selectCell(game, secondIdx, pool), firstIdx, pool);
    expect(next.score).toBe(0);
    expect(next.wrongFlash).toEqual([secondIdx, firstIdx]);
    expect(next.flashToken).toBe(1);
    expect(next.board).toBe(game.board);
  });

  it('scores a correct pair and refills both slots', () => {
    const next = selectCell(selectCell(game, firstIdx, pool), secondIdx, pool, mulberry32(1));
    expect(next.score).toBe(1);
    expect(next.timeBonusToken).toBe(1);
    expect(next.correctToken).toBe(1);
    expect(next.correctFlash).toEqual([firstIdx, secondIdx]);
    expect(next.selectedIndex).toBeNull();
    expect(next.poolIndex).toBeGreaterThan(game.poolIndex);
    expect(next.board[firstIdx]).not.toBeNull();
    expect(next.board[secondIdx]).not.toBeNull();
    expect(next.boardCleared).toBe(false);
  });

  it('accepts a cross-pair compound (any real compound in the bank)', () => {
    const board = game.board.slice();
    board[0] = { word: 'BACK', pairId: 100, role: 'first' };
    board[1] = { word: 'FIRE', pairId: 101, role: 'second' };
    const next = selectCell(selectCell({ ...game, board }, 0, pool), 1, pool, mulberry32(2));
    expect(next.score).toBe(1);
  });

  // Fuzz: a player who always finds some valid move must never get stuck
  // while the pool still has pairs, and the board must stay well-formed.
  it('never soft-locks across many simulated games', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = mulberry32(seed);
      const date = new Date(Date.UTC(2026, 11, seed)).toISOString().slice(0, 10);
      const dayPool = selectDailyPool(date, POOL_SIZE);
      let g = newGame(dayPool, date);
      for (let move = 0; move < 200 && !g.boardCleared; move++) {
        const moves = [];
        g.board.forEach((a, i) => g.board.forEach((b, j) => {
          if (a && b && i !== j && isValidCompound(a.word, b.word)) moves.push([i, j]);
        }));
        if (moves.length === 0) {
          expect(g.poolIndex).toBeGreaterThanOrEqual(dayPool.length);
          break;
        }
        const [i, j] = moves[Math.floor(rng() * moves.length)];
        const before = g.score;
        g = selectCell(selectCell(g, i, dayPool, rng), j, dayPool, rng);
        expect(g.score).toBe(before + 1);
        expect(g.board).toHaveLength(GRID_SIZE);
        expect(hasMove(g.board) || g.poolIndex >= dayPool.length).toBe(true);
        for (const c of g.board) if (c) expect(c.pairId).toBeLessThan(g.poolIndex);
      }
    }
  });
});

describe('shuffleBoard', () => {
  it('keeps the same tiles and empty slots, clears selection', () => {
    const board = newGame(pool, DATE).board.slice();
    board[3] = null;
    const g = { ...newGame(pool, DATE), board, selectedIndex: 5 };
    const next = shuffleBoard(g, mulberry32(7));
    expect(next.selectedIndex).toBeNull();
    expect(next.board[3]).toBeNull();
    const words = (b) => b.filter(Boolean).map((c) => c.word).sort();
    expect(words(next.board)).toEqual(words(board));
    expect(next.score).toBe(g.score);
    expect(next.poolIndex).toBe(g.poolIndex);
  });
});

describe('findMissedIndices', () => {
  it('returns cells of pairs whose two dealt halves are both still on the board', () => {
    const board = [
      { word: 'A', pairId: 1, role: 'first' },
      null,
      { word: 'B', pairId: 1, role: 'second' },
      { word: 'C', pairId: 2, role: 'first' },
    ];
    expect(findMissedIndices(board)).toEqual([0, 2]);
    expect(findMissedIndices([null, null])).toEqual([]);
  });
});

describe('buildShareText', () => {
  it('formats a 0-star run with no stars line', () => {
    expect(buildShareText(81, 3, 45)).toBe('Tandem #81 🤝\n3 pairs in 45s');
  });
  it('uses singular "pair"', () => {
    expect(buildShareText(1, 1, 60)).toBe('Tandem #1 🤝\n1 pair in 1:00');
  });
  it('adds one star per tier', () => {
    expect(buildShareText(81, 12, 187)).toBe('Tandem #81 🤝\n12 pairs in 3:07\n⭐⭐⭐');
    expect(buildShareText(81, 8, 90)).toBe('Tandem #81 🤝\n8 pairs in 1:30\n⭐⭐');
  });
});
