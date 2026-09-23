import type { Block, Note } from '../types';
import { uid } from './id';
import { COUNTRY_NOTE_TITLE, countryLines } from './countries';

/** Blocks for the 「國家」 note, with 日本 moved to position `n` when given. */
export function countryNoteBlocks(n?: number): Block[] {
  return [COUNTRY_NOTE_TITLE, ...countryLines(n)].map((text) => ({ id: uid(), type: 'text', text }));
}

export function findCountryNote(notes: Note[]): Note | undefined {
  return notes
    .filter((n) => n.deletedAt === null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .find((n) => {
      const first = n.blocks.find((b) => b.type === 'text' || b.type === 'check');
      return first && 'text' in first && first.text.trim() === COUNTRY_NOTE_TITLE;
    });
}
