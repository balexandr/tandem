import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { shareOrCopy } from '../utils/share';
import { recordTodayShare, getCompletedTodayCount, buildShareAllText, nextUnfinished, TOTAL_GAMES } from '../utils/shareAll';

afterEach(() => vi.unstubAllGlobals());

describe('shareOrCopy', () => {
  beforeEach(() => vi.stubGlobal('window', { location: { host: 'tandem.noodlegames.co' } }));
  it('uses the native share sheet when available, with the game link', async () => {
    const share = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { share, clipboard: { writeText: vi.fn() } });
    expect(await shareOrCopy('hi')).toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'hi\nPlay at tandem.noodlegames.co today' });
  });
  it('links Share All text to the hub, never twice', async () => {
    const share = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { share });
    await shareOrCopy('Noodle Games: 2/12 solved today 🍜\n\nx');
    expect(share.mock.calls[0][0].text).toBe('Noodle Games: 2/12 solved today 🍜\n\nx\nPlay at noodlegames.co today');
    await shareOrCopy('hi\nPlay at tandem.noodlegames.co today');
    expect(share.mock.calls[1][0].text).toBe('hi\nPlay at tandem.noodlegames.co today');
  });
  it('falls back to the clipboard when sharing is cancelled or missing', async () => {
    const writeText = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new Error('cancel')), clipboard: { writeText } });
    expect(await shareOrCopy('hi')).toBe('copied');
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await shareOrCopy('yo')).toBe('copied');
    expect(writeText).toHaveBeenCalledTimes(2);
  });
});

describe('shareAll (cross-game cookie)', () => {
  beforeEach(() => {
    // Minimal cookie jar: setter stores name=value, getter joins them.
    const jar = new Map();
    vi.stubGlobal('window', { location: { hostname: 'localhost' } });
    vi.stubGlobal('document', {
      get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); },
      set cookie(str) { const [kv] = str.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); },
    });
  });

  it('nextUnfinished skips the current game and finished ones, wraps, and ends at null', () => {
    // Roster order: ... realm, tandem, sway, tumble, taper, splice (wraps to pathways)
    expect(nextUnfinished('2026-12-04', 'tandem')).toEqual({ id: 'sway', label: 'Sway', url: 'https://sway.noodlegames.co' });
    recordTodayShare('sway', '2026-12-04', 'x');
    expect(nextUnfinished('2026-12-04', 'tandem').id).toBe('tumble');
    expect(nextUnfinished('2026-12-04', 'splice').id).toBe('pathways');
    for (const id of ['pathways', 'quill', 'chainlink', 'sequence', 'knot', 'hunch', 'realm', 'tumble', 'taper', 'splice']) recordTodayShare(id, '2026-12-04', 'x');
    expect(nextUnfinished('2026-12-04', 'tandem')).toBe(null);
  });

  it('counts and stitches today\'s results in roster order', () => {
    expect(getCompletedTodayCount('2026-12-04')).toBe(0);
    expect(buildShareAllText('2026-12-04')).toBe('');
    recordTodayShare('tandem', '2026-12-04', 'Tandem #81 🤝\n3 pairs in 45s');
    recordTodayShare('knot', '2026-12-04', 'Knot result');
    recordTodayShare('quill', '2026-12-03', 'yesterday');
    expect(getCompletedTodayCount('2026-12-04')).toBe(2);
    expect(buildShareAllText('2026-12-04')).toBe(
      `Noodle Games: 2/${TOTAL_GAMES} solved today 🍜\n\nKnot result\n\nTandem #81 🤝\n3 pairs in 45s`,
    );
  });
  it('ignores empty text', () => {
    recordTodayShare('tandem', '2026-12-04', '');
    expect(getCompletedTodayCount('2026-12-04')).toBe(0);
  });
});
