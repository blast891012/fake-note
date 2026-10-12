import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PLATE_COLS, PLATE_LINE, plateAnswer, plateRows } from '../lib/plate';

/** The filter plate inside the note: rows of coloured digits hiding one tall number (see lib/plate). */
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
  const aspect = PLATE_LINE / (width / PLATE_COLS);
  const rows = useMemo(() => plateRows(plateAnswer(), aspect), [aspect]);

  return (
    <div ref={el} className="plate" style={{ lineHeight: `${PLATE_LINE}px` }}>
      {rows.map((row, r) => (
        <div key={r} className="plate-row">
          {row.map((cell, c) => (
            <span key={c} style={cell.color ? { color: cell.color } : undefined}>
              {cell.ch}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
