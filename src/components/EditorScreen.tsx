import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { useNav } from '../nav';
import { useOverlay, type MenuItem } from './Overlay';
import { BackButton, GlassButton, TopBar } from './Chrome';
import DrawingEditor from './DrawingEditor';
import MotionDrawings, { type DrawingsKind } from './MotionDrawings';
import MagicPicker from './MagicPicker';
import TemplateForm from './TemplateForm';
import { Check, Checklist, Compose, Ellipsis, Folder, Lock, LockOpen, Markup, Paperclip, Pin, PinSlash, Plus, ShareIcon, Trash, Undo } from './Icons';
import type { Block, DrawingBlock, ForceTemplate, LineBlock, Note, Stroke } from '../types';
import { uid } from '../lib/id';
import { DEV } from '../lib/edition';
import { longDate } from '../lib/date';
import { isNoteEmpty, lineBlocks, noteText, noteTitle } from '../lib/note';
import { drawStroke, drawingOriginY, exportDrawing, loadImageFile } from '../lib/drawing';
import { MS_BETWEEN, MS_PER_POINT, MOTION_CELLS, drawingFor, getDrawingReveal, hasInk, nearestCell, setDrawingReveal, type MotionDrawing } from '../lib/motionDrawings';
import { hashPassword } from '../lib/crypto';
import { useKeyboardInset } from '../lib/useKeyboardInset';
import {
  DEFAULT_MOTION_THRESHOLD,
  DEFAULT_VERTICAL_GAIN,
  GAIN_LEVELS,
  THRESHOLD_LEVELS,
  getMotionThreshold,
  getVerticalGain,
  getMotionMode,
  setMotionMode,
  cardClassifier,
  rankLabel,
  SUITS,
  type MotionMode,
  listenForDigits,
  requestMotionPermission,
  getUprightScreen,
  setUprightScreen,
  getFlipOrder,
  setFlipOrder,
  getFlipSwap,
  setFlipSwap,
  getFlipSwapEnds,
  setFlipSwapEnds,
  getFlipTrigger,
  setFlipTrigger,
  FLIP_TRIGGERS,
  watchFlip,
  setMotionThreshold,
  setVerticalGain,
  type MotionStatus,
} from '../lib/motionInput';
import { handwritingWidth, handwrittenNumber } from '../lib/handwriting';
import { COUNTRY_CODES } from '../lib/countryCodes';
import { flipbookNoteBlocks, getFlipResult, getRevealMode, setFlipResult, setRevealMode, type RevealMode } from '../lib/flipbook';
import Flipbook from './Flipbook';
import Plate from './Plate';
import {
  getReelWait,
  getSmileWait,
  getScribbleSwitch,
  getScribbleWhen,
  drawReel,
  reelNoteBlocks,
  scribbleDrawing,
  scribbleNoteBlocks,
  setReelWait,
  setSmileWait,
  setScribbleSwitch,
  setScribbleWhen,
  type ReelState,
} from '../lib/scribble';
import { getPlateInput, plateAnswer, plateDrawing, plateNoteBlocks, plateRowsFor, setPlateInput, withPlateTail } from '../lib/plate';
import { SHOPPING_LIST, getP11NoteId, getP11Result, setP11FeedbackId, setP11Note, setP11Result, withAnswer } from '../lib/predict11';
import { activeTemplate, findTemplateNote, matchForcedItem, templateBlocks, templateLines } from '../lib/magic';
import { getFlingStop, setFlingStop, useFlingStop } from '../lib/useFlingStop';
import {
  flingListBlocks,
  getFlingListNoteId,
  getFlingWordsText,
  parseFlingWords,
  setFlingListNoteId,
  setFlingWordsText,
} from '../lib/flingList';
import { PRESETS, type Preset } from '../lib/presets';

const MOTION_DEBUG_KEY = 'fake-note:motion-debug';

/**
 * Faint testing indicator while motion input listens: ○ settling (with the current
 * motion level), ● ready, digits read so far, and a brief red dot when a motion was ignored.
 */
/** `flip`: Flip + Slide's flip so far, L / R, or - for none yet. */
function MotionIndicator({ status, card, flip }: { status: MotionStatus; card?: boolean; flip?: string }) {
  const [flash, setFlash] = useState(false);
  const flashTimer = useRef<number>();
  useEffect(() => {
    if (status.kind !== 'ignored') return;
    // The timer outlives later status updates, so the red always clears.
    setFlash(true);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(false), 700);
  }, [status]);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const dot = status.kind === 'waiting' || status.kind === 'ignored' ? '○' : '●';
  const [d1, d2] = status.digits;
  const a = d1 === undefined ? undefined : card ? SUITS[d1] : d1;
  const b = d2 === undefined ? undefined : card ? rankLabel(d2) : d2;
  const level =
    status.kind === 'waiting' && status.level !== undefined
      ? ` ${status.level.toFixed(2)}`
      : status.kind === 'ready' && status.level !== undefined && status.trigger !== undefined
        ? ` ${status.level.toFixed(2)}/${status.trigger.toFixed(2)}`
        : '';
  return (
    <div className={`motion-indicator ${flash ? 'ignored' : ''}`} aria-hidden="true">
      {flash ? '●' : dot} {flip !== undefined && `${flip} `}
      {a ?? '_'} {b ?? '_'}
      {level}
    </div>
  );
}

const isLine = (b: Block): b is LineBlock => b.type === 'text' || b.type === 'check';
const textBlock = (text = ''): Block => ({ id: uid(), type: 'text', text });

export default function EditorScreen({ noteId, autoFocus }: { noteId: string; autoFocus?: boolean }) {
  const { data } = useStore();
  const nav = useNav();
  const note = data.notes.find((n) => n.id === noteId);

  if (!note) {
    return (
      <div className="page editor-page">
        <TopBar left={<BackButton onClick={nav.pop} />} />
      </div>
    );
  }
  if (note.locked && !nav.unlocked) return <LockedView note={note} />;
  return <NoteEditor note={note} autoFocus={autoFocus} />;
}

function useUnlock() {
  const { data } = useStore();
  const nav = useNav();
  const overlay = useOverlay();
  return async (): Promise<boolean> => {
    const { passwordHash, passwordHint } = data.settings;
    if (!passwordHash) {
      nav.setUnlocked(true);
      return true;
    }
    for (;;) {
      const r = await overlay.dialog({
        title: 'Enter Password',
        message: `Enter the password for “Notes”.${passwordHint ? `\nHint: ${passwordHint}` : ''}`,
        fields: [{ placeholder: 'Password', type: 'password' }],
        buttons: [{ label: 'Cancel', style: 'cancel' }, { label: 'OK', requiresInput: true }],
      });
      if (r.index !== 1) return false;
      if ((await hashPassword(r.values[0])) === passwordHash) {
        nav.setUnlocked(true);
        return true;
      }
      await overlay.dialog({ title: 'Incorrect Password', buttons: [{ label: 'OK' }] });
    }
  };
}

function LockedView({ note }: { note: Note }) {
  const nav = useNav();
  const unlock = useUnlock();
  return (
    <div className="page editor-page">
      <TopBar left={<BackButton onClick={nav.pop} />} />
      <div className="locked-view">
        <Lock size={54} />
        <div className="locked-title">This note is locked.</div>
        <div className="locked-sub">{noteTitle(note)}</div>
        <button className="locked-button" onClick={() => void unlock()}>View Note</button>
      </div>
    </div>
  );
}

interface Focus {
  id: string;
  pos: number;
}

