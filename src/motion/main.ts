import './motion.css';
import {
  DEFAULT_CALIBRATIONS,
  MoveDetector,
  facingFromGravityZ,
  cellFor,
  tableAngle,
  toTable,
  type Calibration,
  type Facing,
  type MoveEvent,
  type Vec,
} from './detector.ts';

type Mode = 'off' | 'settling' | 'armed' | 'capturing' | 'done';
type Purpose = 'detect' | 'cal2' | 'cal6';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $('status');
const gridEl = $('grid');
const liveEl = $('live');
const lastEl = $('last');
const logEl = $('log');
const calInfo = $('calInfo');
const threshold = $<HTMLInputElement>('threshold');
const thresholdValue = $('thresholdValue');
const requireFlat = $<HTMLInputElement>('requireFlat');
const trace = $<HTMLCanvasElement>('trace');
const facingSelect = $<HTMLSelectElement>('facingMode');

// v2 keeps one calibration per facing (the v1 value was measured screen-up only).
const CAL_KEY = 'motion-test:calibration:v2';
const FACING_KEY = 'motion-test:facing-mode';
const FACING_LABEL: Record<Facing, string> = { up: '螢幕朝上', down: '背面朝上' };
const OPT_KEY = 'motion-test:threshold';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: keep in memory only */
  }
}

let cals: Record<Facing, Calibration> = { ...DEFAULT_CALIBRATIONS, ...load(CAL_KEY, {}) };
type FacingMode = 'auto' | Facing;
let facingMode: FacingMode = load<FacingMode>(FACING_KEY, 'auto');
/** Which way the phone lies for the current push (set when it settles flat). */
let facing: Facing = 'down';
const cal = () => cals[facing];
const detector = new MoveDetector({ threshold: load(OPT_KEY, 0.8) });
let mode: Mode = 'off';
let purpose: Purpose = 'detect';
let stillSince: number | null = null;
let result = 5;
let wakeLock: { release: () => Promise<void> } | null = null;

// ----- UI -----

for (let i = 1; i <= 9; i++) {
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.textContent = String(i);
  gridEl.appendChild(cell);
}

function render() {
  [...gridEl.children].forEach((c, i) => c.classList.toggle('on', i + 1 === result));
  const label: Record<Mode, string> = {
    off: '尚未啟動',
    settling: requireFlat.checked ? '請把手機平放在桌上，保持靜止…' : '準備中…',
    armed:
      purpose === 'detect'
        ? `已待命（${FACING_LABEL[facing]}）：推動手機一格`
        : `校正${FACING_LABEL[facing]}：往 ${purpose === 'cal2' ? '2' : '6'} 推一格`,
    capturing: '偵測中…',
    done: `結果：${result}`,
  };
  statusEl.textContent = label[mode];
  statusEl.dataset.mode = mode;
  thresholdValue.textContent = detector.options.threshold.toFixed(1);
  const fmt = (v: Vec) => `(${v.x.toFixed(2)}, ${v.y.toFixed(2)})`;
  const near = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y) < 0.05;
  calInfo.textContent = (['up', 'down'] as Facing[])
    .map((f) => {
      const c = cals[f];
      const d = DEFAULT_CALIBRATIONS[f];
      const custom = !near(c.forward, d.forward) || !near(c.right, d.right);
      return `${FACING_LABEL[f]}・${custom ? '已重新校正' : '內建'}：往前 ${fmt(c.forward)}，往右 ${fmt(c.right)}`;
    })
    .join('\n');
  facingSelect.value = facingMode;
}

threshold.value = String(detector.options.threshold);
threshold.addEventListener('input', () => {
  detector.options.threshold = Number(threshold.value);
  save(OPT_KEY, detector.options.threshold);
  render();
});
requireFlat.addEventListener('change', render);
facingSelect.addEventListener('change', () => {
  facingMode = facingSelect.value as FacingMode;
  save(FACING_KEY, facingMode);
  render();
});

// ----- permission & sensor -----

async function start() {
  const DME = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> };
  try {
    if (typeof DME.requestPermission === 'function') {
      const r = await DME.requestPermission();
      if (r !== 'granted') {
        statusEl.textContent = '沒有取得動作權限。請到「設定 › Safari › 動作與方向取用」開啟後重新整理。';
        return;
      }
    }
  } catch (err) {
    statusEl.textContent = `無法取得權限：${(err as Error).message}`;
    return;
  }
  window.addEventListener('devicemotion', onMotion);
  $<HTMLButtonElement>('start').disabled = true;
  $<HTMLButtonElement>('arm').disabled = false;
  void keepAwake();
  arm('detect');
}

async function keepAwake() {
  const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
  try {
    wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
  } catch {
    wakeLock = null;
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && mode !== 'off') void keepAwake();
});

function arm(p: Purpose) {
  purpose = p;
  mode = 'settling';
  stillSince = null;
  detector.reset();
  if (p === 'detect') result = 5;
  render();
}

// Gravity estimate, used when the browser gives no gravity-free acceleration.
const gravity = { x: 0, y: 0, z: 0 };
let lastLive = 0;
let samples = 0;
let firstSampleT = 0;

