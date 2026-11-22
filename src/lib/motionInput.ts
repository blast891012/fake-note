import {
  DEFAULT_CALIBRATIONS,
  DEFAULT_VERTICAL_GAIN,
  MoveDetector,
  facingFromGravity,
  gestureCell,
  straightCell,
  uprightCalibration,
  type Calibration,
  type Facing,
  type MoveEvent,
} from '../motion/detector';

// Shared with the /motion.html test page (same origin), so its calibration and
// sensitivity carry over; the built-in values are used when nothing is saved.
const CAL_KEY = 'motion-test:calibration:v2';
const THRESHOLD_KEY = 'motion-test:threshold';
const VERTICAL_GAIN_KEY = 'motion-test:vertical-gain';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Gesture trigger level (m/s²): lower is more sensitive. Shared with /motion.html. */
export const DEFAULT_MOTION_THRESHOLD = 0.8;

/** Choices offered for the trigger level (m/s²), shared by every settings UI. */
export const THRESHOLD_LEVELS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.2, 1.5, 2.0, 2.5, 3.0, 4.0];
/** Choices offered for the lift (5) boost. */
export const GAIN_LEVELS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

export function getMotionThreshold(): number {
  return load(THRESHOLD_KEY, DEFAULT_MOTION_THRESHOLD);
}

export function setMotionThreshold(value: number) {
  try {
    localStorage.setItem(THRESHOLD_KEY, JSON.stringify(value));
  } catch {
    /* private mode: not saved */
  }
}

/**
 * What two motion gestures mean: "number" = two digits (11–99, the secret number trick);
 * "card" = a suit (straight push: 2 ♠, 4 ♥, 6 ♣, 8 ♦) then a rank 1–9 (1 = A).
 */
/**
 * number: two digits · impossible / grid: same, but 「不可能」 or a 1–9 keypad is written
 * first and turns into the number · card: suit + rank · country: region + country, written
 * as the country's name (the 1–9 keypad also uses this mode) · custom: one move, which writes
 * the drawing made for that direction (Motion Drawings) · custom2: two moves, then the drawing
 * made for that pair · flip: a flip (left, right, or none) and a slide, in the order Flip Order
 * says, then the drawing made for them (Flip Drawings) · fliponly: just a flip, left or right,
 * then the drawing made for it (Flip Only Drawings).
 */
export type MotionMode = 'number' | 'impossible' | 'grid' | 'card' | 'country' | 'custom' | 'custom2' | 'flip' | 'fliponly';
const MODE_KEY = 'fake-note:motion-mode';

export function getMotionMode(): MotionMode {
  const mode = load<MotionMode>(MODE_KEY, 'number');
  return mode === 'card' || mode === 'impossible' || mode === 'grid' || mode === 'country' || mode === 'custom' || mode === 'custom2' || mode === 'flip' || mode === 'fliponly' ? mode : 'number';
}

export function setMotionMode(mode: MotionMode) {
  try {
    localStorage.setItem(MODE_KEY, JSON.stringify(mode));
  } catch {
    /* private mode: not saved */
  }
}

export const SUITS: Record<number, string> = { 2: '♠', 4: '♥', 6: '♣', 8: '♦' };
export const rankLabel = (n: number) => (n === 1 ? 'A' : String(n));

/** Reads a gesture as a cell (1–9), or null to ignore it and wait for a redo. */
export type GestureClassifier = (ev: MoveEvent, cal: Calibration, index: number) => number | null;

/** Card mode: the first gesture must be a straight push (a suit), the second any cell. */
export const cardClassifier: GestureClassifier = (ev, cal, index) =>
  index === 0 ? straightCell(ev, cal) : gestureCell(ev, cal);

/** Boost for vertical motion (lift = 5): higher makes 5 easier to trigger. */
export { DEFAULT_VERTICAL_GAIN };

const UPRIGHT_KEY = 'fake-note:upright-screen';
/** Held upright against the chest: screen toward you ('in') or facing out ('out'). */
export function getUprightScreen(): 'in' | 'out' {
  return load<'in' | 'out'>(UPRIGHT_KEY, 'in') === 'out' ? 'out' : 'in';
}
export function setUprightScreen(v: 'in' | 'out') {
  try {
    localStorage.setItem(UPRIGHT_KEY, JSON.stringify(v));
  } catch {
    /* private mode: not saved */
  }
}

export function getVerticalGain(): number {
  return load(VERTICAL_GAIN_KEY, DEFAULT_VERTICAL_GAIN);
}

