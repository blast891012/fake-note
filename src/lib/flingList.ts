import type { Block } from '../types';
import { COUNTRIES } from './countries';
import { uid } from './id';

/**
 * Fling list: a plain, widely spaced list of countries. The first fling after opening it
 * comes to rest with one item mid-screen and one above and below, and those three show the
 * performer's words instead. The swap is display-only: each item turns back into its real
 * text once it has scrolled off screen, so the note itself never changes.
 */

const WORDS_KEY = 'fake-note:fling-words';
const NOTE_KEY = 'fake-note:fling-list-note';
const DEFAULT_WORDS = '日本 台灣 荷蘭';
/** Blank lines after each item: about 216px apart, so three items fit between the bars. */
export const FLING_GAP = 8;
export const FLING_LIST_TITLE = '世界各國';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: this session only */
  }
}

export const getFlingWordsText = () => read(WORDS_KEY) ?? DEFAULT_WORDS;
export const setFlingWordsText = (text: string) => write(WORDS_KEY, text.trim());
export const parseFlingWords = (text: string) => text.split(/[\s、,，/]+/).filter(Boolean);
export const getFlingListNoteId = () => read(NOTE_KEY);
export const setFlingListNoteId = (id: string) => write(NOTE_KEY, id);

/**
 * The fling list note: a title, then every country followed by FLING_GAP blank lines. The
 * blank lines after each item are one multi-line block, keeping the note to ~390 blocks.
 */
export function flingListBlocks(): Block[] {
  const line = (text: string): Block => ({ id: uid(), type: 'text', text });
  const gap = '\n'.repeat(FLING_GAP - 1);
  const out: Block[] = [line(FLING_LIST_TITLE)];
  for (const c of COUNTRIES) out.push(line(c), line(gap));
  return out;
}
