import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface SwipeAction {
  label: string;
  icon: ReactNode;
  color: string;
  onAction: () => void;
}

interface Props {
  id: string;
  openId: string | null;
  setOpenId: (id: string | null) => void;
  leading?: SwipeAction[];
  trailing?: SwipeAction[];
  disabled?: boolean;
  onTap: () => void;
  className?: string;
  children: ReactNode;
}

const ACTION_W = 74;

export default function SwipeRow({ id, openId, setOpenId, leading = [], trailing = [], disabled, onTap, className, children }: Props) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const g = useRef<{ x: number; y: number; base: number; lock: 'h' | 'v' | null; pointerId: number } | null>(null);
  const moved = useRef(false);
  const leadW = leading.length * ACTION_W;
  const trailW = trailing.length * ACTION_W;

  useEffect(() => {
    if (openId !== id) setDx(0);
  }, [openId, id]);

  const width = () => ref.current?.offsetWidth ?? 360;

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    g.current = { x: e.clientX, y: e.clientY, base: dx, lock: null, pointerId: e.pointerId };
    moved.current = false;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!s.lock) {
      if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) {
        s.lock = 'h';
        moved.current = true;
        setDragging(true);
        if (openId !== id) setOpenId(id);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } else if (Math.abs(my) > 8) {
        g.current = null;
        return;
      } else return;
    }
    let v = s.base + mx;
    if (v < 0 && !trailW) v = 0;
    if (v > 0 && !leadW) v = 0;
    setDx(v);
  };

  const onPointerUp = () => {
    const s = g.current;
    g.current = null;
    if (!s || s.lock !== 'h') return;
    setDragging(false);
    const w = width();
    if (dx < 0) {
      if (dx < -w * 0.6) {
        setDx(-w);
        window.setTimeout(() => {
          trailing[0].onAction();
          setOpenId(null);
        }, 200);
      } else if (dx < -trailW / 2) setDx(-trailW);
      else setDx(0);
    } else if (dx > 0) {
      if (dx > w * 0.45) {
        setDx(0);
        setOpenId(null);
        leading[0].onAction();
      } else if (dx > leadW / 2) setDx(leadW);
      else setDx(0);
    }
  };

  const onClick = () => {
    if (moved.current) return;
    if (openId) {
      setOpenId(null);
      return;
    }
    onTap();
  };

  const w = typeof window === 'undefined' ? 360 : width();
  const trailProgress = Math.min(1, -dx / Math.max(trailW, 1));

  return (
    <div className={`swipe-row ${className ?? ''}`} ref={ref}>
      {dx > 0 && (
        <div className="swipe-actions leading" style={{ width: Math.max(dx, 0) }}>
          {leading.map((a, i) => (
            <button key={i} className="swipe-action" style={{ background: a.color }} aria-label={a.label}
              onClick={() => { setOpenId(null); a.onAction(); }}>
              {a.icon}
            </button>
          ))}
        </div>
      )}
      {dx < 0 && (
        <div className="swipe-actions trailing" style={{ width: Math.max(-dx, 0) }}>
          {trailing.map((a, i) => (
            <button key={i} className="swipe-action" aria-label={a.label}
              style={{
                background: a.color,
                flexGrow: i === 0 && -dx > w * 0.6 ? 10 : 1,
                opacity: Math.max(0.4, trailProgress),
              }}
              onClick={() => { setOpenId(null); a.onAction(); }}>
              {a.icon}
            </button>
          ))}
        </div>
      )}
      <div
        className="swipe-content"
        style={{ transform: `translateX(${dx}px)`, transition: dragging ? 'none' : 'transform .3s cubic-bezier(.2,.8,.2,1)' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
      >
        {children}
      </div>
    </div>
  );
}
