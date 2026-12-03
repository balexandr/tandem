import { useLayoutEffect, useRef } from 'react';
import styles from './TandemGrid.module.css';

// Exact fit, after the CSS estimate: any word still wider than its tile
// (real letter widths vary by font) gets its font scaled down to fit.
function fitWords(grid) {
  if (!grid) return;
  for (const span of grid.querySelectorAll(`.${styles.word}`)) {
    span.style.fontSize = '';
    const tile = span.parentElement;
    const cs = getComputedStyle(tile);
    const room = tile.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (span.scrollWidth > room && room > 0) {
      const size = parseFloat(getComputedStyle(span).fontSize);
      span.style.fontSize = `${Math.floor(size * (room / span.scrollWidth) * 10) / 10}px`;
    }
  }
}

export default function TandemGrid({ board, selectedIndex, wrongFlash, correctFlash, missedIndices = [], onCellClick, locked }) {
  const gridRef = useRef(null);
  const words = board.map((c) => (c ? c.word : '')).join('|');

  useLayoutEffect(() => {
    fitWords(gridRef.current);
  }, [words]);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => fitWords(grid));
    ro.observe(grid);
    // Web font swap changes letter widths after first paint.
    document.fonts?.ready?.then(() => fitWords(grid));
    return () => ro.disconnect();
  }, []);

  return (
    <div className={styles.boardFrame}>
      <div className={styles.grid} ref={gridRef}>
        {board.map((cell, i) => {
          const isEmpty = !cell;
          const isSelected = selectedIndex === i;
          const isWrong = wrongFlash.includes(i);
          const isMatched = correctFlash.includes(i);
          const isMissed = missedIndices.includes(i);
          const label = isEmpty ? 'empty slot' : cell.word;
          return (
            <button
              key={i}
              type="button"
              className={[
                styles.cell,
                isSelected ? styles.selected : '',
                isWrong ? styles.wrong : '',
                isMatched ? styles.matched : '',
                isMissed ? styles.missed : '',
                isEmpty ? styles.empty : '',
              ].filter(Boolean).join(' ')}
              onClick={() => onCellClick(i)}
              disabled={locked || isEmpty}
              aria-label={isMissed ? `${label}, a pair you missed` : label}
            >
              {cell ? (
                // --len drives the auto-fit font size in TandemGrid.module.css
                // so long words (CHRISTMAS, TEMPERATURE) shrink to stay on one
                // line instead of breaking mid-word.
                <span className={styles.word} style={{ '--len': cell.word.length }}>{cell.word}</span>
              ) : ''}
            </button>
          );
        })}
      </div>
    </div>
  );
}
