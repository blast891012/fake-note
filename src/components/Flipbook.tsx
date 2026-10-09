import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { FLIP_FONT, FLIP_FRAMES, FLIP_LINE, FLIP_ROWS, flipFrames, getFlipResult } from '../lib/flipbook';

/** Scroll distance per page: a slow scroll flips page by page, a flick riffles through. */
const STEP = 26;
/**
 * Where the page holds still while flipping. Sticky offsets count from the scroll area's
 * padding edge, which is already just under the top bar where the note's text starts.
 */
const STICKY_TOP = 0;

/**
 * A flipbook inside the note: while it passes, the page stays put and turns with the
 * scroll (backwards when scrolling back), ending on the last secret input.
 */
export default function Flipbook({ scrollRef }: { scrollRef: RefObject<HTMLDivElement> }) {
  // As many lines as fit between the top bar and the bottom toolbar on this screen.
  const [rows, setRows] = useState(FLIP_ROWS);
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const measure = () => {
      const cs = getComputedStyle(scroller);
      const padTop = parseFloat(cs.paddingTop) || 0;
      const toolbar = 90 + (parseFloat(cs.paddingBottom) || 0);
      setRows(Math.max(16, Math.min(40, Math.floor((scroller.clientHeight - padTop - toolbar) / FLIP_LINE))));
    };
    measure();
    // Safari's address bar shrinks once you scroll, making the screen taller: follow it.
    const ro = new ResizeObserver(measure);
    ro.observe(scroller);
    return () => ro.disconnect();
  }, [scrollRef]);
  const frames = useMemo(() => flipFrames(getFlipResult() ?? '？', rows), [rows]);
  const [page, setPage] = useState(0);
  const outer = useRef<HTMLDivElement>(null);
  const pageEl = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      if (!outer.current || !pageEl.current) return;
      // How far the page has been held back from its track = how far it has been flipped.
      const held = pageEl.current.getBoundingClientRect().top - outer.current.getBoundingClientRect().top;
      const p = Math.floor(held / STEP);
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
      style={{ height: FLIP_FRAMES * STEP + rows * FLIP_LINE }}
    >
      <pre ref={pageEl} className="flipbook-page" style={{ top: STICKY_TOP, fontSize: FLIP_FONT, lineHeight: `${FLIP_LINE}px` }}>
        {frames[page]}
      </pre>
    </div>
  );
}
