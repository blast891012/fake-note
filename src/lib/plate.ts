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

/**
 * Digits the size a person writes with a finger (about 38px tall): 11 to a row, rows 50px
 * apart, with no gaps between them so the hidden number has no blank columns.
 */
export const PLATE_COLS = 11;
export const PLATE_ROWS = 21;
export const PLATE_LINE = 50;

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

/** 1, 2, 3, … written on without spaces, up to the first number that fills the whole plate. */
function counting(): { digits: string; last: number } {
  let digits = '';
  let n = 0;
  while (digits.length < PLATE_COLS * PLATE_ROWS) digits += String(++n);
  return { digits, last: n };
}

/** The number the counting ends on (113 for an 11 × 21 plate). */
export const plateLastNumber = () => counting().last;

/**
 * The plate's rows: counting from 1, wrapped onto the rows (a last number may spill onto one
 * more, shorter row). The digits never change; only the colours depend on the hidden number.
 * Inside it most digits are blue, but never more than three in a row, so it never forms a solid
 * blue line; outside, a few lone blue decoys keep blue from belonging to one area only.
 */
export function plateRows(text: string, aspect: number): PlateCell[][] {
  const inside = mask(text, aspect);
  const { digits } = counting();
  const colour = rng(97 + [...text].reduce((h, c) => h * 31 + c.charCodeAt(0), 7));
  const pick = (a: string[]) => a[Math.floor(colour() * a.length)];
  const rows: PlateCell[][] = [];
  for (let r = 0; r * PLATE_COLS < digits.length; r++) {
    const row: PlateCell[] = [];
    let run = 0; // blue digits in a row just before this one
    for (let c = 0; c < PLATE_COLS && r * PLATE_COLS + c < digits.length; c++) {
      const ch = digits[r * PLATE_COLS + c];
      const dark = inside[r * PLATE_COLS + c] ? colour() < (run >= 3 ? 0.25 : 0.88) : run === 0 && colour() < 0.05;
      run = dark ? run + 1 : 0;
      row.push({ ch, color: dark ? pick(DARK) : pick(LIGHT) });
    }
    rows.push(row);
  }
  return rows;
}

/** The filter template note: a counting exercise, with the plate as the written numbers. */
export function plateNoteBlocks(): Block[] {
  const last = plateLastNumber();
  const before = `寫數字練習\n從 1 寫到 ${last}，不空格、不停筆。`;
  const after = `寫到 ${last} 花了 3 分 20 秒。\n下次試試看寫到 ${last * 2}。`;
  const lines = (text: string): Block[] => text.split('\n').map((t) => ({ id: uid(), type: 'text', text: t }));
  return [...lines(before), { id: uid(), type: 'plate' }, ...lines(after)];
}
