import type { Block, Note } from '../types';

export function lineBlocks(note: Note) {
  return note.blocks.filter((b): b is Extract<Block, { text: string }> => b.type === 'text' || b.type === 'check');
}

export function noteTitle(note: Note): string {
  const first = lineBlocks(note).find((b) => b.text.trim());
  if (first) return first.text.trim();
  if (note.blocks.some((b) => b.type === 'drawing')) return 'Handwritten note';
  if (note.blocks.some((b) => b.type === 'image')) return 'Image';
  return 'New Note';
}

export function notePreview(note: Note): string {
  const lines = lineBlocks(note).filter((b) => b.text.trim());
  if (lines.length > 1) return lines.slice(1).map((b) => b.text.trim()).join(' ');
  if (lines.length === 1) {
    if (note.blocks.some((b) => b.type === 'drawing')) return 'Handwritten note';
    if (note.blocks.some((b) => b.type === 'image')) return '1 image';
    return 'No additional text';
  }
  if (note.blocks.some((b) => b.type === 'drawing')) return 'Handwritten note';
  return 'No additional text';
}

export function noteThumbnail(note: Note): { src: string; drawing: boolean } | null {
  const b = note.blocks.find((x) => x.type === 'image' || x.type === 'drawing');
  if (!b || (b.type !== 'image' && b.type !== 'drawing')) return null;
  return { src: b.src, drawing: b.type === 'drawing' };
}

export function isNoteEmpty(note: Note): boolean {
  return note.blocks.every((b) => (b.type === 'text' || b.type === 'check') && !b.text.trim());
}

export function noteText(note: Note): string {
  return lineBlocks(note).map((b) => b.text).join('\n');
}

export function matchesQuery(note: Note, q: string): boolean {
  if (!q) return true;
  return noteText(note).toLowerCase().includes(q.toLowerCase());
}
