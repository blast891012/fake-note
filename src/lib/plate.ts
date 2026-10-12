/**
 * Filter plate: a page of the note filled with rows of handwritten coloured digits, like a memory-training
 * number table. Seen through red cellophane only the blue digits stay dark (the others are full
 * red and vanish into the bright page), and the blue digits are the ones that lie inside one
 * big, tall number - so the filter shows that number, built out of the little digits.
 * The plate is taller than the screen: at first only the top of the number is in view.
 */

import type { Block } from '../types';
import { getFlipResult } from './flipbook';
import { uid } from './id';

/** Each row: five groups of four digits, separated by spaces (24 cells). */
export const PLATE_COLS = 24;
export const PLATE_ROWS = 44;
/** Note text: 17px characters on 24px lines. */
export const PLATE_LINE = 24;

const isSpace = (col: number) => col % 5 === 4;

/**
 * Colours that turn dark under a red filter: blues only. Green and cyan were dropped because
 * they stand out most against the warm colours to the naked eye.
 */
const DARK = ['#2979ff', '#448aff', '#3d5afe', '#536dfe', '#2962ff'];
/**
 * Full-red colours that vanish under the filter, weighted towards magenta and pink-violet so the
 * blues always have neighbours of a similar hue.
 */
const LIGHT = ['#ff40ff', '#f070ff', '#ff66ff', '#f55cff', '#ff40ff', '#f070ff', '#ff4081', '#ff5252', '#ffab40', '#ffb300', '#f48fb1'];

/** Small seeded RNG so the page is the same every time it is opened. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** The number to hide: the last secret input when it is a one- or two-digit number, else 2. */
export function plateAnswer(): string {
  const r = getFlipResult();
  return r && /^\d{1,2}$/.test(r) ? r : '2';
}

/**
 * Which cells lie inside `text`, drawn as one tall bold number filling the plate.
 * `aspect` is a cell's height divided by its width, so the number keeps its shape on screen.
 */
function mask(text: string, aspect: number): boolean[] {
  const unit = 10; // canvas pixels per cell width
  const W = PLATE_COLS * unit;
  const H = Math.round(PLATE_ROWS * unit * aspect);
  const out = new Array<boolean>(PLATE_COLS * PLATE_ROWS).fill(false);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;
  ctx.font = '900 100px -apple-system, "Helvetica Neue", Arial, sans-serif';
  const chars = [...text];
  const slotW = W / chars.length;
  chars.forEach((ch, k) => {
    const m = ctx.measureText(ch);
    const gw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const gh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    // Stretch the glyph to fill its slot: most of the width and almost the whole height.
    const sx = (slotW * 0.86) / gw;
    const sy = (H * 0.94) / gh;
    ctx.setTransform(sx, 0, 0, sy, k * slotW + slotW / 2, H / 2);
    ctx.fillText(ch, m.actualBoundingBoxLeft - gw / 2, m.actualBoundingBoxAscent - gh / 2);
  });
  const data = ctx.getImageData(0, 0, W, H).data;
  for (let r = 0; r < PLATE_ROWS; r++) {
    for (let c = 0; c < PLATE_COLS; c++) {
      const x = Math.floor((c + 0.5) * unit);
      const y = Math.floor((r + 0.5) * unit * aspect);
      out[r * PLATE_COLS + c] = data[(y * W + x) * 4 + 3] > 128;
    }
  }
  return out;
}

export interface PlateCell {
  ch: string;
  color?: string;
}

/**
 * The plate's rows. The digits never change; only the colours depend on the hidden number.
 * Inside it most digits are blue, but never more than three in a row, so it never forms a solid
 * blue line; outside, a few lone blue decoys keep blue from belonging to one area only.
 */
export function plateRows(text: string, aspect: number): PlateCell[][] {
  const inside = mask(text, aspect);
  const digits = rng(20240607);
  const colour = rng(97 + [...text].reduce((h, c) => h * 31 + c.charCodeAt(0), 7));
  const pick = (a: string[]) => a[Math.floor(colour() * a.length)];
  const rows: PlateCell[][] = [];
  for (let r = 0; r < PLATE_ROWS; r++) {
    const row: PlateCell[] = [];
    let run = 0; // blue digits in a row just before this one
    for (let c = 0; c < PLATE_COLS; c++) {
      if (isSpace(c)) {
        row.push({ ch: ' ' });
        continue;
      }
      const ch = String(Math.floor(digits() * 10));
      const dark = inside[r * PLATE_COLS + c] ? colour() < (run >= 3 ? 0.25 : 0.88) : run === 0 && colour() < 0.05;
      run = dark ? run + 1 : 0;
      row.push({ ch, color: dark ? pick(DARK) : pick(LIGHT) });
    }
    rows.push(row);
  }
  return rows;
}

const BEFORE = `數字記憶練習
每天念一頁，念完蓋起來，寫下記得的組數。
第 12 頁`;

const AFTER = `今天記得：7 組
明天試試看先念直排再念橫排。`;

/** The filter template note: a page of training numbers with the plate in the middle. */
export function plateNoteBlocks(): Block[] {
  const lines = (text: string): Block[] => text.split('\n').map((t) => ({ id: uid(), type: 'text', text: t }));
  return [...lines(BEFORE), { id: uid(), type: 'plate' }, ...lines(AFTER)];
}