function NoteEditor({ note, autoFocus }: { note: Note; autoFocus?: boolean }) {
  const { data, actions } = useStore();
  const nav = useNav();
  const overlay = useOverlay();
  const keyboard = useKeyboardInset();
  const blocks = note.blocks;
  const refs = useRef(new Map<string, HTMLTextAreaElement>());
  const pendingFocus = useRef<Focus | null>(autoFocus ? { id: blocks.find(isLine)?.id ?? '', pos: 0 } : null);
  const lastFocus = useRef<Focus | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<{ block?: DrawingBlock; offsetY?: number } | null>(null);
  const [motionDrawingsOpen, setMotionDrawingsOpen] = useState<DrawingsKind | null>(null);
  /** Flip + Slide, for the debug indicator: the flip read so far (L / R), or - for none yet. */
  const [flipHint, setFlipHint] = useState<string | null>(null);
  const mediaRefs = useRef(new Map<string, HTMLImageElement>());
  const fileInput = useRef<HTMLInputElement>(null);
  const [widthTick, setWidthTick] = useState(0);
  const [picker, setPicker] = useState(false);
  // Open “New Template” sheet; `preset` pre-fills it (and the forced word).
  const [templateForm, setTemplateForm] = useState<{ preset?: Preset } | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const moreTimer = useRef<number>();
  const moreLongPressed = useRef(false);
  // After the trick the note stays in view mode: nothing may grab focus (and raise the
  // keyboard) until this time, e.g. a tap that lands on the note after the keypad closes.
  const noFocusUntil = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pressTimer = useRef<number>();

  // Undo history for this editing session; consecutive typing is grouped.
  const history = useRef<Block[][]>([]);
  const lastTyping = useRef(0);
  const [undoCount, setUndoCount] = useState(0);

  const commit = (next: Block[], focus?: Focus, typing = false) => {
    if (focus) pendingFocus.current = focus;
    const now = Date.now();
    if (!typing || now - lastTyping.current > 1500) {
      history.current = [...history.current.slice(-99), blocks];
      setUndoCount(history.current.length);
    }
    lastTyping.current = typing ? now : 0;
    actions.setBlocks(note.id, next);
  };

  const undo = () => {
    const prev = history.current.pop();
    setUndoCount(history.current.length);
    lastTyping.current = 0;
    if (prev) actions.setBlocks(note.id, prev);
  };

  useLayoutEffect(() => {
    const f = pendingFocus.current;
    if (!f) return;
    const el = refs.current.get(f.id);
    if (!el) return;
    pendingFocus.current = null;
    el.focus({ preventScroll: false });
    const pos = Math.min(f.pos, el.value.length);
    el.setSelectionRange(pos, pos);
  });

  useEffect(() => {
    const onResize = () => setWidthTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // ----- line editing -----

  const setText = (i: number, value: string) => {
    const b = blocks[i];
    if (!isLine(b)) return;
    if (!value.includes('\n')) {
      commit(blocks.map((x, j) => (j === i ? { ...b, text: value } : x)), undefined, true);
      return;
    }
    // Pasted or keyboard-inserted newlines become separate lines.
    const lines = value.split('\n');
    const created: Block[] = lines.slice(1).map((text) =>
      b.type === 'check' ? { id: uid(), type: 'check', text, checked: false } : { id: uid(), type: 'text', text },
    );
    const next = [...blocks.slice(0, i), { ...b, text: lines[0] }, ...created, ...blocks.slice(i + 1)];
    const last = created[created.length - 1];
    commit(next, { id: last.id, pos: lines[lines.length - 1].length });
  };

  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const b = blocks[i];
    if (!isLine(b)) return;
    const el = e.currentTarget;
    const { selectionStart: start, selectionEnd: end } = el;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (b.type === 'check' && !b.text) {
        commit(blocks.map((x, j) => (j === i ? { id: b.id, type: 'text', text: '' } : x)), { id: b.id, pos: 0 });
        return;
      }
      const before = b.text.slice(0, start);
      const after = b.text.slice(end);
      const nb: Block =
        b.type === 'check' ? { id: uid(), type: 'check', text: after, checked: false } : { id: uid(), type: 'text', text: after };
      commit([...blocks.slice(0, i), { ...b, text: before }, nb, ...blocks.slice(i + 1)], { id: nb.id, pos: 0 });
      return;
    }

    if (e.key === 'Backspace' && start === 0 && end === 0) {
      if (b.type === 'check') {
        e.preventDefault();
        commit(blocks.map((x, j) => (j === i ? { id: b.id, type: 'text', text: b.text } : x)), { id: b.id, pos: 0 });
        return;
      }
      if (i === 0) return;
      e.preventDefault();
      const prev = blocks[i - 1];
      if (!isLine(prev)) {
        commit(blocks.filter((_, j) => j !== i - 1), { id: b.id, pos: 0 });
        return;
      }
      commit(
        [...blocks.slice(0, i - 1), { ...prev, text: prev.text + b.text }, ...blocks.slice(i + 1)],
        { id: prev.id, pos: prev.text.length },
      );
      return;
    }

    if (e.key === 'ArrowUp' && start === 0) {
      const prev = [...blocks.slice(0, i)].reverse().find(isLine);
      if (prev) {
        e.preventDefault();
        pendingFocus.current = { id: prev.id, pos: prev.text.length };
        setWidthTick((t) => t + 1);
      }
    }
    if (e.key === 'ArrowDown' && end === b.text.length) {
      const next = blocks.slice(i + 1).find(isLine);
      if (next) {
        e.preventDefault();
        pendingFocus.current = { id: next.id, pos: 0 };
        setWidthTick((t) => t + 1);
      }
    }
  };

  const toggleChecked = (i: number) => {
    const b = blocks[i];
    if (b.type !== 'check') return;
    commit(blocks.map((x, j) => (j === i ? { ...b, checked: !b.checked } : x)));
  };

  const focusIndex = () => {
    const f = lastFocus.current;
    const i = f ? blocks.findIndex((b) => b.id === f.id) : -1;
    return i;
  };

  const toggleChecklist = () => {
    const i = focusIndex();
    const b = blocks[i];
    if (i < 0 || !isLine(b)) {
      const nb: Block = { id: uid(), type: 'check', text: '', checked: false };
      const last = blocks[blocks.length - 1];
      if (last && isLine(last) && !last.text) {
        commit([...blocks.slice(0, -1), { ...nb, id: last.id }], { id: last.id, pos: 0 });
      } else commit([...blocks, nb], { id: nb.id, pos: 0 });
      return;
    }
    const pos = refs.current.get(b.id)?.selectionStart ?? b.text.length;
    const replaced: Block =
      b.type === 'check' ? { id: b.id, type: 'text', text: b.text } : { id: b.id, type: 'check', text: b.text, checked: false };
    commit(blocks.map((x, j) => (j === i ? replaced : x)), { id: b.id, pos });
  };

  /** Insert media after the focused line (or at the end), followed by an empty line to keep typing. */
  const insertMedia = (media: Block[], focusAfter = true) => {
    let i = focusIndex();
    if (i < 0) i = blocks.length - 1;
    const after = blocks[i + 1];
    const tail = after && isLine(after) ? [] : [textBlock()];
    const next = [...blocks.slice(0, i + 1), ...media, ...tail, ...blocks.slice(i + 1)];
    const focusTarget = tail[0] ?? after;
    commit(next, focusTarget && focusAfter ? { id: focusTarget.id, pos: 0 } : undefined);
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const media: Block[] = [];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/')) continue;
      try {
        const img = await loadImageFile(f);
        media.push({ id: uid(), type: 'image', ...img });
      } catch {
        overlay.toast('Unable to add image');
      }
    }
    if (media.length) insertMedia(media);
  };

  const finishDrawing = (strokes: Stroke[], canvasWidth: number) => {
    const existing = drawing?.block;
    setDrawing(null);
    const out = exportDrawing(strokes, canvasWidth, !existing?.fullCanvas);
    if (existing) {
      if (!out) commit(blocks.filter((b) => b.id !== existing.id));
      else commit(blocks.map((b) => (b.id === existing.id ? { ...existing, strokes, canvasWidth, ...out } : b)));
      return;
    }
    if (!out) return;
    // A brand-new empty note becomes a handwritten note.
    const emptyNote = blocks.length === 1 && isLine(blocks[0]) && !blocks[0].text;
    const block = placedDrawing(strokes, canvasWidth, emptyNote) ?? { id: uid(), type: 'drawing', strokes, canvasWidth, ...out };
    if (emptyNote) commit([block, blocks[0]]);
    else insertMedia([block]);
  };

  /**
   * A new drawing that stays where it was drawn: the strokes are shifted to the screen
   * position the block will take in the note (top of the note, or below the line it is
   * inserted after) and kept uncropped. Null when the ink reaches above that point, in which
   * case the drawing is cropped to its ink as before.
   */
  const placedDrawing = (strokes: Stroke[], canvasWidth: number, emptyNote: boolean): DrawingBlock | null => {
    const margin = 8; // .block.media
    let anchor: number | undefined;
    if (emptyNote) {
      anchor = scrollRef.current?.querySelector('.note-body')?.getBoundingClientRect().top;
    } else {
      let i = focusIndex();
      if (i < 0) i = blocks.length - 1;
      const b = blocks[i];
      const el = b ? (isLine(b) ? refs.current.get(b.id) : mediaRefs.current.get(b.id)) : undefined;
      anchor = el?.getBoundingClientRect().bottom;
    }
    if (anchor === undefined) return null;
    const top = anchor + margin;
    if (drawingOriginY(strokes) < top) return null;
    const shifted = strokes.map((st) => ({ ...st, points: st.points.map((v, k) => (k % 3 === 1 ? v - top : v)) }));
    const out = exportDrawing(shifted, canvasWidth, false);
    return out ? { id: uid(), type: 'drawing', strokes: shifted, canvasWidth, fullCanvas: true, ...out } : null;
  };

  /** Open an existing drawing with its strokes at the same screen position as in the note. */
  const openDrawing = (b: DrawingBlock) => {
    const img = mediaRefs.current.get(b.id);
    let offsetY = 0;
    if (img) {
      const rect = img.getBoundingClientRect();
      const scale = rect.width / (b.canvasWidth || rect.width);
      offsetY = rect.top - drawingOriginY(b.strokes, !b.fullCanvas) * scale;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    setDrawing({ block: b, offsetY });
  };

  /** The markup button edits the drawing currently on screen, or starts a new one. */
  const openMarkup = () => {
    let best: DrawingBlock | undefined;
    let bestVisible = 0;
    for (const b of blocks) {
      if (b.type !== 'drawing') continue;
      const rect = mediaRefs.current.get(b.id)?.getBoundingClientRect();
      if (!rect) continue;
      const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
      if (visible > bestVisible) {
        bestVisible = visible;
        best = b;
      }
    }
    if (best) openDrawing(best);
    else {
      (document.activeElement as HTMLElement | null)?.blur();
      setDrawing({});
    }
  };

  const mediaTap = async (i: number) => {
    if (Date.now() < noFocusUntil.current) return;
    if (plateListening.current) return; // reading the filter note: a tap must not open the plate for drawing
    const b = blocks[i];
    if (b.type === 'drawing') {
      openDrawing(b);
      return;
    }
    const choice = await overlay.sheet({ actions: [{ label: 'Save Image' }, { label: 'Delete', destructive: true }] });
    if (choice === 0 && b.type === 'image') {
      const a = document.createElement('a');
      a.href = b.src;
      a.download = 'image';
      a.click();
    }
    if (choice === 1) commit(blocks.filter((_, j) => j !== i));
  };

  const tapTail = () => {
    if (Date.now() < noFocusUntil.current) return;
    const last = blocks[blocks.length - 1];
    if (last && isLine(last)) {
      pendingFocus.current = { id: last.id, pos: last.text.length };
      setWidthTick((t) => t + 1);
    } else {
      const nb = textBlock();
      commit([...blocks, nb], { id: nb.id, pos: 0 });
    }
  };

  // ----- secret number trick -----

  const startPress = () => {
    window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      navigator.vibrate?.(10);
      setPicker(true);
    }, 600);
  };
  const endPress = () => window.clearTimeout(pressTimer.current);

  /** A drawing block with `text` (digits, A, ♠♥♦♣, 不可能) handwritten mid-screen. */
  /** After the secret input: close the keypad and stay in view mode (no keyboard). */
  const enterViewMode = () => {
    setPicker(false);
    noFocusUntil.current = Date.now() + 800;
    pendingFocus.current = null;
    (document.activeElement as HTMLElement | null)?.blur();
  };

  const handwritingBlock = (text: string, scale = 1): DrawingBlock | null => {
    enterViewMode();
    const w = window.innerWidth;
    const contentTop = scrollRef.current ? parseFloat(getComputedStyle(scrollRef.current).paddingTop) || 0 : 0;
    const strokes = handwrittenNumber(text, w / 2, window.innerHeight * 0.47 - contentTop, Math.min(1.1, w / 393) * scale);
    const out = exportDrawing(strokes, w, false);
    return out ? { id: uid(), type: 'drawing', strokes, canvasWidth: w, fullCanvas: true, ...out } : null;
  };

  /** The drawing block that is most visible on screen, if any. */
  const visibleDrawing = (): DrawingBlock | undefined => {
    let best: DrawingBlock | undefined;
    let bestVisible = 0;
    for (const b of blocks) {
      if (b.type !== 'drawing') continue;
      const rect = mediaRefs.current.get(b.id)?.getBoundingClientRect();
      if (!rect) continue;
      const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
      if (visible > bestVisible) {
        bestVisible = visible;
        best = b;
      }
    }
    return best;
  };

  /**
   * Adds `text` as mid-screen handwriting into drawing `b` (on top of what is drawn there),
   * keeping `b`'s existing ink where it is. Returns the new block and where the added strokes are.
   */
  const overlayHandwriting = (
    b: DrawingBlock,
    base: Stroke[],
    text: string,
    scale: number,
  ): { block: DrawingBlock; start: number; count: number } | null => {
    const img = mediaRefs.current.get(b.id);
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    const k = rect.width / (b.canvasWidth || rect.width);
    const origin = drawingOriginY(b.strokes, !b.fullCanvas);
    const w = window.innerWidth;
    const screen = handwrittenNumber(text, w / 2, window.innerHeight * 0.47, Math.min(1.1, w / 393) * scale);
    // Screen → this drawing's stroke coordinates.
    let added = screen.map((st) => ({
      ...st,
      width: st.width / k,
      points: st.points.map((v, i) => (i % 3 === 0 ? (v - rect.left) / k : i % 3 === 1 ? (v - rect.top) / k + origin : v)),
    }));
    // Never reach above the existing ink's top: the image would grow upwards and push it down.
    let minAdded = Infinity;
    for (const st of added) for (let i = 1; i < st.points.length; i += 3) minAdded = Math.min(minAdded, st.points[i] - st.width);
    let floor = 0;
    if (!b.fullCanvas) {
      floor = Infinity;
      for (const st of base) {
        if (st.tool === 'eraser') continue;
        for (let i = 1; i < st.points.length; i += 3) floor = Math.min(floor, st.points[i] - st.width);
      }
      if (!Number.isFinite(floor)) floor = 0;
    }
    const lift = floor - minAdded;
    if (lift > 0) added = added.map((st) => ({ ...st, points: st.points.map((v, i) => (i % 3 === 1 ? v + lift : v)) }));
    const strokes = [...base, ...added];
    const out = exportDrawing(strokes, b.canvasWidth, !b.fullCanvas);
    if (!out) return null;
    return { block: { ...b, strokes, ...out }, start: base.length, count: added.length };
  };

  /**
   * Writes `text` as mid-screen handwriting, in view mode: on top of the drawing on screen if
   * there is one, otherwise as its own block. Returns a token for replaceHandwriting.
   */
  const writeHandwriting = (text: string, scale = 1): string | null => {
    const target = visibleDrawing();
    if (target) {
      const merged = overlayHandwriting(target, target.strokes, text, scale);
      enterViewMode();
      if (merged) {
        commit(blocks.map((b) => (b.id === target.id ? merged.block : b)));
        return `${target.id}@${merged.start}:${merged.count}`;
      }
    }
    const block = handwritingBlock(text, scale);
    if (!block) return null;
    const hasContent = blocks.some((b) => !isLine(b) || b.text.trim());
    if (hasContent) insertMedia([block], false);
    else commit([block, textBlock()]);
    return block.id;
  };

  // ----- custom motion: the drawing made for a direction, drawn in stroke by stroke -----

  /**
   * A drawing being drawn in: its new strokes (in block `id`'s coordinates) are replayed on a
   * canvas laid over the block. `hide` keeps the block's own picture hidden meanwhile (a new
   * block); `then` is the block to commit when the replay ends (strokes added to a drawing).
   */
  const [replay, setReplay] = useState<{
    id: string;
    strokes: Stroke[];
    canvasWidth: number;
    origin: number;
    height: number;
    hide: boolean;
    then?: DrawingBlock;
  } | null>(null);
  const replayCanvas = useRef<HTMLCanvasElement>(null);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => {
    if (!replay) return;
    const c = replayCanvas.current;
    const img = mediaRefs.current.get(replay.id);
    if (!c || !img) {
      setReplay(null);
      return;
    }
    const rect = img.getBoundingClientRect();
    const k = rect.width / (replay.canvasWidth || rect.width);
    const dpr = window.devicePixelRatio || 1;
    const cssH = Math.max(rect.height, replay.height * k);
    c.style.width = `${rect.width}px`;
    c.style.height = `${cssH}px`;
    c.width = Math.round(rect.width * dpr);
    c.height = Math.round(cssH * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    // When each stroke starts, and how long it takes (see MS_PER_POINT).
    let at = 0;
    const times = replay.strokes.map((st) => {
      const start = at;
      const dur = (st.points.length / 3) * MS_PER_POINT;
      at += dur + MS_BETWEEN;
      return { start, dur };
    });
    const total = at;
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      const t = performance.now() - t0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, -replay.origin * dpr * k);
      replay.strokes.forEach((st, i) => {
        const { start, dur } = times[i];
        if (t < start) return;
        const n = st.points.length / 3;
        const shown = t >= start + dur ? n : Math.max(1, Math.ceil(((t - start) / dur) * n));
        drawStroke(ctx, shown === n ? st : { ...st, points: st.points.slice(0, shown * 3) });
      });
      if (t < total) {
        raf = requestAnimationFrame(tick);
        return;
      }
      const then = replay.then;
      if (then) commitRef.current(blocksRef.current.map((b) => (b.id === then.id ? then : b)));
      setReplay(null);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [replay]);

  /**
   * Puts a custom motion drawing into the note, where it was drawn on the screen: on top of the
   * drawing on screen if there is one, otherwise as its own block. Whole at once, or drawn in
   * stroke by stroke (Drawing Reveal).
   */
  const revealCustom = (d: MotionDrawing | undefined) => {
    const w = window.innerWidth;
    const screen = drawingFor(d, w);
    if (!screen.length) return;
    enterViewMode();
    const target = visibleDrawing();
    const img = target ? mediaRefs.current.get(target.id) : undefined;
    if (target && img) {
      const rect = img.getBoundingClientRect();
      const k = rect.width / (target.canvasWidth || rect.width);
      const origin = drawingOriginY(target.strokes, !target.fullCanvas);
      let added = screen.map((st) => ({
        ...st,
        width: st.width / k,
        points: st.points.map((v, i) => (i % 3 === 0 ? (v - rect.left) / k : i % 3 === 1 ? (v - rect.top) / k + origin : v)),
      }));
      // As with handwriting: never reach above the existing ink's top (the picture would grow up).
      if (!target.fullCanvas) {
        let minAdded = Infinity;
        for (const st of added) for (let i = 1; i < st.points.length; i += 3) minAdded = Math.min(minAdded, st.points[i] - st.width);
        const lift = origin - minAdded;
        if (lift > 0) added = added.map((st) => ({ ...st, points: st.points.map((v, i) => (i % 3 === 1 ? v + lift : v)) }));
      }
      const strokes = [...target.strokes, ...added];
      const out = exportDrawing(strokes, target.canvasWidth, !target.fullCanvas);
      if (out) {
        const merged = { ...target, strokes, ...out };
        if (getDrawingReveal() === 'instant') commit(blocks.map((b) => (b.id === target.id ? merged : b)));
        else setReplay({ id: target.id, strokes: added, canvasWidth: target.canvasWidth, origin, height: out.height, hide: false, then: merged });
        return;
      }
    }
    const emptyNote = blocks.length === 1 && isLine(blocks[0]) && !blocks[0].text;
    let block = placedDrawing(screen, w, emptyNote);
    if (!block) {
      const contentTop = scrollRef.current ? parseFloat(getComputedStyle(scrollRef.current).paddingTop) || 0 : 0;
      const strokes = screen.map((st) => ({ ...st, points: st.points.map((v, i) => (i % 3 === 1 ? v - contentTop : v)) }));
      const out = exportDrawing(strokes, w, false);
      if (!out) return;
      block = { id: uid(), type: 'drawing', strokes, canvasWidth: w, fullCanvas: true, ...out };
    }
    if (emptyNote) commit([block, blocks[0]]);
    else insertMedia([block], false);
    if (getDrawingReveal() === 'strokes') setReplay({ id: block.id, strokes: block.strokes, canvasWidth: w, origin: 0, height: block.height, hide: true });
  };
  const revealCustomRef = useRef(revealCustom);
  revealCustomRef.current = revealCustom;

  /** Swaps the handwriting written by writeHandwriting (token) for `text`, in the same place. */
  const replaceHandwriting = (token: string | null, text: string) => {
    const [id, range] = (token ?? '').split('@');
    const i = id ? blocks.findIndex((b) => b.id === id) : -1;
    const b = blocks[i];
    if (i < 0 || !b) {
      writeHandwriting(text);
      return;
    }
    if (range && b.type === 'drawing') {
      // Overlaid on a drawing: take out just the placeholder strokes, add the answer.
      const [start, count] = range.split(':').map(Number);
      const base = b.strokes.filter((_, j) => j < start || j >= start + count);
      const merged = overlayHandwriting(b, base, text, 1);
      if (merged) commit(blocks.map((x) => (x.id === id ? merged.block : x)));
      return;
    }
    const block = handwritingBlock(text);
    if (block) commit([...blocks.slice(0, i), block, ...blocks.slice(i + 1)]);
  };

  /** Country mode: writes the name for code `n` in handwriting, sized to fit; unknown codes write nothing. */
  const writeCountry = (n: number) => {
    setPicker(false);
    const name = COUNTRY_CODES[n];
    if (!name) return;
    if (getRevealMode() === 'flipbook') {
      setFlipResult(name);
      return;
    }
    const w = window.innerWidth;
    const fit = (w * 0.8) / (handwritingWidth(name) * Math.min(1.1, w / 393));
    writeHandwriting(name, Math.min(0.6, fit));
  };

  /** The secret 1–9 keypad: a country name in Country mode, otherwise the number trick. */
  const onPicked = (n: number) => {
    if (scribbleIndex() >= 0) {
      setPicker(false);
      finishScribble(n);
      return;
    }
    if (plateHere()) {
      setPicker(false);
      finishPlate(n);
      return;
    }
    if (getMotionMode() === 'country') writeCountry(n);
    else performMagic(n);
  };

  const performMagic = (n: number, replaceId?: string | null) => {
    if (getRevealMode() === 'flipbook') {
      // Nothing changes on screen: the number waits for the flipbook note.
      setPicker(false);
      setFlipResult(String(n));
    } else if (replaceId !== undefined) replaceHandwriting(replaceId, String(n));
    else writeHandwriting(String(n));
    // The forced note is changed later, when it is opened from the list; the first swipe
    // on the list before that picks the arithmetic (see NotesListScreen / App).
    nav.pendingTrick.current = { a: Math.floor(n / 10), b: n % 10, dir: null };
  };

  // ----- custom forcing templates (long-press the “…” button) -----

  const startMorePress = () => {
    moreLongPressed.current = false;
    window.clearTimeout(moreTimer.current);
    moreTimer.current = window.setTimeout(() => {
      moreLongPressed.current = true;
      navigator.vibrate?.(10);
      if (moreButton.current) openTemplateMenu(moreButton.current);
    }, 600);
  };
  const endMorePress = () => window.clearTimeout(moreTimer.current);

  // ----- Motion Input (one-shot): tap the note's middle, then two gestures = two digits -----

  const [motionListening, setMotionListening] = useState(false);
  // Testing aid: a faint indicator of what motion input is doing (toggle in the long-press menu).
  const [motionStatus, setMotionStatus] = useState<MotionStatus | null>(null);
  const [motionDebug, setMotionDebug] = useState(() => {
    try {
      return localStorage.getItem(MOTION_DEBUG_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const toggleMotionDebug = () => {
    const next = !motionDebug;
    setMotionDebug(next);
    try {
      localStorage.setItem(MOTION_DEBUG_KEY, next ? 'on' : 'off');
    } catch {
      /* private mode: this session only */
    }
  };
  const stopMotion = useRef<(() => void) | null>(null);
  const performMagicRef = useRef(performMagic);
  performMagicRef.current = performMagic;
  const writeHandwritingRef = useRef(writeHandwriting);
  writeHandwritingRef.current = writeHandwriting;
  const writeCountryRef = useRef(writeCountry);
  writeCountryRef.current = writeCountry;
  const [motionMode, setMotionModeState] = useState<MotionMode>(getMotionMode);

  // Faint confirmation dot in the bottom bar: shown for a second when Motion Input turns on.
  const [quickDot, setQuickDot] = useState(false);
  useEffect(() => {
    if (!nav.motionInput) {
      setQuickDot(false);
      return;
    }
    setQuickDot(true);
    const t = window.setTimeout(() => setQuickDot(false), 1000);
    return () => window.clearTimeout(t);
  }, [nav.motionInput]);

  const toggleMotionInput = () => {
    if (nav.motionInput) {
      nav.setMotionInput(false);
      return;
    }
    // Must start inside the tap so iOS shows its permission prompt.
    void requestMotionPermission().then((ok) => {
      if (ok) nav.setMotionInput(true);
      else overlay.toast('Motion access not allowed');
    });
  };

  const startMotion = () => {
    if (motionListening) return;
    if (scribbleIndex() >= 0) {
      startScribbleMotion();
      return;
    }
    if (plateHere()) {
      startPlateMotion();
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    setMotionListening(true);
    const mode = getMotionMode();
    setMotionModeState(mode);
    if (mode === 'custom') {
      // One move: the drawing made for its direction. A push counts as the nearest drawn direction.
      const drawings = data.settings.motionDrawings ?? {};
      if (!Object.values(drawings).some((d) => hasInk(d))) {
        setMotionListening(false);
        overlay.toast('Draw something in Motion Drawings first');
        return;
      }
      stopMotion.current = listenForDigits(
        1,
        ([cell]) => {
          stopMotion.current = null;
          setMotionListening(false);
          setMotionStatus(null);
          nav.setMotionInput(false); // one use, then off
          revealCustomRef.current(drawings[cell]);
        },
        setMotionStatus,
        (ev, cal) => nearestCell(ev, cal, MOTION_CELLS.filter((c) => hasInk(drawings[c]))),
      );
      return;
    }
    if (mode === 'fliponly') {
      // Just a flip, over the left, right, top or bottom edge (Flip Trigger sets when it counts):
      // the drawing made for that way (1 left, 2 right, 3 forward, 4 back). A flip toward a way
      // with nothing drawn is ignored.
      const drawings = data.settings.flipOnlyDrawings ?? {};
      const codes: Record<string, number> = { left: 1, right: 2, forward: 3, back: 4 };
      if (![1, 2, 3, 4].some((c) => hasInk(drawings[c]))) {
        setMotionListening(false);
        overlay.toast('Draw something in Flip Only Drawings first');
        return;
      }
      const stopFlip = watchFlip((side) => {
        const d = drawings[codes[side]];
        if (!hasInk(d)) return;
        stopFlip();
        stopMotion.current = null;
        setMotionListening(false);
        setMotionStatus(null);
        nav.setMotionInput(false); // one use, then off
        revealCustomRef.current(d);
      }, true);
      stopMotion.current = stopFlip;
      return;
    }
    if (mode === 'flip') {
      // A flip (face down to face up over the left or right edge, or none) and a slide, then the
      // drawing for them (flip × 10 + slide; flip 0 none, 1 left, 2 right). Nothing shows before.
      const drawings = data.settings.flipDrawings ?? {};
      const cellsIn = (group: number) => MOTION_CELLS.filter((c) => hasInk(drawings[group * 10 + c]));
      if (!Object.values(drawings).some((d) => hasInk(d))) {
        setMotionListening(false);
        overlay.toast('Draw something in Flip Drawings first');
        return;
      }
      setFlipHint('-');
      const finish = (d: MotionDrawing | undefined) => {
        stopMotion.current?.();
        stopMotion.current = null;
        setFlipHint(null);
        setMotionListening(false);
        setMotionStatus(null);
        nav.setMotionInput(false); // one use, then off
        revealCustomRef.current(d);
      };
      if (getFlipOrder() === 'flip') {
        // Flip first, or slide straight away for No Flip. The last flip before the slide counts.
        let group = 0;
        const stopFlip = watchFlip((side) => {
          group = side === 'left' ? 1 : 2;
          setFlipHint(side === 'left' ? 'L' : 'R');
        });
        const stopSlide = listenForDigits(
          1,
          ([cell]) => finish(drawings[group * 10 + cell]),
          setMotionStatus,
          (ev, cal) => nearestCell(ev, cal, cellsIn(group)),
        );
        stopMotion.current = () => {
          stopFlip();
          stopSlide();
          setFlipHint(null);
        };
      } else {
        // Slide first (toward a square drawn for either flip), then the flip decides which.
        let stopFlip = () => {};
        const stopSlide = listenForDigits(
          1,
          ([cell]) => {
            stopFlip = watchFlip((side) => {
              const g = side === 'left' ? 1 : 2;
              finish(drawings[g * 10 + cell] ?? drawings[(3 - g) * 10 + cell]);
            });
          },
          setMotionStatus,
          (ev, cal) => nearestCell(ev, cal, [...new Set([...cellsIn(1), ...cellsIn(2)])]),
        );
        stopMotion.current = () => {
          stopSlide();
          stopFlip();
          setFlipHint(null);
        };
      }
      return;
    }
    if (mode === 'custom2') {
      // Two moves, then the drawing for that pair (first × 10 + second). Nothing shows in between.
      // Each push counts as the nearest direction that can still lead to a drawn pair.
      const drawings = data.settings.motionDrawings2 ?? {};
      if (!Object.values(drawings).some((d) => hasInk(d))) {
        setMotionListening(false);
        overlay.toast('Draw something in Motion Drawings ×2 first');
        return;
      }
      let firstMove = 0;
      stopMotion.current = listenForDigits(
        2,
        ([a, b]) => {
          stopMotion.current = null;
          setMotionListening(false);
          setMotionStatus(null);
          nav.setMotionInput(false); // one use, then off
          revealCustomRef.current(drawings[a * 10 + b]);
        },
        setMotionStatus,
        (ev, cal, index) => {
          if (index === 0) {
            const cell = nearestCell(ev, cal, MOTION_CELLS.filter((a) => MOTION_CELLS.some((b) => hasInk(drawings[a * 10 + b]))));
            if (cell !== null) firstMove = cell;
            return cell;
          }
          return nearestCell(ev, cal, MOTION_CELLS.filter((b) => hasInk(drawings[firstMove * 10 + b])));
        },
      );
      return;
    }
    // Impossible / Grid mode: 「不可能」 or a 1–9 keypad appears now and turns into the number
    // when both gestures are in.
    const flip = getRevealMode() === 'flipbook';
    const placeholderId = flip
      ? null
      : mode === 'impossible'
        ? writeHandwriting('不可能', 0.55)
        : mode === 'grid'
          ? writeHandwriting('123\n456\n789', 0.45)
          : null;
    stopMotion.current = listenForDigits(
      2,
      ([a, b]) => {
        stopMotion.current = null;
        setMotionListening(false);
        setMotionStatus(null);
        nav.setMotionInput(false); // one use, then off
        // Card and Country modes only write the card / name: no forced note, no list-swipe arithmetic.
        if (mode === 'card') {
          const card = `${SUITS[a]}${rankLabel(b)}`;
          if (flip) setFlipResult(card);
          else writeHandwritingRef.current(card);
        }
        else if (mode === 'country') writeCountryRef.current(a * 10 + b);
        else if (mode === 'impossible' || mode === 'grid') performMagicRef.current(a * 10 + b, placeholderId);
        else performMagicRef.current(a * 10 + b);
      },
      setMotionStatus,
      mode === 'card' ? cardClassifier : undefined,
    );
  };

  // Switching it off (or leaving the note) stops listening.
  useEffect(() => {
    if (!nav.motionInput && stopMotion.current) {
      stopMotion.current();
      stopMotion.current = null;
      setMotionListening(false);
      setMotionStatus(null);
    }
  }, [nav.motionInput]);
  useEffect(() => () => stopMotion.current?.(), []);

  // ----- Fling stop: in the list note, the first fling comes to rest on the answer -----

  const [flingStop, setFlingStopState] = useState(getFlingStop);
  const listTemplate = activeTemplate(data);
  const isListNote = !!listTemplate && findTemplateNote(data.notes, listTemplate)?.id === note.id;

  /** Puts the answer (stored secret input, else the forced item) on the line that will land mid-screen. */
  const landOn = (blockId: string): boolean => {
    if (!listTemplate) return false;
    const answer = getFlipResult() ?? listTemplate.forced;
    const sep = listTemplate.sep ?? ' ';
    const itemOf = (b: Block) => {
      if (!isLine(b)) return null;
      const m = b.text.match(/^\d+/);
      return m && b.text.startsWith(m[0] + sep) ? { prefix: m[0] + sep, item: b.text.slice(m[0].length + sep.length) } : null;
    };
    const k = blocks.findIndex((b) => b.id === blockId);
    const target = k >= 0 ? itemOf(blocks[k]) : null;
    if (!target) return false;
    if (target.item === answer) return true;
    const j = blocks.findIndex((b) => itemOf(b)?.item === answer);
    if (j >= 0) {
      // Swapping a line the audience can see right now would show: let this fling go by.
      const el = scrollRef.current?.querySelector(`[data-id="${blocks[j].id}"]`);
      const box = scrollRef.current?.getBoundingClientRect();
      if (el && box) {
        const r = el.getBoundingClientRect();
        if (r.bottom > box.top && r.top < box.bottom) return false;
      }
    }
    const next = blocks.map((b, i) => {
      if (i === k) return { ...b, text: target.prefix + answer } as Block;
      if (i === j) return { ...b, text: itemOf(b)!.prefix + target.item } as Block;
      return b;
    });
    actions.setBlocks(note.id, next, false); // silently, no date change
    return true;
  };
  useFlingStop(scrollRef, flingStop && isListNote, landOn);

  // ----- Fling list: the first fling stops on three items that show the performer's words -----

  const [isFlingList] = useState(() => getFlingListNoteId() === note.id);
  /** Display-only replacements (block id → text); the note itself is never changed. */
  const [shown, setShown] = useState<Map<string, string>>(new Map());
  /** The three items the fling stopped on keep their words while the note is open. */
  const keepShown = useRef<Set<string>>(new Set());
  const restoreArmed = useRef(false);

  const landFlingList = (blockId: string): boolean => {
    const words = parseFlingWords(getFlingWordsText());
    if (!words.length) return false;
    for (let i = words.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [words[i], words[j]] = [words[j], words[i]];
    }
    const items = blocks.map((b, i) => (i > 0 && isLine(b) && b.text.trim() ? i : -1)).filter((i) => i >= 0);
    const k = items.indexOf(blocks.findIndex((b) => b.id === blockId));
    if (k < 0) return false;
    // The middle item and its neighbours (two each side, in case of a short or tall screen).
    const next = new Map<string, string>();
    keepShown.current = new Set();
    for (let off = -2; off <= 2; off++) {
      const idx = items[k + off];
      if (idx === undefined) continue;
      next.set(blocks[idx].id, words[(((off + 1) % words.length) + words.length) % words.length]);
      if (Math.abs(off) <= 1) keepShown.current.add(blocks[idx].id);
    }
    setShown(next);
    restoreArmed.current = false;
    return true;
  };
  // A gentle swipe is enough; the stop may move up to one item spacing so it always lands on one.
  useFlingStop(scrollRef, isFlingList, landFlingList, 220, 0.15);

  // Once the audience touches the list again, the two spare items (beyond the three on screen)
  // turn back after they scroll off screen; the three stay as they are.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !shown.size) return;
    const arm = () => {
      restoreArmed.current = true;
    };
    const onScroll = () => {
      if (!restoreArmed.current) return;
      // Behind the top bar or the bottom toolbar counts as off screen too.
      const box = scroller.getBoundingClientRect();
      const top = box.top + (parseFloat(getComputedStyle(scroller).paddingTop) || 0);
      const bottom = box.bottom - 90;
      const gone = [...shown.keys()].filter((id) => {
        if (keepShown.current.has(id)) return false;
        const el = scroller.querySelector(`[data-id="${id}"]`);
        if (!el) return true;
        const r = el.getBoundingClientRect();
        return r.bottom < top || r.top > bottom;
      });
      if (!gone.length) return;
      setShown((prev) => {
        const m = new Map(prev);
        gone.forEach((id) => m.delete(id));
        return m;
      });
    };
    scroller.addEventListener('touchstart', arm, { passive: true });
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('touchstart', arm);
      scroller.removeEventListener('scroll', onScroll);
    };
  }, [shown]);

  const newFlingList = () => {
    const at = Date.now() - (3 + Math.random() * 3) * 86_400_000;
    setFlingListNoteId(actions.createNote(note.folderId, flingListBlocks(), at));
    overlay.toast('Fling list created');
  };
  const editFlingWords = () => {
    const text = window.prompt('Words shown where the fling stops (separate with spaces)', getFlingWordsText());
    if (text !== null && parseFlingWords(text).length) setFlingWordsText(text);
  };

  // ----- 11 prediction: the answer read on the list is written below the 11 when opened -----

  useEffect(() => {
    if (note.id !== getP11NoteId()) return;
    const n = getP11Result();
    if (!n) return;
    setP11Result(null);
    const i = blocks.findIndex((b) => b.type === 'drawing');
    const b = blocks[i];
    if (!b || b.type !== 'drawing') return;
    const next = withAnswer(b, n, window.innerHeight);
    if (next) actions.setBlocks(note.id, blocks.map((x, j) => (j === i ? next : x)), false); // no date change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- filter note: its plate is redrawn on opening, hiding the number read on the list -----

  const plateOpened = useRef(false);
  useEffect(() => {
    if (plateOpened.current) return; // once per opening (effects run twice in development)
    plateOpened.current = true;
    const i = blocks.findIndex((b) => b.type === 'drawing' && b.plate);
    const b = blocks[i];
    if (!b || b.type !== 'drawing' || !b.plate) return;
    // The list's reading is used once, like the ll note's: the next opening is neutral again.
    // With input in the note the list's reading isn't for this note (it may be the ll note's).
    const answer = getPlateInput() === 'list' ? plateAnswer() : null;
    if (answer) setP11Result(null);
    if (!answer && b.plate.shown === null) return; // neutral already
    const next = plateDrawing(answer, b.plate.rows, b.canvasWidth, b.strokes.slice(b.plate.strokes), b.id);
    if (next) actions.setBlocks(note.id, blocks.map((x, j) => (j === i ? next : x)), false); // no date change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- scribble note: one digit in (motion or keypad), then image 1 turns into image 2 -----

  const scribbleIndex = () => blocksRef.current.findIndex((b) => b.type === 'drawing' && !!b.scribble && !b.scribble.reel);
  /** The image the scribble showed just before a fade, laid over the new one while it fades out. */
  const [scribbleFade, setScribbleFade] = useState<{ id: string; src: string; key: number } | null>(null);
  const scribbleTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(scribbleTimer.current), []);
  const changeScribble = (shown: string | null, seed?: number, animate = true) => {
    const bs = blocksRef.current;
    const i = scribbleIndex();
    const b = bs[i];
    if (!b || b.type !== 'drawing' || !b.scribble) return;
    // Keep whatever was drawn on the patch (the strokes after its own).
    const extra = b.strokes.slice(b.scribble.strokes ?? b.strokes.length);
    const next = scribbleDrawing(seed ?? b.scribble.seed, b.canvasWidth, shown, b.id, extra);
    if (!next) return;
    if (animate && shown !== null && getScribbleSwitch() === 'fade') setScribbleFade({ id: b.id, src: b.src, key: Date.now() });
    actions.setBlocks(note.id, bs.map((x, j) => (j === i ? next : x)), false); // no date change
  };
  const drawingOpen = useRef(false);
  drawingOpen.current = drawing !== null;
  /**
   * The score is in: two seconds later the patch switches to image 2 (if it is being drawn on
   * just then, as soon as the drawing is closed, so nothing drawn is lost).
   */
  const finishScribble = (n: number) => {
    window.clearTimeout(scribbleTimer.current);
    const go = () => {
      if (drawingOpen.current) scribbleTimer.current = window.setTimeout(go, 300);
      else changeScribble(String(n));
    };
    scribbleTimer.current = window.setTimeout(go, 2000);
  };
  /** A score read on the list, waiting for the first tap on the note. */
  const [scribblePending, setScribblePending] = useState<number | null>(null);
  const releaseScribble = () => {
    if (scribblePending === null) return;
    noFocusUntil.current = Date.now() + 600; // this tap only starts the change
    finishScribble(scribblePending);
    setScribblePending(null);
  };
  const startScribbleMotion = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    stopMotion.current?.();
    setMotionListening(true);
    stopMotion.current = listenForDigits(
      1,
      ([d]) => {
        stopMotion.current = null;
        setMotionListening(false);
        setMotionStatus(null);
        nav.setMotionInput(false); // one use, then off
        finishScribble(d);
      },
      setMotionStatus,
    );
  };
  // On opening: a new reading from the list is taken up; otherwise nothing changes.
  const scribbleOpened = useRef(false);
  useEffect(() => {
    if (scribbleOpened.current) return;
    scribbleOpened.current = true;
    const b = blocks.find((x) => x.type === 'drawing' && x.scribble && !x.scribble.reel);
    if (!b || b.type !== 'drawing' || !b.scribble) return;
    // A reading from the list (tap "Notes"): its first digit is the score, used once. It either
    // waits for the first tap on the note or (Scribble Reveal → On Open) is already shown.
    const read = getP11Result();
    const score = read && /^[1-9]\d?$/.test(read) ? Number(read[0]) : null;
    if (score !== null) setP11Result(null);
    const seed = Math.floor(Math.random() * 1e9);
    if (score !== null && getScribbleWhen() === 'open') {
      changeScribble(String(score), seed, false);
      return;
    }
    // Without a new reading the note stays as it was left (the last score stays shown); a new
    // reading starts over from a fresh image 1 and waits for the tap.
    if (score === null) return;
    if (b.scribble.shown != null) changeScribble(null, seed);
    setScribblePending(score);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- reel note: thirty scribble images; the first touch puts a digit in -----
  //
  // The drawing area is a 3 × 3 grid (1 2 3 / 4 5 6 / 7 8 9): where the first touch after opening
  // lands is the digit (the touch scrolls as usual). From then on every image off screen is
  // redrawn with the score alone (dark under red, nothing under blue). Once the reel rests on one
  // image for a few seconds and that image has the score, it is the chosen one: the others go
  // back to image 1, and the chosen one gets the smiley as well once it is off screen. When the
  // reel comes back to the chosen one (after leaving it) and stays a moment, the others take the smiley alone, so
  // under blue every image smiles while under red only the chosen one has the score. Nothing is
  // ever redrawn while on screen. The images are drawn from their seeds on canvases, never
  // stored, so a swap costs no save and no render, and reopening starts from image 1.

  const isReel = blocks.some((b) => b.type === 'drawing' && b.scribble?.reel);
  const reelCanvases = useRef(new Map<string, HTMLCanvasElement>());
  const reel = useRef({
    digit: null as number | null,
    chosen: null as string | null,
    left: false,
    back: false,
    rest: 0,
    pump: 0,
    backTimer: 0,
    /** What each canvas shows now (missing: nothing drawn, the image is far from the screen). */
    drawn: new Map<string, ReelState>(),
  });
  const reelBlocks = () => blocksRef.current.filter((b): b is DrawingBlock => b.type === 'drawing' && !!b.scribble?.reel);
  const reelRect = (id: string) => reelCanvases.current.get(id)?.getBoundingClientRect();
  /** Whether any of the image can be seen (scribbles can reach its very top, so all of it counts). */
  const onScreen = (id: string) => {
    const r = reelRect(id);
    return !!r && r.bottom > 0 && r.top < window.innerHeight;
  };
  const reelTarget = (b: DrawingBlock): ReelState => {
    const { digit, chosen, back } = reel.current;
    if (digit === null) return 'plain';
    if (chosen === null) return 'num';
    if (b.id === chosen) return 'full';
    return back ? 'smile' : 'plain';
  };
  /**
   * Keeps the canvases in step, nearest first, a few milliseconds at a time: an image coming near
   * the screen is drawn as it should be, one off screen that should change is redrawn, and one far
   * away is let go (so only a handful of canvases hold pixels).
   */
  const pumpReel = () => {
    const r = reel.current;
    window.clearTimeout(r.pump);
    const h = window.innerHeight;
    const start = performance.now();
    const items = reelBlocks()
      .map((b) => ({ b, rect: reelRect(b.id) }))
      .filter((x): x is { b: DrawingBlock; rect: DOMRect } => !!x.rect)
      .sort((p, q) => Math.abs(p.rect.top + p.rect.bottom - h) - Math.abs(q.rect.top + q.rect.bottom - h));
    for (const { b, rect } of items) {
      const canvas = reelCanvases.current.get(b.id);
      if (!canvas) continue;
      const drawn = r.drawn.get(b.id);
      if (rect.bottom < -1.5 * h || rect.top > 2.5 * h) {
        if (drawn) {
          canvas.width = 0;
          canvas.height = 0;
          r.drawn.delete(b.id);
        }
        continue;
      }
      const want = reelTarget(b);
      // Nothing drawn yet: draw it whatever, as it shows nothing. Otherwise only while off screen.
      if (drawn === want || (drawn && onScreen(b.id))) continue;
      if (performance.now() - start > 12) {
        r.pump = window.setTimeout(() => pumpReelRef.current(), 16);
        return;
      }
      drawReel(canvas, b, want, r.digit ?? 0);
      r.drawn.set(b.id, want);
    }
  };
  const pumpReelRef = useRef(pumpReel);
  pumpReelRef.current = pumpReel;
  /** The image across the middle of the screen. */
  const centredReel = () => {
    const mid = window.innerHeight / 2;
    return reelBlocks().find((b) => {
      const rect = reelRect(b.id);
      return !!rect && rect.top <= mid && rect.bottom >= mid;
    });
  };
  /** After a rest of a few seconds on an image that shows the score, it is the chosen one. */
  const armReelRest = () => {
    const r = reel.current;
    window.clearTimeout(r.rest);
    if (r.digit === null || r.chosen !== null) return;
    r.rest = window.setTimeout(() => {
      const c = centredReel();
      if (c && (r.drawn.get(c.id) ?? 'plain') !== 'plain') r.chosen = c.id;
      pumpReelRef.current();
    }, getReelWait() * 1000);
  };
  const onScreenRef = useRef(onScreen);
  onScreenRef.current = onScreen;
  const centredReelRef = useRef(centredReel);
  centredReelRef.current = centredReel;
  const armReelRestRef = useRef(armReelRest);
  armReelRestRef.current = armReelRest;
  // Opening starts over from image 1: the images on screen are drawn before the first paint.
  useLayoutEffect(() => {
    if (!isReel) return;
    const r = reel.current;
    r.digit = null;
    r.chosen = null;
    r.left = false;
    r.back = false;
    r.drawn = new Map();
    pumpReelRef.current();
  }, [isReel]);
  useEffect(() => {
    if (!isReel) return;
    const r = reel.current;
    const first = (e: PointerEvent) => {
      const area = scrollRef.current?.getBoundingClientRect();
      if (!area || r.digit !== null) return;
      const col = Math.min(2, Math.max(0, Math.floor(((e.clientX - area.left) / area.width) * 3)));
      const row = Math.min(2, Math.max(0, Math.floor(((e.clientY - area.top) / area.height) * 3)));
      r.digit = row * 3 + col + 1;
      window.removeEventListener('pointerdown', first, true);
      armReelRestRef.current();
      pumpReelRef.current();
    };
    window.addEventListener('pointerdown', first, true);
    const scroller = scrollRef.current;
    const onScroll = () => {
      // The chosen image left the screen and has come back to the middle: after it stays there a
      // few seconds (not just passed on the way), the others take the smileys.
      if (r.chosen !== null && !r.back) {
        const chosen = r.chosen;
        if (!onScreenRef.current(chosen)) r.left = true;
        if (r.left && centredReelRef.current()?.id === chosen) {
          r.backTimer ||= window.setTimeout(() => {
            r.backTimer = 0;
            if (centredReelRef.current()?.id !== chosen) return;
            r.back = true;
            pumpReelRef.current();
          }, getSmileWait() * 1000);
        } else {
          window.clearTimeout(r.backTimer);
          r.backTimer = 0;
        }
      }
      armReelRestRef.current();
      pumpReelRef.current();
    };
    scroller?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', first, true);
      scroller?.removeEventListener('scroll', onScroll);
      window.clearTimeout(r.rest);
      window.clearTimeout(r.pump);
      window.clearTimeout(r.backTimer);
      r.backTimer = 0;
    };
  }, [isReel]);

  // ----- filter note, input in the note: the number goes in here, by motion or the keypad -----

  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const plateIndex = () => blocksRef.current.findIndex((b) => b.type === 'drawing' && !!b.plate);
  const plateHere = () => getPlateInput() === 'note' && plateIndex() >= 0;
  /** Replaces the plate drawing with `make(plate)`, without changing the note's date. */
  const changePlate = (make: (b: DrawingBlock) => DrawingBlock | null) => {
    const bs = blocksRef.current;
    const i = plateIndex();
    const b = bs[i];
    if (!b || b.type !== 'drawing') return;
    const next = make(b);
    if (next) actions.setBlocks(note.id, bs.map((x, j) => (j === i ? next : x)), false);
  };
  // What the bottom-right number shows now, so a repeat (a restart while it already says 00)
  // doesn't redraw the plate: redrawing it is the slow part.
  const plateTail = useRef<string | null>(null);
  const showTail = (text: string | null) => {
    if (plateTail.current === text) return;
    plateTail.current = text;
    changePlate((b) => withPlateTail(b, text));
  };
  const plateTimers = useRef<number[]>([]);
  const clearPlateTimers = () => {
    plateTimers.current.forEach((t) => window.clearTimeout(t));
    plateTimers.current = [];
  };
  useEffect(() => clearPlateTimers, []);

  /**
   * Both digits in: the bottom-right number shows them for a second, turns back into the real
   * last number, and two seconds later the whole plate is recoloured to hide them.
   */
  const finishPlate = (n: number) => {
    const text = String(n).padStart(2, '0');
    clearPlateTimers();
    showTail(text);
    plateTimers.current.push(window.setTimeout(() => showTail(null), 1000));
    plateTimers.current.push(
      window.setTimeout(
        () => changePlate((b) => plateDrawing(text, b.plate!.rows, b.canvasWidth, b.strokes.slice(b.plate!.strokes), b.id)),
        3000,
      ),
    );
  };

  // Reading by motion: the bottom-right number shows 00, then the tens (30); a swipe on the note restarts.
  const plateListening = useRef(false);
  const startPlateMotion = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    clearPlateTimers();
    stopMotion.current?.();
    setMotionListening(true);
    plateListening.current = true;
    showTail('00');
    let shownTens = false;
    stopMotion.current = listenForDigits(
      2,
      ([a, b]) => {
        stopMotion.current = null;
        plateListening.current = false;
        setMotionListening(false);
        setMotionStatus(null);
        nav.setMotionInput(false); // one use, then off
        finishPlate(a * 10 + b);
      },
      (st) => {
        setMotionStatus(st);
        if (st.digits.length === 1 && !shownTens) {
          shownTens = true;
          showTail(`${st.digits[0]}0`);
        }
      },
    );
  };
  const startPlateMotionRef = useRef(startPlateMotion);
  startPlateMotionRef.current = startPlateMotion;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let startY: number | null = null;
    const down = (e: TouchEvent) => {
      startY = plateListening.current ? e.touches[0].clientY : null;
    };
    const move = (e: TouchEvent) => {
      // A deliberate swipe, not the start of a scroll.
      if (startY === null || Math.abs(e.touches[0].clientY - startY) < 80) return;
      startY = null;
      startPlateMotionRef.current(); // a swipe: forget what was read and listen again
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: true });
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
    };
  }, []);

  const newElevenNote = () => {
    const block = handwritingBlock('ll'); // two plain lines, to be drawn into arrows
    if (!block) return;
    setP11Note(actions.createNote(note.folderId, [block, textBlock()]), block.strokes.length);
    setP11Result(null);
    overlay.toast('ll note created');
  };

  /** The shopping list whose preview shows the reading on the notes list (10–20 days old: “Previous 30 Days”). */
  const newShoppingList = () => {
    const at = Date.now() - (10 + Math.random() * 10) * 86_400_000;
    const blocks: Block[] = SHOPPING_LIST.map((text) => ({ id: uid(), type: 'text', text }));
    setP11FeedbackId(actions.createNote(note.folderId, blocks, at));
    overlay.toast('Shopping list created');
  };

  const toggleFlingStop = () => {
    setFlingStop(!flingStop);
    setFlingStopState(!flingStop);
  };

  const openTemplateMenu = (anchor: HTMLElement) => {
    (document.activeElement as HTMLElement | null)?.blur();
    const active = data.settings.activeTemplateId;
    const current = data.templates.find((t) => t.id === active);
    overlay.menu(anchor, [
      [
        {
          label: 'Motion Input',
          detail: nav.motionInput ? 'On · tap the note to start' : 'Off · one use',
          checked: nav.motionInput,
          onSelect: toggleMotionInput,
        },
        modeItem(),
        {
          label: 'Input Settings',
          detail: 'Sensitivity, lift boost, debug',
          submenu: [
            [
              sensitivityItem(),
              liftBoostItem(),
              {
                label: 'Flip Order',
                detail: `${getFlipOrder() === 'slide' ? 'Slide, then flip' : 'Flip (or not), then slide'} · ${getFlipTrigger() ? `counts at ${getFlipTrigger()}°` : 'full flip'}`,
                submenu: [
                  [
                    { label: 'Flip, then Slide', detail: 'Sliding without flipping first means No Flip', checked: getFlipOrder() === 'flip', onSelect: () => setFlipOrder('flip') },
                    { label: 'Slide, then Flip', detail: 'Always ends with a flip, face down to face up', checked: getFlipOrder() === 'slide', onSelect: () => setFlipOrder('slide') },
                  ],
                  FLIP_TRIGGERS.map((v) => ({
                    label: v === 0 ? 'Full Flip' : v === 90 ? 'On Its Side (90°)' : `Lifted ${v}°`,
                    detail: v === 0 ? 'Counts once it is face up' : `Counts once lifted ${v}° over an edge, still face down`,
                    checked: getFlipTrigger() === v,
                    onSelect: () => setFlipTrigger(v),
                  })),
                  [
                    {
                      label: 'Swap Flip Sides',
                      detail: 'If left and right flips read the wrong way round',
                      checked: getFlipSwap(),
                      onSelect: () => setFlipSwap(!getFlipSwap()),
                    },
                    {
                      label: 'Swap Forward / Back',
                      detail: 'Flip Only: if forward and back flips read the wrong way round',
                      checked: getFlipSwapEnds(),
                      onSelect: () => setFlipSwapEnds(!getFlipSwapEnds()),
                    },
                  ],
                ],
              },
              {
                label: 'Chest Hold',
                detail: getUprightScreen() === 'out' ? 'Upright at the chest · screen facing out' : 'Upright at the chest · screen toward you',
                submenu: [
                  [
                    { label: 'Screen Toward Me', detail: 'Held against the chest, screen toward you', checked: getUprightScreen() === 'in', onSelect: () => setUprightScreen('in') },
                    { label: 'Screen Facing Out', detail: 'Held against the chest, screen toward the audience', checked: getUprightScreen() === 'out', onSelect: () => setUprightScreen('out') },
                  ],
                ],
              },
              // Settings for the special notes: /dev only.
              ...(DEV
                ? [
                  plateInputItem(),
                  {
                    label: 'Scribble Reveal',
                    detail: getScribbleWhen() === 'open' ? 'On open · already changed' : 'On tap · 2 s after the first tap',
                    submenu: [
                      [
                        { label: 'On Tap', detail: 'Changes 2 s after the first tap on the note', checked: getScribbleWhen() === 'tap', onSelect: () => setScribbleWhen('tap') },
                        { label: 'On Open', detail: 'Opens already showing the score', checked: getScribbleWhen() === 'open', onSelect: () => setScribbleWhen('open') },
                      ],
                    ],
                  },
                  {
                    label: 'Scribble Switch',
                    detail: getScribbleSwitch() === 'fade' ? 'Fade · over one second' : 'Cut · at once',
                    submenu: [
                      [
                        { label: 'Cut', detail: 'Image 2 appears at once', checked: getScribbleSwitch() === 'cut', onSelect: () => setScribbleSwitch('cut') },
                        { label: 'Fade', detail: 'Image 1 fades into image 2 over a second', checked: getScribbleSwitch() === 'fade', onSelect: () => setScribbleSwitch('fade') },
                      ],
                    ],
                  },
                  {
                    label: 'Reel Rest',
                    detail: `${getReelWait()} s on one image picks it`,
                    submenu: [
                      [2, 3, 4, 5].map((v) => ({ label: `${v} s`, checked: getReelWait() === v, onSelect: () => setReelWait(v) })),
                    ],
                  },
                  {
                    label: 'Reel Smiles',
                    detail: `${getSmileWait()} s back on the picked image, then all smile`,
                    submenu: [
                      [1, 2, 3, 4, 5].map((v) => ({ label: `${v} s`, checked: getSmileWait() === v, onSelect: () => setSmileWait(v) })),
                    ],
                  },
                  ]
                : []),
              {
                label: 'Motion Debug',
                detail: motionDebug ? 'On · faint status at the top' : 'Off',
                checked: motionDebug,
                onSelect: toggleMotionDebug,
              },
            ],
          ],
        },
        // The special notes and their settings: /dev only.
        ...(DEV
          ? [
            revealItem(),
            {
              label: 'New Notes',
              detail: 'Notes to set up before a show',
              submenu: [
                [
                  { label: 'New 11 Note', detail: 'Two lines (ll); the answer waits one screen below', onSelect: newElevenNote },
                  { label: 'New Filter Note', detail: 'Red / blue cellophane shows the number', onSelect: newPlateNote },
                  { label: 'New Scribble Note', detail: 'One digit in; red shows the score, blue a smiley', onSelect: newScribbleNote },
                  { label: 'New Reel Note', detail: 'Thirty scribbles; the first touch (3 × 3 grid) is the digit', onSelect: () => void newReelNote() },
                  {
                    label: 'New Shopping List',
                    detail: 'Its apples / eggs show what “Notes” read (for the 11 and filter notes)',
                    onSelect: newShoppingList,
                  },
                ],
                [
                  { label: 'New Flipbook Note', detail: 'Used with Reveal → Flipbook', onSelect: newFlipbookNote },
                  { label: 'New Fling List', detail: 'Spaced country list; first fling stops on your words', onSelect: newFlingList },
                ],
              ],
            },
            {
              label: 'Fling',
              detail: `${flingStop ? 'Stop on' : 'Stop off'} · ${parseFlingWords(getFlingWordsText()).join(' · ')}`,
              submenu: [
                [
                  {
                    label: 'Fling Stop',
                    detail: flingStop ? 'On · first fling in the list note lands on the answer' : 'Off',
                    checked: flingStop,
                    onSelect: toggleFlingStop,
                  },
                  { label: 'Words…', detail: parseFlingWords(getFlingWordsText()).join(' · '), onSelect: editFlingWords },
                ],
              ],
            },
            ]
          : []),
      ],
      ...(DEV
        ? [
      data.templates.map((t) => ({
        label: t.title,
        detail: `${t.items.length} items · ${t.forced}`,
        checked: t.id === active,
        onSelect: () => actions.settings({ activeTemplateId: t.id }),
      })),
      [
        { label: 'New Template…', icon: <Plus size={20} />, onSelect: () => setTemplateForm({}) },
        ...(current && !current.builtin
          ? [
              {
                label: `Delete “${current.title}”`,
                icon: <Trash size={20} />,
                destructive: true,
                onSelect: () => void deleteTemplate(current.id, current.title),
              },
            ]
          : []),
      ],
      PRESETS.map((preset) => ({
        label: preset.title,
        detail: `Preset · ${preset.items.length} items`,
        onSelect: () => setTemplateForm({ preset }),
      })),
          ]
        : []),
    ]);
  };

  /** Long-press menu entry: what Motion Input reads (two digits, or a playing card). */
  const modeItem = (): MenuItem => {
    const current = getMotionMode();
    const pick = (m: MotionMode) => () => {
      setMotionMode(m);
      setMotionModeState(m);
    };
    return {
      label: 'Motion Mode',
      detail:
        current === 'card'
          ? 'Card · suit, then 1–9'
          : current === 'impossible'
            ? 'Impossible · 不可能 → two digits'
            : current === 'grid'
              ? 'Grid · 1–9 keypad → two digits'
              : current === 'country'
                ? 'Country · region, then country'
                : current === 'custom'
                  ? 'Custom · your drawing for the move'
                  : current === 'custom2'
                    ? 'Custom ×2 · your drawing for the two moves'
                    : current === 'flip'
                      ? 'Flip + Slide · your drawing for the flip and the slide'
                      : current === 'fliponly'
                        ? 'Flip Only · your drawing for the flip'
                      : 'Number · two digits',
      submenu: [
        [
          { label: 'Number', detail: 'Two digits 11–99 (forced note)', checked: current === 'number', onSelect: pick('number') },
          {
            label: 'Impossible',
            detail: 'Shows 不可能, then the two digits',
            checked: current === 'impossible',
            onSelect: pick('impossible'),
          },
          {
            label: 'Grid',
            detail: 'Shows 1–9 as a keypad, then the two digits',
            checked: current === 'grid',
            onSelect: pick('grid'),
          },
          {
            label: 'Country',
            detail: 'Region, then country (keypad too)',
            checked: current === 'country',
            onSelect: pick('country'),
          },
          { label: 'Card', detail: '2 ♠ · 4 ♥ · 6 ♣ · 8 ♦, then 1–9 (1 = A)', checked: current === 'card', onSelect: pick('card') },
          { label: 'Custom', detail: 'One move draws what you drew for it', checked: current === 'custom', onSelect: pick('custom') },
          { label: 'Custom ×2', detail: 'Two moves, then what you drew for the pair', checked: current === 'custom2', onSelect: pick('custom2') },
          { label: 'Flip + Slide', detail: 'A flip (left / right / none) and a slide, then what you drew', checked: current === 'flip', onSelect: pick('flip') },
          { label: 'Flip Only', detail: 'Just a flip, left / right / forward / back, then what you drew for it', checked: current === 'fliponly', onSelect: pick('fliponly') },
        ],
        [
          {
            label: 'Motion Drawings',
            detail: `${Object.values(data.settings.motionDrawings ?? {}).filter((d) => hasInk(d)).length} of 9 drawn · for Custom`,
            onSelect: () => setMotionDrawingsOpen('single'),
          },
          {
            label: 'Motion Drawings ×2',
            detail: `${Object.values(data.settings.motionDrawings2 ?? {}).filter((d) => hasInk(d)).length} of 81 drawn · for Custom ×2`,
            onSelect: () => setMotionDrawingsOpen('pairs'),
          },
          {
            label: 'Flip Only Drawings',
            detail: `${[1, 2, 3, 4].filter((c) => hasInk(data.settings.flipOnlyDrawings?.[c])).length} of 4 drawn · for Flip Only`,
            onSelect: () => setMotionDrawingsOpen('fliponly'),
          },
          {
            label: 'Drawing Reveal',
            detail: getDrawingReveal() === 'instant' ? 'At once · the drawing appears whole' : 'Stroke by stroke · drawn in as you drew it',
            submenu: [
              [
                { label: 'At Once', detail: 'The drawing appears whole', checked: getDrawingReveal() === 'instant', onSelect: () => setDrawingReveal('instant') },
                { label: 'Stroke by Stroke', detail: 'Drawn in stroke by stroke, as you drew it', checked: getDrawingReveal() === 'strokes', onSelect: () => setDrawingReveal('strokes') },
              ],
            ],
          },
          {
            label: 'Flip Drawings',
            detail: `${Object.values(data.settings.flipDrawings ?? {}).filter((d) => hasInk(d)).length} of 27 drawn · for Flip + Slide`,
            onSelect: () => setMotionDrawingsOpen('flip'),
          },
        ],
      ],
    };
  };

  /** Long-press menu entry: where the filter note's number is put in. */
  const plateInputItem = (): MenuItem => {
    const current = getPlateInput();
    return {
      label: 'Filter Note Input',
      detail: current === 'note' ? 'In the note · motion or keypad' : 'On the list · tap “Notes”',
      submenu: [
        [
          {
            label: 'On the List',
            detail: 'Tap “Notes”; the shopping list shows the reading',
            checked: current === 'list',
            onSelect: () => setPlateInput('list'),
          },
          {
            label: 'In the Note',
            detail: 'Motion Input or the keypad; the bottom-right number shows the reading',
            checked: current === 'note',
            onSelect: () => setPlateInput('note'),
          },
        ],
      ],
    };
  };

  /** Long-press menu entry: write the secret input as handwriting now, or keep it for the flipbook note. */
  const revealItem = (): MenuItem => {
    const current = getRevealMode();
    const pick = (m: RevealMode) => () => setRevealMode(m);
    return {
      label: 'Reveal',
      detail: current === 'flipbook' ? 'Flipbook · nothing written, shown when flipping' : 'Handwriting · written at once',
      submenu: [
        [
          { label: 'Handwriting', detail: 'Written in the note at once', checked: current === 'handwriting', onSelect: pick('handwriting') },
          {
            label: 'Flipbook',
            detail: 'Kept for the flipbook note',
            checked: current === 'flipbook',
            onSelect: pick('flipbook'),
          },
        ],
      ],
    };
  };

  /** Creates the flipbook template note (backdated like the list templates). */
  const newFlipbookNote = () => {
    const at = Date.now() - (3 + Math.random() * 3) * 86_400_000;
    actions.createNote(note.folderId, flipbookNoteBlocks(), at);
    overlay.toast('Flipbook note created');
  };

  /** Creates the scribble template note (backdated like the others). */
  const newScribbleNote = () => {
    const at = Date.now() - (3 + Math.random() * 3) * 86_400_000;
    actions.createNote(note.folderId, scribbleNoteBlocks(window.innerWidth), at);
    overlay.toast('Scribble note created');
  };

  /** Creates the reel template note (backdated like the others). */
  const newReelNote = async () => {
    const at = Date.now() - (3 + Math.random() * 3) * 86_400_000;
    overlay.toast('Drawing the reel…');
    actions.createNote(note.folderId, await reelNoteBlocks(window.innerWidth), at);
    overlay.toast('Reel note created');
  };

  /** Creates the filter template note: its hidden number is what “Notes” reads on the list (else neutral). */
  const newPlateNote = () => {
    const at = Date.now() - (3 + Math.random() * 3) * 86_400_000;
    // Fit the plate to this screen: the note area between the top bar and the bottom toolbar.
    const scroller = scrollRef.current;
    const cs = scroller ? getComputedStyle(scroller) : null;
    const available = scroller && cs
      ? scroller.clientHeight - (parseFloat(cs.paddingTop) || 0) - 90 - (parseFloat(cs.paddingBottom) || 0)
      : window.innerHeight - 200;
    actions.createNote(note.folderId, plateNoteBlocks(plateRowsFor(available), window.innerWidth), at);
    overlay.toast('Filter note created');
  };

  /** Long-press menu entry: pick the motion trigger level (lower = more sensitive). */
  const sensitivityItem = (): MenuItem => {
    const current = getMotionThreshold();
    const levels = [...THRESHOLD_LEVELS];
    if (!levels.some((l) => Math.abs(l - current) < 0.01)) levels.push(current);
    levels.sort((a, b) => a - b);
    const note = (l: number) =>
      Math.abs(l - DEFAULT_MOTION_THRESHOLD) < 0.01
        ? 'Default'
        : l === levels[0]
          ? 'Most sensitive'
          : l === levels[levels.length - 1]
            ? 'Least sensitive'
            : undefined;
    return {
      label: 'Motion Sensitivity',
      detail: `${current.toFixed(1)} m/s² · lower = more sensitive`,
      submenu: [
        levels.map((l) => ({
          label: `${l.toFixed(1)} m/s²`,
          detail: note(l),
          checked: Math.abs(l - current) < 0.01,
          onSelect: () => {
            setMotionThreshold(l);
            overlay.toast(`Motion sensitivity ${l.toFixed(1)}`);
          },
        })),
      ],
    };
  };

  /** Long-press menu entry: how strongly vertical motion (lift = 5) is boosted. */
  const liftBoostItem = (): MenuItem => {
    const current = getVerticalGain();
    const levels = [...GAIN_LEVELS];
    if (!levels.some((l) => Math.abs(l - current) < 0.01)) levels.push(current);
    levels.sort((a, b) => a - b);
    const note = (l: number) =>
      Math.abs(l - DEFAULT_VERTICAL_GAIN) < 0.01
        ? 'Default'
        : l === 1
          ? 'Same as other digits'
          : l === levels[0]
            ? '5 hardest'
            : l === levels[levels.length - 1]
              ? '5 easiest'
              : undefined;
    return {
      label: 'Lift (5) Boost',
      detail: `×${current} · higher = 5 easier`,
      submenu: [
        levels.map((l) => ({
          label: `×${l}`,
          detail: note(l),
          checked: Math.abs(l - current) < 0.01,
          onSelect: () => {
            setVerticalGain(l);
            overlay.toast(`Lift (5) boost ×${l}`);
          },
        })),
      ],
    };
  };

  const deleteTemplate = async (id: string, title: string) => {
    const r = await overlay.dialog({
      title: `Delete “${title}”?`,
      message: 'The template is removed from this menu. Its note stays in your list.',
      buttons: [{ label: 'Cancel', style: 'cancel' }, { label: 'Delete', style: 'destructive' }],
    });
    if (r.index === 1) actions.deleteTemplate(id);
  };

  const finishTemplate = async (title: string, items: string[], sep: string) => {
    let message = 'Enter the item to force. It must be one of the items in the list.';
    let value = templateForm?.preset?.forced ?? '';
    for (;;) {
      const r = await overlay.dialog({
        title: 'Forced Word',
        message,
        fields: [{ placeholder: items[0], value }],
        buttons: [{ label: 'Cancel', style: 'cancel' }, { label: 'Done', requiresInput: true }],
      });
      if (r.index !== 1) return;
      value = r.values[0];
      const match = matchForcedItem(items, value);
      if ('error' in match) {
        message = match.error;
        continue;
      }
      const forced = match.item;
      const blocks = templateBlocks({ title, items, forced, sep });

      // Guard against duplicates: a template with this title whose note is still in the list.
      const sameTitle = data.templates.filter((t) => t.title === title);
      const existing = sameTitle
        .map((t) => ({ t, n: findTemplateNote(data.notes, t) }))
        .find((x): x is { t: ForceTemplate; n: Note } => !!x.n && x.n.id !== note.id);
      if (existing) {
        const choice = await overlay.dialog({
          title: `“${title}” Already Exists`,
          message: `A note named “${title}” is already in your list. Replace its content with this template?`,
          buttons: [{ label: 'Replace' }, { label: 'Keep Both' }, { label: 'Cancel', style: 'cancel' }],
        });
        if (choice.index === 2) return;
        if (choice.index === 0) {
          // Keep the existing note (and its date); just swap in the new list.
          actions.setBlocks(existing.n.id, blocks, false);
          actions.updateTemplate(existing.t.id, { items, forced, sep, noteId: existing.n.id });
          setTemplateForm(null);
          overlay.toast(`“${title}” replaced`);
          return;
        }
      }

      // Backdate the note 3–6 days so it looks like it was written earlier.
      const at = Date.now() - (3 + Math.random() * 3) * 86_400_000;
      const noteId = actions.createNote(note.folderId, blocks, at);
      // A same-titled template whose note was deleted is reused, so the menu has no duplicates.
      const orphan = existing ? undefined : sameTitle[0];
      if (orphan) actions.updateTemplate(orphan.id, { items, forced, sep, noteId });
      else actions.addTemplate({ id: uid(), title, items, forced, sep, noteId, createdAt: Date.now() });
      setTemplateForm(null);
      overlay.toast(`“${title}” created`);
      return;
    }
  };

  // ----- note-level actions -----

  const share = async () => {
    const text = noteText(note);
    try {
      if (navigator.share) {
        await navigator.share({ title: noteTitle(note), text });
        return;
      }
    } catch {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      overlay.toast('Copied to Clipboard');
    } catch {
      overlay.toast('Unable to share');
    }
  };

  const lockNote = async () => {
    if (!data.settings.passwordHash) {
      for (;;) {
        const r = await overlay.dialog({
          title: 'Set Password',
          message: 'Create a password for your locked notes. If you forget it, you won’t be able to view them.',
          fields: [
            { placeholder: 'Password', type: 'password' },
            { placeholder: 'Verify', type: 'password' },
            { placeholder: 'Hint (Recommended)', optional: true },
          ],
          buttons: [{ label: 'Cancel', style: 'cancel' }, { label: 'Done', requiresInput: true }],
        });
        if (r.index !== 1) return;
        const [pw, verify, hint] = r.values;
        if (pw !== verify) {
          await overlay.dialog({ title: 'Passwords Don’t Match', message: 'Please try again.', buttons: [{ label: 'OK' }] });
          continue;
        }
        actions.settings({ passwordHash: await hashPassword(pw), passwordHint: hint.trim() });
        break;
      }
    }
    nav.setUnlocked(true);
    actions.setLocked(note.id, true);
    overlay.toast('Note Locked');
  };

  const moveNote = async () => {
    const targets = data.folders.filter((f) => f.id !== note.folderId);
    if (!targets.length) {
      overlay.toast('No other folders');
      return;
    }
    const i = await overlay.sheet({ title: 'Move Note to', actions: targets.map((f) => ({ label: f.name })) });
    if (i >= 0) actions.move([note.id], targets[i].id);
  };

  const openMore = (e: React.MouseEvent<HTMLButtonElement>) => {
    overlay.menu(e.currentTarget, [
      [
        note.pinned
          ? { label: 'Unpin', icon: <PinSlash size={20} />, onSelect: () => actions.setPinned(note.id, false) }
          : { label: 'Pin', icon: <Pin size={20} />, onSelect: () => actions.setPinned(note.id, true) },
        note.locked
          ? { label: 'Remove', icon: <LockOpen size={20} />, onSelect: () => actions.setLocked(note.id, false) }
          : { label: 'Lock', icon: <Lock size={20} />, onSelect: () => void lockNote() },
      ],
      [
        { label: 'Move Note', icon: <Folder size={20} />, onSelect: () => void moveNote() },
        { label: 'Share Note', icon: <ShareIcon size={20} />, onSelect: () => void share() },
      ],
      [
        {
          label: 'Delete',
          icon: <Trash size={20} />,
          destructive: true,
          onSelect: () => {
            actions.trash([note.id]);
            nav.pop();
          },
        },
      ],
    ]);
  };

  const compose = () => {
    if (isNoteEmpty(note)) {
      pendingFocus.current = { id: blocks.find(isLine)?.id ?? '', pos: 0 };
      setWidthTick((t) => t + 1);
      return;
    }
    nav.replace({ kind: 'note', noteId: actions.createNote(note.folderId), autoFocus: true });
  };

  const editing = focusedId !== null;
  const firstLineIndex = blocks.findIndex(isLine);

  return (
    <div className="page editor-page">
      <TopBar
        left={<BackButton onClick={nav.pop} />}
        right={
          <>
            {note.locked && (
              <GlassButton label="Lock Now" onClick={() => nav.setUnlocked(false)}>
                <LockOpen size={20} />
              </GlassButton>
            )}
            {undoCount > 0 && (
              <GlassButton label="Undo" onClick={undo}>
                <Undo size={22} />
              </GlassButton>
            )}
            <div className="glass glass-pill icon-pill">
              <button aria-label="Share" onMouseDown={(e) => e.preventDefault()} onClick={() => void share()}>
                <ShareIcon size={24} />
              </button>
              <button
                ref={moreButton}
                aria-label="More"
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={startMorePress}
                onPointerUp={endMorePress}
                onPointerLeave={endMorePress}
                onPointerCancel={endMorePress}
                onContextMenu={(e) => e.preventDefault()}
                onClick={(e) => {
                  if (moreLongPressed.current) {
                    moreLongPressed.current = false;
                    return;
                  }
                  openMore(e);
                }}
              >
                <Ellipsis size={24} />
              </button>
            </div>
            {editing && (
              <button
                className="done-button"
                aria-label="Done"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
              >
                <Check size={26} />
              </button>
            )}
          </>
        }
      />
      <div
        className="magic-trigger"
        onPointerDown={startPress}
        onPointerUp={endPress}
        onPointerLeave={endPress}
        onPointerCancel={endPress}
        onContextMenu={(e) => e.preventDefault()}
      />
      {motionDebug && motionStatus && <MotionIndicator status={motionStatus} card={motionMode === 'card'} flip={flipHint ?? undefined} />}
      {scribblePending !== null && (
        // Until the first tap the patch stays as it is; that tap starts the change (and nothing else).
        <div className="motion-tap" onClick={releaseScribble} />
      )}
      {nav.motionInput && !(motionListening && plateListening.current) && (
        // While armed, a tap on the note starts motion input instead of editing. Once a filter
        // note is reading, it goes, so the note scrolls and a swipe can restart the reading.
        <div className="motion-tap" onClick={startMotion} />
      )}
      <div className="scroll editor-scroll" ref={scrollRef}>
        {lineBlocks(note).some((b) => b.text.trim()) && <div className="note-date">{longDate(note.updatedAt)}</div>}
        <div className="note-body">
          {blocks.map((b, i) => {
            if (b.type === 'flipbook') {
              return (
                <div key={b.id} className="block flip">
                  <Flipbook scrollRef={scrollRef} />
                </div>
              );
            }
            if (b.type === 'plate') {
              return (
                <div key={b.id} className="block">
                  <Plate rows={b.rows} />
                </div>
              );
            }
            if (b.type === 'drawing' && b.scribble?.reel) {
              return (
                <div key={b.id} className="block media drawing reel">
                  <canvas
                    ref={(el) => {
                      if (el) reelCanvases.current.set(b.id, el);
                      else reelCanvases.current.delete(b.id);
                    }}
                    className="ink"
                    width={0}
                    height={0}
                    style={{ aspectRatio: `${b.width} / ${b.height}` }}
                  />
                </div>
              );
            }
            if (!isLine(b)) {
              return (
                <div key={b.id} className={`block media ${b.type}`} onClick={() => void mediaTap(i)}>
                  {replay?.id === b.id && <canvas ref={replayCanvas} className="ink replay-canvas" />}
                  {scribbleFade?.id === b.id && (
                    <img
                      key={scribbleFade.key}
                      src={scribbleFade.src}
                      alt=""
                      className="ink scribble-fade"
                      onAnimationEnd={() => setScribbleFade(null)}
                    />
                  )}
                  <img
                    src={b.src}
                    alt=""
                    ref={(el) => {
                      if (el) mediaRefs.current.set(b.id, el);
                      else mediaRefs.current.delete(b.id);
                    }}
                    className={b.type === 'drawing' ? 'ink' : ''}
                    style={{ aspectRatio: `${b.width} / ${b.height}`, ...(replay?.id === b.id && replay.hide && { visibility: 'hidden' }) }}
                  />
                </div>
              );
            }
            const isTitle = i === firstLineIndex && i === 0 && b.type === 'text';
            return (
              <div key={b.id} data-id={b.id} className={`block line ${b.type} ${isTitle ? 'title' : ''} ${b.type === 'check' && b.checked ? 'checked' : ''}`}>
                {b.type === 'check' && (
                  <button
                    className="checkbox"
                    aria-label={b.checked ? 'Uncheck' : 'Check'}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => toggleChecked(i)}
                  >
                    {b.checked && <Check size={15} />}
                  </button>
                )}
                <AutoTextarea
                  value={shown.get(b.id) ?? b.text}
                  resizeKey={`${widthTick}:${b.type}:${isTitle}`}
                  refFn={(el) => {
                    if (el) refs.current.set(b.id, el);
                    else refs.current.delete(b.id);
                  }}
                  onChange={(v) => setText(i, v)}
                  onKeyDown={(e) => onKeyDown(i, e)}
                  onFocus={(el) => {
                    if (shown.size) {
                      keepShown.current = new Set();
                      setShown(new Map()); // editing: show the real text
                    }
                    if (Date.now() < noFocusUntil.current) {
                      el.blur();
                      return;
                    }
                    lastFocus.current = { id: b.id, pos: el.selectionStart };
                    setFocusedId(b.id);
                  }}
                  onSelect={(el) => {
                    lastFocus.current = { id: b.id, pos: el.selectionStart };
                  }}
                  onBlur={() => {
                    window.setTimeout(() => {
                      if (!(document.activeElement instanceof HTMLTextAreaElement)) setFocusedId(null);
                    }, 0);
                  }}
                />
              </div>
            );
          })}
        </div>
        <div className="editor-tail" onClick={tapTail} />
      </div>
      <div className="bottom-bar editor-bar" style={keyboard ? { bottom: keyboard + 8 } : undefined}>
        <div className="glass glass-pill tool-pill">
          <button aria-label="Checklist" onMouseDown={(e) => e.preventDefault()} onClick={toggleChecklist}>
            <Checklist size={27} />
          </button>
          <button aria-label="Attach" onMouseDown={(e) => e.preventDefault()} onClick={() => fileInput.current?.click()}>
            <Paperclip size={26} />
          </button>
          <button
            aria-label="Markup"
            onMouseDown={(e) => e.preventDefault()}
            onClick={openMarkup}
          >
            <Markup size={27} />
          </button>
        </div>
        {/* Hidden quick switch for Motion Input in the empty gap; a faint dot briefly confirms it turned on. */}
        <button
          className="quick-motion"
          aria-hidden="true"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleMotionInput}
        >
          {quickDot && <span className="quick-motion-dot" />}
        </button>
        <GlassButton label="New Note" className={`bar-circle ${isNoteEmpty(note) ? 'dim' : ''}`} onClick={compose}>
          <Compose size={26} />
        </GlassButton>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void onFiles(e.target.files);
          e.target.value = '';
        }}
      />
      {templateForm && (
        <TemplateForm
          initialTitle={templateForm.preset?.title}
          initialContent={templateForm.preset ? templateLines({ ...templateForm.preset, forced: '' }).join('\n') : undefined}
          onCancel={() => setTemplateForm(null)}
          onNext={(title, items, sep) => void finishTemplate(title, items, sep)}
        />
      )}
      {picker && <MagicPicker onDone={onPicked} onCancel={() => setPicker(false)} single={scribbleIndex() >= 0} />}
      {motionDrawingsOpen && <MotionDrawings kind={motionDrawingsOpen} onClose={() => setMotionDrawingsOpen(null)} />}
      {drawing && (
        <DrawingEditor
          initial={drawing.block}
          offsetY={drawing.offsetY}
          onDone={finishDrawing}
          onDelete={
            drawing.block
              ? () => {
                  const id = drawing.block!.id;
                  setDrawing(null);
                  commit(blocks.filter((b) => b.id !== id));
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function AutoTextarea({
  value,
  refFn,
  onChange,
  onKeyDown,
  onFocus,
  onBlur,
  onSelect,
  resizeKey,
}: {
  value: string;
  /** Changes when the line's width or type size may have changed (re-measure then). */
  resizeKey: string;
  refFn: (el: HTMLTextAreaElement | null) => void;
  onChange: (v: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onFocus: (el: HTMLTextAreaElement) => void;
  onBlur: () => void;
  onSelect: (el: HTMLTextAreaElement) => void;
}) {
  const el = useRef<HTMLTextAreaElement | null>(null);
  // Only re-measure when the text or the layout changes: long notes have hundreds of lines.
  useLayoutEffect(() => {
    const t = el.current;
    if (!t) return;
    t.style.height = '0px';
    t.style.height = `${t.scrollHeight}px`;
  }, [value, resizeKey]);
  return (
    <textarea
      ref={(t) => {
        el.current = t;
        refFn(t);
      }}
      rows={1}
      value={value}
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onFocus={(e) => onFocus(e.currentTarget)}
      onBlur={onBlur}
      onSelect={(e) => onSelect(e.currentTarget)}
    />
  );
}
