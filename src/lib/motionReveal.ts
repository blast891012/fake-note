import type { Block } from '../types';
import { COUNTRIES } from './countries';
import { uid } from './id';

/**
 * Motion-defined reveal: a long block of country names that scrolls normally. The cells
 * inside the answer's shape behave differently while scrolling — their characters change
 * (flicker) or slide at another speed (parallax) — so the eye groups them into the answer.
 * When the scroll stops every cell is an ordinary character and the shape disappears.
 */

export const MR_COLS = 24;
/** Line height in character widths (cells are 1 × MR_LINE). */
export const MR_LINE = 1.35;
/** Rows per big character: square on screen. */
export const MR_CHAR_ROWS = Math.round(MR_COLS / MR_LINE);
/** Plain rows above and below the shape. */
export const MR_MARGIN = 14;

const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);

/** The country names in a fixed shuffled order, joined into one long stream of characters. */
export function nameStream(seed: string, length: number): string[] {
  let s = hash(seed) || 1;
  const rand = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const out: string[] = [];
  while (out.length < length) {
    const names = [...COUNTRIES];
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
    out.push(...[...names.join('、')], '、');
  }
  return out;
}

/**
 * Which cells are inside the answer: its characters stacked top to bottom, each one filling
 * the width, rendered with a bold system font. Returns the mask and its row count.
 */
export function revealMask(text: string): { mask: boolean[]; rows: number } {
  const chars = [...text];
  const rows = MR_MARGIN * 2 + chars.length * MR_CHAR_ROWS;
  const mask = new Array<boolean>(rows * MR_COLS).fill(false);
  const canvas = document.createElement('canvas');
  canvas.width = MR_COLS;
  canvas.height = MR_CHAR_ROWS;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { mask, rows };
  const family = '-apple-system, "PingFang TC", "Heiti TC", "Noto Sans CJK TC", sans-serif';
  chars.forEach((c, k) => {
    ctx.setTransform(1, 0, 0, MR_CHAR_ROWS / MR_COLS, 0, 0); // cells are taller than wide
    ctx.clearRect(0, 0, MR_COLS, MR_COLS);
    ctx.font = `900 ${MR_COLS - 2}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Outline too: thin strokes are hard to see in motion.
    ctx.lineWidth = 1.2;
    ctx.lineJoin = 'round';
    ctx.strokeText(c, MR_COLS / 2, MR_COLS / 2 + 1);
    ctx.fillText(c, MR_COLS / 2, MR_COLS / 2 + 1);
    const data = ctx.getImageData(0, 0, MR_COLS, MR_CHAR_ROWS).data;
    const top = MR_MARGIN + k * MR_CHAR_ROWS;
    for (let i = 0; i < MR_COLS * MR_CHAR_ROWS; i++) {
      if (data[i * 4 + 3] > 80) mask[top * MR_COLS + i] = true;
    }
  });
  return { mask, rows };
}

/** The template note for the flicker / parallax reveal: a plain-looking list of countries. */
export function motionRevealNoteBlocks(style: 'flicker' | 'parallax'): Block[] {
  const line = (text: string): Block => ({ id: uid(), type: 'text', text });
  return [
    line('世界各國'),
    line('把聯合國會員國的名字全部抄一遍，順序是亂的，之後再慢慢整理。'),
    { id: uid(), type: 'flipbook', style },
    line('（還沒整理完）'),
  ];
}
