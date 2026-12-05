# Tandem: Daily Word Pair Sprint

A daily word game: tap two words that pair up into a real compound, in
order, before the clock runs out. Live at
[tandem.noodlegames.co](https://tandem.noodlegames.co).

Part of the [NoodleGames](https://noodlegames.co) family.

## How to play

Tap a word, then tap the one that pairs with it: PENCIL, then CASE.
Order matters, same as the words in a real compound.

- The 60-second clock starts on your first tap.
- Right pair: both tiles clear, new words take their place, and you get
  **+15 seconds**, so a strong run can last well past a minute. Any real
  compound in the word bank counts, not only the pair a tile was dealt with.
- Wrong pair: a quick red flash, no penalty.
- **Shuffle** rearranges the tiles on the board for free (same tiles, same score).
- When time runs out, pairs that were sitting on the board unmatched glow
  for a moment before the result screen.
- One attempt per day, same word set for everyone, resets at midnight ET.

## Scoring and sharing

Score is pairs found. Stars: 4+ pairs = 1, 8+ = 2, 12+ = 3. The result
screen shares text like:

```
Tandem #81 🤝
12 pairs in 3:07
⭐⭐⭐
```

Sharing uses the native share sheet (text message etc.) or copies to the
clipboard. Once you've finished any NoodleGame today, a **Share all
completed** button appears in the footer.

## Leaderboards

Supabase-backed (optional: without `VITE_SUPABASE_URL` /
`VITE_SUPABASE_ANON_KEY` the game runs fully offline).

- **Today**: top 3 by pairs, faster time breaks ties; enter initials once.
- **All-Time**: signed-in players only (sign-in happens on the hub);
  scores submit automatically after each run.

## Development

```sh
npm install
cp .env.example .env   # optional, for leaderboards
npm run dev            # local dev server
npm test               # Vitest unit tests
npm run build          # production build to dist/
npm run preview        # serve the build locally
npm run deploy         # build + publish dist/ to GitHub Pages
```

## Puzzle data

- `src/data/wordBank.js`: `WORD_BANK` (~3,000 fact-checked compound pairs),
  `EASY_PAIRS` (recognizable openers), and `selectDailyPool(dateKey, count)`,
  which deterministically builds each day's 130-pair pool with no word
  reused within a day.
- `src/data/schedule.json`: the first 40 pairs of each day, chosen with
  cross-day memory so pairs rest before repeating. Extend it with:

  ```sh
  node scripts/build-schedule.mjs --to=YYYY-MM-DD
  ```

  It only appends days after the last scheduled one, so already-played
  days never change (a test pins known days' pools).
- `node scripts/generate-og-image.mjs` regenerates `public/og-image.png`.

## Project structure

```
src/
  App.jsx                 header, status bar, footer, modals
  hooks/useGameState.js   timer, persistence, wiring around utils/game.js
  hooks/useStats.js       local stats + streaks
  utils/game.js           pure game logic: date key, puzzle number, board, moves, share text
  utils/refill.js         post-match refill (no-soft-lock guarantees)
  utils/scoring.js        star tiers, time formatting
  utils/share.js          share sheet / clipboard helper
  utils/shareAll.js       cross-game "Share all" (shared across the suite)
  utils/leaderboard*.js   leaderboard client + Tandem's score mapping
  lib/                    Supabase client, auth, play history (shared across the suite)
  components/             grid, result, stats, how-to-play, leaderboard, icons
  data/                   word bank + daily schedule
  __tests__/              Vitest suites
scripts/                  schedule + OG image generators
```

Design history and tuning notes live in `GAME_DESIGN.md`.

Stack: React 19, Vite, CSS Modules, localStorage, Supabase, GitHub Pages.
