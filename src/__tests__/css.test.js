import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

// CSS Modules hash keyframe names per file, so a module can only animate
// with keyframes defined in that same file. Global keyframes are invisible.
const SRC = join(__dirname, '..');
const KEYWORDS = new Set(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'infinite', 'both', 'forwards', 'backwards', 'alternate', 'none', 'normal']);

function animationNames(css) {
  const names = new Set();
  for (const m of css.matchAll(/animation(?:-name)?\s*:([^;}]+)/g)) {
    for (const part of m[1].split(',')) {
      for (const tok of part.trim().split(/\s+/)) {
        if (/^[a-zA-Z_][\w-]*$/.test(tok) && !KEYWORDS.has(tok) && !tok.startsWith('cubic')) names.add(tok);
      }
    }
  }
  return names;
}
const keyframes = (css) => new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));

const files = [
  join(SRC, 'index.css'),
  ...readdirSync(SRC).filter((f) => f.endsWith('.module.css')).map((f) => join(SRC, f)),
  ...readdirSync(join(SRC, 'components')).filter((f) => f.endsWith('.module.css')).map((f) => join(SRC, 'components', f)),
];

describe('CSS animations', () => {
  it.each(files)('every animation in %s has keyframes in the same file', (file) => {
    const css = readFileSync(file, 'utf8');
    const defined = keyframes(css);
    expect([...animationNames(css)].filter((n) => !defined.has(n))).toEqual([]);
  });
});
