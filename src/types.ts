export type ToolId = 'pen' | 'monoline' | 'highlighter' | 'eraser' | 'pencil' | 'fountain';

export interface Stroke {
  tool: ToolId;
  color: string;
  width: number;
  /** Flat list of x, y, pressure triples in canvas CSS pixels. */
  points: number[];
}

export interface TextBlock {
  id: string;
  type: 'text';
  text: string;
}

export interface CheckBlock {
  id: string;
  type: 'check';
  text: string;
  checked: boolean;
}

export interface ImageBlock {
  id: string;
  type: 'image';
  src: string;
  width: number;
  height: number;
}

export interface DrawingBlock {
  id: string;
  type: 'drawing';
  strokes: Stroke[];
  /** Width of the canvas the strokes were drawn on. */
  canvasWidth: number;
  /** Rendered (cropped) PNG preview. */
  src: string;
  width: number;
  height: number;
  /** Rendered from the top of the canvas (not cropped), keeping its on-screen position. */
  fullCanvas?: boolean;
  /**
   * A filter note's plate (see lib/plate): its first `strokes` strokes are the coloured digits,
   * redrawn on each opening; anything drawn after them is kept. `shown` is the number they hid
   * last time (null: neutral colours).
   */
  /** A scribble note's patch (see lib/scribble): which seed, and the score shown (null: image 1). */
  /** `strokes`: how many of the strokes are the patch's own (the rest were drawn on it). */
  /** `reel`: one of a reel note's images; `smile`: it shows the smiley under blue too; `score: false`: the smiley alone. */
  scribble?: { seed: number; shown: string | null; strokes?: number; reel?: boolean; smile?: boolean; score?: boolean };
  plate?: {
    rows: number;
    strokes: number;
    shown: string | null;
    /** The last two digits (bottom right), where an input in the note is shown while it is read. */
    tail?: { start: number; spots: { x: number; y: number; size: number; color: string }[]; digits: string };
  };
}

/** A scroll-driven flipbook that ends on the last secret input (see lib/flipbook). */
export interface FlipbookBlock {
  id: string;
  type: 'flipbook';
}

/** A page of coloured digits hiding a number that shows through red cellophane (see lib/plate). */
export interface PlateBlock {
  id: string;
  type: 'plate';
  /** Rows of digits, fitted to the screen it was made on (older plates: PLATE_ROWS). */
  rows?: number;
}

export type Block = TextBlock | CheckBlock | ImageBlock | DrawingBlock | FlipbookBlock | PlateBlock;
export type LineBlock = TextBlock | CheckBlock;

export interface Note {
  id: string;
  folderId: string;
  blocks: Block[];
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  locked: boolean;
  deletedAt: number | null;
}

export interface Folder {
  id: string;
  name: string;
  createdAt: number;
}

export type SortBy = 'edited' | 'created' | 'title';

/** A list note used by the secret number trick: `forced` is moved to the picked position. */
export interface ForceTemplate {
  id: string;
  title: string;
  items: string[];
  forced: string;
  /** Text between the number and the item, e.g. ' ' for "1 阿富汗" or '.' for "1.青花瓷". */
  sep?: string;
  /** The note in the list that shows this template. */
  noteId: string | null;
  builtin?: boolean;
  createdAt: number;
}

export interface Settings {
  sortBy: SortBy;
  groupByDate: boolean;
  gallery: boolean;
  passwordHash: string | null;
  passwordHint: string;
  activeTemplateId: string;
  /** Custom motion mode: a drawing per direction (keypad cell 1–9), strokes in screen coordinates. */
  motionDrawings?: Record<number, { strokes: Stroke[]; canvasWidth: number }>;
  /** Custom ×2 motion mode: a drawing per pair of moves, keyed first × 10 + second (11–99). */
  motionDrawings2?: Record<number, { strokes: Stroke[]; canvasWidth: number }>;
  /** Flip + Slide motion mode: keyed flip × 10 + slide (flip 0 = none, 1 = left, 2 = right). */
  flipDrawings?: Record<number, { strokes: Stroke[]; canvasWidth: number }>;
  /** Flip Only motion mode: keyed 1 (left flip) and 2 (right flip). */
  flipOnlyDrawings?: Record<number, { strokes: Stroke[]; canvasWidth: number }>;
}

export interface AppData {
  version: 1;
  notes: Note[];
  folders: Folder[];
  templates: ForceTemplate[];
  settings: Settings;
}

export const DEFAULT_FOLDER_ID = 'notes';
export const DELETED_FOLDER_ID = '__deleted__';
