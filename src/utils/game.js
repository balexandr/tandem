// Pure game logic for Tandem (no React, no localStorage), so the hook in
// hooks/useGameState.js stays thin and everything here is unit-testable.
import { seedFromString, mulberry32, shuffleInPlace, isValidCompound } from '../data/wordBank';
import { getTier, formatElapsed } from './scoring';
import { computeRefill, rescueStranded, ensurePlayable } from './refill';

export const EPOCH = '2026-09-15';
export const GRID_SIZE = 16; // 4x4 = 8 live pairs at once
export const GAME_SECONDS = 60;
// Comfortably under the bank's measured per-day ceiling (~138-147 pairs,
// limited by word reuse across pairs). See GAME_DESIGN.md "Time bonus".
export const POOL_SIZE = 130;
export const TIME_BONUS_SECONDS = 15;

// Puzzle day rolls over at midnight America/New_York for every player.
export function getTodayKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now);
}

// Shift a YYYY-MM-DD key by whole days (calendar math, no timezone).
export function addDays(dateKey, days) {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Milliseconds until the next puzzle (next midnight America/New_York),
// whatever the viewer's own timezone. ET midnight is 04:00 or 05:00 UTC
// (EDT/EST); DST changes happen at 2am, never at midnight.
export function msUntilNextEtMidnight(now = new Date()) {
  const nextKey = addDays(getTodayKey(now), 1);
  const base = Date.parse(`${nextKey}T00:00:00Z`);
  for (const offsetHours of [4, 5]) {
    const t = base + offsetHours * 3600000;
    if (getTodayKey(new Date(t)) === nextKey && getTodayKey(new Date(t - 1)) !== nextKey) {
      return t - now.getTime();
    }
  }
  return base + 5 * 3600000 - now.getTime(); // unreachable for America/New_York
}

// Roll the open tab over to a new day's puzzle, but never mid-run: a run
// that started before midnight finishes (and is recorded) on its own day.
export function shouldRollOver(currentKey, nowKey, gameStatus) {
  return nowKey !== currentKey && gameStatus !== 'playing';
}

export function getPuzzleNumber(dateKey) {
  return Math.floor((new Date(dateKey) - new Date(EPOCH)) / 86400000) + 1;
}

// Deterministic starting board: same pool + same layout for every player on
// a given date. Later refill placement is cosmetic and uses Math.random.
export function buildInitialBoard(pool, dateKey) {
  const rng = mulberry32(seedFromString(`${dateKey}:layout`));
  const slots = shuffleInPlace(Array.from({ length: GRID_SIZE }, (_, i) => i), rng);

  const board = new Array(GRID_SIZE).fill(null);
  const pairsToPlace = Math.min(GRID_SIZE / 2, pool.length);
  for (let pairId = 0; pairId < pairsToPlace; pairId++) {
    const [first, second] = pool[pairId];
    const slotA = slots[pairId * 2];
    const slotB = slots[pairId * 2 + 1];
    const firstGetsA = rng() < 0.5;
    board[firstGetsA ? slotA : slotB] = { word: first, pairId, role: 'first' };
    board[firstGetsA ? slotB : slotA] = { word: second, pairId, role: 'second' };
  }
  return { board, poolIndex: pairsToPlace };
}

// Content fingerprint of the day's pool, so a save made before a wordBank
// edit never carries over onto a different pool.
export function poolFingerprint(pool) {
  return String(seedFromString(JSON.stringify(pool)));
}

function makeGame({ board, poolIndex, score = 0, orphanQueue = [], boardCleared = false, finishRecorded = false }) {
  return {
    board,
    poolIndex,
    score,
    selectedIndex: null,
    wrongFlash: [],
    flashToken: 0,
    correctFlash: [],
    correctToken: 0,
    orphanQueue,
    timeBonusToken: 0,
    boardCleared,
    // Set once the end-of-run side effects (stats, history, leaderboard
    // submit, share-all cookie) have fired, so a reload never repeats them.
    finishRecorded,
  };
}

export function newGame(pool, dateKey) {
  return makeGame(buildInitialBoard(pool, dateKey));
}

export function restoreGame(saved) {
  return makeGame({
    board: saved.board,
    poolIndex: saved.poolIndex,
    score: saved.score,
    orphanQueue: saved.orphanQueue || [],
    boardCleared: saved.boardCleared || false,
    // Saves from before this flag existed: an ended run was already recorded.
    finishRecorded: saved.finishRecorded ?? saved.gameStatus === 'ended',
  });
}

const isNonNegInt = (n) => Number.isInteger(n) && n >= 0;
const isOptionalNonNegInt = (n) => n === undefined || isNonNegInt(n);
const isTile = (c) => c === null || (
  c && typeof c === 'object' && typeof c.word === 'string' && isNonNegInt(c.pairId)
  && (c.role === 'first' || c.role === 'second')
);

// Shape check for a parsed save, so a corrupt or hand-edited value falls
// back to a fresh game instead of crashing the board.
export function isValidSave(saved) {
  if (!saved || typeof saved !== 'object') return false;
  if (!Array.isArray(saved.board) || saved.board.length !== GRID_SIZE || !saved.board.every(isTile)) return false;
  if (!isNonNegInt(saved.poolIndex) || saved.poolIndex > POOL_SIZE) return false;
  if (!isNonNegInt(saved.score)) return false;
  if (saved.orphanQueue !== undefined && !(Array.isArray(saved.orphanQueue)
    && saved.orphanQueue.every((e) => e && typeof e.word === 'string' && isNonNegInt(e.pairId)))) return false;
  if (saved.gameStatus !== undefined && !['ready', 'playing', 'ended'].includes(saved.gameStatus)) return false;
  return isOptionalNonNegInt(saved.timeLeft) && isOptionalNonNegInt(saved.elapsedSeconds);
}

// Returns the saved object only if it is well-formed and belongs to
// today's date and pool.
export function parseSavedState(raw, dateKey, fingerprint) {
  try {
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || saved.dateKey !== dateKey) return null;
    if (saved.fingerprint !== fingerprint) return null;
    return isValidSave(saved) ? saved : null;
  } catch { return null; }
}

