/**
 * Filter plate: a page of the note filled with rows of handwritten coloured digits, like a memory-training
 * number table. Seen through red cellophane only the blue digits stay dark (the others are full
 * red and vanish into the bright page), and the blue digits are the ones that lie inside one
 * big, tall number - so the filter shows that number, built out of the little digits.
 * The plate is taller than the screen: at first only the top of the number is in view.
 */

import type { Block } from '../types';
import { getFlipResult } from './flipbook';
import { handwrittenNumber } from './handwriting';
import { uid } from './id';

/**
 * Digits the size a person writes with a finger (about 38px tall): at most 10 to a row, rows 50px
 * apart, with no gaps between them so the hidden number has no blank columns.
 */
export const PLATE_COLS = 10;
export const PLATE_ROWS = 21;
export const PLATE_LINE = 50;
/** Pen width of the hidden number, in cells. */
const PEN_CELLS = 2.8;
const PEN_CELLS_SIDEWAYS = 1.7;

/**
 * Colours that turn dark under a red filter: blues only, and only those with almost no red
 * (R ≤ 48), so every digit of the hidden number goes fully black. Green and cyan were dropped
 * because they stand out most against the warm colours to the naked eye.
 */
const DARK = ['#2962ff', '#2979ff', '#304ffe', '#1e88e5', '#1565c0'];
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

const SIDEWAYS_KEY = 'fake-note:plate-sideways';
/**
 * Sideways: the hidden number lies on its side and only reads once the phone is turned a
 * quarter to the left (the plate's right edge becomes the top). Upright otherwise.
 */
export function getPlateSideways(): boolean {
  try {
    return localStorage.getItem(SIDEWAYS_KEY) === 'on';
  } catch {
    return false;
  }
}
export function setPlateSideways(on: boolean) {
  try {
    localStorage.setItem(SIDEWAYS_KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: this session only */
  }
}

const STYLE_KEY = 'fake-note:plate-style';
/** How the hidden number is drawn: like a digital clock (default), or in handwriting. */
export type PlateStyle = 'digital' | 'handwriting';
export function getPlateStyle(): PlateStyle {
  try {
    return localStorage.getItem(STYLE_KEY) === 'handwriting' ? 'handwriting' : 'digital';
  } catch {
    return 'digital';
  }
}
export function setPlateStyle(style: PlateStyle) {
  try {
    localStorage.setItem(STYLE_KEY, style);
  } catch {
    /* private mode: this session only */
  }
}

/** Seven-segment digits: segments a–g lit for each digit, in a SEG_W × SEG_H box. */
const SEG_W = 100;
const SEG_H = 168;
const SEGMENTS: Record<string, [number, number, number, number]> = {
  a: [0, 0, 1, 0],
  b: [1, 0, 1, 0.5],
  c: [1, 0.5, 1, 1],
  d: [0, 1, 1, 1],
  e: [0, 0.5, 0, 1],
  f: [0, 0, 0, 0.5],
  g: [0, 0.5, 1, 0.5],
};
const LIT: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
  '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
};
/** A digit's lit segments as strokes (flat x, y, pressure lists like handwriting). */
function segmentStrokes(ch: string): number[][] {
  return [...(LIT[ch] ?? '')].map((k) => {
    const [x0, y0, x1, y1] = SEGMENTS[k];
    return [x0 * SEG_W, y0 * SEG_H, 0.5, x1 * SEG_W, y1 * SEG_H, 0.5];
  });
}

/**
 * Whether a point lies inside `text`, drawn like a digital clock's segments or written with a
 * thick pen (the note's own handwriting
 * shapes). A pen of even width reads far better at this coarse resolution than a bold font,
 * whose thin joins get lost. Upright, the number is stretched to fill the whole tall plate;
 * sideways, it spans the plate's width as its height and about half the plate's length.
 * Points are in cell units (x across, row down); `aspect` is a cell's height divided by its
 * width, so the number keeps its shape on screen.
 */
