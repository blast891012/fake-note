/**
 * Detects which way a phone lying flat on a table is pushed, by integrating the
 * horizontal (device x/y) acceleration of one short push into a velocity vector.
 * Only the direction is reliable; distance drifts, so callers map it to the 8
 * neighbours of the centre cell of a 3×3 grid.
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
}

export interface MoveEvent {
  /** Velocity at its peak, device axes (m/s). */
  peakV: Vec;
  peakSpeed: number;
  peakAccel: number;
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
}

/**
 * Textbook axes for a phone lying face-down with the top edge pointing away from you:
 * the device y axis points forward and the device x axis points to your left.
 */
export const FACE_DOWN_TOP_AWAY: Calibration = { forward: { x: 0, y: 1 }, right: { x: -1, y: 0 } };

export type Facing = 'up' | 'down';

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

/** Built-in calibration for each way the phone can lie; face-down is derived from face-up. */
export const DEFAULT_CALIBRATIONS: Record<Facing, Calibration> = {
  up: MEASURED_SCREEN_UP,
  down: flipCalibration(MEASURED_SCREEN_UP),
};

/**
 * Which way a flat phone lies, from gravity along the device z axis. iOS reports about
 * −9.8 m/s² with the screen up and +9.8 with the screen down; null when not flat.
 */
export function facingFromGravityZ(z: number): Facing | null {
  if (z < -4) return 'up';
  if (z > 4) return 'down';
  return null;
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
}

export const DEFAULT_OPTIONS: DetectorOptions = {
  threshold: 0.8,
  quiet: 0.2,
  minSpeed: 0.04,
  maxDuration: 1.5,
  preRoll: 0.15,
};

export class MoveDetector {
  options: DetectorOptions;
  private history: Sample[] = [];
  private smoothed = 0;
  private capture: Sample[] | null = null;
  private quietSince: number | null = null;

  constructor(options: Partial<DetectorOptions> = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  reset() {
    this.capture = null;
    this.quietSince = null;
    this.smoothed = 0;
  }

  get capturing(): boolean {
    return this.capture !== null;
  }

  /** Feeds one sample; returns a move when a push has just finished. */
  push(s: Sample): MoveEvent | null {
    const o = this.options;
    const mag = Math.hypot(s.ax, s.ay);
    this.smoothed = 0.6 * this.smoothed + 0.4 * mag;
    this.history.push(s);
    while (this.history.length && s.t - this.history[0].t > o.preRoll) this.history.shift();

    if (!this.capture) {
      if (this.smoothed > o.threshold) {
        this.capture = [...this.history];
        this.quietSince = null;
      }
      return null;
    }

    this.capture.push(s);
    const start = this.capture[0].t;
    if (this.smoothed < o.threshold * 0.4) this.quietSince ??= s.t;
    else this.quietSince = null;
    const done =
      (this.quietSince !== null && s.t - this.quietSince >= o.quiet) || s.t - start >= o.maxDuration;
    if (!done) return null;

    const samples = this.capture;
    this.capture = null;
    this.quietSince = null;
    const ev = analyse(samples);
    return ev.peakSpeed >= o.minSpeed ? ev : null;
  }
}

/** Integrates a captured push into its peak velocity (the direction of travel). */
export function analyse(samples: Sample[]): MoveEvent {
  let vx = 0;
  let vy = 0;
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
  return { peakV, peakSpeed, peakAccel, duration, distance: Math.hypot(px, py), trace: samples };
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
