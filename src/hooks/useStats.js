import { useState, useCallback, useEffect } from 'react';
import { getTier } from '../utils/scoring';
import { syncStats, mergeStats } from '../lib/statsSync';
import { getTodayKey, addDays } from '../utils/game';

const STATS_KEY = 'tandem-stats';

export function getDefaultStats() {
  return {
    gamesPlayed: 0,
    currentStreak: 0,
    maxStreak: 0,
    bestScore: null,
    totalScore: 0,
    lastCompletedDate: null,
    distribution: [0, 0, 0, 0], // indexed by star tier 0-3
  };
}

const isCount = (n) => Number.isInteger(n) && n >= 0;
const isDateKey = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

// Saved stats merged over defaults, field by field: any corrupt or wrongly
// typed field falls back to its default instead of crashing the UI.
export function parseStats(raw) {
  const stats = getDefaultStats();
  let saved;
  try { saved = raw ? JSON.parse(raw) : null; } catch { return stats; }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return stats;
  for (const k of ['gamesPlayed', 'currentStreak', 'maxStreak', 'totalScore']) {
    if (isCount(saved[k])) stats[k] = saved[k];
  }
  if (isCount(saved.bestScore)) stats.bestScore = saved.bestScore;
  if (isDateKey(saved.lastCompletedDate)) stats.lastCompletedDate = saved.lastCompletedDate;
  if (Array.isArray(saved.distribution) && saved.distribution.length === 4 && saved.distribution.every(isCount)) {
    stats.distribution = [...saved.distribution];
  }
  return stats;
}

// A streak only survives if the last finished day is today or yesterday
// (ET). Otherwise show 0 rather than a stale number. maxStreak is untouched.
export function refreshStreak(stats, todayKey) {
  const last = stats.lastCompletedDate;
  if (!last || stats.currentStreak === 0) return stats;
  if (last === todayKey || last === addDays(todayKey, -1)) return stats;
  return { ...stats, currentStreak: 0 };
}

function loadStats() {
  let stored;
  try { stored = localStorage.getItem(STATS_KEY); } catch { return getDefaultStats(); }
  const parsed = parseStats(stored);
  const stats = refreshStreak(parsed, getTodayKey());
  if (stats !== parsed) saveStats(stats);
  return stats;
}

function saveStats(stats) {
  try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch {}
}

export function isConsecutiveDay(dateA, dateB) {
  if (!dateA || !dateB) return false;
  const diff = Math.abs(new Date(dateB) - new Date(dateA));
  return diff >= 86400000 && diff < 172800000;
}

// Pure stats update for one finished run. Recording the same date twice
// is a no-op.
export function applyGameResult(prev, dateKey, score) {
  if (prev.lastCompletedDate === dateKey) return prev;
  const streakContinues = isConsecutiveDay(prev.lastCompletedDate, dateKey) || prev.gamesPlayed === 0;
  const currentStreak = streakContinues ? prev.currentStreak + 1 : 1;
  const distribution = [...prev.distribution];
  distribution[getTier(score)] += 1;
  return {
    ...prev,
    gamesPlayed: prev.gamesPlayed + 1,
    totalScore: prev.totalScore + score,
    lastCompletedDate: dateKey,
    bestScore: prev.bestScore === null || score > prev.bestScore ? score : prev.bestScore,
    currentStreak,
    maxStreak: Math.max(prev.maxStreak, currentStreak),
    distribution,
  };
}

export function useStats() {
  const [stats, setStats] = useState(loadStats);

  // Signed in: fold in this game's account history so streaks follow the
  // player across devices (hub STATS_SYNC_DESIGN.md).
  useEffect(() => {
    let live = true;
    syncStats('tandem').then((server) => {
      if (!live || !server) return;
      setStats((prev) => {
        const next = mergeStats(prev, server);
        if (next !== prev) saveStats(next);
        return next;
      });
    });
    return () => { live = false; };
  }, []);

  const recordGame = useCallback((dateKey, score) => {
    setStats((prev) => {
      const next = applyGameResult(prev, dateKey, score);
      if (next !== prev) saveStats(next);
      return next;
    });
  }, []);

  return { stats, recordGame };
}
