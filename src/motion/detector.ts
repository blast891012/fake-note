/**
 * Detects one short gesture of a phone lying flat on a table by integrating its
 * acceleration into a velocity vector. A sideways push maps (by direction only;
 * distance drifts) to one of the 8 neighbours of the centre of a 3×3 grid, and
 * lifting the phone and setting it back down (mostly vertical) maps to 5.
 *
 * Held upright against the chest it works the same on the same device axes: the grid
 * is drawn in the chest's plane (up = 2, right = 6) and pushing the phone out from
 * the chest and back (device z) is the 5.
 */

export interface Vec {
  x: number;
  y: number;
}

export interface Sample {
  /** Seconds. */
  t: number;
  /** Linear acceleration (gravity removed), m/s², device axes. */
  ax: number;
  ay: number;
  az: number;
  /** Gravity along the device z axis (m/s²); about ±9.8 while lying flat. */
  gz?: number;
  /** Gravity along the device y axis (m/s²); about −9.8 (iOS) while held upright. */
  gy?: number;
}

export interface MoveEvent {
  /** Velocity at its peak, device axes (m/s). */
  peakV: Vec;
  peakSpeed: number;
  /** Peak vertical (device z) speed, m/s: large when the phone is lifted and set down. */
  peakVerticalSpeed: number;
  peakAccel: number;
  /** Smallest |gravity z| during the gesture; well under 9.8 means the phone tilted. */
  minFlatness: number;
  /** Smallest |gravity y| during the gesture: the same for a phone held upright. */
  minUpright?: number;
  /** Vertical boost the detector used (see DetectorOptions.verticalGain). */
  verticalGain?: number;
  duration: number;
  /** Rough travelled distance from double integration (drifts; for debugging only). */
  distance: number;
  /** Horizontal acceleration samples of the push, for plotting. */
  trace: Sample[];
}

export interface Calibration {
  /** Device-axis direction that means "toward 2" (forward/away from you). */
  forward: Vec;
  /** Device-axis direction that means "toward 6" (right). */
  right: Vec;
  /** Held upright (against the chest) rather than lying flat: tilt is judged on gravity y. */
  upright?: boolean;
}

/**
 * Textbook axes for a phone lying face-down with the top edge pointing away from you:
 * the device y axis points forward and the device x axis points to your left.
 */
export const FACE_DOWN_TOP_AWAY: Calibration = { forward: { x: 0, y: 1 }, right: { x: -1, y: 0 } };

export type Facing = 'up' | 'down' | 'upright';

/**
 * The same table directions for a phone flipped over its long edge (top still pointing
 * away): forward/back stay on the device y axis, but the device x axis now points the
 * other way, so every x component changes sign.
 */
export function flipCalibration(cal: Calibration): Calibration {
  return {
    forward: { x: -cal.forward.x, y: cal.forward.y },
    right: { x: -cal.right.x, y: cal.right.y },
  };
}

/** Measured on the performer's iPhone lying screen-up with its top edge pointing away. */
const MEASURED_SCREEN_UP: Calibration = {
  forward: { x: 0.04, y: -1.0 },
  right: { x: -0.99, y: -0.11 },
};

/**
 * Upright against the chest, screen toward you: the device axes point the same ways as when
 * the phone lies screen-up with its top away (top = up = 2, your right = 6), so the same
 * numbers apply. With the screen facing out, left and right swap (see uprightCalibration).
 */
const UPRIGHT_SCREEN_IN: Calibration = { ...MEASURED_SCREEN_UP, upright: true };

/** Built-in calibration for each way the phone can lie; face-down is derived from face-up. */
export const DEFAULT_CALIBRATIONS: Record<Facing, Calibration> = {
  up: MEASURED_SCREEN_UP,
  down: flipCalibration(MEASURED_SCREEN_UP),
  upright: UPRIGHT_SCREEN_IN,
};

/** The upright calibration for the screen toward you ('in') or facing out ('out'). */
export function uprightCalibration(screen: 'in' | 'out'): Calibration {
  return screen === 'out' ? { ...flipCalibration(UPRIGHT_SCREEN_IN), upright: true } : UPRIGHT_SCREEN_IN;
}

/**
 * Which way a flat phone lies, from gravity along the device z axis. iOS reports about
 * −9.8 m/s² with the screen up and +9.8 with the screen down; null when not flat.
 */
export function facingFromGravityZ(z: number): Facing | null {
  if (z < -4) return 'up';
  if (z > 4) return 'down';
  return null;
}

