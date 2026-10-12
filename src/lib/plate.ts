/**
 * Filter plate: a page of the note filled with handwritten coloured digits, counting up from 1.
 * Seen through red cellophane only the blue digits stay dark (the others are full red and
 * vanish into the bright page), and the blue digits are the ones inside one big number in
 * digital clock digits, lying on its side - so with the phone turned, the filter shows that
 * number built out of the little digits. The plate is taller than the screen: at first only
 * part of the number is in view.
 */

import type { Block } from '../types';
import { getFlipResult } from './flipbook';
import { uid } from './id';

/**
 * Digits the size a person writes with a finger (about 38px tall): at most 10 to a row, rows 50px
 * apart, with no gaps between them so the hidden number has no blank columns.
 */
export const PLATE_COLS = 10;
export const PLATE_ROWS = 21;
export const PLATE_LINE = 50;
/** Bar width of the hidden number's segments, in cells. */
const PEN_CELLS = 1.7;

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

/**
 * The number to hide: the last secret input when it is a one- or two-digit number, else 2.
 * With two digits the red filter shows the first and the blue filter the second.
 */
export function plateAnswer(): string {
  const r = getFlipResult();
  return r && /^\d{1,2}$/.test(r) ? r : '2';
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

/**
 * Whether a point lies inside `text`, drawn as digital clock digits lying on their side: they
 * read once the phone is turned a quarter to the left (the plate's right edge becomes the
 * top). Each digit is as tall as the plate is wide and up to about half the plate long. Clock
 * segments are straight bars along the plate's rows and columns, so they stay clear at this
 * coarse resolution. Points are in cell units (x across, row down); `aspect` is a cell's
 * height divided by its width, so the number keeps its shape on screen.
 */
function mask(text: string, aspect: number): (x: number, row: number) => boolean {
  const unit = 10; // canvas pixels per cell width
  const W = PLATE_COLS * unit;
  const H = Math.round(PLATE_ROWS * unit * aspect);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return () => false;
  ctx.lineWidth = PEN_CELLS * unit;
  ctx.lineCap = 'square';
  // Lay the number out as the reader sees it, with the phone turned: reading (u, v) lands on
  // the plate at (W - v, u). The reader's page is H wide and W tall.
  ctx.setTransform(0, 1, -1, 0, W, 0);
  const chars = [...text];
  const slotW = H / chars.length;
  const sy = (W - ctx.lineWidth * 1.2) / SEG_H;
  const sx = Math.min((slotW - ctx.lineWidth * 1.2) / SEG_W, sy * 3);
  chars.forEach((ch, k) => {
    const left = (k + 0.5) * slotW - (SEG_W * sx) / 2;
    const top = (W - SEG_H * sy) / 2;
    for (const seg of LIT[ch] ?? '') {
      const [x0, y0, x1, y1] = SEGMENTS[seg];
      ctx.beginPath();
      ctx.moveTo(left + x0 * SEG_W * sx, top + y0 * SEG_H * sy);
      ctx.lineTo(left + x1 * SEG_W * sx, top + y1 * SEG_H * sy);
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
 * Two hidden numbers at once, one per filter. A digit's colour says which filter darkens it:
 * through red only what has almost no red stays dark, through blue only what has almost no
 * blue. Each class is a set of hues (all bright, R or B at 255 where they must vanish).
 */
const FOR_RED = ['#2962ff', '#2979ff', '#304ffe', '#1e88e5', '#1565c0']; // blue: dark under red only
const FOR_BLUE = ['#ff3d00', '#ff6d00', '#ff9100', '#ffab00', '#ffc400']; // orange/amber: dark under blue only
const FOR_BOTH = ['#00b300', '#1faa00', '#00a000', '#2e7d32']; // green: dark under both
const FOR_NONE = ['#ff40ff', '#f070ff', '#ff66ff', '#f55cff', '#ff80ff', '#ff4dff']; // magenta: vanishes under both

/**
 * The plate's rows. A row's digits are spread evenly across it (a row that could not take
 * the next number is only slightly looser), so there are no blank gaps. The digits never
 * change; only the colours depend on the hidden number.
 *
 * One digit: red shows it. Inside it nearly every digit is blue (a run is broken only after
 * four); outside, lone blue decoys keep blue from belonging to one area only.
 * Two digits: red shows the first, blue the second. Each is decided on its own the same way,
 * and a digit dark for both filters is green.
 */
export function plateRows(text: string, aspect: number): PlateCell[][] {
  const chars = [...text];
  const two = chars.length === 2;
  const inRed = mask(two ? chars[0] : text, aspect);
  const inBlue = two ? mask(chars[1], aspect) : () => false;
  const colour = rng(97 + chars.reduce((h, c) => h * 31 + c.charCodeAt(0), 7));
  const pick = (a: string[]) => a[Math.floor(colour() * a.length)];
  return counting().map((numbers, r) => {
    const digits = numbers.join('');
    const step = PLATE_COLS / digits.length;
    // Dark digits in a row just before this one, per filter.
    let runRed = 0;
    let runBlue = 0;
    // The clock shape reads clearly enough to afford a decoy in every ten digits outside
    // (fewer per filter with two, so the page is not crowded with both kinds).
    const decoy = two ? 0.07 : 0.1;
    const dark = (inside: boolean, run: number) =>
      inside ? colour() < (run >= 4 ? 0.6 : 0.95) : run === 0 && colour() < decoy;
    return [...digits].map((ch, i) => {
      const x = (i + 0.5) * step;
      const red = dark(inRed(x, r), runRed);
      const blue = two && dark(inBlue(x, r), runBlue);
      runRed = red ? runRed + 1 : 0;
      runBlue = blue ? runBlue + 1 : 0;
      const color = !two
        ? red ? pick(DARK) : pick(LIGHT)
        : pick(red && blue ? FOR_BOTH : red ? FOR_RED : blue ? FOR_BLUE : FOR_NONE);
      return { ch, x, color };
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
