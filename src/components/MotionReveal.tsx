import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { getFlipResult } from '../lib/flipbook';
import { MR_COLS, MR_LINE, nameStream, revealMask } from '../lib/motionReveal';

/** Scroll distance between flicker changes. */
const FLICKER_STEP = 6;
/** Parallax: the text inside the shape moves at this fraction of the scroll speed (0 = stays put on screen). */
const PARALLAX_SPEED = 0;

/**
 * A long block of country names that scrolls with the note. While it moves, the cells inside
 * the answer flicker or drift at their own speed, so the answer shows; at rest it doesn't.
 */
export default function MotionReveal({
  scrollRef,
  style,
}: {
  scrollRef: RefObject<HTMLDivElement>;
  style: 'flicker' | 'parallax';
}) {
  const answer = useMemo(() => getFlipResult() ?? '？', []);
  const { mask, rows } = useMemo(() => revealMask(answer), [answer]);
  const outside = useMemo(() => nameStream(answer, rows * MR_COLS), [answer, rows]);
  // A second, longer stream for the inside so it can shift without running out.
  const inside = useMemo(() => nameStream(answer + '·', rows * MR_COLS * 3), [answer, rows]);
  const [tick, setTick] = useState(0);
  const pre = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const lineH = pre.current ? parseFloat(getComputedStyle(pre.current).lineHeight) || 20 : 20;
      const y = scroller.scrollTop;
      // flicker: a new set every FLICKER_STEP px; parallax: whole rows the inside lags behind.
      setTick(style === 'flicker' ? Math.floor(y / FLICKER_STEP) : Math.floor((y * (1 - PARALLAX_SPEED)) / lineH));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [scrollRef, style]);

  const text = useMemo(() => {
    let out = '';
    const len = inside.length;
    for (let r = 0; r < rows; r++) {
      if (r) out += '\n';
      for (let c = 0; c < MR_COLS; c++) {
        const i = r * MR_COLS + c;
        if (!mask[i]) out += outside[i];
        else if (style === 'flicker') out += inside[(i + tick * 997) % len];
        else out += inside[(((r - tick) % rows) + rows) % rows * MR_COLS + c + rows * MR_COLS];
      }
    }
    return out;
  }, [mask, rows, outside, inside, tick, style]);

  return (
    <pre
      ref={pre}
      className="motion-reveal"
      style={{ fontSize: `calc((100vw - 40px) / ${MR_COLS})`, lineHeight: MR_LINE }}
    >
      {text}
    </pre>
  );
}
