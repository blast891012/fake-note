import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { useNav } from '../nav';
import { useOverlay, type MenuItem } from './Overlay';
import { BackButton, GlassButton, TopBar } from './Chrome';
import SearchBar from './SearchBar';
import SwipeRow from './SwipeRow';
import { Compose, Ellipsis, Folder, Gallery, ListIcon, Lock, LockOpen, Pin, PinSlash, Recover, SelectIcon, Trash, Check, Calendar, SortIcon } from './Icons';
import { DELETED_FOLDER_ID, DEFAULT_FOLDER_ID, type Note, type SortBy } from '../types';
import { dateGroup, rowDate } from '../lib/date';
import { matchesQuery, noteThumbnail, notePreview, noteTitle } from '../lib/note';
import type { SwipeDir } from '../lib/magic';
import { SUITS, cardClassifier, getMotionMode, listenForDigits, requestMotionPermission } from '../lib/motionInput';
import { getP11NoteId, p11Answer, p11Time, setP11Result } from '../lib/predict11';

const SORT_LABELS: Record<SortBy, string> = { edited: 'Date Edited', created: 'Date Created', title: 'Title' };

interface Section {
  label: string;
  notes: Note[];
}

export default function NotesListScreen({ folderId }: { folderId: string }) {
  const { data, actions } = useStore();
  const nav = useNav();
  const overlay = useOverlay();
  const [query, setQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { settings } = data;
  const pageRef = useRef<HTMLDivElement>(null);

  // Secret number trick: while a trick is pending, remember the direction of the first
  // swipe on this list. Listeners are passive and never block anything, so scrolling,
  // swipe actions and taps behave exactly as usual.
  // 11 prediction: tap the “Notes” title to read two digits by motion; the prediction
  // note's row time shows them, and a swipe on the list clears and starts over.
  const p11Id = getP11NoteId();
  const [p11Digits, setP11Digits] = useState<number[] | null>(null);
  // Bumped whenever reading starts, restarts or gets an input: the row time blinks once, so
  // each step shows even when the digit equals the one already there (13:11 reading a 1).
  const [p11Pulse, setP11Pulse] = useState(0);
  const p11Read = useRef(0);
  const p11Stop = useRef<(() => void) | null>(null);
  const p11Listen = () => {
    p11Stop.current?.();
    setP11Result(null);
    setP11Digits([]);
    p11Read.current = 0;
    setP11Pulse((n) => n + 1);
    // Read as the current Motion Mode does: number, card (suit, then rank) or country code.
    const mode = getMotionMode();
    p11Stop.current = listenForDigits(
      2,
      ([a, b]) => {
        p11Stop.current = null;
        setP11Digits([a, b]);
        if (p11Read.current < 2) {
          p11Read.current = 2;
          setP11Pulse((n) => n + 1);
        }
        setP11Result(p11Answer(mode, a, b));
      },
      (st) => {
        setP11Digits(st.digits);
        if (st.digits.length > p11Read.current) {
          p11Read.current = st.digits.length;
          setP11Pulse((n) => n + 1);
        }
        // Once the first input is read, opening the note straight away means a 0 for the second:
        // a units 0 for numbers (40), a 10 for cards (♥10). Countries need both inputs.
        if (st.digits.length === 1 && mode !== 'country') {
          setP11Result(mode === 'card' ? `${SUITS[st.digits[0]]}10` : String(st.digits[0] * 10));
        }
      },
      mode === 'card' ? cardClassifier : undefined,
    );
  };
  const p11Start = () => {
    if (!p11Id || !data.notes.some((n) => n.id === p11Id && n.deletedAt === null)) return;
    void requestMotionPermission().then((ok) => {
      if (ok) p11Listen();
    });
  };
  const p11Active = useRef(false);
  p11Active.current = p11Digits !== null;
  useEffect(() => () => p11Stop.current?.(), []);
  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    let startY: number | null = null;
    const down = (e: TouchEvent) => {
      startY = p11Active.current ? e.touches[0].clientY : null;
    };
    const move = (e: TouchEvent) => {
      if (startY === null || Math.abs(e.touches[0].clientY - startY) < 30) return;
      startY = null;
      p11ListenRef.current(); // a swipe: forget what was read and listen again
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: true });
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
    };
  }, []);
  const p11ListenRef = useRef(p11Listen);
  p11ListenRef.current = p11Listen;

  const { pendingTrick } = nav;
  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    const THRESHOLD = 30;
    let start: { x: number; y: number } | null = null;
    const begin = (x: number, y: number) => {
      const t = pendingTrick.current;
      // Swipes from the left edge are the back gesture, not a choice.
      start = t && !t.dir && x > 24 ? { x, y } : null;
    };
    const move = (x: number, y: number) => {
      if (!start) return;
      const dx = x - start.x;
      const dy = y - start.y;
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      const t = pendingTrick.current;
      if (t && !t.dir) {
        const dir: SwipeDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        t.dir = dir;
      }
      start = null;
    };
    const end = () => {
      start = null;
    };
    const onTouchStart = (e: TouchEvent) => begin(e.touches[0].clientX, e.touches[0].clientY);
    const onTouchMove = (e: TouchEvent) => move(e.touches[0].clientX, e.touches[0].clientY);
    const onMouseDown = (e: MouseEvent) => e.button === 0 && begin(e.clientX, e.clientY);
    const onMouseMove = (e: MouseEvent) => e.buttons === 1 && move(e.clientX, e.clientY);
    const opts = { capture: true, passive: true } as const;
    el.addEventListener('touchstart', onTouchStart, opts);
    el.addEventListener('touchmove', onTouchMove, opts);
    el.addEventListener('touchend', end, opts);
    el.addEventListener('touchcancel', end, opts);
    el.addEventListener('mousedown', onMouseDown, opts);
    el.addEventListener('mousemove', onMouseMove, opts);
    el.addEventListener('mouseup', end, opts);
    return () => {
      el.removeEventListener('touchstart', onTouchStart, opts);
      el.removeEventListener('touchmove', onTouchMove, opts);
      el.removeEventListener('touchend', end, opts);
      el.removeEventListener('touchcancel', end, opts);
      el.removeEventListener('mousedown', onMouseDown, opts);
      el.removeEventListener('mousemove', onMouseMove, opts);
      el.removeEventListener('mouseup', end, opts);
    };
  }, [pendingTrick]);
  const isDeleted = folderId === DELETED_FOLDER_ID;
  const folder = data.folders.find((f) => f.id === folderId);
  const title = isDeleted ? 'Recently Deleted' : folder?.name ?? 'Notes';

  const notes = useMemo(
    () =>
      data.notes.filter((n) => (isDeleted ? n.deletedAt !== null : n.deletedAt === null && n.folderId === folderId)),
    [data.notes, folderId, isDeleted],
  );

  const tsOf = (n: Note) => (settings.sortBy === 'created' ? n.createdAt : n.updatedAt);

  const sections = useMemo<Section[]>(() => {
    const visible = notes.filter((n) => matchesQuery(n, query));
    const sorted = [...visible].sort((a, b) =>
      settings.sortBy === 'title'
        ? noteTitle(a).localeCompare(noteTitle(b))
        : settings.sortBy === 'created'
          ? b.createdAt - a.createdAt
          : b.updatedAt - a.updatedAt,
    );
    const out: Section[] = [];
    const pinned = sorted.filter((n) => n.pinned);
    if (pinned.length) out.push({ label: 'Pinned', notes: pinned });
    const rest = sorted.filter((n) => !n.pinned);
    if (settings.groupByDate && settings.sortBy !== 'title') {
      const now = Date.now();
      for (const n of rest) {
        const label = dateGroup(settings.sortBy === 'created' ? n.createdAt : n.updatedAt, now);
        const last = out[out.length - 1];
        if (last && last.label === label) last.notes.push(n);
        else out.push({ label, notes: [n] });
      }
    } else if (rest.length) {
      out.push({ label: pinned.length ? 'Notes' : '', notes: rest });
    }
    return out;
  }, [notes, query, settings.sortBy, settings.groupByDate]);

  const toggleSelect = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Set());
  };

  const moveNotes = async (ids: string[]) => {
    const targets = data.folders.filter((f) => f.id !== folderId);
    if (!targets.length) {
      overlay.toast('No other folders');
      return;
    }
    const i = await overlay.sheet({
      title: `Move ${ids.length === 1 ? 'Note' : `${ids.length} Notes`} to`,
      actions: targets.map((f) => ({ label: f.name })),
    });
    if (i < 0) return;
    actions.move(ids, targets[i].id);
    exitSelect();
  };

  const deleteForever = async (ids: string[]) => {
    const r = await overlay.dialog({
      title: ids.length === 1 ? 'Delete Note?' : `Delete ${ids.length} Notes?`,
      message: 'This cannot be undone.',
      buttons: [{ label: 'Cancel', style: 'cancel' }, { label: 'Delete', style: 'destructive' }],
    });
    if (r.index === 1) {
      actions.purge(ids);
      exitSelect();
    }
  };

  const openNote = async (note: Note) => {
    if (selecting) {
      toggleSelect(note.id);
      return;
    }
    if (isDeleted) {
      const i = await overlay.sheet({
        title: 'Recently deleted notes can’t be edited. Recover this note to edit it.',
        actions: [{ label: 'Recover' }, { label: 'Delete', destructive: true }],
      });
      if (i === 0) actions.recover([note.id]);
      if (i === 1) void deleteForever([note.id]);
      return;
    }
    p11Stop.current?.(); // stop reading once a note is opened
    p11Stop.current = null;
    setP11Digits(null);
    nav.push({ kind: 'note', noteId: note.id });
  };

  const openMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const sortItems: MenuItem[][] = [
      (['edited', 'created', 'title'] as SortBy[]).map((s) => ({
        label: SORT_LABELS[s],
        checked: settings.sortBy === s,
        onSelect: () => actions.settings({ sortBy: s }),
      })),
    ];
    const groupItems: MenuItem[][] = [
      [
        { label: 'On', checked: settings.groupByDate, onSelect: () => actions.settings({ groupByDate: true }) },
        { label: 'Off', checked: !settings.groupByDate, onSelect: () => actions.settings({ groupByDate: false }) },
      ],
    ];
    const sections: MenuItem[][] = [
      [
        settings.gallery
          ? { label: 'View as List', icon: <ListIcon size={20} />, onSelect: () => actions.settings({ gallery: false }) }
          : { label: 'View as Gallery', icon: <Gallery size={20} />, onSelect: () => actions.settings({ gallery: true }) },
        { label: 'Select Notes', icon: <SelectIcon size={20} />, disabled: !notes.length, onSelect: () => setSelecting(true) },
      ],
      [
        { label: 'Sort By', detail: SORT_LABELS[settings.sortBy], icon: <SortIcon size={20} />, submenu: sortItems },
        { label: 'Group By Date', detail: settings.groupByDate ? 'On' : 'Off', icon: <Calendar size={20} />, submenu: groupItems },
      ],
    ];
    if (isDeleted && notes.length) {
      sections.push([
        { label: 'Delete All', icon: <Trash size={20} />, destructive: true, onSelect: () => void deleteForever(notes.map((n) => n.id)) },
      ]);
    }
    overlay.menu(e.currentTarget, sections);
  };

  const compose = () => {
    const id = actions.createNote(isDeleted ? DEFAULT_FOLDER_ID : folderId);
    nav.push({ kind: 'note', noteId: id, autoFocus: true });
  };

  const renderRow = (note: Note) => {
    const locked = note.locked;
    const thumb = locked ? null : noteThumbnail(note);
    const isSel = selected.has(note.id);
    const leading = isDeleted
      ? []
      : [
          {
            label: note.pinned ? 'Unpin' : 'Pin',
            icon: note.pinned ? <PinSlash size={22} style={{ ['--slash-bg' as string]: '#ff9f0a' }} /> : <Pin size={22} />,
            color: '#ff9f0a',
            onAction: () => actions.setPinned(note.id, !note.pinned),
          },
        ];
    const trailing = isDeleted
      ? [
          { label: 'Delete', icon: <Trash size={22} />, color: '#ff3b30', onAction: () => void deleteForever([note.id]) },
          { label: 'Recover', icon: <Recover size={22} />, color: '#007aff', onAction: () => actions.recover([note.id]) },
        ]
      : [
          { label: 'Delete', icon: <Trash size={22} />, color: '#ff3b30', onAction: () => actions.trash([note.id]) },
          { label: 'Move', icon: <Folder size={22} />, color: '#5e5ce6', onAction: () => void moveNotes([note.id]) },
        ];

    if (settings.gallery) {
      return (
        <button key={note.id} className={`gallery-item ${isSel ? 'selected' : ''}`} onClick={() => void openNote(note)}>
          <div className="gallery-preview">
            {locked ? (
              <div className="gallery-locked"><Lock size={28} /></div>
            ) : thumb ? (
              <img src={thumb.src} alt="" className={thumb.drawing ? 'ink' : ''} />
            ) : (
              <div className="gallery-text">
                <b>{noteTitle(note)}</b>
                <span>{notePreview(note)}</span>
              </div>
            )}
            {selecting && <span className={`select-circle ${isSel ? 'on' : ''}`}>{isSel && <Check size={14} />}</span>}
          </div>
          <div className="gallery-title">{noteTitle(note)}</div>
          <div className="gallery-date">{rowDate(tsOf(note))}</div>
        </button>
      );
    }

    return (
      <SwipeRow
        key={note.id}
        id={note.id}
        openId={openId}
        setOpenId={setOpenId}
        leading={leading}
        trailing={trailing}
        disabled={selecting}
        onTap={() => void openNote(note)}
      >
        <div className={`note-row ${selecting ? 'selecting' : ''}`}>
          {selecting && <span className={`select-circle ${isSel ? 'on' : ''}`}>{isSel && <Check size={14} />}</span>}
          <div className="row-indicator">
            {locked && (nav.unlocked ? <LockOpen size={17} /> : <Lock size={17} />)}
          </div>
          <div className="row-main">
            <div className="row-title">{noteTitle(note)}</div>
            <div className="row-sub">
              <span
                key={note.id === p11Id ? `p11-${p11Pulse}` : undefined}
                className={`row-date ${note.id === p11Id && p11Pulse ? 'p11-pulse' : ''}`}
              >
                {note.id === p11Id && p11Digits && /^\d\d:\d\d$/.test(rowDate(tsOf(note)))
                  ? p11Time(rowDate(tsOf(note)), p11Digits)
                  : rowDate(tsOf(note))}
              </span>
              <span className="row-preview">{locked ? 'Locked' : notePreview(note)}</span>
            </div>
          </div>
          {thumb && (
            <div className="row-thumb">
              <img src={thumb.src} alt="" className={thumb.drawing ? 'ink' : ''} />
            </div>
          )}
        </div>
      </SwipeRow>
    );
  };

  const selIds = [...selected];

  return (
    <div className="page list-page" ref={pageRef}>
      <TopBar
        left={<BackButton onClick={nav.pop} />}
        center={title}
        showCenter={scrolled}
        right={
          selecting ? (
            <button className="glass glass-pill text-button accent" onClick={exitSelect}>Done</button>
          ) : (
            <GlassButton label="More" onClick={openMenu}>
              <Ellipsis size={24} />
            </GlassButton>
          )
        }
      />
      <div
        className="scroll"
        onScroll={(e) => {
          const s = e.currentTarget.scrollTop > 48;
          if (s !== scrolled) setScrolled(s);
          if (openId) setOpenId(null);
        }}
      >
        <header className="large-header">
          <h1 onClick={p11Start}>{title}</h1>
          <div className="count">{notes.length} {notes.length === 1 ? 'Note' : 'Notes'}</div>
        </header>
        {isDeleted && notes.length > 0 && !query && (
          <p className="list-footnote">Notes are available here for 30 days. After that time, notes will be permanently deleted.</p>
        )}
        {sections.map((s) => (
          <section key={s.label || 'all'} className="list-section">
            {s.label && <h2>{s.label}</h2>}
            <div className={settings.gallery ? 'gallery' : 'card'}>{s.notes.map(renderRow)}</div>
          </section>
        ))}
        {!sections.length && <div className="empty">{query ? 'No Results' : 'No Notes'}</div>}
        <div className="scroll-spacer" />
      </div>
      {
        (selecting ? (
          <div className="bottom-bar">
            <div className="glass select-bar">
              {isDeleted ? (
                <button disabled={!selIds.length} onClick={() => { actions.recover(selIds); exitSelect(); }}>Recover</button>
              ) : (
                <button disabled={!selIds.length} onClick={() => void moveNotes(selIds)}>Move</button>
              )}
              <span className="select-count">{selIds.length ? `${selIds.length} Selected` : 'Select Notes'}</span>
              <button
                className="destructive"
                disabled={!selIds.length}
                onClick={() => {
                  if (isDeleted) void deleteForever(selIds);
                  else {
                    actions.trash(selIds);
                    exitSelect();
                  }
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <SearchBar
            query={query}
            setQuery={setQuery}
            trailing={
              <GlassButton label="New Note" className="bar-circle" onClick={compose}>
                <Compose size={26} />
              </GlassButton>
            }
          />
        ))}
    </div>
  );
}
