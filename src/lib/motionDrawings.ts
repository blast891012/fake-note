import type { Stroke } from '../types';
import { gestureCell, tableAngle, type Calibration, type MoveEvent } from '../motion/detector';

/** A drawing for one motion direction, as drawn full screen: strokes in screen coordinates. */
export interface MotionDrawing {
  strokes: Stroke[];
  canvasWidth: number;
}

/** Keypad cells for the directions: 2 = push away, 8 = pull back, 5 = lift and set down. */
export const MOTION_CELLS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const CELL_LABELS: Record<number, string> = { 1: '↖', 2: '↑', 3: '↗', 4: '←', 5: 'Lift', 6: '→', 7: '↙', 8: '↓', 9: '↘' };

/** The ink strokes of `d`, scaled to a screen `width` wide. */
export function drawingFor(d: MotionDrawing | undefined, width: number): Stroke[] {
  if (!d) return [];
  const k = width / (d.canvasWidth || width);
  return d.strokes
    .filter((s) => s.points.length)
    .map((s) => ({ ...s, width: s.width * k, points: s.points.map((v, i) => (i % 3 === 2 ? v : v * k)) }));
}

/** Whether `d` has anything drawn (not just erased). */
export function hasInk(d: MotionDrawing | undefined): boolean {
  return !!d && d.strokes.some((s) => s.tool !== 'eraser' && s.points.length);
}

/**
 * When each stroke of a replay draws: points come in at about the screen's touch rate, so a
 * point every 8 ms gives back roughly the speed they were drawn at, with a short lift between
 * strokes.
 */
export const MS_PER_POINT = 8;
export const MS_BETWEEN = 140;
export function replayLength(strokes: Stroke[]): number {
  return strokes.reduce((t, s) => t + (s.points.length / 3) * MS_PER_POINT + MS_BETWEEN, 0);
}

/** Table angle (degrees, 0 = right, 90 = forward) of each push direction's cell. */
const CELL_ANGLE: Record<number, number> = { 6: 0, 3: 45, 2: 90, 1: 135, 4: 180, 7: -135, 8: -90, 9: -45 };
/** A push is read as an allowed direction at most this far (degrees) from it. */
export const SNAP_LIMIT = 67.5;

/**
 * The cell for a move when only `allowed` cells mean something (those with a drawing): a push
 * goes to the nearest allowed direction, so with only ↑ ↓ ← → drawn a slightly slanted push
 * still counts instead of reading as a diagonal and being ignored. A lift counts only if 5 is
 * allowed; null (ignored, to be redone) when the phone tilted or nothing allowed is near.
 */
export function nearestCell(ev: MoveEvent, cal: Calibration, allowed: number[]): number | null {
  const cell = gestureCell(ev, cal);
  if (cell === null) return null;
  if (cell === 5) return allowed.includes(5) ? 5 : null;
  const angle = tableAngle(ev.peakV, cal);
  let best: number | null = null;
  let bestDist = SNAP_LIMIT;
  for (const c of allowed) {
    if (c === 5) continue;
    const d = Math.abs(((angle - CELL_ANGLE[c] + 540) % 360) - 180);
    if (d <= bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

const REVEAL_KEY = 'fake-note:drawing-reveal';
/** How a custom motion drawing appears: whole at once, or drawn in stroke by stroke. */
export type DrawingReveal = 'instant' | 'strokes';
export function getDrawingReveal(): DrawingReveal {
  try {
    return localStorage.getItem(REVEAL_KEY) === 'strokes' ? 'strokes' : 'instant';
  } catch {
    return 'instant';
  }
}
export function setDrawingReveal(v: DrawingReveal) {
  try {
    localStorage.setItem(REVEAL_KEY, v);
  } catch {
    /* private mode: this session only */
  }
}
