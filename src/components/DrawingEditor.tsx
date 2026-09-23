import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DrawingBlock, Stroke, ToolId } from '../types';
import { PALETTE, TOOLS, drawAll, drawStroke, scaleStrokes } from '../lib/drawing';
import { useOverlay } from './Overlay';
import { BackButton, GlassButton } from './Chrome';
import { Check, Ellipsis, Plus, Redo, Trash, Undo } from './Icons';
import ToolGraphic from './ToolGraphic';

interface Props {
  initial?: DrawingBlock;
  /** Screen y of the drawing's canvas origin, so strokes open exactly where they appear in the note. */
  offsetY?: number;
  onDone: (strokes: Stroke[], canvasWidth: number) => void;
  onDelete?: () => void;
}

function shiftStrokes(strokes: Stroke[], dy: number): Stroke[] {
  if (!dy) return strokes;
  return strokes.map((s) => ({ ...s, points: s.points.map((v, i) => (i % 3 === 1 ? v + dy : v)) }));
}

type ToolState = Record<ToolId, { color: string; width: number }>;

export default function DrawingEditor({ initial, offsetY = 0, onDone, onDelete }: Props) {
  const overlay = useOverlay();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [tool, setTool] = useState<ToolId>('pen');
  const [tools, setTools] = useState<ToolState>(() =>
    Object.fromEntries(TOOLS.map((t) => [t.id, { color: t.color, width: t.widths[1] }])) as ToolState,
  );
  const [popover, setPopover] = useState<'color' | 'width' | null>(null);
  const [closing, setClosing] = useState(false);
  const current = useRef<Stroke | null>(null);
  const size = useRef({ w: 0, h: 0 });
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  const redraw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawAll(ctx, strokesRef.current);
    if (current.current) drawStroke(ctx, current.current);
  }, []);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      size.current = { w, h };
      const c = canvas.current!;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      redraw();
    };
    resize();
    if (initial) {
      const scaled = shiftStrokes(scaleStrokes(initial.strokes, el.clientWidth / (initial.canvasWidth || el.clientWidth)), offsetY);
      strokesRef.current = scaled;
      setStrokes(scaled);
      redraw();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(redraw, [strokes, redraw]);

  const frame = useRef(0);
  const scheduleRedraw = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      redraw();
    });
  };

  const point = (e: PointerEvent | React.PointerEvent): [number, number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    return [e.clientX - r.left, e.clientY - r.top, pressure];
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    setPopover(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    const t = tools[tool];
    current.current = { tool, color: t.color, width: t.width, points: point(e) };
    scheduleRedraw();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = current.current;
    if (!s) return;
    const events = (e.nativeEvent.getCoalescedEvents?.() ?? []) as PointerEvent[];
    for (const ev of events.length ? events : [e.nativeEvent]) s.points.push(...point(ev));
    scheduleRedraw();
  };
  const onPointerUp = () => {
    const s = current.current;
    if (!s) return;
    current.current = null;
    const next = [...strokesRef.current, s];
    strokesRef.current = next;
    setStrokes(next);
    setRedo([]);
  };

  const undo = () => {
    if (!strokes.length) return;
    setRedo([...redo, strokes[strokes.length - 1]]);
    setStrokes(strokes.slice(0, -1));
  };
  const redoLast = () => {
    if (!redo.length) return;
    setStrokes([...strokes, redo[redo.length - 1]]);
    setRedo(redo.slice(0, -1));
  };

  const finish = () => {
    setClosing(true);
    window.setTimeout(() => onDone(shiftStrokes(strokesRef.current, -offsetY), size.current.w), 220);
  };

  const openMore = (e: React.MouseEvent<HTMLButtonElement>) => {
    overlay.menu(e.currentTarget, [
      [
        { label: 'Undo', icon: <Undo size={20} />, disabled: !strokes.length, onSelect: undo },
        { label: 'Redo', icon: <Redo size={20} />, disabled: !redo.length, onSelect: redoLast },
      ],
      [
        {
          label: 'Clear All',
          icon: <Trash size={20} />,
          destructive: true,
          disabled: !strokes.length,
          onSelect: () => {
            setRedo([]);
            setStrokes([]);
          },
        },
        ...(onDelete
          ? [{ label: 'Delete Drawing', icon: <Trash size={20} />, destructive: true, onSelect: () => { setClosing(true); window.setTimeout(onDelete, 220); } }]
          : []),
      ],
    ]);
  };

  const selectTool = (id: ToolId) => {
    if (id === tool) setPopover(popover === 'width' ? null : 'width');
    else {
      setTool(id);
      setPopover(null);
    }
  };

  const spec = TOOLS.find((t) => t.id === tool)!;
  const active = tools[tool];
  const setActive = (patch: Partial<{ color: string; width: number }>) =>
    setTools({ ...tools, [tool]: { ...active, ...patch } });

  return (
    <div className={`drawing-editor ${closing ? 'closing' : ''}`}>
      <div className="drawing-canvas-wrap" ref={wrap}>
        <canvas
          ref={canvas}
          className="ink"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
      <div className="topbar">
        <div className="topbar-side">
          <BackButton onClick={finish} />
          {(strokes.length > 0 || redo.length > 0) && (
            <div className="glass glass-pill icon-pill">
              <button aria-label="Undo" disabled={!strokes.length} onClick={undo}><Undo size={21} /></button>
              <button aria-label="Redo" disabled={!redo.length} onClick={redoLast}><Redo size={21} /></button>
            </div>
          )}
        </div>
        <div className="topbar-title" />
        <div className="topbar-side right">
          <GlassButton label="More" onClick={openMore}>
            <Ellipsis size={24} />
          </GlassButton>
          <button className="done-button" aria-label="Done" onClick={finish}>
            <Check size={26} />
          </button>
        </div>
      </div>

      {popover === 'color' && (
        <div className="palette-popover glass">
          <div className="color-grid">
            {PALETTE.map((c) => (
              <button
                key={c}
                className={`color-swatch ${active.color.toLowerCase() === c ? 'on' : ''}`}
                style={{ background: c }}
                aria-label={c}
                onClick={() => {
                  setActive({ color: c });
                  setPopover(null);
                }}
              />
            ))}
          </div>
          <label className="custom-color">
            <span>Custom</span>
            <input type="color" value={active.color} onChange={(e) => setActive({ color: e.target.value })} />
          </label>
        </div>
      )}
      {popover === 'width' && (
        <div className="palette-popover glass">
          <div className="popover-title">{spec.label}</div>
          <div className="width-row">
            {spec.widths.map((w) => (
              <button
                key={w}
                className={`width-option ${active.width === w ? 'on' : ''}`}
                aria-label={`Width ${w}`}
                onClick={() => {
                  setActive({ width: w });
                  setPopover(null);
                }}
              >
                <span style={{ width: Math.min(28, w + 4), height: Math.min(28, w + 4), background: tool === 'eraser' ? '#8e8e93' : active.color }} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="tool-palette glass">
        <div className="tool-scroll">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={`tool ${tool === t.id ? 'selected' : ''}`}
              aria-label={t.label}
              onClick={() => selectTool(t.id)}
            >
              <ToolGraphic kind={t.id} color={tools[t.id].color} />
            </button>
          ))}
        </div>
        <button
          className="color-well"
          aria-label="Color"
          disabled={tool === 'eraser'}
          onClick={() => setPopover(popover === 'color' ? null : 'color')}
        >
          <span style={{ background: active.color }} />
        </button>
        <button className="palette-plus" aria-label="More tools" onClick={(e) => openMore(e)}>
          <Plus size={22} />
        </button>
      </div>
    </div>
  );
}
