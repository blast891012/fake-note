import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PLATE_LINE, PLATE_ROWS, plateAnswer, plateStrokes } from '../lib/plate';
import { setP11Result } from '../lib/predict11';

/**
 * A filter plate from before plates became drawings (see lib/plate): rows of handwritten
 * coloured digits hiding one number, drawn as an SVG.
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

  // Each digit as one SVG path, written by hand (every opening varies a little, like real writing).
  const { paths, height } = useMemo(() => {
    const strokes = plateStrokes(answer, width, rows ?? PLATE_ROWS);
    const paths = strokes.map((st) => {
      let d = '';
      for (let i = 0; i < st.points.length; i += 3) d += `${i ? 'L' : 'M'}${st.points[i].toFixed(1)} ${st.points[i + 1].toFixed(1)}`;
      return { d, color: st.color };
    });
    return { paths, height: (rows ?? PLATE_ROWS) * PLATE_LINE + 10 };
  }, [width, rows, answer]);

  return (
    <div ref={el} className="plate">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <g fill="none" strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round">
          {paths.map((p, i) => (
            <path key={i} d={p.d} stroke={p.color} />
          ))}
        </g>
      </svg>
    </div>
  );
}
