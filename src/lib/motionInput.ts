import {
  DEFAULT_CALIBRATIONS,
  MoveDetector,
  facingFromGravityZ,
  gestureCell,
  type Calibration,
  type Facing,
} from '../motion/detector';

// Shared with the /motion.html test page (same origin), so its calibration and
// sensitivity carry over; the built-in values are used when nothing is saved.
const CAL_KEY = 'motion-test:calibration:v2';
const THRESHOLD_KEY = 'motion-test:threshold';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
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

/** Stillness needed before a gesture counts: after starting, and after an ignored (tilted) motion. */
const STILL_FOR = 0.5;
const STILL_LIMIT = 0.35;

/**
 * Reads `count` gestures (push toward 1–4/6–9, lift and set down = 5) and calls `onDone`
 * with the digits. The phone doesn't need to lie flat to start; each gesture uses the
 * calibration for the way the phone faces at that moment, and tilted motions (flipping
 * the phone over, picking it up) are ignored. Returns a function that stops listening.
 */
/** Progress reports while listening, for the optional debug indicator. */
export type MotionStatus =
  | { kind: 'waiting'; digits: number[] } // waiting for the phone to be still
  | { kind: 'ready'; digits: number[] } // ready for the next gesture
  | { kind: 'ignored'; digits: number[] }; // a tilted motion (flip / pick-up) was ignored

export function listenForDigits(
  count: number,
  onDone: (digits: number[]) => void,
  onStatus?: (status: MotionStatus) => void,
): () => void {
  const cals: Record<Facing, Calibration> = { ...DEFAULT_CALIBRATIONS, ...load(CAL_KEY, {}) };
  const detector = new MoveDetector({ threshold: load(THRESHOLD_KEY, 0.8) });
  const gravity = { x: 0, y: 0, z: 0 };
  const digits: number[] = [];
  let ready = false;
  let stillSince: number | null = null;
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

    if (!ready) {
      if (Math.hypot(ax, ay, az) < STILL_LIMIT) {
        stillSince ??= t;
        if (t - stillSince >= STILL_FOR) {
          ready = true;
          detector.reset();
          onStatus?.({ kind: 'ready', digits: [...digits] });
        }
      } else stillSince = null;
      return;
    }

    const ev = detector.push({ t, ax, ay, az, gz });
    if (!ev) return;
    const facing = facingFromGravityZ(ev.trace[0]?.gz ?? gz);
    const cell = facing ? gestureCell(ev, cals[facing]) : null;
    if (cell === null) {
      // Flipped or picked up: not a digit. Wait until the phone is still again.
      ready = false;
      stillSince = null;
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