function mask(text: string, aspect: number, sideways: boolean, digital: boolean): (x: number, row: number) => boolean {
  const unit = 10; // canvas pixels per cell width
  const W = PLATE_COLS * unit;
  const H = Math.round(PLATE_ROWS * unit * aspect);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return () => false;
  // Sideways the number is only the plate's width tall, so a lighter pen keeps its holes open.
  ctx.lineWidth = (sideways ? PEN_CELLS_SIDEWAYS : PEN_CELLS) * unit;
  // Clock segments meet in square corners; handwriting stays round.
  ctx.lineCap = digital ? 'square' : 'round';
  ctx.lineJoin = digital ? 'miter' : 'round';
  // Lay the number out in the frame of whoever reads it: for sideways that is the plate
  // turned a quarter to the left, so reading (u, v) lands on the plate at (W - v, u).
  if (sideways) ctx.setTransform(0, 1, -1, 0, W, 0);
  const [RW, RH] = sideways ? [H, W] : [W, H];
  const chars = [...text];
  const slotW = RW / chars.length;
  chars.forEach((ch, k) => {
    const strokes = digital ? segmentStrokes(ch) : handwrittenNumber(ch, 0, 0, 1).map((st) => st.points);
    const xs = strokes.flatMap((st) => st.filter((_, i) => i % 3 === 0));
    const ys = strokes.flatMap((st) => st.filter((_, i) => i % 3 === 1));
    // Clock digits keep their full box (a 1 sits on the right, as on a clock).
    const [x0, x1, y0, y1] = digital ? [0, SEG_W, 0, SEG_H] : [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Fill the height inside the pen's reach; the width follows, never more than STRETCH
    // times the shape's own proportions (and a narrow digit, the 1, is not widened).
    const sy = (RH - ctx.lineWidth * 1.2) / (y1 - y0);
    const sx = Math.min((slotW - ctx.lineWidth * 1.2) / (x1 - x0), sy * (sideways ? 3 : 0.9));
    const cx = (k + 0.5) * slotW;
    for (const st of strokes) {
      ctx.beginPath();
      for (let i = 0; i < st.length; i += 3) {
        const X = cx + (st[i] - (x0 + x1) / 2) * sx;
        const Y = RH / 2 + (st[i + 1] - (y0 + y1) / 2) * sy;
        if (i) ctx.lineTo(X, Y);
        else ctx.moveTo(X, Y);
      }
      ctx.stroke();
    }
  });
  const data = ctx.getImageData(0, 0, W, H).data;
  return (x, row) => {
    const px = Math.min(W - 1, Math.floor(x * unit));
    const py = Math.floor((row + 0.5) * unit * aspect);
    return py < H && data[(py * W + px) * 4 + 3] > 128;
  };
}

export interface PlateCell {
  ch: string;
  /** Centre of the digit across the row, in cell units (0 – PLATE_COLS). */
  x: number;
  color: string;
}

/**
 * 1, 2, 3, … one row after another, a number never split across two rows; it stops with
 * the last number that fits on the last row.
 */
function counting(): string[][] {
  const rows: string[][] = [[]];
  let used = 0; // digits on the current row
  for (let n = 1; ; n++) {
    const s = String(n);
    if (used + s.length > PLATE_COLS) {
      if (rows.length === PLATE_ROWS) return rows;
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(s);
    used += s.length;
  }
}

/** The number the counting ends on. */
export const plateLastNumber = () => Number(counting().at(-1)!.at(-1));

/**
 * The plate's rows. A row's digits are spread evenly across it (a row that could not take
 * the next number is only slightly looser), so there are no blank gaps. The digits never
 * change; only the colours depend on the hidden number. Inside it nearly every digit is
 * blue (a run is broken only after four); outside, lone blue decoys keep blue from belonging
 * to one area only.
 */
export function plateRows(
  text: string,
  aspect: number,
  sideways = getPlateSideways(),
  style = getPlateStyle(),
): PlateCell[][] {
  const inside = mask(text, aspect, sideways, style === 'digital');
  const colour = rng(97 + [...text].reduce((h, c) => h * 31 + c.charCodeAt(0), 7));
  const pick = (a: string[]) => a[Math.floor(colour() * a.length)];
  return counting().map((numbers, r) => {
    const digits = numbers.join('');
    const step = PLATE_COLS / digits.length;
    let run = 0; // blue digits in a row just before this one
    return [...digits].map((ch, i) => {
      const x = (i + 0.5) * step;
      // The clock shape reads so clearly that it can afford a decoy in every ten digits outside.
      const dark = inside(x, r) ? colour() < (run >= 4 ? 0.6 : 0.95) : run === 0 && colour() < 0.1;
      run = dark ? run + 1 : 0;
      return { ch, x, color: dark ? pick(DARK) : pick(LIGHT) };
    });
  });
}

/** The filter template note: a counting exercise, with the plate as the written numbers. */
export function plateNoteBlocks(): Block[] {
  const last = plateLastNumber();
  const before = `寫數字練習\n從 1 寫到 ${last}，不空格、不停筆。`;
  const after = `寫到 ${last} 花了 3 分 20 秒。\n下次試試看寫到 ${last * 2}。`;
  const lines = (text: string): Block[] => text.split('\n').map((t) => ({ id: uid(), type: 'text', text: t }));
  return [...lines(before), { id: uid(), type: 'plate' }, ...lines(after)];
}
