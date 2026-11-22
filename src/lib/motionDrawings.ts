import type { Stroke } from '../types';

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