export function setVerticalGain(value: number) {
  try {
    localStorage.setItem(VERTICAL_GAIN_KEY, JSON.stringify(value));
  } catch {
    /* private mode: not saved */
  }
}

/**
 * Asks iOS for motion access. Must be called synchronously inside a tap handler;
 * resolves true where no permission is needed.
 */
export function requestMotionPermission(): Promise<boolean> {
  if (typeof DeviceMotionEvent === 'undefined') return Promise.resolve(false);
  const DME = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> };
  if (typeof DME.requestPermission !== 'function') return Promise.resolve(true);
  return DME.requestPermission().then(
    (r) => r === 'granted',
    () => false,
  );
}

/**
 * Before a gesture counts (after starting, and after an ignored tilted motion) the phone
 * should settle: smoothed motion under STILL_LIMIT for STILL_FOR seconds. A hand-held or
 * face-down phone may never be perfectly still, so after MAX_WAIT it is ready anyway as
 * long as it isn't in the middle of a bigger motion (smoothed level under BUSY_LIMIT).
 */
const STILL_FOR = 0.3;
const STILL_LIMIT = 0.5;
const MAX_WAIT = 1.0;
const BUSY_LIMIT = 1.0;

/**
 * Reads `count` gestures (push toward 1–4/6–9, lift and set down = 5) and calls `onDone`
 * with the digits. The phone doesn't need to lie flat to start; each gesture uses the
 * calibration for the way the phone faces at that moment, and tilted motions (flipping
 * the phone over, picking it up) are ignored. Returns a function that stops listening.
 */
/** Progress reports while listening, for the optional debug indicator. */
export type MotionStatus =
  | { kind: 'waiting'; digits: number[]; level?: number } // settling; level = smoothed motion (m/s²)
  | { kind: 'ready'; digits: number[]; level?: number; trigger?: number } // ready; level vs the trigger level
  | { kind: 'ignored'; digits: number[] }; // a tilted motion (flip / pick-up) was ignored

export function listenForDigits(
  count: number,
  onDone: (digits: number[]) => void,
  onStatus?: (status: MotionStatus) => void,
  classify: GestureClassifier = (ev, cal) => gestureCell(ev, cal),
): () => void {
  const cals: Record<Facing, Calibration> = { ...DEFAULT_CALIBRATIONS, ...load(CAL_KEY, {}), upright: uprightCalibration(getUprightScreen()) };
  const detector = new MoveDetector({ threshold: getMotionThreshold(), verticalGain: getVerticalGain() });
  let noiseSum = 0; // background shake while settling: running sum / count of the level
  let noiseCount = 0;
  const gravity = { x: 0, y: 0, z: 0 };
  const digits: number[] = [];
  let ready = false;
  let stillSince: number | null = null;
  let waitingSince: number | null = null;
  let level = 0; // smoothed motion magnitude (m/s²)
  let lastReport = 0;
  let stopped = false;

  const onMotion = (e: DeviceMotionEvent) => {
    if (stopped) return;
    const t = e.timeStamp / 1000;
    const g = e.accelerationIncludingGravity;
    const lin = e.acceleration;
    if (g?.x != null && g.y != null && g.z != null) {
      gravity.x = 0.9 * gravity.x + 0.1 * g.x;
      gravity.y = 0.9 * gravity.y + 0.1 * g.y;
      gravity.z = 0.9 * gravity.z + 0.1 * g.z;
    }
    const ax = lin?.x ?? (g?.x ?? 0) - gravity.x;
    const ay = lin?.y ?? (g?.y ?? 0) - gravity.y;
    const az = lin?.z ?? (g?.z ?? 0) - gravity.z;
    const gz = g?.z ?? gravity.z;
    // Upright, an up/down push runs along gravity and swings the raw reading, so the tilt check
    // uses the smoothed gravity there.
    const gy = gravity.y;

    level = 0.8 * level + 0.2 * Math.hypot(ax, ay, az);
    if (!ready) {
      if (waitingSince === null) {
        noiseSum = 0;
        noiseCount = 0;
      }
      waitingSince ??= t;
      noiseSum += Math.hypot(ax, ay, az);
      noiseCount++;
      if (level < STILL_LIMIT) stillSince ??= t;
      else stillSince = null;
      const settled = stillSince !== null && t - stillSince >= STILL_FOR;
      const waitedEnough = t - waitingSince >= MAX_WAIT && level < BUSY_LIMIT;
      if (settled || waitedEnough) {
        ready = true;
        waitingSince = null;
        detector.reset();
        // Gestures must stand out from however much the phone shakes right now.
        const noise = Math.max(noiseSum / Math.max(1, noiseCount), level);
        detector.options.noiseFloor = Math.min(noise, BUSY_LIMIT);
        onStatus?.({ kind: 'ready', digits: [...digits] });
      } else if (t - lastReport > 0.2) {
        lastReport = t;
        onStatus?.({ kind: 'waiting', digits: [...digits], level });
      }
      return;
    }

    const ev = detector.push({ t, ax, ay, az, gz, gy });
    if (!ev) {
      // Live level for the debug indicator, so a too-gentle gesture is visible.
      if (!detector.capturing && t - lastReport > 0.2) {
        lastReport = t;
        const { value, trigger } = detector.level;
        onStatus?.({ kind: 'ready', digits: [...digits], level: value, trigger });
      }
      return;
    }
    // Each gesture uses the way the phone is held as it starts: flat (either face) or upright.
    const facing = facingFromGravity(ev.trace[0]?.gy ?? gy, ev.trace[0]?.gz ?? gz);
    const cell = facing ? classify(ev, cals[facing], digits.length) : null;
    if (cell === null) {
      // Flipped, picked up, or not an accepted direction: not a digit. Wait until the
      // phone is still again, then the gesture can be redone.
      ready = false;
      stillSince = null;
      waitingSince = null;
      onStatus?.({ kind: 'ignored', digits: [...digits] });
      return;
    }
    digits.push(cell);
    if (digits.length >= count) {
      stop();
      onDone(digits);
    } else onStatus?.({ kind: 'ready', digits: [...digits] });
  };

  const stop = () => {
    stopped = true;
    window.removeEventListener('devicemotion', onMotion);
  };
  window.addEventListener('devicemotion', onMotion);
  onStatus?.({ kind: 'waiting', digits: [] });
  return stop;
}

