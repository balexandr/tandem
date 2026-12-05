import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { selectDailyPool } from '../data/wordBank';
import {
  GRID_SIZE, GAME_SECONDS, POOL_SIZE, TIME_BONUS_SECONDS,
  getTodayKey, getPuzzleNumber, poolFingerprint, newGame, restoreGame, parseSavedState, shouldRollOver,
  selectCell, shuffleBoard, findMissedIndices, buildShareText,
} from '../utils/game';

const STORAGE_KEY = 'tandem-game-state';
const ROLLOVER_CHECK_MS = 30000;

function loadState(dateKey, fingerprint) {
  try {
    return parseSavedState(localStorage.getItem(STORAGE_KEY), dateKey, fingerprint);
  } catch { return null; }
}

function saveState(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

export function useGameState() {
  const [dateKey, setDateKey] = useState(getTodayKey);
  const puzzleNumber = getPuzzleNumber(dateKey);

  const pool = useMemo(() => selectDailyPool(dateKey, POOL_SIZE), [dateKey]);
  const fingerprint = useMemo(() => poolFingerprint(pool), [pool]);

  // Shape: see makeGame in utils/game.js, plus the dateKey it was loaded for.
  const [game, setGame] = useState(null);
  const [gameStatus, setGameStatus] = useState('ready'); // ready | playing | ended
  const [timeLeft, setTimeLeft] = useState(GAME_SECONDS);
  // Counts up while timeLeft counts down: matches extend the clock, so the
  // share text and result screen report how long the run actually took.
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [initialized, setInitialized] = useState(false);

  const timerRef = useRef(null);
  // Latest game, kept in sync with every update. Moves are computed from it
  // OUTSIDE a state updater: refill and shuffle use Math.random, and React
  // StrictMode double-invokes updaters, which made dev runs nondeterministic.
  const gameRef = useRef(null);
  const updateGame = useCallback((fn) => {
    const prev = gameRef.current;
    if (!prev) return;
    const next = fn(prev);
    if (next === prev) return;
    gameRef.current = next;
    setGame(next);
  }, []);
  const replaceGame = useCallback((next) => {
    gameRef.current = next;
    setGame(next);
  }, []);

  // Last timeBonusToken a bonus was applied for, so the effect below never
  // double-applies on a re-render.
  const appliedTimeBonusToken = useRef(0);

  // Restore this day's in-progress or finished attempt, else deal a fresh
  // board. One attempt per day: an 'ended' save restores the frozen result.
  // Also re-runs when the tab rolls over to a new day (see below).
  useEffect(() => {
    const saved = loadState(dateKey, fingerprint);
    appliedTimeBonusToken.current = 0;
    if (saved) {
      replaceGame({ ...restoreGame(saved), dateKey });
      setGameStatus(saved.gameStatus || 'ready');
      setTimeLeft(saved.timeLeft ?? GAME_SECONDS);
      setElapsedSeconds(saved.elapsedSeconds ?? 0);
    } else {
      replaceGame({ ...newGame(pool, dateKey), dateKey });
      setGameStatus('ready');
      setTimeLeft(GAME_SECONDS);
      setElapsedSeconds(0);
    }
    setInitialized(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey, fingerprint]);

  // Midnight ET rollover while the tab stays open: switch to the new day's
  // puzzle once no run is in progress.
  useEffect(() => {
    const check = () => {
      const nowKey = getTodayKey();
      if (shouldRollOver(dateKey, nowKey, gameStatus)) setDateKey(nowKey);
    };
    const interval = setInterval(check, ROLLOVER_CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, [dateKey, gameStatus]);

  // Countdown starts on the first tap ('playing'), not on load.
  useEffect(() => {
    if (gameStatus !== 'playing') { clearInterval(timerRef.current); return; }
    timerRef.current = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timerRef.current);
          setGameStatus('ended');
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [gameStatus]);

  // Clear a wrong-pair flash a moment after it's set.
  useEffect(() => {
    if (!game || game.wrongFlash.length === 0) return;
    const t = setTimeout(() => {
      updateGame((prev) => (prev.wrongFlash.length ? { ...prev, wrongFlash: [] } : prev));
    }, 400);
    return () => clearTimeout(t);
  }, [game && game.flashToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear a correct-match glow a moment after it's set. The board swap
  // already happened in handleCellClick; this only clears the CSS flag.
  useEffect(() => {
    if (!game || game.correctFlash.length === 0) return;
    const t = setTimeout(() => {
      updateGame((prev) => (prev.correctFlash.length ? { ...prev, correctFlash: [] } : prev));
    }, 420);
    return () => clearTimeout(t);
  }, [game && game.correctToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Apply the +15s time bonus (and any board-cleared early end) exactly
  // once per match, driven by the committed timeBonusToken.
  useEffect(() => {
    if (!game) return;
    if (game.timeBonusToken > appliedTimeBonusToken.current) {
      appliedTimeBonusToken.current = game.timeBonusToken;
      setTimeLeft((t) => t + TIME_BONUS_SECONDS);
      if (game.boardCleared) setGameStatus('ended');
    }
  }, [game && game.timeBonusToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist every relevant change. Skips the one commit after a day
  // rollover where `game` still holds the previous day's board.
  useEffect(() => {
    if (!initialized || !game || game.dateKey !== dateKey) return;
    saveState({
      dateKey,
      fingerprint,
      board: game.board,
      poolIndex: game.poolIndex,
      orphanQueue: game.orphanQueue,
      score: game.score,
      gameStatus,
      timeLeft,
      elapsedSeconds,
      boardCleared: game.boardCleared,
      finishRecorded: game.finishRecorded,
    });
  }, [initialized, game, gameStatus, timeLeft, elapsedSeconds, dateKey, fingerprint]);

  const handleCellClick = useCallback((index) => {
    if (gameStatus === 'ended') return;
    updateGame((prev) => selectCell(prev, index, pool));
    setGameStatus((s) => (s === 'ready' ? 'playing' : s));
  }, [gameStatus, pool, updateGame]);

  const handleShuffle = useCallback(() => {
    if (gameStatus === 'ended') return;
    updateGame(shuffleBoard);
  }, [gameStatus, updateGame]);

  const markFinishRecorded = useCallback(() => {
    updateGame((prev) => (prev.finishRecorded ? prev : { ...prev, finishRecorded: true }));
  }, [updateGame]);

  const missedIndices = useMemo(
    () => (gameStatus === 'ended' && game ? findMissedIndices(game.board) : []),
    [gameStatus, game],
  );

  const generateShareText = useCallback(() => {
    if (!game || gameStatus !== 'ended') return '';
    return buildShareText(puzzleNumber, game.score, elapsedSeconds);
  }, [game, gameStatus, puzzleNumber, elapsedSeconds]);

  return {
    dateKey,
    puzzleNumber,
    initialized,
    board: game?.board ?? new Array(GRID_SIZE).fill(null),
    selectedIndex: game?.selectedIndex ?? null,
    wrongFlash: game?.wrongFlash ?? [],
    correctFlash: game?.correctFlash ?? [],
    score: game?.score ?? 0,
    gameStatus,
    timeLeft,
    elapsedSeconds,
    timeBonusToken: game?.timeBonusToken ?? 0,
    boardCleared: game?.boardCleared ?? false,
    finishRecorded: game?.finishRecorded ?? false,
    markFinishRecorded,
    handleCellClick,
    handleShuffle,
    missedIndices,
    generateShareText,
  };
}
