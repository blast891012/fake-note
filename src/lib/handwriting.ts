import type { Stroke } from '../types';
import { HANZI_STROKES } from './hanzi/strokes';

type Pt = [number, number];
/** A glyph: its width, its strokes, the space after it (default 42) and its point wobble (default 2.2). */
type Glyph = { w: number; strokes: Pt[][]; gap?: number; jitter?: number };

/**
 * Hand-traced digit shapes. Units are points with a cap height of ~165;
 * each digit is one or more strokes and has its own width, like real handwriting.
 */
const DIGITS: Record<string, Glyph> = {
  '0': {
    w: 84,
    strokes: [[
      [50, 2], [26, 10], [10, 40], [4, 84], [10, 128], [30, 160], [54, 166], [74, 148],
      [82, 110], [80, 62], [70, 24], [52, 4], [38, 8],
    ]],
  },
  '1': { w: 45, strokes: [[[4, 32], [22, 16], [38, 0], [38, 60], [37, 120], [36, 165]]] },
  '2': {
    w: 112,
    strokes: [[
      [0, 34], [14, 26], [40, 21], [70, 21], [88, 21], [96, 30], [96, 48], [86, 72],
      [68, 106], [50, 142], [38, 164], [70, 164], [100, 163], [118, 162], [120, 165],
    ]],
  },
  '3': {
    w: 74,
    strokes: [[
      [0, 12], [30, 3], [60, 0], [70, 1], [71, 12], [66, 26], [50, 52], [32, 79],
      [22, 85], [14, 88], [24, 83], [44, 80], [62, 80], [71, 88], [72, 104],
      [66, 126], [52, 148], [34, 160], [7, 168],
    ]],
  },
  '4': {
    w: 92,
    strokes: [
      [[58, 0], [38, 40], [16, 82], [4, 108], [40, 108], [72, 106], [92, 104]],
      [[66, 52], [65, 100], [64, 140], [63, 168]],
    ],
  },
  '5': {
    w: 84,
    strokes: [[
      [80, 3], [50, 4], [20, 6], [16, 40], [12, 72], [36, 62], [60, 66], [76, 84],
      [78, 112], [68, 140], [46, 160], [20, 166], [2, 160],
    ]],
  },
  '6': {
    w: 80,
    strokes: [[
      [70, 0], [48, 26], [26, 62], [12, 100], [10, 136], [24, 160], [48, 166],
      [68, 150], [74, 124], [62, 104], [40, 100], [20, 112], [12, 124],
    ]],
  },
  '7': {
    w: 88,
    strokes: [[[0, 10], [30, 4], [66, 2], [86, 2], [84, 14], [66, 50], [50, 90], [38, 128], [30, 166]]],
  },
  '8': {
    w: 78,
    strokes: [[
      [66, 16], [48, 2], [24, 4], [12, 22], [18, 46], [40, 66], [64, 88], [74, 114],
      [68, 146], [44, 164], [18, 156], [8, 130], [18, 104], [42, 82], [62, 56], [70, 32], [66, 16],
    ]],
  },
  '9': {
    w: 78,
    strokes: [[
      [72, 28], [58, 6], [32, 2], [12, 18], [8, 44], [22, 64], [46, 66], [66, 50],
      [74, 30], [72, 70], [66, 116], [60, 166],
    ]],
  },
};

/** Points around a circle (a hand-drawn loop), closed. */
function loop(cx: number, cy: number, r: number, start = -90): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = ((start + i * 30) * Math.PI) / 180;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

/** Card rank A and the four suits, drawn like the digits above. */
const CARD_GLYPHS: Record<string, Glyph> = {
  A: {
    w: 92,
    strokes: [
      [[4, 168], [18, 120], [32, 70], [46, 4], [60, 70], [74, 120], [90, 168]],
      [[22, 112], [46, 109], [72, 112]],
    ],
  },
  '♥': {
    w: 110,
    strokes: [[
      [55, 58], [48, 38], [35, 28], [18, 31], [6, 48], [8, 72], [25, 100], [55, 150],
      [85, 100], [102, 72], [104, 48], [92, 31], [75, 28], [62, 38], [55, 58],
    ]],
  },
  '♦': {
    w: 92,
    strokes: [[
      [46, 12], [58, 32], [71, 53], [81, 69], [90, 85], [80, 101], [70, 117], [58, 137], [46, 158],
      [34, 137], [22, 117], [12, 101], [2, 85], [11, 69], [21, 53], [33, 32], [46, 12],
    ]],
  },
  '♠': {
    w: 110,
    strokes: [
      [
        [55, 108], [48, 122], [35, 130], [18, 126], [6, 110], [8, 86], [25, 60], [55, 10],
        [85, 60], [102, 86], [104, 110], [92, 126], [75, 130], [62, 122], [55, 108],
      ],
      [[55, 112], [49, 138], [40, 162], [70, 162], [61, 138], [55, 112]],
    ],
  },
  '♣': {
    w: 112,
    strokes: [
      loop(56, 40, 24),
      loop(27, 92, 24, 0),
      loop(85, 92, 24, 180),
      [[56, 100], [50, 136], [41, 162], [71, 162], [62, 136], [56, 100]],
    ],
  },
};
Object.assign(DIGITS, CARD_GLYPHS);

/** A plain vertical line (no flag like a 1): two of them make the “ll” prediction you turn into arrows. */
DIGITS.l = { w: 24, strokes: [[[14, 0], [12, 20], [12, 60], [11, 110], [9, 150], [8, 190]]] };