/**
 * Which way the phone is held, from gravity along device y and z: flat as above, or upright
 * (portrait, top up: iOS reports about −9.8 along y). Null when neither, e.g. on its side.
 */
export function facingFromGravity(y: number, z: number): Facing | null {
  const flat = facingFromGravityZ(z);
  if (flat) return flat;
  return y < -6 ? 'upright' : null;
}

export interface DetectorOptions {
  /** Smoothed horizontal acceleration (m/s²) that starts a push. */
  threshold: number;
  /** Quiet time (s) below threshold that ends a push. */
  quiet: number;
  /** Pushes slower than this peak speed (m/s) are ignored as noise. */
  minSpeed: number;
  /** Longest push (s). */
  maxDuration: number;
  /** Samples kept from just before the threshold was crossed (s). */
  preRoll: number;
  /** Ignore input this long after a gesture ends (s), so its tail isn't a new gesture. */
  cooldown: number;
  /**
   * Background shake (smoothed m/s², e.g. a hand-held phone). Raises the trigger and
   * quiet levels so constant shake neither starts a gesture nor keeps one from ending.
   */
  noiseFloor: number;
  /**
   * Weight of vertical (device z) motion: lifting the phone produces less acceleration
   * than a push of the same effort, so it is boosted both for triggering and for
   * deciding that a gesture is a 5.
   */
  verticalGain: number;
}

export const DEFAULT_OPTIONS: DetectorOptions = {
  threshold: 0.8,
  quiet: 0.2,
  minSpeed: 0.04,
  maxDuration: 1.5,
  preRoll: 0.15,
  cooldown: 0.3,
  noiseFloor: 0,
  verticalGain: 1.5,
};

/** Default boost for vertical motion (lift and set down = 5). */
export const DEFAULT_VERTICAL_GAIN = DEFAULT_OPTIONS.verticalGain;

export class MoveDetector {
  options: DetectorOptions;
  private history: Sample[] = [];
  private smoothed = 0;
  private capture: Sample[] | null = null;
  private quietSince: number | null = null;
  private cooldownUntil = -Infinity;

  constructor(options: Partial<DetectorOptions> = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  reset() {
    this.capture = null;
    this.quietSince = null;
    this.smoothed = 0;
    this.cooldownUntil = -Infinity;
  }

  get capturing(): boolean {
    return this.capture !== null;
  }

  /** Feeds one sample; returns a move when a push has just finished. */
  push(s: Sample): MoveEvent | null {
    const o = this.options;
    const mag = Math.hypot(s.ax, s.ay, s.az * o.verticalGain);
    this.smoothed = 0.6 * this.smoothed + 0.4 * mag;
    this.history.push(s);
    while (this.history.length && s.t - this.history[0].t > o.preRoll) this.history.shift();

    const trigger = Math.max(o.threshold, o.noiseFloor * 2.2);
    const quietLevel = Math.max(o.threshold * 0.4, o.noiseFloor * 1.5);
    if (!this.capture) {
      if (s.t < this.cooldownUntil) return null;
      if (this.smoothed > trigger) {
        this.capture = [...this.history];
        this.quietSince = null;
      }
      return null;
    }

    this.capture.push(s);
    const start = this.capture[0].t;
    if (this.smoothed < quietLevel) this.quietSince ??= s.t;
    else this.quietSince = null;
    const done =
      (this.quietSince !== null && s.t - this.quietSince >= o.quiet) || s.t - start >= o.maxDuration;
    if (!done) return null;

    const samples = this.capture;
    this.capture = null;
    this.quietSince = null;
    this.cooldownUntil = s.t + o.cooldown;
    const ev = analyse(samples);
    ev.verticalGain = o.verticalGain;
    return Math.max(ev.peakSpeed, ev.peakVerticalSpeed * o.verticalGain) >= o.minSpeed ? ev : null;
  }

  /** Smoothed motion level and the level a gesture must reach (for debug displays). */
  get level(): { value: number; trigger: number } {
    const o = this.options;
    return { value: this.smoothed, trigger: Math.max(o.threshold, o.noiseFloor * 2.2) };
  }
}

/** Integrates a captured push into its peak velocity (the direction of travel). */
export function analyse(samples: Sample[]): MoveEvent {
  let vx = 0;
  let vy = 0;
  let vz = 0;
  let peakVerticalSpeed = 0;
  let minFlatness = Infinity;
  let minUpright = Infinity;
  let px = 0;
  let py = 0;
  let peakV: Vec = { x: 0, y: 0 };
  let peakSpeed = 0;
  let peakAccel = 0;
  for (let i = 1; i < samples.length; i++) {
    const dt = Math.min(0.05, Math.max(0, samples[i].t - samples[i - 1].t));
    const ax = (samples[i].ax + samples[i - 1].ax) / 2;
    const ay = (samples[i].ay + samples[i - 1].ay) / 2;
    vx += ax * dt;
    vy += ay * dt;
    vz += ((samples[i].az + samples[i - 1].az) / 2) * dt;
    peakVerticalSpeed = Math.max(peakVerticalSpeed, Math.abs(vz));
    if (samples[i].gz !== undefined) minFlatness = Math.min(minFlatness, Math.abs(samples[i].gz!));
    if (samples[i].gy !== undefined) minUpright = Math.min(minUpright, Math.abs(samples[i].gy!));
    px += vx * dt;
    py += vy * dt;
    const speed = Math.hypot(vx, vy);
    if (speed > peakSpeed) {
      peakSpeed = speed;
      peakV = { x: vx, y: vy };
    }
    peakAccel = Math.max(peakAccel, Math.hypot(samples[i].ax, samples[i].ay));
  }
  const duration = samples.length ? samples[samples.length - 1].t - samples[0].t : 0;
  return {
    peakV,
    peakSpeed,
    peakVerticalSpeed,
    peakAccel,
    minFlatness: Number.isFinite(minFlatness) ? minFlatness : 9.8,
    minUpright: Number.isFinite(minUpright) ? minUpright : 9.8,
    duration,
    distance: Math.hypot(px, py),
    trace: samples,
  };
}

const normalize = (v: Vec): Vec => {
  const m = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / m, y: v.y / m };
};

