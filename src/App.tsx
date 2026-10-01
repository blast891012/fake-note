import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './store';
import { DEFAULT_FOLDER_ID } from './types';
import { NavContext, isStandalone, type Nav, type Route } from './nav';
import { uid } from './lib/id';
import { isNoteEmpty } from './lib/note';
import { activeTemplate, findTemplateNote, templateBlocks, trickPosition, type PendingTrick } from './lib/magic';
import FoldersScreen from './components/FoldersScreen';
import NotesListScreen from './components/NotesListScreen';
import EditorScreen from './components/EditorScreen';

interface Entry {
  key: string;
  route: Route;
  animate: boolean;
}

const entry = (route: Route, animate = true): Entry => ({ key: uid(), route, animate });

export default function App() {
  const { data, actions } = useStore();
  const [stack, setStack] = useState<Entry[]>(() => [
    entry({ kind: 'folders' }, false),
    entry({ kind: 'list', folderId: DEFAULT_FOLDER_ID }, false),
  ]);
  const [exiting, setExiting] = useState<Entry | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const pendingTrick = useRef<PendingTrick | null>(null);
  const [motionInput, setMotionInput] = useState(false);
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const dataRef = useRef(data);
  dataRef.current = data;

  const cleanup = useCallback(
    (e: Entry) => {
      if (e.route.kind !== 'note') return;
      const id = e.route.noteId;
      const note = dataRef.current.notes.find((n) => n.id === id);
      if (note && isNoteEmpty(note)) actions.purge([id]);
    },
    [actions],
  );

  const doPop = useCallback(
    (animated: boolean) => {
      const s = stackRef.current;
      if (s.length <= 1) return;
      const top = s[s.length - 1];
      cleanup(top);
      if (animated) setExiting(top);
      stackRef.current = s.slice(0, -1);
      setStack(stackRef.current);
    },
    [cleanup],
  );

  // Keep browser history in sync so the hardware / gesture back works.
  useEffect(() => {
    history.replaceState({ d: 1 }, '');
    history.pushState({ d: 2 }, '');
    const onPop = (ev: PopStateEvent) => {
      const d = (ev.state as { d?: number } | null)?.d ?? 1;
      if (d < stackRef.current.length) doPop(true);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [doPop]);

  // Opening the forced note completes a pending trick: work out the position from the
  // swipe (if any) and silently rewrite the note before it appears (edited date unchanged).
  const applyTrick = useCallback(
    (noteId: string) => {
      const trick = pendingTrick.current;
      if (!trick) return;
      const template = activeTemplate(dataRef.current);
      if (!template) return;
      const target = findTemplateNote(dataRef.current.notes, template);
      if (!target || target.id !== noteId) return;
      pendingTrick.current = null;
      const n = trickPosition(trick);
      // 0 (equal digits subtracted) or past the end of the list: leave it alone.
      if (n >= 1 && n <= template.items.length) actions.setBlocks(target.id, templateBlocks(template, n), false);
    },
    [actions],
  );

  const nav = useMemo<Nav>(
    () => ({
      push: (route) => {
        if (route.kind === 'note') applyTrick(route.noteId);
        const next = [...stackRef.current, entry(route)];
        history.pushState({ d: next.length }, '');
        stackRef.current = next;
        setStack(next);
      },
      pop: () => {
        const d = (history.state as { d?: number } | null)?.d;
        if (d === stackRef.current.length && d > 1) history.back();
        else doPop(true);
      },
      replace: (route) => {
        const s = stackRef.current;
        cleanup(s[s.length - 1]);
        stackRef.current = [...s.slice(0, -1), entry(route)];
        setStack(stackRef.current);
      },
      unlocked,
      setUnlocked,
      pendingTrick,
      motionInput,
      setMotionInput,
    }),
    [applyTrick, cleanup, doPop, unlocked, motionInput],
  );

  // Interactive edge-swipe back (only needed when running as a home-screen app).
  const screens = useRef(new Map<string, HTMLDivElement>());
  const swipe = useRef<{ x: number; y: number; t: number; dx: number; active: boolean } | null>(null);
  const setTransforms = (dx: number, transition: boolean) => {
    const s = stackRef.current;
    const top = screens.current.get(s[s.length - 1].key);
    const under = screens.current.get(s[s.length - 2]?.key ?? '');
    const w = window.innerWidth;
    for (const [el, tf] of [
      [top, `translateX(${dx}px)`],
      [under, `translateX(${-0.28 * w + dx * 0.28}px)`],
    ] as const) {
      if (!el) continue;
      el.style.transition = transition ? 'transform .3s cubic-bezier(.2,.8,.2,1)' : 'none';
      el.style.transform = tf;
    }
  };
  const clearTransforms = () => {
    for (const el of screens.current.values()) {
      el.style.transition = '';
      el.style.transform = '';
    }
  };
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!isStandalone() || stackRef.current.length < 2 || t.clientX > 24) return;
    swipe.current = { x: t.clientX, y: t.clientY, t: Date.now(), dx: 0, active: false };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const s = swipe.current;
    if (!s) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    if (!s.active) {
      if (Math.abs(t.clientY - s.y) > Math.abs(dx)) {
        swipe.current = null;
        return;
      }
      if (dx < 6) return;
      s.active = true;
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    s.dx = Math.max(0, dx);
    setTransforms(s.dx, false);
  };
  const onTouchEnd = () => {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.active) return;
    const w = window.innerWidth;
    const velocity = s.dx / Math.max(1, Date.now() - s.t);
    if (s.dx > w * 0.35 || velocity > 0.6) {
      setTransforms(w, true);
      window.setTimeout(() => {
        clearTransforms();
        const d = (history.state as { d?: number } | null)?.d;
        const syncHistory = d === stackRef.current.length && d > 1;
        doPop(false);
        // The resulting popstate sees the already-shortened stack, so it won't pop twice.
        if (syncHistory) history.back();
      }, 300);
    } else {
      setTransforms(0, true);
      window.setTimeout(clearTransforms, 300);
    }
  };

  // Match the status bar / page background to the visible screen (white while in a note).
  const topKind = stack[stack.length - 1].route.kind;
  useEffect(() => {
    const apply = () => {
      const color = getComputedStyle(document.documentElement)
        .getPropertyValue(topKind === 'note' ? '--paper' : '--bg')
        .trim();
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
      document.documentElement.style.background = color;
      document.body.style.background = color;
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [topKind]);

  const all = exiting ? [...stack, exiting] : stack;

  return (
    <NavContext.Provider value={nav}>
      <div className="stack" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
        {all.map((e, i) => {
          const isExiting = e === exiting;
          const depth = isExiting ? -1 : stack.length - 1 - i;
          const cls = isExiting ? 'exit' : depth === 0 ? (e.animate ? 'top enter' : 'top') : depth === 1 ? 'under' : 'hidden';
          return (
            <div
              key={e.key}
              className={`screen ${cls}`}
              ref={(el) => {
                if (el) screens.current.set(e.key, el);
                else screens.current.delete(e.key);
              }}
              onAnimationEnd={(ev) => {
                if (ev.target !== ev.currentTarget) return;
                if (isExiting) setExiting(null);
              }}
              {...(depth !== 0 ? { inert: '' } : {})}
            >
              {e.route.kind === 'folders' && <FoldersScreen />}
              {e.route.kind === 'list' && <NotesListScreen folderId={e.route.folderId} />}
              {e.route.kind === 'note' && (
                <EditorScreen noteId={e.route.noteId} autoFocus={e.route.autoFocus} />
              )}
            </div>
          );
        })}
      </div>
    </NavContext.Provider>
  );
}
