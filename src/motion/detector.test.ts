// Quick self-check: node --experimental-strip-types src/motion/detector.test.ts
import { DEFAULT_CALIBRATIONS, FACE_DOWN_TOP_AWAY, MoveDetector, cellFor, gestureCell, straightCell, type MoveEvent, type Sample } from './detector.ts';

/** A 0.35 s push along (dx, dy) in device axes: accelerate, then decelerate, at 60 Hz. */
function push(dx: number, dy: number, peak = 2.5, noise = 0.05): Sample[] {
  const out: Sample[] = [];
  const n = 60;
  for (let i = 0; i < n; i++) {
    const t = i / 60;
    const phase = t < 0.35 ? Math.sin((t / 0.35) * 2 * Math.PI) * peak : 0;
    const r = () => (Math.random() * 2 - 1) * noise;
    out.push({ t, ax: dx * phase + r(), ay: dy * phase + r(), az: r() });
  }
  return out;
}

const s = Math.SQRT1_2;
// Device-axis push → expected cell for a phone lying face-down with its top edge away.
const cases: [number, number, number][] = [
  [0, 1, 2], [0, -1, 8], [-1, 0, 6], [1, 0, 4],
  [s, s, 1], [-s, s, 3], [s, -s, 7], [-s, -s, 9],
];
let failed = 0;
for (const [dx, dy, want] of cases) {
  const d = new MoveDetector();
  let got: number | null = null;
  for (const sample of push(dx, dy)) {
    const ev = d.push(sample);
    if (ev) got = cellFor(ev.peakV, FACE_DOWN_TOP_AWAY);
  }
  const ok = got === want;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} push (${dx.toFixed(2)}, ${dy.toFixed(2)}) → ${got} (want ${want})`);
}
// Built-in calibrations: the same physical push reads the same cell screen-up and screen-down.
// A push to the right shows up on the device as the "right" vector; flipped, its x is mirrored.
const up = DEFAULT_CALIBRATIONS.up;
const down = DEFAULT_CALIBRATIONS.down;
const pairs: [string, { x: number; y: number }, { x: number; y: number }, number][] = [
  ['right', up.right, { x: -up.right.x, y: up.right.y }, 6],
  ['forward', up.forward, { x: -up.forward.x, y: up.forward.y }, 2],
  ['forward-right', { x: up.forward.x + up.right.x, y: up.forward.y + up.right.y },
    { x: -(up.forward.x + up.right.x), y: up.forward.y + up.right.y }, 3],
];
for (const [name, devUp, devDown, want] of pairs) {
  const a = cellFor(devUp, up);
  const b = cellFor(devDown, down);
  const wrongSide = cellFor(devDown, up);
  const ok = a === want && b === want;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: screen-up ${a}, screen-down ${b} (want ${want}; screen-down with the screen-up calibration would read ${wrongSide})`);
}

