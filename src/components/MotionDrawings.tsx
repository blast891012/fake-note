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
 * drawn there is what that move writes into the note, stroke by stroke.
 *
 * With two levels (Custom ×2's pairs, Flip + Slide's flips) the first grid picks a group (each
 * square says how many of its nine are drawn) and tapping one opens that group's grid of slides,
 * whose squares hold the drawings, keyed group × 10 + slide: Custom ×2 the first move (11–99),
 * Flip + Slide the flip (0 none, 1 left, 2 right).
 */
export type DrawingsKind = 'single' | 'pairs' | 'flip' | 'fliponly';
const FLIP_LABELS: Record<number, string> = { 0: 'No Flip', 1: 'Flip Left', 2: 'Flip Right', 3: 'Flip Forward', 4: 'Flip Back' };

export default function MotionDrawings({ kind = 'single', onClose }: { kind?: DrawingsKind; onClose: () => void }) {
  const { data, actions } = useStore();
  const pairs = kind === 'pairs' || kind === 'flip';
  const key = kind === 'pairs' ? 'motionDrawings2' : kind === 'flip' ? 'flipDrawings' : kind === 'fliponly' ? 'flipOnlyDrawings' : 'motionDrawings';
  // Flip Only: one level of four squares, the flips left, right, forward and back (keyed 1–4).
  const cells: number[] = kind === 'fliponly' ? [1, 2, 3, 4] : [...MOTION_CELLS];
  const cellLabel = (c: number) => (kind === 'fliponly' ? FLIP_LABELS[c] : CELL_LABELS[c]);
  const groups: number[] = kind === 'flip' ? [0, 1, 2] : [...MOTION_CELLS];
  const groupLabel = (g: number) => (kind === 'flip' ? FLIP_LABELS[g] : CELL_LABELS[g]);
  const drawings = data.settings[key] ?? {};
  const [first, setFirst] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);

  const save = (code: number, strokes: Stroke[] | null) => {
    const next = { ...drawings };
    if (strokes && strokes.some((s) => s.tool !== 'eraser')) next[code] = { strokes, canvasWidth: window.innerWidth };
    else delete next[code];
    actions.settings({ [key]: next });
  };

  const initial = (code: number): DrawingBlock | undefined => {
    const d = drawings[code];
    if (!hasInk(d)) return undefined;
    return { id: `motion-${code}`, type: 'drawing', strokes: drawingFor(d, window.innerWidth), canvasWidth: window.innerWidth, fullCanvas: true, src: '', width: 0, height: 0 };
  };

  // Which level is showing: the drawings (single, or a first move's nine), or the first moves.
  const choosingFirst = pairs && first === null;
  const codeFor = (cell: number) => (pairs ? (first ?? 0) * 10 + cell : cell);
  const drawnUnder = (a: number) => MOTION_CELLS.filter((b) => hasInk(drawings[a * 10 + b])).length;

  return (
    <div className="motion-drawings">
      <div className="topbar">
        <div className="topbar-side">
          <BackButton onClick={() => (pairs && first !== null ? setFirst(null) : onClose())} />
        </div>
        <div className="topbar-title visible">
          {kind === 'fliponly' ? 'Flip Only Drawings' : !pairs ? 'Motion Drawings' : first === null ? (kind === 'flip' ? 'Flip Drawings' : 'First Move') : kind === 'flip' ? groupLabel(first) : `${CELL_LABELS[first]} then…`}
        </div>
        <div className="topbar-side right" />
      </div>
      <div className="motion-drawings-body">
        <p className="motion-drawings-hint">
          {kind === 'fliponly'
            ? 'Draw what each flip shows: over the left or right edge, forward (tipping away from you) or back (toward you). In Flip Only mode it appears as soon as the flip counts (Flip Trigger sets when).'
            : !pairs
            ? 'Tap a square and draw what that move shows. In Custom motion mode it is drawn into the note stroke by stroke.'
            : choosingFirst
              ? kind === 'flip'
                ? 'Pick the flip, then draw what each slide with it shows. In Flip + Slide mode the drawing appears once the flip and the slide are in (with Slide, then Flip there is always a flip, so No Flip is not used).'
                : 'Pick the first move, then draw what each second move after it shows. In Custom ×2 mode the drawing appears once both moves are in.'
              : kind === 'flip'
                ? `Slides with ${groupLabel(first!)}: tap a square and draw what it shows.`
                : `Second move after ${CELL_LABELS[first!]}: tap a square and draw what this pair shows.`}
        </p>
        <div className={`motion-grid ${kind === 'fliponly' ? 'two' : ''}`}>
          {(choosingFirst ? groups : cells).map((cell) => {
            if (choosingFirst) {
              const n = drawnUnder(cell);
              const firstDrawn = MOTION_CELLS.map((b) => drawings[cell * 10 + b]).find((d) => hasInk(d));
              return (
                <button key={cell} className="motion-cell" onClick={() => setFirst(cell)}>
                  {firstDrawn ? <Thumb d={firstDrawn} /> : <span className="motion-cell-plus">+</span>}
                  <span className="motion-cell-label">{groupLabel(cell)}</span>
                  <span className="motion-cell-count">{n}/9</span>
                </button>
              );
            }
            const code = codeFor(cell);
            return (
              <button key={cell} className="motion-cell" onClick={() => setEditing(code)}>
                {hasInk(drawings[code]) ? <Thumb d={drawings[code]} /> : <span className="motion-cell-plus">+</span>}
                <span className="motion-cell-label">{kind === 'pairs' ? `${CELL_LABELS[first!]} ${CELL_LABELS[cell]}` : cellLabel(cell)}</span>
              </button>
            );
          })}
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
