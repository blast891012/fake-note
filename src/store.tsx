import { createContext, useContext, useEffect, useReducer, useRef, type ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import { DEFAULT_FOLDER_ID, type AppData, type Block, type Folder, type ForceTemplate, type Note, type Settings } from './types';
import { seedData } from './lib/seed';
import { slimReelNote } from './lib/scribble';
import { uid } from './lib/id';
import { COUNTRY_NOTE_TITLE } from './lib/countries';
import { BUILTIN_TEMPLATE_ID, builtinTemplate, countryNoteBlocks, findTemplateNote } from './lib/magic';

const STORAGE_KEY = 'fake-note:data';
const DELETED_RETENTION = 30 * 86_400_000;

type Action =
  | { type: 'load'; data: AppData }
  | { type: 'createNote'; note: Note }
  | { type: 'setBlocks'; id: string; blocks: Block[]; touch: boolean }
  | { type: 'patchNote'; id: string; patch: Partial<Pick<Note, 'pinned' | 'locked' | 'folderId'>> }
  | { type: 'trash'; ids: string[] }
  | { type: 'recover'; ids: string[] }
  | { type: 'purge'; ids: string[] }
  | { type: 'move'; ids: string[]; folderId: string }
  | { type: 'createFolder'; folder: Folder }
  | { type: 'renameFolder'; id: string; name: string }
  | { type: 'deleteFolder'; id: string }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'addTemplate'; template: ForceTemplate }
  | { type: 'deleteTemplate'; id: string }
  | { type: 'updateTemplate'; id: string; patch: Partial<Omit<ForceTemplate, 'id' | 'builtin'>> };

interface State {
  loaded: boolean;
  data: AppData;
}

function mapNotes(data: AppData, ids: string[], fn: (n: Note) => Note): AppData {
  const set = new Set(ids);
  return { ...data, notes: data.notes.map((n) => (set.has(n.id) ? fn(n) : n)) };
}

function reducer(state: State, action: Action): State {
  if (action.type === 'load') return { loaded: true, data: action.data };
  const data = state.data;
  const now = Date.now();
  let next: AppData;
  switch (action.type) {
    case 'createNote':
      next = { ...data, notes: [action.note, ...data.notes] };
      break;
    case 'setBlocks':
      next = mapNotes(data, [action.id], (n) => ({
        ...n,
        blocks: action.blocks,
        updatedAt: action.touch ? now : n.updatedAt,
      }));
      break;
    case 'patchNote':
      next = mapNotes(data, [action.id], (n) => ({ ...n, ...action.patch }));
      break;
    case 'trash':
      next = mapNotes(data, action.ids, (n) => ({ ...n, deletedAt: now, pinned: false }));
      break;
    case 'recover':
      next = mapNotes(data, action.ids, (n) => ({
        ...n,
        deletedAt: null,
        folderId: data.folders.some((f) => f.id === n.folderId) ? n.folderId : DEFAULT_FOLDER_ID,
      }));
      break;
    case 'purge': {
      const ids = new Set(action.ids);
      next = { ...data, notes: data.notes.filter((n) => !ids.has(n.id)) };
      break;
    }
    case 'move':
      next = mapNotes(data, action.ids, (n) => ({ ...n, folderId: action.folderId, deletedAt: null }));
      break;
    case 'createFolder':
      next = { ...data, folders: [...data.folders, action.folder] };
      break;
    case 'renameFolder':
      next = { ...data, folders: data.folders.map((f) => (f.id === action.id ? { ...f, name: action.name } : f)) };
      break;
    case 'deleteFolder':
      next = {
        ...data,
        folders: data.folders.filter((f) => f.id !== action.id),
        notes: data.notes.map((n) =>
          n.folderId === action.id && n.deletedAt === null ? { ...n, deletedAt: now, pinned: false } : n,
        ),
      };
      break;
    case 'settings':
      next = { ...data, settings: { ...data.settings, ...action.patch } };
      break;
    case 'addTemplate':
      next = {
        ...data,
        templates: [...data.templates, action.template],
        settings: { ...data.settings, activeTemplateId: action.template.id },
      };
      break;
    case 'updateTemplate':
      next = {
        ...data,
        templates: data.templates.map((t) => (t.id === action.id ? { ...t, ...action.patch } : t)),
        settings: { ...data.settings, activeTemplateId: action.id },
      };
      break;
    case 'deleteTemplate':
      next = {
        ...data,
        templates: data.templates.filter((t) => t.id !== action.id || t.builtin),
        settings: {
          ...data.settings,
          activeTemplateId: data.settings.activeTemplateId === action.id ? BUILTIN_TEMPLATE_ID : data.settings.activeTemplateId,
        },
      };
      break;
  }
  return { ...state, data: next };
}