/** 不可能, in the same units (square, so write them at about half scale). */
const HANZI: Record<string, Glyph> = {
  不: {
    w: 150,
    strokes: [
      [[8, 24], [75, 19], [142, 14]],
      [[88, 22], [64, 66], [34, 104], [6, 128]],
      [[72, 62], [73, 115], [74, 166]],
      [[96, 84], [120, 100], [138, 120]],
    ],
  },
  可: {
    w: 150,
    strokes: [
      [[4, 22], [75, 19], [146, 16]],
      [[24, 58], [25, 86], [26, 114]],
      [[24, 58], [70, 55], [86, 56], [85, 84], [84, 110]],
      [[26, 108], [56, 107], [84, 106]],
      [[118, 20], [120, 90], [119, 158], [106, 166], [92, 156]],
    ],
  },
  能: {
    w: 150,
    strokes: [
      [[38, 6], [26, 24], [14, 42], [36, 40], [60, 37]],
      [[48, 24], [56, 34], [62, 44]],
      [[16, 62], [16, 116], [8, 164]],
      [[16, 62], [56, 60], [56, 110], [55, 152], [46, 164], [38, 158]],
      [[18, 92], [36, 91], [54, 90]],
      [[18, 120], [36, 119], [54, 118]],
      [[126, 10], [106, 24], [86, 36]],
      [[88, 4], [88, 40], [88, 62], [98, 72], [124, 71], [140, 68], [142, 56]],
      [[128, 92], [108, 106], [86, 118]],
      [[88, 84], [88, 120], [88, 148], [98, 160], [126, 159], [142, 156], [146, 142]],
    ],
  },
};
Object.assign(DIGITS, HANZI);

const rand = (a: number) => (Math.random() * 2 - 1) * a;

/** Catmull-Rom interpolation so strokes come out as smooth, dense point lists. */
function smooth(points: Pt[], steps = 8): Pt[] {
  const out: Pt[] = [];
  const p = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Country-name characters from the stroke data, scaled to the digits' 168 cap height. */
const hanziCache: Record<string, Glyph> = {};
function hanziGlyph(c: string): Glyph | undefined {
  if (hanziCache[c]) return hanziCache[c];
  const raw = HANZI_STROKES[c];
  if (!raw) return undefined;
  const k = 168 / 1024;
  const strokes = raw.map((flat) => {
    const pts: Pt[] = [];
    for (let i = 0; i < flat.length; i += 2) pts.push([flat[i] * k, (900 - flat[i + 1]) * k]);
    return pts;
  });
  return (hanziCache[c] = { w: 168, strokes, gap: 12, jitter: 1 });
}

const glyphsOf = (text: string) =>
  [...text].map((c) => DIGITS[c] ?? hanziGlyph(c)).filter((g): g is Glyph => !!g);

/** Width of `text` written by handwrittenNumber at scale 1. */
export function handwritingWidth(text: string): number {
  const glyphs = glyphsOf(text);
  return glyphs.reduce((sum, g, i) => sum + g.w + (i < glyphs.length - 1 ? (g.gap ?? 42) : 0), 0);
}

/**
 * Builds pen strokes that write `text` (digits, A, the suits ♠♥♦♣, 不可能 and the country
 * names) centred horizontally at `centerX`, with the glyphs' vertical centre at `centerY`.
 * Every call varies slightly so it never looks machine-made.
 */
export function handwrittenNumber(text: string, centerX: number, centerY: number, scale = 1): Stroke[] {
  if (text.includes('\n')) return handwrittenGrid(text.split('\n'), centerX, centerY, scale);
  const glyphs = glyphsOf(text);
  let x = centerX - (handwritingWidth(text) * scale) / 2;
  const top = centerY - (168 * scale) / 2;
  const strokes: Stroke[] = [];
  // Thinner pen for small writing (long country names) so it doesn't look bold.
  const width = Math.max(1.6, Math.min(2.2, 4.4 * scale));
  for (const g of glyphs) {
    const s = scale * (1 + rand(0.05));
    const dy = rand(10) * scale;
    const slant = rand(0.05);
    const ox = x;
    for (const raw of g.strokes) {
      const j = g.jitter ?? 2.2;
      const pts = smooth(raw.map(([px, py]) => [px + rand(j), py + rand(j)] as Pt));
      const flat: number[] = [];
      for (const [px, py] of pts) {
        flat.push(ox + (px + (168 - py) * slant) * s, top + dy + py * s, 0.5);
      }
      strokes.push({ tool: 'pen', color: '#000000', width, points: flat });
    }
    x += (g.w + (g.gap ?? 42)) * scale;
  }
  return strokes;
}

/**
 * Rows of glyphs on an even grid (e.g. "123\n456\n789" as a keypad), each glyph centred in
 * its cell so the columns line up despite the different widths.
 */
function handwrittenGrid(rows: string[], centerX: number, centerY: number, scale: number): Stroke[] {
  const cellW = 150;
  const cellH = 230;
  const cols = Math.max(...rows.map((r) => [...r].length));
  const strokes: Stroke[] = [];
  rows.forEach((row, r) => {
    const cy = centerY + (r - (rows.length - 1) / 2) * cellH * scale;
    [...row].forEach((c, i) => {
      const cx = centerX + (i - (cols - 1) / 2) * cellW * scale;
      strokes.push(...handwrittenNumber(c, cx + rand(4) * scale, cy, scale));
    });
  });
  return strokes;
}
