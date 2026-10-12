import type { DrawingBlock, Stroke } from '../types';
import { exportDrawing } from './drawing';
import { handwritingWidth, handwrittenNumber } from './handwriting';
import { COUNTRY_CODES } from './countryCodes';
import { SUITS, rankLabel, type MotionMode } from './motionInput';

/**
 * ll prediction: a handwritten note shows two lines (“ll”). On the notes list, tapping the
 * “Notes” title reads two inputs by Motion Input, as the current Motion Mode reads them
 * (number, card or country); a shopping list's preview quietly shows them as its apple and
 * egg counts (0 / 0, a / 0, a / b) and a swipe on the list clears and starts over. When the note is
 * opened, the answer is written about one screen below the lines, so it only appears on scrolling.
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
/** The answer text waiting for the prediction note (number, card like ♥7, or country name). */
export function getP11Result(): string | null {
  const v = read(RESULT_KEY);
  return v ? v : null;
}
export const setP11Result = (text: string | null) => write(RESULT_KEY, text);

/** The answer for two inputs in `mode`: the number, the card (suit gesture + rank) or the country (null if none). */
export function p11Answer(mode: MotionMode, a: number, b: number): string | null {
  if (mode === 'card') return `${SUITS[a]}${rankLabel(b)}`;
  if (mode === 'country') return COUNTRY_CODES[a * 10 + b] ?? null;
  return String(a * 10 + b);
}

const FEEDBACK_KEY = 'fake-note:p11-feedback';
export const getP11FeedbackId = () => read(FEEDBACK_KEY);
export const setP11FeedbackId = (id: string) => write(FEEDBACK_KEY, id);

/** The feedback note: an ordinary shopping list whose first two counts show the reading. */
export const SHOPPING_LIST = ['購物清單', '蘋果 3 顆', '雞蛋 6 顆', '牛奶 1 瓶', '吐司', '咖啡豆'];

/**
 * The shopping list's preview while reading: apples and eggs show what opening the ll note
 * would reveal — 0 / 0 once reading starts, a / 0 after the first input, a / b after both.
 */
export function feedbackPreview(preview: string, digits: number[]): string {
  const apples = digits[0] ?? 0;
  const eggs = digits[1] ?? 0;
  return preview.replace(/蘋果\s*\d+\s*顆/, `蘋果 ${apples} 顆`).replace(/雞蛋\s*\d+\s*顆/, `雞蛋 ${eggs} 顆`);
}

/**
 * The prediction drawing with `text` handwritten about one screen below the lines (any earlier
 * answer removed), sized to fit the width. Null if the block isn't usable.
 */
export function withAnswer(b: DrawingBlock, text: string, screenHeight: number): DrawingBlock | null {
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
  const base1 = Math.min(1.1, b.canvasWidth / 393);
  // Country names are drawn smaller, like Country mode writes them; long ones shrink to fit.
  const hanzi = /[\u4e00-\u9fff]/.test(text);
  const fit = (b.canvasWidth * 0.8) / (handwritingWidth(text) * base1);
  const scale = base1 * Math.min(hanzi ? 0.6 : 1, fit);
  const answer: Stroke[] = handwrittenNumber(text, b.canvasWidth / 2, (minY + maxY) / 2 + screenHeight * 0.85, scale);
  const strokes = [...eleven, ...answer];
  const out = exportDrawing(strokes, b.canvasWidth, !b.fullCanvas);
  return out ? { ...b, strokes, ...out } : null;
}
