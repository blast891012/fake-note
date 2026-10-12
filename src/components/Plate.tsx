import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { handwrittenNumber } from '../lib/handwriting';
import { PLATE_COLS, PLATE_LINE, plateAnswer, plateRows } from '../lib/plate';
import { setP11Result } from '../lib/predict11';

/** Height of a handwritten digit, in px, before each digit's own variation. */
const DIGIT = 30;
/**
 * Pen width: a marker rather than a fine pen. Under the filter the hidden number is only as
 * dark as the ink of the little digits that make it up, so heavier strokes show it better.
 */
const PEN = 4.4;
const jitter = (a: number) => (Math.random() * 2 - 1) * a;

/**
 * The filter plate inside the note: rows of finger-sized handwritten coloured digits hiding
 * one tall number (see lib/plate).
 */
export default function Plate({ rows }: { rows?: number }) {
  const el = useRef<HTMLDivElement>(null);
  // The reading is used once, like the ll note: opening the note takes it, so the next time
  // (e.g. before the next show) the plate opens neutral again.
  const [answer] = useState(plateAnswer);
  useEffect(() => {
    if (answer) setP11Result(null);
  }, [answer]);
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

  // Each digit as one SVG path, written by hand (every opening varies a little, like real writing).
  const { out: paths, height } = useMemo(() => {
    const cells = plateRows(answer, PLATE_LINE / cellW, rows);
    const out: { d: string; color: string }[] = [];
    const height = cells.length * PLATE_LINE;
    cells.forEach((row, r) =>
      row.forEach((cell) => {
        // Not on a ruler: each digit sits a little off its cell and comes out a little bigger or smaller.
        const x = cell.x * cellW + jitter(cellW * 0.06);
        const y = (r + 0.5) * PLATE_LINE + jitter(PLATE_LINE * 0.05);
        const strokes = handwrittenNumber(cell.ch, x, y, (DIGIT * (1 + jitter(0.12))) / 168);
        let d = '';
        for (const s of strokes) {
          for (let i = 0; i < s.points.length; i += 3) {
            d += `${i ? 'L' : 'M'}${s.points[i].toFixed(1)} ${s.points[i + 1].toFixed(1)}`;
          }
        }
        out.push({ d, color: cell.color });
      }),
    );
    return { out, height };
  }, [cellW, rows, answer]);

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
