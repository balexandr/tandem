import { describe, it, expect } from 'vitest';
import { computeRefill, rescueStranded, ensurePlayable } from '../utils/refill';
import { isValidCompound } from '../data/wordBank';

const pool = [['PAINT', 'BRUSH'], ['KEY', 'BOARD'], ['DOOR', 'BELL'], ['BOOK', 'SHELF']];
const tile = (word, pairId, role) => ({ word, pairId, role });

describe('computeRefill', () => {
  it('deals a whole fresh pair when nothing else is matchable', () => {
    const board = [tile('PAINT', 0, 'first'), tile('BRUSH', 0, 'second'), null, null];
    const out = computeRefill({ board, freedSlots: [0, 1], poolIndex: 1, orphanQueue: [], pool, random: () => 0 });
    expect(out.poolIndex).toBe(2);
    expect(out.board.slice(0, 2).map((c) => c.word).sort()).toEqual(['BOARD', 'KEY']);
    expect(out.orphanQueue).toEqual([]);
  });

  it('empties the freed slots once the pool is exhausted', () => {
    const board = [tile('PAINT', 0, 'first'), tile('BRUSH', 0, 'second')];
    const out = computeRefill({ board, freedSlots: [0, 1], poolIndex: pool.length, orphanQueue: [], pool });
    expect(out.board).toEqual([null, null]);
  });

  it('completes a queued orphan when no other complete pair exists', () => {
    const board = [tile('X', 9, 'first'), tile('Y', 9, 'second'), tile('KEY', 1, 'first'), null];
    const out = computeRefill({
      board, freedSlots: [0, 1], poolIndex: 2, orphanQueue: [{ pairId: 1, word: 'BOARD' }], pool, random: () => 0.99,
    });
    const words = out.board.filter(Boolean).map((c) => c.word);
    expect(words).toContain('BOARD');
    expect(out.orphanQueue.find((e) => e.pairId === 1)).toBeUndefined();
  });
});

describe('rescueStranded', () => {
  it('does nothing for a same-pair match', () => {
    const args = { board: [], freedSlots: [0, 1], matchedPairIds: [3, 3], poolIndex: 1, orphanQueue: [{ pairId: 3, word: 'Z' }], pool, isValidCompound };
    const out = rescueStranded(args);
    expect(out.orphanQueue).toBe(args.orphanQueue);
  });

  it('drops queued partners of matched words and re-rolls a dead leftover', () => {
    // Cross-match of pairs 5 and 6; ZZZ (pair 5) is left with no partner.
    const board = [null, null, tile('ZZZ', 5, 'first')];
    const out = rescueStranded({
      board, freedSlots: [0, 1], matchedPairIds: [5, 6], poolIndex: 0,
      orphanQueue: [{ pairId: 6, word: 'Q' }, { pairId: 7, word: 'R' }], pool, isValidCompound,
    });
    expect(out.board[2]).toEqual(tile('PAINT', 0, 'first'));
    expect(out.poolIndex).toBe(1);
    expect(out.orphanQueue).toEqual([{ pairId: 7, word: 'R' }, { pairId: 0, word: 'BRUSH' }]);
    expect(board[2].word).toBe('ZZZ'); // input untouched
  });
});

describe('ensurePlayable', () => {
  it('leaves a board with a valid move alone', () => {
    const board = [tile('KEY', 1, 'first'), tile('BOARD', 1, 'second')];
    const args = { board, freedSlots: [0, 1], poolIndex: 0, orphanQueue: [], pool, isValidCompound };
    expect(ensurePlayable(args).board).toBe(board);
  });

  it('forces a fresh complete pair into the freed slots when stuck', () => {
    const board = [tile('AAA', 4, 'first'), tile('BBB', 5, 'second'), tile('CCC', 6, 'first')];
    const out = ensurePlayable({
      board, freedSlots: [0, 1], poolIndex: 2, orphanQueue: [{ pairId: 4, word: 'X' }, { pairId: 6, word: 'Y' }], pool, isValidCompound,
    });
    expect(out.board.slice(0, 2)).toEqual([tile('DOOR', 2, 'first'), tile('BELL', 2, 'second')]);
    expect(out.poolIndex).toBe(3);
    expect(out.orphanQueue).toEqual([{ pairId: 6, word: 'Y' }]);
  });
});
