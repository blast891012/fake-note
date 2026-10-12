/**
 * Filter plate: a page of the note filled with handwritten coloured digits, counting up from 1.
 * Seen through red cellophane only the blue digits stay dark (the others are full red and
 * vanish into the bright page), and the blue digits are the ones inside one big number in
 * digital clock digits - so the filter shows that number, upright, built out of the little
 * digits. The plate is taller than the screen: at first only
 * part of the number is in view.
 */

import type { Block, DrawingBlock, Stroke } from '../types';
import { exportDrawing } from './drawing';
import { handwrittenNumber } from './handwriting';
import { getP11Result } from './predict11';
import { uid } from './id';

/**
 * Digits the size a person writes with a finger (about 30px tall): at most 10 to a row, rows 40px
 * apart, with no gaps between them so the hidden number has no blank columns.
 */
export const PLATE_COLS = 10;
export const PLATE_LINE = 40;
/** Rows for a plate made before its height was fitted to the screen. */
export const PLATE_ROWS = 21;

/**
 * How many rows fit on one screen below the note's two opening lines, so both hidden digits
 * show in full without scrolling. `available` is the note area's height between the top bar
 * and the bottom toolbar.
 */
export function plateRowsFor(available: number): number {
  // The title above the plate, the plate's top margin, and the drawing's own padding and spacing.
  const opening = 36 + PLATE_TOP + 40;
  return Math.max(10, Math.min(30, Math.floor((available - opening) / PLATE_LINE)));
}
/** Bar width of the hidden number's segments, in cells. */
const PEN_CELLS = 2.2;

/**
 * Colours that turn dark under a red filter: blues with almost no red (R ≤ 41), so every digit
 * of the hidden number goes black. They are mid, sky-ish blues rather than deep ones, so they
 * are about as light as the other colours (luminance ~130 vs ~145) and do not stand out as
 * darker ink to the naked eye.
 */
const DARK = ['#0091ea', '#039be5', '#2196f3', '#00a2ff', '#29b6f6', '#1e88e5'];
/**
 * Full-red colours that vanish under the filter, weighted towards magenta, pink-violet and
 * lavender so the blues always have neighbours of a similar hue; a little orange and pink for
 * variety (the bright yellows were dropped: much lighter than everything else).
 */
const LIGHT = ['#ff40ff', '#f070ff', '#ff66ff', '#f55cff', '#ff80ff', '#ea80fc', '#ff4081', '#ff80ab', '#ff6e40', '#ffab40'];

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
 * The number to hide, read like the ll prediction (tap “Notes” on the list, two motion inputs),
 * or null when nothing has been read: the plate then shows its neutral colours.
 * With two digits the red filter shows the first and the blue filter the second.
 */
