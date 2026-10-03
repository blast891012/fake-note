import './practice.css';
import {
  cardClassifier,
  getMotionThreshold,
  getVerticalGain,
  listenForDigits,
  requestMotionPermission,
  setMotionThreshold,
  setVerticalGain,
  SUITS,
  type MotionStatus,
} from '../lib/motionInput';
import { nextTarget, summarize, topMisread, type Attempt, type PracticeMode } from './round';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const targetEl = $('target');
const statusEl = $('status');
const gridEl = $('grid');
const statsEl = $('stats');
const perTargetEl = $('perTarget');
const startBtn = $<HTMLButtonElement>('start');
const skipBtn = $<HTMLButtonElement>('skip');
const modeSel = $<HTMLSelectElement>('mode');
const voiceChk = $<HTMLInputElement>('voice');
const beepChk = $<HTMLInputElement>('beep');
const delaySel = $<HTMLSelectElement>('delay');
const thresholdSel = $<HTMLSelectElement>('threshold');
const gainSel = $<HTMLSelectElement>('gain');

const HISTORY_KEY = 'motion-practice:history';
const PREFS_KEY = 'motion-practice:prefs';
const SPOKEN_DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const SUIT_NAMES: Record<number, string> = { 2: '黑桃', 4: '紅心', 6: '梅花', 8: '方塊' };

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
    /* private mode: this session only */
  }
}

let history: Attempt[] = load(HISTORY_KEY, []);
const prefs = load(PREFS_KEY, { mode: 'all' as PracticeMode, voice: true, beep: true, delay: 1500 });
let running = false;
let target: number | null = null;
let stop: (() => void) | null = null;
let nextTimer = 0;
let audio: AudioContext | null = null;

// ----- UI setup -----

for (let i = 1; i <= 9; i++) {
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.textContent = String(i);
  gridEl.appendChild(cell);
}
modeSel.value = prefs.mode;
voiceChk.checked = prefs.voice;
beepChk.checked = prefs.beep;
delaySel.value = String(prefs.delay);

function fillSelect(sel: HTMLSelectElement, values: number[], current: number, label: (v: number) => string) {
  const list = [...values];
  if (!list.some((v) => Math.abs(v - current) < 0.01)) list.push(current);
  list.sort((a, b) => a - b);
  sel.innerHTML = list.map((v) => `<option value="${v}">${label(v)}</option>`).join('');
  sel.value = String(list.find((v) => Math.abs(v - current) < 0.01));
}
fillSelect(thresholdSel, [0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.2, 1.5], getMotionThreshold(), (v) => `${v.toFixed(1)} m/s²${v === 0.8 ? '（預設）' : ''}`);
fillSelect(gainSel, [1, 1.25, 1.5, 1.75, 2, 2.5], getVerticalGain(), (v) => `×${v}${v === 1.5 ? '（預設）' : ''}`);

function savePrefs() {
  prefs.mode = modeSel.value as PracticeMode;
  prefs.voice = voiceChk.checked;
  prefs.beep = beepChk.checked;
  prefs.delay = Number(delaySel.value);
  save(PREFS_KEY, prefs);
}
[voiceChk, beepChk, delaySel].forEach((el) => el.addEventListener('change', savePrefs));
modeSel.addEventListener('change', () => {
  savePrefs();
  if (running) newRound(); // new rules start with a fresh target
});
// Detection settings apply from the next round (each round starts a new listener).
thresholdSel.addEventListener('change', () => setMotionThreshold(Number(thresholdSel.value)));
gainSel.addEventListener('change', () => setVerticalGain(Number(gainSel.value)));

const label = (n: number) => (prefs.mode === 'suits' ? `${SUITS[n]}` : String(n));
const spoken = (n: number) => (prefs.mode === 'suits' ? SUIT_NAMES[n] : SPOKEN_DIGITS[n]);

function highlight(cells: Record<number, string>) {
  [...gridEl.children].forEach((c, i) => {
    c.className = `cell ${cells[i + 1] ?? ''}`;
    c.textContent = prefs.mode === 'suits' && SUITS[i + 1] ? SUITS[i + 1] : String(i + 1);
  });
}

