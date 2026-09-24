import type { Block, ForceTemplate, Note } from '../types';
import { uid } from './id';
import { COUNTRIES, COUNTRY_NOTE_TITLE, TARGET_COUNTRY } from './countries';

export const BUILTIN_TEMPLATE_ID = 'countries';

export function builtinTemplate(noteId: string | null): ForceTemplate {
  return {
    id: BUILTIN_TEMPLATE_ID,
    title: COUNTRY_NOTE_TITLE,
    items: COUNTRIES,
    forced: TARGET_COUNTRY,
    noteId,
    builtin: true,
    createdAt: 0,
  };
}

/**
 * Numbered lines of a template, with the forced item moved to position `n` (1-based)
 * and the item previously at `n` taking the forced item's old position.
 */
export function templateLines(t: Pick<ForceTemplate, 'items' | 'forced'>, n?: number): string[] {
  const list = [...t.items];
  const from = list.indexOf(t.forced);
  if (n !== undefined && from >= 0 && n >= 1 && n <= list.length) {
    const to = n - 1;
    [list[from], list[to]] = [list[to], list[from]];
  }
  return list.map((item, i) => `${i + 1} ${item}`);
}

export function templateBlocks(t: Pick<ForceTemplate, 'title' | 'items' | 'forced'>, n?: number): Block[] {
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

export type ParseResult = { items: string[]; title?: string } | { error: string };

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
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\d+)\s*[.、．:：)）]?\s*(.+)$/.exec(lines[i]);
    if (!m) return { error: `Line ${i + 1} has no number: “${lines[i]}”` };
    if (Number(m[1]) !== i + 1) return { error: `Expected number ${i + 1} but found ${m[1]}: “${lines[i]}”` };
    items.push(m[2].trim());
  }
  return { items, title };
}