/** Direction on the table (x = right, y = forward) for a device-axis vector. */
export function toTable(v: Vec, cal: Calibration): Vec {
  const r = normalize(cal.right);
  const f = normalize(cal.forward);
  return { x: v.x * r.x + v.y * r.y, y: v.x * f.x + v.y * f.y };
}

/** Angle in degrees on the table: 0 = right (6), 90 = forward (2). */
export function tableAngle(v: Vec, cal: Calibration): number {
  const t = toTable(v, cal);
  return (Math.atan2(t.y, t.x) * 180) / Math.PI;
}

/** Grid cell (1–9, 5 = centre) the push points to. */
export function cellFor(v: Vec, cal: Calibration): number {
  const sector = Math.round(tableAngle(v, cal) / 45);
  const map: Record<number, number> = { 0: 6, 1: 3, 2: 2, 3: 1, 4: 4, [-4]: 4, [-3]: 7, [-2]: 8, [-1]: 9 };
  return map[sector];
}

/** Gestures where |gravity z| dropped below this tilted the phone (picked up / flipped). */
export const TILT_LIMIT = 7;

/**
 * Cell for a gesture: 5 when the movement was mostly vertical (lifted and set down),
 * otherwise the push direction. Null when the phone tilted, i.e. it was picked up or
 * flipped rather than pushed.
 */
export function gestureCell(ev: MoveEvent, cal: Calibration): number | null {
  if ((cal.upright ? (ev.minUpright ?? 9.8) : ev.minFlatness) < TILT_LIMIT) return null;
  if (ev.peakVerticalSpeed * (ev.verticalGain ?? 1) > ev.peakSpeed) return 5;
  return cellFor(ev.peakV, cal);
}

/** How far (degrees) a push may stray from straight up/down/left/right and still count. */
export const STRAIGHT_TOLERANCE = 35;

/**
 * Only straight pushes: 2 (forward), 4 (left), 6 (right) or 8 (back). Returns null for
 * anything else — near a diagonal, a lift (5), or a tilted motion — so it can be redone.
 */
export function straightCell(ev: MoveEvent, cal: Calibration, tolerance = STRAIGHT_TOLERANCE): number | null {
  if (gestureCell(ev, cal) === null || gestureCell(ev, cal) === 5) return null;
  const angle = tableAngle(ev.peakV, cal);
  const targets: [number, number][] = [[0, 6], [90, 2], [180, 4], [-180, 4], [-90, 8]];
  for (const [deg, cell] of targets) {
    if (Math.abs(angle - deg) <= tolerance) return cell;
  }
  return null;
}
