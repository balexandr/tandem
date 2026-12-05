// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StrictMode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { useGameState } from '../hooks/useGameState';
import { selectDailyPool } from '../data/wordBank';
import { POOL_SIZE, newGame, selectCell, poolFingerprint, buildInitialBoard } from '../utils/game';

const STORAGE_KEY = 'tandem-game-state';
const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY));

function pairIndices(board) {
  const first = board.findIndex((c) => c && c.pairId === 0 && c.role === 'first');
  const second = board.findIndex((c) => c && c.pairId === 0 && c.role === 'second');
  return [first, second];
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-04T20:00:00Z')); // 3pm ET
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useGameState', () => {
  it('deals today\'s board and persists it', () => {
    const { result } = renderHook(() => useGameState());
    expect(result.current.dateKey).toBe('2026-12-04');
    expect(result.current.puzzleNumber).toBe(81);
    expect(result.current.board).toEqual(newGame(selectDailyPool('2026-12-04', POOL_SIZE), '2026-12-04').board);
    expect(saved().dateKey).toBe('2026-12-04');
  });

  it('falls back to a fresh game when the save is corrupt', () => {
    const pool = selectDailyPool('2026-12-04', POOL_SIZE);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      dateKey: '2026-12-04', fingerprint: poolFingerprint(pool), board: 'garbage', poolIndex: 3, score: 1,
    }));
    const { result } = renderHook(() => useGameState());
    expect(result.current.board).toEqual(buildInitialBoard(pool, '2026-12-04').board);
    expect(result.current.score).toBe(0);
  });

  it('rolls over to the new day\'s fresh puzzle when the tab stays open past midnight ET', () => {
    const { result } = renderHook(() => useGameState());
    vi.setSystemTime(new Date('2026-12-05T05:00:10Z'));
    act(() => { vi.advanceTimersByTime(30000); });
    expect(result.current.dateKey).toBe('2026-12-05');
    expect(result.current.gameStatus).toBe('ready');
    expect(result.current.score).toBe(0);
    expect(result.current.board).toEqual(newGame(selectDailyPool('2026-12-05', POOL_SIZE), '2026-12-05').board);
    expect(saved().dateKey).toBe('2026-12-05');
    expect(saved().board).toEqual(result.current.board);
  });

  it('does not roll over in the middle of a run', () => {
    const { result } = renderHook(() => useGameState());
    act(() => { result.current.handleCellClick(0); });
    expect(result.current.gameStatus).toBe('playing');
    vi.setSystemTime(new Date('2026-12-05T05:00:10Z'));
    act(() => { vi.advanceTimersByTime(30000); });
    expect(result.current.dateKey).toBe('2026-12-04');
  });

  it('persists finishRecorded so end-of-run effects never repeat on reload', () => {
    const first = renderHook(() => useGameState());
    expect(first.result.current.finishRecorded).toBe(false);
    act(() => { first.result.current.markFinishRecorded(); });
    expect(saved().finishRecorded).toBe(true);
    first.unmount();
    const second = renderHook(() => useGameState());
    expect(second.result.current.finishRecorded).toBe(true);
  });

  it('computes a match once under StrictMode (no randomness inside a state updater)', () => {
    const pool = selectDailyPool('2026-12-04', POOL_SIZE);
    const game = newGame(pool, '2026-12-04');
    const [a, b] = pairIndices(game.board);
    let direct = 0;
    const expected = selectCell(selectCell(game, a, pool), b, pool, () => { direct += 1; return 0.37; });

    const { result } = renderHook(() => useGameState(), { wrapper: StrictMode });
    act(() => { result.current.handleCellClick(a); });
    let calls = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => { calls += 1; return 0.37; });
    act(() => { result.current.handleCellClick(b); });
    expect(calls).toBe(direct);
    expect(result.current.board).toEqual(expected.board);
    expect(result.current.score).toBe(1);
  });
});
