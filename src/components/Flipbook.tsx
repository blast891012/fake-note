import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { FLIP_COLS, FLIP_FRAMES, FLIP_ROWS, flipFrames, getFlipResult } from '../lib/flipbook';

/** Scroll distance per page: a slow scroll flips page by page, a flick riffles through. */
const STEP = 26;
/** Where the page holds still while flipping (from the top of the scroll area). */
const STICKY_TOP = 110;

/**
 * A flipbook inside the note: while it passes, the page stays put and turns with the
 * scroll (backwards when scrolling back), ending on the last secret input.
 */
export default function Flipbook({ scrollRef }: { scrollRef: RefObject<HTMLDivElement> }) {
  const frames = useMemo(() => flipFrames(getFlipResult() ?? '？'), []);
  const [page, setPage] = useState(0);
  const outer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      if (!outer.current) return;
      const top = outer.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      const p = Math.floor((STICKY_TOP - top) / STEP);
      setPage(Math.max(0, Math.min(FLIP_FRAMES - 1, p)));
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
  }, [scrollRef]);

  return (
    <div
      ref={outer}
      className="flipbook"
      style={{ height: `calc(${FLIP_FRAMES * STEP}px + (100vw - 40px) * ${FLIP_ROWS / FLIP_COLS})` }}
    >
      <pre className="flipbook-page" style={{ top: STICKY_TOP, fontSize: `calc((100vw - 40px) / ${FLIP_COLS})` }}>
        {frames[page]}
      </pre>
    </div>
  );
}
