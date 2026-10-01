// Quick self-check: node --experimental-strip-types src/motion/detector.test.ts
import { DEFAULT_CALIBRATION, MoveDetector, cellFor, type Sample } from './detector.ts';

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
// Device-axis push → expected cell with the default (face-down, top away) calibration.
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
    if (ev) got = cellFor(ev.peakV, DEFAULT_CALIBRATION);
  }
  const ok = got === want;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} push (${dx.toFixed(2)}, ${dy.toFixed(2)}) → ${got} (want ${want})`);
}
// Pure noise must not trigger.
const quiet = new MoveDetector();
let noiseHits = 0;
for (let i = 0; i < 600; i++) if (quiet.push({ t: i / 60, ax: (Math.random() - 0.5) * 0.3, ay: (Math.random() - 0.5) * 0.3, az: 0 })) noiseHits++;
console.log(`${noiseHits === 0 ? 'ok  ' : 'FAIL'} noise only → ${noiseHits} detections`);
process.exit(failed || noiseHits ? 1 : 0);