export function plateAnswer(): string | null {
  const read = getP11Result();
  return read && /^\d{1,2}$/.test(read) ? read : null;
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
 * Whether a point lies inside `text`, drawn as upright digital clock digits stretched over the
 * whole plate (side by side when there are two). Clock segments are straight bars along the plate's rows and columns, so they stay clear at this
 * coarse resolution. Points are in cell units (x across, row down); `aspect` is a cell's
 * height divided by its width, so the number keeps its shape on screen.
 */
function mask(text: string, aspect: number, rows: number, from = 0, to = 1): (x: number, row: number) => boolean {
  const unit = 10; // canvas pixels per cell width
  const W = PLATE_COLS * unit;
  const H = Math.round(rows * unit * aspect);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return () => false;
  ctx.lineWidth = PEN_CELLS * unit;
  ctx.lineCap = 'square';
  const chars = [...text];
  // from / to: the part of the plate's width the number spans.
  const slotW = (W * (to - from)) / chars.length;
  const sy = (H - ctx.lineWidth * 1.2) / SEG_H;
  const sx = (slotW - ctx.lineWidth * 1.2) / SEG_W;
  chars.forEach((ch, k) => {
    const left = W * from + (k + 0.5) * slotW - (SEG_W * sx) / 2;
    const top = (H - SEG_H * sy) / 2;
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
function counting(plateRows: number): string[][] {
  const rows: string[][] = [[]];
  let used = 0; // digits on the current row
  for (let n = 1; ; n++) {
    const s = String(n);
    if (used + s.length > PLATE_COLS) {
      if (rows.length === plateRows) return rows;
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(s);
    used += s.length;
  }
}


/**
 * Two hidden numbers at once, one per filter. A digit's colour says which filter darkens it:
 * through red only what has almost no red stays dark, through blue only what has almost no
 * blue. Each class is a set of hues (all bright, R or B at 255 where they must vanish).
 */
const FOR_RED = DARK; // blue: dark under red only
const FOR_BLUE = ['#ff6d00', '#ff9100', '#ffab00', '#ff7a1a', '#f9a825']; // orange/amber: dark under blue only
const FOR_BOTH = ['#00b300', '#1faa00', '#00a040', '#43a047']; // green: dark under both
const FOR_NONE = ['#ff40ff', '#f070ff', '#ff66ff', '#f55cff', '#ff80ff', '#ea80fc', '#ff8cff']; // magenta/lavender: vanishes under both

/**
 * The plate's rows. A row's digits are spread evenly across it (a row that could not take
 * the next number is only slightly looser), so there are no blank gaps. The digits never
 * change; only the colours depend on the hidden number.
 *
 * One digit: red shows it. Inside it nearly every digit is blue (a run is broken only after
 * four); outside there are no blue digits.
 * Two digits: red shows the first (on the left), blue the second (on the right). Each is
 * decided on its own the same way, and a digit dark for both filters is green.
 */
export function plateRows(text: string | null, aspect: number, rows = PLATE_ROWS): PlateCell[][] {
  if (text === null) return neutralRows(aspect, rows);
  const chars = [...text];
  const two = chars.length === 2;
  // Two digits sit left and right, overlapping only a little: where both are dark the digit
  // must be green, and a long green column stands out to the naked eye.
  const inRed = mask(two ? chars[0] : text, aspect, rows, 0, two ? 0.68 : 1);
  const inBlue = two ? mask(chars[1], aspect, rows, 0.32, 1) : () => false;
  const colour = rng(97 + chars.reduce((h, c) => h * 31 + c.charCodeAt(0), 7));
  const pick = (a: string[]) => a[Math.floor(colour() * a.length)];
  return counting(rows).map((numbers, r) => {
    const digits = numbers.join('');
    const step = PLATE_COLS / digits.length;
    // Dark digits in a row just before this one, per filter.
    let runRed = 0;
    let runBlue = 0;
    const dark = (inside: boolean, run: number) => inside && colour() < (run >= 4 ? 0.6 : 0.95);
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

/**
 * The plate before anything is read, to show around beforehand: the same kinds of colour in
 * the same amounts as a plate hiding a two-digit number (taken from one hiding 34, the closest
 * to the average over 10–99), but shuffled over the page, so it looks like the reveal will and
 * no filter shows anything. Every 0 vanishes under both filters, so a peek through either
 * shows only scattered 1–9.
 */
function neutralRows(aspect: number, rows: number): PlateCell[][] {
  const kinds: string[][] = [FOR_RED, FOR_BLUE, FOR_BOTH, FOR_NONE];
  const NONE = 3;
  const reference = plateRows('34', aspect, rows);
  const kindOf = (color: string) => kinds.findIndex((k) => k.includes(color));
  const cells = reference.flat();
  const pool = cells.map((cell) => kindOf(cell.color));
  // The zeros take vanishing colours out of the pool; the other digits share what is left.
  for (const cell of cells) {
    if (cell.ch !== '0') continue;
    const k = pool.indexOf(NONE);
    if (k >= 0) pool.splice(k, 1);
  }
  const rand = rng(4242);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let i = 0;
  return reference.map((row) =>
    row.map((cell) => {
      const kind = kinds[cell.ch === '0' ? NONE : (pool[i++] ?? NONE)];
      return { ...cell, color: kind[Math.floor(rand() * kind.length)] };
    }),
  );
}

/** Height of a handwritten digit, in px, before each digit's own variation. */
const DIGIT = 30;
/**
 * Pen width: a marker rather than a fine pen. Under the filter the hidden number is only as
 * dark as the ink of the little digits that make it up, so heavier strokes show it better.
 */
const PEN = 4.4;
const jitter = (a: number) => (Math.random() * 2 - 1) * a;

/**
 * The plate as pen strokes, `width` wide with its top-left corner at (left, top). Written by
 * hand and messily: rows wander, digits sit off their cells and vary a lot in size, as when
 * writing quickly. Varies on every call.
 */
export function plateStrokes(answer: string | null, width: number, rows: number, left = 0, top = 0): Stroke[] {
  return plateLayout(answer, width, rows, left, top).strokes;
}

/** Where one handwritten digit of the plate sits, so it can be rewritten in place. */
export interface PlateSpot {
  x: number;
  y: number;
  size: number;
  color: string;
}

/**
 * The plate's strokes, plus the last two digits of its last number (the bottom-right corner):
 * where their strokes start and where each one sits, for showing an input there.
 */
function plateLayout(answer: string | null, width: number, rows: number, left: number, top: number) {
  const cellW = width / PLATE_COLS;
  const strokes: Stroke[] = [];
  const grid = plateRows(answer, PLATE_LINE / cellW, rows);
  const lastRow = grid.length - 1;
  const tail = { start: 0, spots: [] as PlateSpot[], digits: '' };
  grid.forEach((row, r) => {
    // Each row runs a little uphill or downhill and starts a little off, like a line written freehand.
    const tilt = jitter(0.06);
    const shift = jitter(cellW * 0.15);
    row.forEach((cell, c) => {
      // Sizes all over the place, but never tiny: a quarter of the digits clearly bigger, a few
      // a little smaller, the rest a bit either way (never below 85%, which no finger writes).
      const roll = Math.random();
      const size = roll < 0.25 ? 1.2 + Math.random() * 0.25 : roll < 0.4 ? 0.85 + Math.random() * 0.07 : 0.92 + Math.random() * 0.16;
      const cx = cell.x * cellW;
      const x = left + cx + shift + jitter(cellW * 0.16);
      const y = top + (r + 0.5) * PLATE_LINE + (cx - width / 2) * tilt + jitter(PLATE_LINE * 0.12) + (size - 1) * DIGIT * 0.3;
      if (r === lastRow && c >= row.length - 2) {
        if (!tail.spots.length) tail.start = strokes.length;
        tail.spots.push({ x, y, size, color: cell.color });
        tail.digits += cell.ch;
      }
      strokes.push(...digitStrokes(cell.ch, { x, y, size, color: cell.color }));
    });
  });
  return { strokes, tail };
}

const digitStrokes = (ch: string, spot: PlateSpot): Stroke[] =>
  handwrittenNumber(ch, spot.x, spot.y, (DIGIT * spot.size) / 168).map((st) => ({ ...st, color: spot.color, width: PEN }));

/**
 * Room above the first row: big digits and the rows' tilt reach above it, and a drawing is not
 * drawn beyond its own top edge.
 */
const PLATE_TOP = 18;
/** Side margin of the note's text; drawings span the whole screen width. */
const NOTE_MARGIN = 20;

/**
 * The plate as a handwritten drawing in the note, so it can be drawn on like any other: the
 * plate's strokes, then `extra` (whatever was drawn on it).
 */
export function plateDrawing(
  answer: string | null,
  rows: number,
  canvasWidth: number,
  extra: Stroke[] = [],
  id = uid(),
): DrawingBlock | null {
  const { strokes: digits, tail } = plateLayout(answer, canvasWidth - 2 * NOTE_MARGIN, rows, NOTE_MARGIN, PLATE_TOP);
  const strokes = [...digits, ...extra];
  const out = exportDrawing(strokes, canvasWidth, false);
  if (!out) return null;
  return { id, type: 'drawing', strokes, canvasWidth, fullCanvas: true, plate: { rows, strokes: digits.length, shown: answer, tail }, ...out };
}

/**
 * The plate with `text` (two digits) written in place of its last two digits, at the bottom
 * right; null restores them. The rest of the drawing is untouched. Null if it can't.
 */
export function withPlateTail(b: DrawingBlock, text: string | null): DrawingBlock | null {
  const plate = b.plate;
  if (!plate?.tail?.spots.length) return null;
  const { start, spots, digits } = plate.tail;
  const chars = [...(text ?? digits).padStart(spots.length, '0').slice(-spots.length)];
  // The tail is the end of the plate's own strokes: everything after plate.strokes was drawn on it.
  const written = spots.flatMap((spot, k) => digitStrokes(chars[k], spot));
  const strokes = [...b.strokes.slice(0, start), ...written, ...b.strokes.slice(plate.strokes)];
  const out = exportDrawing(strokes, b.canvasWidth, false);
  if (!out) return null;
  return { ...b, strokes, plate: { ...plate, strokes: start + written.length }, ...out };
}

const INPUT_KEY = 'fake-note:plate-input';
/** Where the filter note's number is put in: tapping “Notes” on the list, or inside the note. */
export type PlateInput = 'list' | 'note';
export function getPlateInput(): PlateInput {
  try {
    return localStorage.getItem(INPUT_KEY) === 'note' ? 'note' : 'list';
  } catch {
    return 'list';
  }
}
export function setPlateInput(where: PlateInput) {
  try {
    localStorage.setItem(INPUT_KEY, where);
  } catch {
    /* private mode: this session only */
  }
}

/**
 * The filter template note: a title and the plate (the counting, handwritten), nothing else.
 * `rows` is fitted to the screen it is made on (see plateRowsFor).
 */
export function plateNoteBlocks(rows: number, canvasWidth: number): Block[] {
  // Only the title is typed; everything else is the handwritten plate.
  const plate = plateDrawing(null, rows, canvasWidth);
  return [{ id: uid(), type: 'text', text: 'New Note' }, ...(plate ? [plate] : []), { id: uid(), type: 'text', text: '' }];
}
