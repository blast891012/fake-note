import type { DrawingBlock, Stroke } from '../types';
import { exportDrawing } from './drawing';
import { handwrittenNumber } from './handwriting';

/**
 * 11 prediction: a handwritten note shows “11”. On the notes list, tapping the “Notes” title
 * reads two digits by Motion Input; the prediction note's row time quietly shows them
 * (21:3a, then 21:ab) and a swipe on the list clears and starts over. When the note is
 * opened, the answer is written about one screen below the 11, so it only appears on scrolling.
 */

const NOTE_KEY = 'fake-note:p11-note';
const BASE_KEY = 'fake-note:p11-base';
const RESULT_KEY = 'fake-note:p11-result';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: this session only */
  }
}

export const getP11NoteId = () => read(NOTE_KEY);
/** Remembers the 11 note and how many strokes the “11” itself has (the answer comes after). */
export function setP11Note(id: string, baseStrokes: number) {
  write(NOTE_KEY, id);
  write(BASE_KEY, String(baseStrokes));
}
export function getP11Result(): number | null {
  const v = read(RESULT_KEY);
  return v === null || v === '' ? null : Number(v);
}
export const setP11Result = (n: number | null) => write(RESULT_KEY, n === null ? null : String(n));

/** What the prediction row shows for its time while reading: 21:30 → 21:34 → 21:47. */
export function p11Time(time: string, digits: number[]): string {
  if (!digits.length) return time;
  if (digits.length === 1) return time.slice(0, -1) + digits[0];
  return time.slice(0, -2) + digits[0] + digits[1];
}

/**
 * The 11 drawing with `n` handwritten about one screen below the 11 (any earlier answer
 * removed). Null if the block isn't usable.
 */
export function withAnswer(b: DrawingBlock, n: number, screenHeight: number): DrawingBlock | null {
  const base = Number(read(BASE_KEY)) || b.strokes.length;
  const eleven = b.strokes.slice(0, base);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of eleven) {
    for (let i = 1; i < s.points.length; i += 3) {
      minY = Math.min(minY, s.points[i]);
      maxY = Math.max(maxY, s.points[i]);
    }
  }
  if (!Number.isFinite(minY)) return null;
  const scale = Math.min(1.1, b.canvasWidth / 393);
  const answer: Stroke[] = handwrittenNumber(String(n), b.canvasWidth / 2, (minY + maxY) / 2 + screenHeight * 0.85, scale);
  const strokes = [...eleven, ...answer];
  const out = exportDrawing(strokes, b.canvasWidth, !b.fullCanvas);
  return out ? { ...b, strokes, ...out } : null;
}
