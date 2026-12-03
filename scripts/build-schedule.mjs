#!/usr/bin/env node
// Builds src/data/schedule.json: the first HEAD_SIZE pairs of each day's
// pool, chosen with memory of earlier days so pairs rest before coming
// back. Before this existed every day was an independent shuffle, so the
// 8 opening pairs repeated about every 9 days (sometimes the next day).
// selectDailyPool() serves the scheduled pairs first, then fills the rest
// of the 130-pair pool the old way (skipping words already used that day).
//
// Only ADDS dates after the last scheduled one, so a day that may already
// have been played never changes.
// Usage: node scripts/build-schedule.mjs --to=YYYY-MM-DD [--from=YYYY-MM-DD]
//        [--seed-history=path/to/pools.json]
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { WORD_BANK, EASY_PAIRS, mulberry32, seedFromString } from '../src/data/wordBank.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '..', 'src', 'data', 'schedule.json');

const HEAD_SIZE = 40;          // pairs per day chosen with cross-day memory
const OPENING = 8;             // first 8 come from EASY_PAIRS
const OPENING_REST = 21;       // days an easy pair rests before reuse
const PAIR_REST = 120;         // days any head pair rests before reuse
const WORD_REST = 2;           // days a head word rests (no word two days running)

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));
const schedule = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};

const key = ([a, b]) => `${a}|${b}`;
const dayNum = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86400000);
const lastPair = new Map();
const lastWord = new Map();
const uses = new Map();
const record = (pairs, dn) => {
  for (const p of pairs) {
    lastPair.set(key(p), dn);
    uses.set(key(p), (uses.get(key(p)) || 0) + 1);
    for (const w of p) lastWord.set(w, dn);
  }
};
// Seed memory from what players actually saw before the schedule began.
if (args['seed-history']) {
  const hist = JSON.parse(readFileSync(args['seed-history'], 'utf8'));
  for (const d of Object.keys(hist).sort()) record(hist[d].slice(0, HEAD_SIZE), dayNum(d));
}
for (const d of Object.keys(schedule).sort()) record(schedule[d].map((s) => s.split('|')), dayNum(d));

function pick(candidates, n, dn, rng, pairRest, usedWords) {
  const chosen = [];
  for (let relax = 0; relax <= 4 && chosen.length < n; relax++) {
    const rest = Math.floor(pairRest * (1 - relax / 4));
    const wordRest = relax >= 3 ? 0 : WORD_REST;
    const pool = candidates.filter(([a, b]) => {
      if (usedWords.has(a) || usedWords.has(b)) return false;
      const lp = lastPair.get(key([a, b]));
      if (lp !== undefined && dn - lp < rest) return false;
      for (const w of [a, b]) { const lw = lastWord.get(w); if (lw !== undefined && dn - lw < wordRest) return false; }
      return true;
    });
    // Weighted shuffle: least-used pairs first, random within that.
    const scored = pool.map((p) => ({ p, s: rng() / (1 + (uses.get(key(p)) || 0)) }));
    scored.sort((x, y) => y.s - x.s);
    for (const { p } of scored) {
      if (chosen.length >= n) break;
      if (usedWords.has(p[0]) || usedWords.has(p[1])) continue;
      usedWords.add(p[0]); usedWords.add(p[1]);
      chosen.push(p);
    }
  }
  return chosen;
}

const lastScheduled = Object.keys(schedule).sort().at(-1);
const start = lastScheduled
  ? new Date(dayNum(lastScheduled) * 86400000 + 86400000)
  : new Date(`${args.from}T00:00:00Z`);
const end = new Date(`${args.to}T00:00:00Z`);
let added = 0;
for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
  const dateKey = d.toISOString().slice(0, 10);
  const dn = dayNum(dateKey);
  const rng = mulberry32(seedFromString(`schedule:${dateKey}`));
  const usedWords = new Set();
  const opening = pick(EASY_PAIRS, OPENING, dn, rng, OPENING_REST, usedWords);
  const rest = pick(WORD_BANK, HEAD_SIZE - opening.length, dn, rng, PAIR_REST, usedWords);
  const head = [...opening, ...rest];
  if (opening.length !== OPENING || head.length !== HEAD_SIZE) throw new Error(`Could not fill ${dateKey}`);
  schedule[dateKey] = head.map(key);
  record(head, dn);
  added++;
}
writeFileSync(OUT, JSON.stringify(schedule) + '\n');
console.log(`Added ${added} scheduled days (${start.toISOString().slice(0, 10)} to ${args.to}) -> ${OUT}`);
