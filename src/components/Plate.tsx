import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { handwrittenNumber } from '../lib/handwriting';
import { PLATE_COLS, PLATE_LINE, PLATE_ROWS, plateAnswer, plateRows } from '../lib/plate';

/** Height of a handwritten digit, in px (about the note's 17px text). */
const DIGIT = 17;
/** Pen width: a little heavier than the note's handwriting, so dark digits read through the filter. */
const PEN = 1.9;

/**
 * The filter plate inside the note: rows of handwritten coloured digits hiding one tall number
 * (see lib/plate).
 */
export default function Plate() {
  const el = useRef<HTMLDivElement>(null);
  // The hidden number is drawn in cell units, so it needs the cells' real shape on this screen.
  const [width, setWidth] = useState(360);
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth || 360);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);
  const cellW = width / PLATE_COLS;
  const height = PLATE_ROWS * PLATE_LINE;

  // Each digit as one SVG path, written by hand (every opening varies a little, like real writing).
  const paths = useMemo(() => {
    const rows = plateRows(plateAnswer(), PLATE_LINE / cellW);
    const out: { d: string; color: string }[] = [];
    rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (!cell.color) return;
        const strokes = handwrittenNumber(cell.ch, (c + 0.5) * cellW, (r + 0.5) * PLATE_LINE, DIGIT / 168);
        let d = '';
        for (const s of strokes) {
          for (let i = 0; i < s.points.length; i += 3) {
            d += `${i ? 'L' : 'M'}${s.points[i].toFixed(1)} ${s.points[i + 1].toFixed(1)}`;
          }
        }
        out.push({ d, color: cell.color });
      }),
    );
    return out;
  }, [cellW]);

  return (
    <div ref={el} className="plate">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <g fill="none" strokeWidth={PEN} strokeLinecap="round" strokeLinejoin="round">
          {paths.map((p, i) => (
            <path key={i} d={p.d} stroke={p.color} />
          ))}
        </g>
      </svg>
    </div>
  );
}