// Gestures: lift-and-set-down → 5; a tilted gesture (picked up to look) → ignored;
// two gestures in a row → two digits.
function gesture(dx: number, dy: number, dz: number, gz = 9.8, t0 = 0): Sample[] {
  return push(dx, dy).map((s, i) => ({ ...s, t: t0 + s.t, az: s.az + dz * (i / 60 < 0.35 ? Math.sin((i / 60 / 0.35) * 2 * Math.PI) * 2.5 : 0), gz }));
}
const cal = FACE_DOWN_TOP_AWAY;
function run(samples: Sample[]): (number | null)[] {
  const d = new MoveDetector();
  const out: (number | null)[] = [];
  for (const smp of samples) {
    const ev: MoveEvent | null = d.push(smp);
    if (ev) out.push(gestureCell(ev, cal));
  }
  return out;
}
// A gentle lift: vertical peak 0.8 m/s², under the 0.8 trigger before the boost.
function gentleLift(gain: number): (number | null)[] {
  const d = new MoveDetector({ verticalGain: gain });
  const out: (number | null)[] = [];
  for (const smp of push(0, 0, 0.8).map((x, i) => ({ ...x, az: (i / 60 < 0.35 ? Math.sin((i / 60 / 0.35) * 2 * Math.PI) * 0.8 : 0), gz: 9.8 }))) {
    const ev = d.push(smp);
    if (ev) out.push(gestureCell(ev, cal));
  }
  return out;
}
const checks: [string, (number | null)[], (number | null)[]][] = [
  ['gentle lift, no boost → nothing', gentleLift(1), []],
  ['gentle lift, ×1.5 boost → 5', gentleLift(1.5), [5]],
  ['push with some vertical bob stays a push', run(gesture(0, 1, 0.5)), [2]],
  ['lift and set down', run(gesture(0, 0, 1)), [5]],
  ['lift with a little drift', run(gesture(0.2, 0.1, 1)), [5]],
  ['push forward stays a push', run(gesture(0, 1, 0.1)), [2]],
  ['picked up / tilted', run(gesture(0, 1, 0.5, 3)), [null]],
  ['two digits: 3 then 5', run([...gesture(-s, s, 0), ...gesture(0, 0, 1, 9.8, 1)]), [3, 5]],
];
for (const [name, got, want] of checks) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} → ${JSON.stringify(got)} (want ${JSON.stringify(want)})`);
}

// A shaky (hand-held) phone: with the noise floor set, shake alone triggers nothing and a
// push still reads correctly.
{
  const shaky = (n: number, t0: number) => Array.from({ length: n }, (_, i) => ({
    t: t0 + i / 60, ax: (Math.random() * 2 - 1) * 0.45, ay: (Math.random() * 2 - 1) * 0.45, az: (Math.random() * 2 - 1) * 0.45, gz: 9.8,
  }));
  const d = new MoveDetector({ noiseFloor: 0.45 });
  const got: (number | null)[] = [];
  const pushS = push(0, 1).map((smp, i) => ({ ...smp, t: 5 + i / 60, ax: smp.ax + (Math.random() * 2 - 1) * 0.45, ay: smp.ay + (Math.random() * 2 - 1) * 0.45, gz: 9.8 }));
  for (const smp of [...shaky(300, 0), ...pushS, ...shaky(120, 6)]) {
    const ev = d.push(smp);
    if (ev) got.push(gestureCell(ev, cal));
  }
  const ok = JSON.stringify(got) === '[2]';
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} shaky phone: shake + push forward → ${JSON.stringify(got)} (want [2])`);
}

// Card suits: only straight pushes count (±35°); diagonals and lifts are rejected.
{
  const straight = (dx: number, dy: number, dz = 0): (number | null)[] => {
    const d = new MoveDetector();
    const out: (number | null)[] = [];
    for (const smp of gesture(dx, dy, dz)) {
      const ev = d.push(smp);
      if (ev) out.push(straightCell(ev, cal));
    }
    return out;
  };
  const rad = (deg: number) => (deg * Math.PI) / 180;
  // Device vector for a table angle with FACE_DOWN_TOP_AWAY (right = −x, forward = +y).
  const at = (deg: number): [number, number] => [-Math.cos(rad(deg)), Math.sin(rad(deg))];
  const suitChecks: [string, (number | null)[], (number | null)[]][] = [
    ['straight forward → 2', straight(...at(90)), [2]],
    ['straight left → 4', straight(...at(180)), [4]],
    ['straight right → 6', straight(...at(0)), [6]],
    ['straight back → 8', straight(...at(-90)), [8]],
    ['30° off forward still → 2', straight(...at(120)), [2]],
    ['diagonal (45°) → rejected', straight(...at(45)), [null]],
    ['lift (5) → rejected', straight(0, 0, 1), [null]],
  ];
  for (const [name, got, want] of suitChecks) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} → ${JSON.stringify(got)}`);
  }
}

// Pure noise must not trigger.
const quiet = new MoveDetector();
let noiseHits = 0;
for (let i = 0; i < 600; i++) if (quiet.push({ t: i / 60, ax: (Math.random() - 0.5) * 0.3, ay: (Math.random() - 0.5) * 0.3, az: 0 })) noiseHits++;
console.log(`${noiseHits === 0 ? 'ok  ' : 'FAIL'} noise only → ${noiseHits} detections`);
process.exit(failed || noiseHits ? 1 : 0);