// One tap on board cell `index`. First tap selects, tapping the same tile
// again cancels, second tap on another tile either matches (any real
// compound in WORD_BANK, in order) or flashes wrong.
export function selectCell(prev, index, pool, random = Math.random) {
  const cell = prev.board[index];
  if (!cell) return prev; // empty slot (pool exhausted)
  if (prev.selectedIndex === null) return { ...prev, selectedIndex: index };
  if (prev.selectedIndex === index) return { ...prev, selectedIndex: null };

  const firstCell = prev.board[prev.selectedIndex];
  if (!isValidCompound(firstCell.word, cell.word)) {
    return {
      ...prev,
      selectedIndex: null,
      wrongFlash: [prev.selectedIndex, index],
      flashToken: prev.flashToken + 1,
    };
  }

  const freedSlots = [prev.selectedIndex, index];
  const refilled = computeRefill({
    board: prev.board,
    freedSlots,
    poolIndex: prev.poolIndex,
    orphanQueue: prev.orphanQueue,
    pool,
    random,
  });
  // A cross-pair match can strand each word's dealt partner. See refill.js.
  const rescued = rescueStranded({
    board: refilled.board,
    freedSlots,
    matchedPairIds: [firstCell.pairId, cell.pairId],
    poolIndex: refilled.poolIndex,
    orphanQueue: refilled.orphanQueue,
    pool,
    isValidCompound,
  });
  // Never leave the board with no possible move while pairs remain.
  const { board, poolIndex, orphanQueue } = ensurePlayable({ ...rescued, freedSlots, pool, isValidCompound });

  // Spread prev so fields this function doesn't own (dateKey, finishRecorded)
  // survive a match. Dropping dateKey stopped every save after the first match.
  return {
    ...prev,
    board,
    poolIndex,
    orphanQueue,
    score: prev.score + 1,
    selectedIndex: null,
    wrongFlash: [],
    flashToken: prev.flashToken,
    correctFlash: freedSlots,
    correctToken: prev.correctToken + 1,
    timeBonusToken: prev.timeBonusToken + 1,
    // Pool fully drawn and nothing left on the board: every pair found.
    boardCleared: board.every((c) => c === null),
  };
}

// Rearranges only the tiles currently on the board: same pairs, same score,
// same pool/orphanQueue. Cosmetic, so it uses Math.random by default.
export function shuffleBoard(prev, random = Math.random) {
  const filledSlots = [];
  prev.board.forEach((cell, i) => { if (cell) filledSlots.push(i); });
  const values = shuffleInPlace(filledSlots.map((i) => prev.board[i]), random);
  const board = prev.board.slice();
  filledSlots.forEach((slot, k) => { board[slot] = values[k]; });
  return { ...prev, board, selectedIndex: null };
}

// Cells of pairs DEALT together (same pairId) still both on the board when
// time runs out. Deliberately not "any valid compound on the board": with a
// dense bank that lit up nearly every tile and stopped meaning anything.
export function findMissedIndices(board) {
  const cellsByPairId = new Map();
  board.forEach((cell, i) => {
    if (!cell) return;
    if (!cellsByPairId.has(cell.pairId)) cellsByPairId.set(cell.pairId, []);
    cellsByPairId.get(cell.pairId).push(i);
  });
  const missed = [];
  for (const indices of cellsByPairId.values()) {
    if (indices.length === 2) missed.push(...indices);
  }
  return missed;
}

export function buildShareText(puzzleNumber, score, elapsedSeconds) {
  const tier = getTier(score);
  const pairWord = score === 1 ? 'pair' : 'pairs';
  const lines = [`Tandem #${puzzleNumber} 🤝`, `${score} ${pairWord} in ${formatElapsed(elapsedSeconds)}`];
  // No stars line at all for a 0-star run; a dash there reads as an error.
  if (tier > 0) lines.push('⭐'.repeat(tier));
  return lines.join('\n');
}