function normalize(raw: AppData | undefined): AppData {
  if (!raw || raw.version !== 1) return seedData();
  const folders = raw.folders.some((f) => f.id === DEFAULT_FOLDER_ID)
    ? raw.folders
    : [{ id: DEFAULT_FOLDER_ID, name: 'Notes', createdAt: 0 }, ...raw.folders];
  const notes = slimReels(fillCountryNote(raw.notes));
  // Saves from before templates existed only have the built-in 「國家」 list.
  let templates = raw.templates ?? [];
  if (!templates.some((t) => t.builtin)) {
    const builtin = builtinTemplate(null);
    templates = [{ ...builtin, noteId: findTemplateNote(notes, builtin)?.id ?? null }, ...templates];
  }
  const settings = { ...seedData().settings, ...raw.settings };
  if (!templates.some((t) => t.id === settings.activeTemplateId)) settings.activeTemplateId = BUILTIN_TEMPLATE_ID;
  return {
    ...raw,
    notes,
    templates,
    folders,
    settings,
  };
}

/** Reel notes from before reel images were drawn on the spot (tens of megabytes each). */
function slimReels(notes: Note[]): Note[] {
  return notes.map((n) => {
    const blocks = slimReelNote(n.blocks);
    return blocks.some((b, i) => b !== n.blocks[i]) ? { ...n, blocks } : n;
  });
}

/** Older saves have an empty 「國家」 note; give it the country list. */
function fillCountryNote(notes: Note[]): Note[] {
  const now = Date.now();
  return notes
    .filter((n) => n.deletedAt === null || now - n.deletedAt < DELETED_RETENTION)
    .map((n) => {
      const lines = n.blocks.filter((b) => b.type === 'text' || b.type === 'check');
      const first = lines[0];
      if (first && 'text' in first && first.text.trim() === COUNTRY_NOTE_TITLE && lines.length === 1) {
        return { ...n, blocks: countryNoteBlocks() };
      }
      return n;
    });
}

export class Actions {
  constructor(private dispatch: (a: Action) => void) {}

  /** `at` backdates the note (created and edited time). */
  createNote(folderId: string, blocks?: Block[], at?: number): string {
    const now = at ?? Date.now();
    const note: Note = {
      id: uid(),
      folderId,
      blocks: blocks ?? [{ id: uid(), type: 'text', text: '' }],
      createdAt: now,
      updatedAt: now,
      pinned: false,
      locked: false,
      deletedAt: null,
    };
    this.dispatch({ type: 'createNote', note });
    return note.id;
  }
  /** `touch: false` changes the content without bumping the edited date. */
  setBlocks(id: string, blocks: Block[], touch = true) {
    this.dispatch({ type: 'setBlocks', id, blocks, touch });
  }
  setPinned(id: string, pinned: boolean) {
    this.dispatch({ type: 'patchNote', id, patch: { pinned } });
  }
  setLocked(id: string, locked: boolean) {
    this.dispatch({ type: 'patchNote', id, patch: { locked } });
  }
  trash(ids: string[]) {
    this.dispatch({ type: 'trash', ids });
  }
  recover(ids: string[]) {
    this.dispatch({ type: 'recover', ids });
  }
  purge(ids: string[]) {
    this.dispatch({ type: 'purge', ids });
  }
  move(ids: string[], folderId: string) {
    this.dispatch({ type: 'move', ids, folderId });
  }
  createFolder(name: string): string {
    const folder: Folder = { id: uid(), name, createdAt: Date.now() };
    this.dispatch({ type: 'createFolder', folder });
    return folder.id;
  }
  renameFolder(id: string, name: string) {
    this.dispatch({ type: 'renameFolder', id, name });
  }
  deleteFolder(id: string) {
    this.dispatch({ type: 'deleteFolder', id });
  }
  addTemplate(template: ForceTemplate) {
    this.dispatch({ type: 'addTemplate', template });
  }
  /** Updates a template in place and makes it the active one. */
  updateTemplate(id: string, patch: Partial<Omit<ForceTemplate, 'id' | 'builtin'>>) {
    this.dispatch({ type: 'updateTemplate', id, patch });
  }
  deleteTemplate(id: string) {
    this.dispatch({ type: 'deleteTemplate', id });
  }
  settings(patch: Partial<Settings>) {
    this.dispatch({ type: 'settings', patch });
  }
}

interface Ctx {
  data: AppData;
  actions: Actions;
}

const StoreContext = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { loaded: false, data: seedData() });
  const actionsRef = useRef<Actions>();
  if (!actionsRef.current) actionsRef.current = new Actions(dispatch);

  useEffect(() => {
    get<AppData>(STORAGE_KEY)
      .then((raw) => dispatch({ type: 'load', data: normalize(raw) }))
      .catch(() => dispatch({ type: 'load', data: seedData() }));
  }, []);

  // Persist (debounced) after every change once loaded.
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    if (!state.loaded) return;
    const timer = window.setTimeout(() => void set(STORAGE_KEY, state.data).catch(() => {}), 250);
    return () => window.clearTimeout(timer);
  }, [state]);
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden' && latest.current.loaded) {
        void set(STORAGE_KEY, latest.current.data).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, []);

  if (!state.loaded) return null;
  return <StoreContext.Provider value={{ data: state.data, actions: actionsRef.current }}>{children}</StoreContext.Provider>;
}

export function useStore(): Ctx {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore outside StoreProvider');
  return ctx;
}
