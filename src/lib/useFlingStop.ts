import { useEffect, useRef, type RefObject } from 'react';

const KEY = 'fake-note:fling-stop';
export function getFlingStop(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}
export function setFlingStop(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: this session only */
  }
}

/** iOS momentum: velocity decays by 0.998 per ms, so it coasts about v × 500 ms. */
const TAU = 500;
/** Finger speed (px/ms) that counts as a fling by default. */
const MIN_FLING = 0.8;

/**
 * Fling stop: the first real fling in this note coasts like native momentum but comes to rest
 * with a chosen line in the middle of the screen. On release it estimates where the scroll
 * would naturally stop, asks `land` to put the answer on the line that ends up in the middle
 * (`land` returns false to let this fling go by), then replaces iOS's momentum with the same
 * decay curve, nudged by at most a fraction of a line so that line is centred exactly.
 */
export function useFlingStop(
  scrollRef: RefObject<HTMLDivElement>,
  enabled: boolean,
  land: (blockId: string, lineEl: HTMLElement) => boolean,
  /** Furthest the stop may be moved from where it would naturally end (px). */
  maxNudge = 40,
  /** Release speed (px/ms) that counts: lower lets a gentle swipe trigger it too. */
  minSpeed = MIN_FLING,
) {
  const landRef = useRef(land);
  landRef.current = land;

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!enabled || !scroller) return;
    let samples: { t: number; y: number }[] = [];
    let raf = 0;
    let done = false;

    const stopAnimation = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      scroller.style.overflowY = '';
    };

    const onStart = (e: TouchEvent) => {
      if (raf) stopAnimation(); // grabbed while coasting
      samples = [{ t: e.timeStamp, y: e.touches[0].clientY }];
    };
    const onMove = (e: TouchEvent) => {
      samples.push({ t: e.timeStamp, y: e.touches[0].clientY });
      if (samples.length > 20) samples.shift();
    };
    const onEnd = (e: TouchEvent) => {
      if (done || e.touches.length) return;
      const now = e.timeStamp;
      const recent = samples.filter((s) => now - s.t < 100);
      if (recent.length < 2) return;
      const first = recent[0];
      const last = recent[recent.length - 1];
      const dt = last.t - first.t;
      if (dt <= 0) return;
      const v = -(last.y - first.y) / dt; // scroll px per ms (finger up = scroll down)
      if (Math.abs(v) < minSpeed) return;

      const y0 = scroller.scrollTop;
      const max = scroller.scrollHeight - scroller.clientHeight;
      const natural = Math.max(0, Math.min(max, y0 + v * TAU));
      const box = scroller.getBoundingClientRect();
      const mid = scroller.clientHeight / 2;

      // The item line whose centre is nearest the middle of the screen at the natural stop.
      let best: { el: HTMLElement; target: number; d: number } | null = null;
      scroller.querySelectorAll<HTMLElement>('.block.line[data-id]').forEach((el) => {
        if (!el.querySelector('textarea')?.value.trim()) return; // never land on a blank line
        const r = el.getBoundingClientRect();
        const center = r.top - box.top + y0 + r.height / 2;
        const target = center - mid;
        if (target < 0 || target > max) return; // can't be centred
        if (Math.sign(target - y0) !== Math.sign(v)) return; // must keep going the same way
        const d = Math.abs(target - natural);
        if (!best || d < best.d) best = { el, target, d };
      });
      const pick = best as { el: HTMLElement; target: number; d: number } | null;
      if (!pick || pick.d > maxNudge) return; // nothing to land on near there: leave it native
      if (!landRef.current(pick.el.dataset.id!, pick.el)) return;

      done = true;
      // Take over the momentum: no native coasting, our own curve to the exact spot.
      scroller.style.overflowY = 'hidden';
      const dist = pick.target - y0;
      const t0 = performance.now();
      const step = () => {
        const t = performance.now() - t0;
        const k = 1 - Math.exp(-t / TAU);
        if (Math.abs(dist) * (1 - k) < 0.5) {
          scroller.scrollTop = pick.target;
          stopAnimation();
          return;
        }
        scroller.scrollTop = y0 + dist * k;
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    scroller.addEventListener('touchstart', onStart, { passive: true });
    scroller.addEventListener('touchmove', onMove, { passive: true });
    scroller.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      scroller.removeEventListener('touchstart', onStart);
      scroller.removeEventListener('touchmove', onMove);
      scroller.removeEventListener('touchend', onEnd);
      stopAnimation();
    };
  }, [scrollRef, enabled, maxNudge, minSpeed]);
}
