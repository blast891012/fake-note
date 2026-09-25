import type { AppData, Block, ForceTemplate, Note } from '../types';
import { uid } from './id';
import { COUNTRIES, COUNTRY_NOTE_TITLE, TARGET_COUNTRY } from './countries';

export const BUILTIN_TEMPLATE_ID = 'countries';

export function builtinTemplate(noteId: string | null): ForceTemplate {
  return {
    id: BUILTIN_TEMPLATE_ID,
    title: COUNTRY_NOTE_TITLE,
    items: COUNTRIES,
    forced: TARGET_COUNTRY,
    sep: ' ',
    noteId,
    builtin: true,
    createdAt: 0,
  };
}

/**
 * Numbered lines of a template, with the forced item moved to position `n` (1-based)
 * and the item previously at `n` taking the forced item's old position.
 */
export function templateLines(t: Pick<ForceTemplate, 'items' | 'forced' | 'sep'>, n?: number): string[] {
  const list = [...t.items];
  const from = list.indexOf(t.forced);
  if (n !== undefined && from >= 0 && n >= 1 && n <= list.length) {
    const to = n - 1;
    [list[from], list[to]] = [list[to], list[from]];
  }
  const sep = t.sep ?? ' ';
  return list.map((item, i) => `${i + 1}${sep}${item}`);
}

export function templateBlocks(t: Pick<ForceTemplate, 'title' | 'items' | 'forced' | 'sep'>, n?: number): Block[] {
  return [t.title, ...templateLines(t, n)].map((text) => ({ id: uid(), type: 'text', text }));
}

/** Blocks for the built-in 「國家」 note. */
export function countryNoteBlocks(n?: number): Block[] {
  return templateBlocks(builtinTemplate(null), n);
}

function firstLine(n: Note): string {
  const first = n.blocks.find((b) => b.type === 'text' || b.type === 'check');
  return first && 'text' in first ? first.text.trim() : '';
}

/** The live note that shows a template: its linked note, or else the newest note with its title. */
export function findTemplateNote(notes: Note[], t: ForceTemplate): Note | undefined {
  const live = notes.filter((n) => n.deletedAt === null);
  return (
    live.find((n) => n.id === t.noteId) ??
    live.sort((a, b) => b.updatedAt - a.updatedAt).find((n) => firstLine(n) === t.title)
  );
}

export type ParseResult = { items: string[]; sep: string; title?: string } | { error: string };

/**
 * Parses pasted template content: one item per line, numbered 1, 2, 3… in order
 * ("1 阿富汗", "2. 阿爾巴尼亞", "3、…"). A leading line without a number is taken as the title.
 */
export function parseTemplateItems(text: string): ParseResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let title: string | undefined;
  if (lines.length && !/^\d/.test(lines[0])) title = lines.shift();
  if (lines.length < 2) return { error: 'Paste at least 2 numbered lines, e.g. “1 Apple”.' };
  const items: string[] = [];
  let sep = ' ';
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\d+)(\s*[.、．:：)）]?\s*)(.+)$/.exec(lines[i]);
    if (!m) return { error: `Line ${i + 1} has no number: “${lines[i]}”` };
    if (Number(m[1]) !== i + 1) return { error: `Expected number ${i + 1} but found ${m[1]}: “${lines[i]}”` };
    // Keep the pasted numbering style ("1 項目" / "1.項目") for the note.
    if (i === 0) sep = m[2] || ' ';
    items.push(m[3].trim());
  }
  return { items, sep, title };
}

/**
 * Resolves the typed forced word to a list item: an exact match, or else the single
 * item containing it (so "青花瓷" finds "青花瓷 周杰倫").
 */
export function matchForcedItem(items: string[], word: string): { item: string } | { error: string } {
  const w = word.trim();
  if (items.includes(w)) return { item: w };
  const hits = items.filter((it) => it.includes(w));
  if (hits.length === 1) return { item: hits[0] };
  if (hits.length > 1) return { error: `“${w}” matches ${hits.length} items. Type more of it to pick one.` };
  return { error: `“${w}” isn’t in the list. Enter one of the ${items.length} items.` };
}

export type SwipeDir = 'up' | 'down' | 'left' | 'right';

/** Two picked digits waiting for the forced note to be opened; `dir` is the first swipe on the list. */
export interface PendingTrick {
  a: number;
  b: number;
  dir: SwipeDir | null;
}

/**
 * Position to force: no swipe → the two-digit number (ab); up → a + b; left → |a − b|;
 * down → a × b; right → larger ÷ smaller (whole quotient).
 */
export function trickPosition({ a, b, dir }: PendingTrick): number {
  switch (dir) {
    case 'up':
      return a + b;
    case 'left':
      return Math.abs(a - b);
    case 'down':
      return a * b;
    case 'right':
      return Math.floor(Math.max(a, b) / Math.min(a, b));
    default:
      return a * 10 + b;
  }
}

export function activeTemplate(data: AppData): ForceTemplate | undefined {
  return (
    data.templates.find((t) => t.id === data.settings.activeTemplateId) ??
    data.templates.find((t) => t.id === BUILTIN_TEMPLATE_ID)
  );
}
