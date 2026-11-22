import { useEffect, useRef, useState } from 'react';
import type { DrawingBlock, Stroke } from '../types';
import { drawAll } from '../lib/drawing';
import { CELL_LABELS, MOTION_CELLS, drawingFor, hasInk, type MotionDrawing } from '../lib/motionDrawings';
import { useStore } from '../store';
import { BackButton } from './Chrome';
import DrawingEditor from './DrawingEditor';

/** A small picture of a direction's drawing, the whole screen shrunk into the square. */
function Thumb({ d }: { d: MotionDrawing }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const k = Math.min(w / window.innerWidth, h / window.innerHeight);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, ((w - window.innerWidth * k) / 2) * dpr, ((h - window.innerHeight * k) / 2) * dpr);
    drawAll(ctx, drawingFor(d, window.innerWidth));
  }, [d]);
  return <canvas ref={ref} className="ink" />;
}

/**
 * Motion Drawings: a 3 × 3 grid, one square per motion direction (as on a keypad: ↑ is a push
 * away, ↓ a pull back, the middle a lift). Tapping a square opens the drawing screen; what is
 * drawn there is what that move writes into the note, stroke by stroke, in Custom motion mode.
 */
export default function MotionDrawings({ onClose }: { onClose: () => void }) {
  const { data, actions } = useStore();
  const drawings = data.settings.motionDrawings ?? {};
  const [editing, setEditing] = useState<number | null>(null);

  const save = (cell: number, strokes: Stroke[] | null) => {
    const next = { ...drawings };
    if (strokes && strokes.some((s) => s.tool !== 'eraser')) next[cell] = { strokes, canvasWidth: window.innerWidth };
    else delete next[cell];
    actions.settings({ motionDrawings: next });
  };

  const initial = (cell: number): DrawingBlock | undefined => {
    const d = drawings[cell];
    if (!hasInk(d)) return undefined;
    return { id: `motion-${cell}`, type: 'drawing', strokes: drawingFor(d, window.innerWidth), canvasWidth: window.innerWidth, fullCanvas: true, src: '', width: 0, height: 0 };
  };

  return (
    <div className="motion-drawings">
      <div className="topbar">
        <div className="topbar-side">
          <BackButton onClick={onClose} />
        </div>
        <div className="topbar-title visible">Motion Drawings</div>
        <div className="topbar-side right" />
      </div>
      <div className="motion-drawings-body">
        <p className="motion-drawings-hint">Tap a square and draw what that move shows. In Custom motion mode it is drawn into the note stroke by stroke.</p>
        <div className="motion-grid">
          {MOTION_CELLS.map((cell) => (
            <button key={cell} className="motion-cell" onClick={() => setEditing(cell)}>
              {hasInk(drawings[cell]) ? <Thumb d={drawings[cell]} /> : <span className="motion-cell-plus">+</span>}
              <span className="motion-cell-label">{CELL_LABELS[cell]}</span>
            </button>
          ))}
        </div>
      </div>
      {editing !== null && (
        <DrawingEditor
          key={editing}
          initial={initial(editing)}
          onDone={(strokes) => {
            save(editing, strokes);
            setEditing(null);
          }}
          onDelete={
            hasInk(drawings[editing])
              ? () => {
                  save(editing, null);
                  setEditing(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