function renderStats() {
  const s = summarize(history);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');
  statsEl.innerHTML =
    `<div><b>${s.attempts}</b><span>次數</span></div>` +
    `<div><b>${pct(s.correct, s.attempts)}</b><span>正確率</span></div>` +
    `<div><b>${s.streak}</b><span>連續正確</span></div>` +
    `<div><b>${s.bestStreak}</b><span>最佳連續</span></div>`;
  perTargetEl.innerHTML = Object.keys(s.perTarget)
    .map(Number)
    .sort((a, b) => a - b)
    .map((t) => {
      const p = s.perTarget[t];
      const miss = topMisread(p.misreads);
      const name = SUITS[t] && prefs.mode === 'suits' ? SUITS[t] : String(t);
      return `<tr><td>${name}</td><td>${p.attempts}</td><td>${pct(p.correct, p.attempts)}</td><td>${miss === null ? '–' : `${miss}（${p.misreads[miss]} 次）`}</td></tr>`;
    })
    .join('');
}

// ----- sound -----

function speak(text: string) {
  if (!prefs.voice || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-TW';
  u.rate = 1.05;
  window.speechSynthesis.speak(u);
}

function beep(freq: number, ms = 160) {
  if (!prefs.beep || !audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.2, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + ms / 1000);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + ms / 1000);
}

// ----- rounds -----

let ignoredAt = 0;

function onStatus(st: MotionStatus) {
  // Keep the "not counted" message readable for a moment before showing progress again.
  if (st.kind !== 'ignored' && Date.now() - ignoredAt < 1200) return;
  if (st.kind === 'ignored') ignoredAt = Date.now();
  if (st.kind === 'waiting') statusEl.textContent = '等待手機靜止…';
  else if (st.kind === 'ready') statusEl.textContent = '請做動作';
  else {
    statusEl.textContent = prefs.mode === 'suits' ? '沒算到（要推正：上下左右），請重做' : '手機傾斜，這次不算，請重做';
    beep(440, 80);
  }
  statusEl.dataset.state = st.kind;
}

function newRound() {
  window.clearTimeout(nextTimer);
  stop?.();
  target = nextTarget(prefs.mode, target);
  targetEl.textContent = label(target);
  targetEl.dataset.state = '';
  highlight({ [target]: 'target' });
  statusEl.textContent = '等待手機靜止…';
  statusEl.dataset.state = 'waiting';
  speak(spoken(target));
  stop = listenForDigits(1, ([got]) => onResult(got), onStatus, prefs.mode === 'suits' ? cardClassifier : undefined);
}

function onResult(got: number) {
  stop = null;
  if (target === null) return;
  const ok = got === target;
  history.push({ target, got });
  if (history.length > 1000) history = history.slice(-1000);
  save(HISTORY_KEY, history);
  highlight(ok ? { [got]: 'right' } : { [target]: 'target', [got]: 'wrong' });
  targetEl.dataset.state = ok ? 'right' : 'wrong';
  statusEl.textContent = ok ? `✓ 正確（${label(got)}）` : `✗ 讀成 ${label(got)}`;
  statusEl.dataset.state = ok ? 'right' : 'wrong';
  beep(ok ? 880 : 220, ok ? 160 : 320);
  renderStats();
  nextTimer = window.setTimeout(() => running && newRound(), prefs.delay);
}

function pause() {
  running = false;
  window.clearTimeout(nextTimer);
  stop?.();
  stop = null;
  startBtn.textContent = '繼續';
  skipBtn.disabled = true;
  statusEl.textContent = '已暫停';
  statusEl.dataset.state = '';
}

startBtn.addEventListener('click', () => {
  if (running) {
    pause();
    return;
  }
  // Inside the tap: motion permission, audio unlock and the first spoken target.
  const permission = requestMotionPermission();
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = null;
  }
  void permission.then((ok) => {
    if (!ok) {
      statusEl.textContent = '沒有取得動作權限。請到「設定 › Safari › 動作與方向取用」開啟後重新整理。';
      return;
    }
    running = true;
    startBtn.textContent = '暫停';
    skipBtn.disabled = false;
    newRound();
  });
});
skipBtn.addEventListener('click', () => running && newRound());
$('reset').addEventListener('click', () => {
  if (!confirm('確定要清除所有練習紀錄嗎？')) return;
  history = [];
  save(HISTORY_KEY, history);
  renderStats();
});

highlight({});
renderStats();