/** Flip + Slide mode: which comes first, the flip or the slide. */
export type FlipOrder = 'flip' | 'slide';
const FLIP_ORDER_KEY = 'fake-note:flip-order';
export function getFlipOrder(): FlipOrder {
  return load<FlipOrder>(FLIP_ORDER_KEY, 'flip') === 'slide' ? 'slide' : 'flip';
}
export function setFlipOrder(v: FlipOrder) {
  try {
    localStorage.setItem(FLIP_ORDER_KEY, JSON.stringify(v));
  } catch {
    /* private mode: not saved */
  }
}
const FLIP_SWAP_ENDS_KEY = 'fake-note:flip-swap-ends';
/** Flip Only: read forward and back flips the other way round. */
export function getFlipSwapEnds(): boolean {
  return load<boolean>(FLIP_SWAP_ENDS_KEY, false) === true;
}
export function setFlipSwapEnds(v: boolean) {
  try {
    localStorage.setItem(FLIP_SWAP_ENDS_KEY, JSON.stringify(v));
  } catch {
    /* private mode: not saved */
  }
}
const FLIP_SWAP_KEY = 'fake-note:flip-swap';
/** Flip + Slide mode: read left and right flips the other way round. */
export function getFlipSwap(): boolean {
  return load<boolean>(FLIP_SWAP_KEY, false) === true;
}
export function setFlipSwap(v: boolean) {
  try {
    localStorage.setItem(FLIP_SWAP_KEY, JSON.stringify(v));
  } catch {
    /* private mode: not saved */
  }
}

/** Which way a flip went: over the left or right edge, or (Flip Only) forward or back. */
export type FlipSide = 'left' | 'right' | 'forward' | 'back';

/** Gravity (m/s²) along an axis that counts as lying on it, or standing on an edge. */
const FLIP_FLAT = 7;
/** A flip that takes longer than this (s) from leaving face-down is not one. */
const FLIP_MAX = 3;

/**
 * When a flip counts: 0 = a whole flip to face up; otherwise as soon as the phone, still more or
 * less face down, is lifted over its left or right edge past this many degrees (90 = on its side).
 */
export const FLIP_TRIGGERS = [0, 90, 60, 45, 30] as const;
const FLIP_TRIGGER_KEY = 'fake-note:flip-trigger';
export function getFlipTrigger(): number {
  const v = load<number>(FLIP_TRIGGER_KEY, 0);
  return (FLIP_TRIGGERS as readonly number[]).includes(v) ? v : 0;
}
export function setFlipTrigger(v: number) {
  try {
    localStorage.setItem(FLIP_TRIGGER_KEY, JSON.stringify(v));
  } catch {
    /* private mode: not saved */
  }
}