function onMotion(e: DeviceMotionEvent) {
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
  samples++;
  if (!firstSampleT) firstSampleT = t;

  if (t - lastLive > 0.1) {
    lastLive = t;
    const rate = samples / Math.max(0.001, t - firstSampleT);
    liveEl.textContent =
      `加速度（去除重力）x ${ax.toFixed(2)}  y ${ay.toFixed(2)}  z ${az.toFixed(2)}\n` +
      `含重力 z ${(g?.z ?? 0).toFixed(2)}（平放約 ±9.8）\n` +
      `取樣率 約 ${rate.toFixed(0)} Hz　螢幕保持亮著：${wakeLock ? '是' : '否（請把自動鎖定設長一點）'}`;
  }

  if (mode === 'settling') {
    const flat = !requireFlat.checked || Math.abs(g?.z ?? 9.8) > 8.8;
    const still = Math.hypot(ax, ay, az) < 0.35;
    if (flat && still) {
      stillSince ??= t;
      if (t - stillSince > 0.8) {
        // Lock in which way the phone lies, so this push uses the matching calibration.
        facing = facingMode === 'auto' ? facingFromGravityZ(gravity.z) ?? facing : facingMode;
        mode = 'armed';
        detector.reset();
        render();
      }
    } else stillSince = null;
    return;
  }

  if (mode !== 'armed' && mode !== 'capturing') return;
  const ev = detector.push({ t, ax, ay, az });
  if (detector.capturing && mode !== 'capturing') {
    mode = 'capturing';
    render();
  }
  if (!ev) {
    if (!detector.capturing && mode === 'capturing') {
      mode = 'armed'; // too weak: keep waiting
      render();
    }
    return;
  }
  finish(ev);
}

function finish(ev: MoveEvent) {
  if (purpose === 'cal2' || purpose === 'cal6') {
    const v = { x: ev.peakV.x / ev.peakSpeed, y: ev.peakV.y / ev.peakSpeed };
    const c = cal();
    cals = { ...cals, [facing]: purpose === 'cal2' ? { ...c, forward: v } : { ...c, right: v } };
    save(CAL_KEY, cals);
    addLog(`校正${FACING_LABEL[facing]} ${purpose === 'cal2' ? '往 2' : '往 6'} 完成`);
    showEvent(ev);
    arm('detect');
    return;
  }
  result = cellFor(ev.peakV, cal());
  mode = 'done';
  showEvent(ev);
  addLog(`結果 ${result}・${FACING_LABEL[facing]}（角度 ${tableAngle(ev.peakV, cal()).toFixed(0)}°，速度 ${(ev.peakSpeed * 100).toFixed(0)} cm/s）`);
  render();
}

function showEvent(ev: MoveEvent) {
  const tv = toTable(ev.peakV, cal());
  lastEl.textContent =
    `擺法 ${FACING_LABEL[facing]}　方向角度 ${tableAngle(ev.peakV, cal()).toFixed(0)}°（0° = 往 6，90° = 往 2）\n` +
    `往右 ${tv.x.toFixed(3)}  往前 ${tv.y.toFixed(3)} m/s\n` +
    `最大速度 ${(ev.peakSpeed * 100).toFixed(1)} cm/s　最大加速度 ${ev.peakAccel.toFixed(2)} m/s²\n` +
    `時間 ${(ev.duration * 1000).toFixed(0)} ms　推算距離 約 ${(ev.distance * 100).toFixed(0)} cm（僅供參考）`;
  drawTrace(ev);
}

function drawTrace(ev: MoveEvent) {
  const ctx = trace.getContext('2d')!;
  const { width: w, height: h } = trace;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = '#c7c7cc';
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();
  const pts = ev.trace.map((s) => ({ t: s.t, ...toTable({ x: s.ax, y: s.ay }, cal()) }));
  if (pts.length < 2) return;
  const t0 = pts[0].t;
  const span = Math.max(0.001, pts[pts.length - 1].t - t0);
  const max = Math.max(1, ...pts.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))));
  for (const [key, color] of [['x', '#007aff'], ['y', '#ff3b30']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = ((p.t - t0) / span) * w;
      const y = h / 2 - (p[key] / max) * (h / 2 - 6);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }
}

function addLog(text: string) {
  const li = document.createElement('li');
  const d = new Date();
  li.textContent = `${d.toLocaleTimeString()}　${text}`;
  logEl.prepend(li);
  while (logEl.children.length > 15) logEl.lastChild?.remove();
}

$('start').addEventListener('click', () => void start());
$('arm').addEventListener('click', () => arm('detect'));
const calibrate = (p: Purpose) => {
  if (mode === 'off') {
    statusEl.textContent = '請先按「開始」';
    return;
  }
  arm(p);
};
$('cal2').addEventListener('click', () => calibrate('cal2'));
$('cal6').addEventListener('click', () => calibrate('cal6'));
$('calReset').addEventListener('click', () => {
  cals = { ...DEFAULT_CALIBRATIONS };
  save(CAL_KEY, cals);
  addLog('已恢復內建校正值');
  render();
});

if (typeof DeviceMotionEvent === 'undefined') {
  statusEl.textContent = '這個瀏覽器不支援動作感應，請用 iPhone 開啟。';
  $<HTMLButtonElement>('start').disabled = true;
}
render();