/**
 * Watches for the phone being turned from face down to face up over its left or right long
 * edge (Flip + Slide mode). Only a whole flip counts: face down (|gravity z| over 7 m/s², iOS
 * +9.8) for a moment, then on its side (gravity along x over 7 m/s²), then face up, within 3 s.
 * Lifting a corner and putting it back, flipping over the top or bottom edge, or turning it face
 * down are not flips. The side is the edge that leaves the table first: the left edge rising
 * swings gravity toward device −x (the phone lying face down with its top away, device x points
 * to your left); Swap Flip Sides reads it the other way round. Returns a function that stops it.
 *
 * With Flip Trigger set to an angle, it counts sooner: once the phone has been lifted over its
 * left or right edge past that angle (still from face down, and leaning over a side rather than
 * the top or bottom), whether or not it goes on to face up. It must lie face down again before
 * the next one counts.
 *
 * With `fourWay` (Flip Only), flips over the top or bottom edge count too: forward when the
 * bottom (near) edge leaves the table first and the phone tips away from you (gravity toward
 * device +y), back when the top edge does and it tips toward you.
 */
export function watchFlip(onFlip: (side: FlipSide) => void, fourWay = false): () => void {
  const trigger = getFlipTrigger();
  let state: 'idle' | 'down' | 'turning' | 'fired' = 'idle';
  let downSince: number | null = null;
  let turnStart = 0;
  let peakX = 0;
  let peakY = 0;
  const g = { x: 0, y: 0, z: 0 };
  let primed = false;
  const onMotion = (e: DeviceMotionEvent) => {
    const r = e.accelerationIncludingGravity;
    if (r?.x == null || r.y == null || r.z == null) return;
    // light smoothing: a flip is quick, but a hand's jolt shouldn't count as gravity
    if (!primed) {
      g.x = r.x;
      g.y = r.y;
      g.z = r.z;
      primed = true;
    }
    g.x = 0.5 * g.x + 0.5 * r.x;
    g.y = 0.5 * g.y + 0.5 * r.y;
    g.z = 0.5 * g.z + 0.5 * r.z;
    const t = e.timeStamp / 1000;
    const side = (gx: number): 'left' | 'right' => ((gx < 0) !== getFlipSwap() ? 'left' : 'right');
    // How far it is lifted from face down (0 = face down, 90 = on its side, 180 = face up), and
    // whether that still counts as lying face down: within about 44° (gravity z over 7 m/s²), or
    // with Flip Trigger within half its angle, so a lift just past it never counts twice.
    const mag = Math.hypot(g.x, g.y, g.z) || 9.8;
    const angle = (Math.acos(Math.max(-1, Math.min(1, g.z / mag))) * 180) / Math.PI;
    const isDown = trigger ? angle < Math.min(44, trigger / 2) : g.z > FLIP_FLAT;
    // Which edge it leans over: a side (x), or with fourWay also the top or bottom (y).
    const overSide = Math.abs(g.x) > Math.abs(g.y);
    const lifted = trigger > 0 && angle >= trigger && (overSide || fourWay);
    const ends = (gy: number): FlipSide => ((gy > 0) !== getFlipSwapEnds() ? 'forward' : 'back');
    if (state === 'fired') {
      // counted already: wait until it lies face down again
      if (isDown) {
        state = 'idle';
        downSince = null;
      } else return;
    }
    if (state !== 'turning') {
      if (isDown) {
        downSince ??= t;
        if (t - downSince >= 0.2) state = 'down';
      } else {
        downSince = null;
        if (state === 'down') {
          state = 'turning';
          turnStart = t;
          peakX = 0;
          peakY = 0;
        }
      }
      if (state !== 'turning') return;
    }
    if (Math.abs(g.x) > Math.abs(peakX)) peakX = g.x;
    if (Math.abs(g.y) > Math.abs(peakY)) peakY = g.y;
    if (lifted) {
      // lifted past the angle over a side (x), or with fourWay over the top or bottom (y)
      state = 'fired';
      onFlip(overSide ? side(g.x) : ends(g.y));
      return;
    }
    if (isDown) {
      // put back face down: not a flip
      state = 'down';
      return;
    }
    if (t - turnStart > FLIP_MAX) {
      state = 'idle';
      downSince = null;
      return;
    }
    if (g.z < -FLIP_FLAT) {
      state = 'idle';
      downSince = null;
      if (Math.abs(peakX) > FLIP_FLAT && Math.abs(peakX) >= Math.abs(peakY)) onFlip(side(peakX));
      else if (fourWay && Math.abs(peakY) > FLIP_FLAT) onFlip(ends(peakY));
    }
  };
  window.addEventListener('devicemotion', onMotion);
  return () => window.removeEventListener('devicemotion', onMotion);
}
