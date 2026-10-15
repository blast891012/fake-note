/**
 * Scribble note: a patch of hand-coloured blobs the size of a face. Before the reveal (image 1)
 * it hides nothing: a blue filter shows only a little scattered noise. After a score is put in,
 * it switches (a cut or a fade) to image 2, built on exactly the same blobs: through red
 * cellophane the score shows (blue / cyan / green digits go dark), through blue a smiley (red /
 * orange / yellow / green go dark). Image 1 uses image 2's own colours, shuffled over the blobs,
 * so the switch keeps the look.
 */

import type { Block, DrawingBlock, Stroke } from '../types';
import { drawAll, exportDrawing } from './drawing';
import { uid } from './id';

/** TRIAL flags (localStorage fake-note:scribble-trial): d = decoy strokes, b = break the score up, v = violet blues. */
const TRIAL = (() => {
  try {
    return localStorage.getItem('fake-note:scribble-trial') ?? '';
  } catch {
    return '';
  }
})();
/** TRIAL s: fewer, simpler scribbles with more white between them. */
const SPARSE = TRIAL.includes('s');
const LOOPS = SPARSE ? 2.2 : 3.2;
const HATCH = SPARSE ? 5 : 8;
/** Dark under red only: the score. */
const SCORE = TRIAL.includes('v') ? ['#304ffe', '#3d5afe', '#2962ff', '#3c1fff', '#4a3aff'] : ['#2979ff', '#00b0ff', '#40c4ff', '#2962ff', '#00e5ff'];
/** Dark under blue only: the smiley. */
const SMILE = ['#ff1744', '#ff6d00', '#ffd600', '#ff3d00', '#ffab00'];
/** Dark under both: where the score and the smiley meet. */
const BOTH = ['#00c853', '#00a040', '#212121', '#2e7d32'];
/** Vanishes under both. */
const NONE = TRIAL.includes('v')
  ? ['#ff40ff', '#ff80ff', '#ea80fc', '#ff66ff', '#f48fff', '#e040fb', '#f3b6ff', '#e8a6ff', '#f0b3ff']
  : ['#ff40ff', '#ff80ff', '#ea80fc', '#ff66ff', '#f48fff', '#e040fb'];
/** Background blobs that still take a score / smiley colour, so colour is spread over the whole patch. */
const NOISE = 0.12;
/** In image 1, the share of blue-filter-dark colours left in (the rest become harmless ones). */
const KEEP_DARK = 0.25;

/** The score as thick pen strokes in a 100 × 160 box: even width, open counters. */
const SKELETON: Record<string, string> = {
  0: 'M50 8 C15 8 10 50 10 80 C10 115 20 152 50 152 C80 152 90 115 90 80 C90 50 85 8 50 8 Z',
  1: 'M28 34 L56 10 L56 150',
  2: 'M14 44 C14 6 88 4 88 44 C88 82 18 108 12 150 L90 150',
  3: 'M16 26 C34 2 90 6 86 42 C83 68 56 74 42 76 C62 76 92 86 90 116 C88 158 28 160 12 134',
  4: 'M66 150 L66 10 L10 104 L94 104',
  5: 'M86 12 L26 12 L18 70 C40 56 90 60 88 104 C86 150 34 160 12 134',
  6: 'M80 18 C42 0 12 44 12 100 C12 142 38 152 52 152 C80 152 90 130 90 110 C90 86 72 72 52 72 C30 72 14 88 13 106',
  7: 'M10 12 L90 12 L40 150',
  8: 'M50 76 C24 76 18 58 18 42 C18 22 32 8 50 8 C68 8 82 22 82 42 C82 58 76 76 50 76 C22 76 12 96 12 114 C12 138 30 152 50 152 C70 152 88 138 88 114 C88 96 78 76 50 76 Z',
  9: 'M20 142 C58 160 88 116 88 60 C88 16 62 8 48 8 C20 8 10 30 10 50 C10 74 30 88 48 88 C70 88 86 72 87 56',
};

function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Kind = 'loop' | 'hatch' | 'cross' | 'swirl' | 'dabs' | 'wave' | 'colour' | 'spiral' | 'cursive' | 'outline' | 'cancel';
interface Blob {
  x: number;
  y: number;
  s: number;
  a: number;
  kind: Kind;
}

/** The drawing's size and the face-sized patch inside it, for a canvas `width` wide. */
function frame(width: number, reel = false) {
  const k = width / 393;
  const r = 175 * k;
  if (reel || getScribbleLayout() === 'full') {
    // Like the filter note: the whole width (text margins) and down to the toolbar. A reel image
    // is about one screen tall, so one sits in the middle of the screen at a time.
    const top = 18 * k;
    const h = Math.max(380 * k, window.innerHeight - (reel ? 190 : 250));
    const x0 = 20 * k;
    const x1 = width - 20 * k;
    return { k, r, cx: width / 2, cy: top + h / 2, height: top + h + 16 * k, rect: { x0, x1, y0: top, y1: top + h }, sx: (x1 - x0) / (350 * k), sy: h / (r * 2.1) };
  }
  return { k, r, cx: width / 2, cy: r * 1.05 + 16 * k, height: r * 2.1 + 32 * k, rect: null, sx: 1, sy: 1 };
}

/** The blobs: dart-thrown inside a ragged face-sized oval, overlapping a little, with gaps. */
/** Recently used blobs and masks: a reel redraws the same images and the same score many times. */
const blobCache = new Map<string, Blob[]>();
const maskCache = new Map<string, ReturnType<typeof makeMasks>>();
function remember<T>(cache: Map<string, T>, key: string, size: number, make: () => T): T {
  let v = cache.get(key);
  if (v === undefined) {
    v = make();
    cache.set(key, v);
    if (cache.size > size) cache.delete(cache.keys().next().value as string);
  }
  return v;
}

function blobs(seed: number, width: number, reel = false): Blob[] {
  return remember(blobCache, `${seed}:${width}:${reel}:${window.innerHeight}`, 40, () => makeBlobs(seed, width, reel));
}
function makeBlobs(seed: number, width: number, reel: boolean): Blob[] {
  const { k, r, cx, cy, height, rect } = frame(width, reel);
  const rand = rng(seed);
  // A reel image mixes in a few more hand-drawn kinds, so it reads less like a field of dots.
  const kinds: Kind[] = reel
    ? ['loop', 'loop', 'hatch', 'cross', 'swirl', 'dabs', 'wave', 'colour', 'spiral', 'cursive', 'outline', 'cancel']
    : ['loop', 'loop', 'hatch', 'cross', 'swirl', 'dabs', 'wave'];
  const out: Blob[] = [];
  for (let t = 0; t < 8000; t++) {
    const s = (SPARSE ? 22 : 17) * k * (0.75 + rand() * 0.5);
    const x = rand() * width;
    const y = rand() * height;
    const ang = Math.atan2(y - cy, x - cx);
    const edge = 1 + 0.06 * Math.sin(ang * 5 + 1) + 0.04 * Math.sin(ang * 9);
    if (rect) {
      // a rectangle with ragged edges
      const m = 6 * k * (1 + Math.sin(x * 0.11 + y * 0.07) + Math.sin(y * 0.13));
      if (x < rect.x0 + m || x > rect.x1 - m || y < rect.y0 + m || y > rect.y1 - m) continue;
    } else if (((x - cx) / r) ** 2 + ((y - cy) / (r * 1.05)) ** 2 > edge * edge) continue;
    if (out.every((o) => (o.x - x) ** 2 + (o.y - y) ** 2 > ((o.s + s) * (SPARSE ? 0.7 : 0.6)) ** 2)) {
      out.push({ x, y, s, a: rand() * Math.PI, kind: kinds[Math.floor(rand() * kinds.length)] });
    }
  }
  return out;
}

/** A blob scribbled in with one pen stroke (or a few), as points x, y, pressure. */
function blobStrokes(b: Blob, seed: number): number[][] {
  const q = rng(seed);
  const pts: number[][] = [[]];
  const add = (x: number, y: number) => pts[pts.length - 1].push(x, y, 0.5);
  const lift = () => pts.push([]);
  const along = (u: number, v: number, a = b.a) => add(b.x + u * Math.cos(a) - v * Math.sin(a), b.y + u * Math.sin(a) + v * Math.cos(a));
  // The hand drifts smoothly (not point by point): a slow wobble added along the way, `t` being time.
  const ph = [q() * 6, q() * 6, q() * 6, q() * 6];
  const fr = [1.3 + q(), 2.1 + q() * 1.5];
  const put = (u: number, v: number, t: number, amp: number) =>
    along(
      u + (Math.sin(t * fr[0] + ph[0]) + 0.5 * Math.sin(t * fr[1] + ph[1])) * b.s * amp,
      v + (Math.sin(t * fr[0] * 0.9 + ph[2]) + 0.5 * Math.sin(t * fr[1] * 1.1 + ph[3])) * b.s * amp,
    );
  switch (b.kind) {
    case 'loop':
      for (let t = 0; t < Math.PI * 2 * LOOPS; t += 0.25) {
        const rad = b.s * (0.82 - (t / (Math.PI * 2 * LOOPS)) * 0.55) + (q() - 0.5) * 3;
        add(b.x + Math.cos(t) * rad, b.y + Math.sin(t) * rad * 0.92);
      }
      break;
    case 'swirl':
      for (let t = 0; t < Math.PI * 2 * (SPARSE ? 2 : 4.5); t += 0.3) {
        const rad = b.s * 0.55 * (1 - t / (Math.PI * 2 * 5)) + (q() - 0.5) * 2;
        add(b.x + Math.cos(t) * rad, b.y + Math.sin(t) * rad);
      }
      break;
    case 'cross':
      for (const da of SPARSE ? [0] : [0, Math.PI / 2]) {
        for (let i = 0; i <= 6; i++) along((i / 6 - 0.5) * b.s * 1.5, (i % 2 ? 1 : -1) * b.s * 0.65, b.a + da);
        lift();
      }
      break;
    case 'dabs':
      for (let i = 0; i < (SPARSE ? 3 : 5); i++) {
        const ox = b.x + (q() - 0.5) * b.s * 1.3;
        const oy = b.y + (q() - 0.5) * b.s * 1.3;
        const a2 = b.a + (q() - 0.5) * 0.6;
        const l = b.s * 0.45;
        add(ox - Math.cos(a2) * l, oy - Math.sin(a2) * l);
        add(ox + Math.cos(a2) * l, oy + Math.sin(a2) * l);
        lift();
      }
      break;
    case 'wave':
      for (let t = 0; t <= 1; t += 0.04) along((t - 0.5) * b.s * 1.6, Math.sin(t * Math.PI * 7) * b.s * 0.6);
      break;
    case 'colour': {
      // colouring a patch in: back and forth, rows of uneven length that drift
      const rows = 6 + Math.floor(q() * 3);
      let v = -b.s * 0.7;
      for (let i = 0; i < rows; i++) {
        const l = b.s * (0.55 + q() * 0.35);
        const off = (q() - 0.5) * b.s * 0.25;
        const dir = i % 2 ? 1 : -1;
        for (let t = 0; t <= 1; t += 0.1) put(off + dir * (t - 0.5) * 2 * l, v + Math.sin(t * Math.PI) * b.s * 0.04, i + t, 0.08);
        v += b.s * (1.4 / rows) * (0.8 + q() * 0.4);
      }
      break;
    }
    case 'spiral': {
      // an off-centre spiral, uneven, flicking out at the end
      const turns = 2.3 + q() * 1.2;
      const ox = (q() - 0.5) * b.s * 0.2;
      const oy = (q() - 0.5) * b.s * 0.2;
      const p2 = q();
      for (let t = 0; t <= turns * Math.PI * 2; t += 0.22) {
        const rad = b.s * (0.15 + (0.7 * t) / (turns * Math.PI * 2)) * (1 + 0.12 * Math.sin(t * 1.7 + p2));
        put(ox + Math.cos(t) * rad, oy + Math.sin(t) * rad * (0.8 + 0.15 * Math.sin(t * 0.5)), t * 0.3, 0.05);
      }
      break;
    }
    case 'cursive': {
      // three joined loops, like a cursive ℓℓℓ
      const p2 = q() * 3;
      for (let t = 0; t <= 3 * Math.PI * 2; t += 0.15) {
        const k = t / (3 * Math.PI * 2);
        const rad = b.s * (0.42 + 0.08 * Math.sin(t * 0.37 + p2));
        put((k - 0.5) * b.s * 1.5 - Math.cos(t) * rad * 0.7, -Math.sin(t) * rad * 1.1 + Math.sin(k * Math.PI) * b.s * 0.15, t * 0.1, 0.03);
      }
      break;
    }
    case 'outline': {
      // a rough outline that doesn't quite close, then a few strokes to fill it
      const p2 = q() * 6;
      for (let t = 0; t <= Math.PI * 2 * 1.08; t += 0.18) {
        const rad = b.s * 0.75 * (1 + 0.12 * Math.sin(t * 2 + p2) + 0.08 * Math.sin(t * 3));
        put(Math.cos(t) * rad, Math.sin(t) * rad * 0.85, t * 0.4, 0.04);
      }
      lift();
      for (let i = 0; i < 3; i++) {
        for (let t = 0; t <= 1; t += 0.2) put((t - 0.5) * b.s * (1 - Math.abs(i - 1) * 0.3), (i - 1) * b.s * 0.35 + (t - 0.5) * b.s * 0.2, i + t, 0.04);
        lift();
      }
      break;
    }
    case 'cancel': {
      // crossing out quickly: long strokes with tight turns
      const n = 5 + Math.floor(q() * 3);
      for (let i = 0; i <= n; i++) {
        const u = (i % 2 ? 1 : -1) * b.s * (0.75 + q() * 0.2);
        put(u, (i / n - 0.5) * b.s * 0.9, i, 0.05);
        if (i < n) put(u * 1.08, ((i + 0.5) / n - 0.5) * b.s * 0.9, i + 0.5, 0.05);
      }
      break;
    }
    default:
      for (let i = 0; i <= HATCH; i++) along((i / HATCH - 0.5) * b.s * 1.7, (i % 2 ? 1 : -1) * b.s * 0.7 + (q() - 0.5) * 5);
  }
  return pts.filter((p) => p.length);
}

/** Point tests for the score, a band around it (kept free of noise) and the smiley. */
function masks(score: string, width: number, reel = false) {
  return remember(maskCache, `${score}:${width}:${reel}:${window.innerHeight}`, 4, () => makeMasks(score, width, reel));
}
function makeMasks(score: string, width: number, reel: boolean) {
  const { k, cx, cy, height, sx, sy } = frame(width, reel);
  // The smiley keeps a face's proportions: as big as the patch's narrower side allows.
  const fs = Math.min(sx, sy);
  const W = Math.ceil(width);
  const H = Math.ceil(height);
  const make = (draw: (x: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return () => false;
    draw(x);
    const d = x.getImageData(0, 0, W, H).data;
    return (px: number, py: number) => px >= 0 && py >= 0 && px < W && py < H && d[((py | 0) * W + (px | 0)) * 4 + 3] > 100;
  };
  const drawScore = (x: CanvasRenderingContext2D, pen: number) => {
    const chars = [...score];
    const h = 330 * k * Math.min(sy, 1.5);
    const sk = h / 160;
    const w = 100 * sk;
    const gap = 8 * k;
    const total = chars.length * w + (chars.length - 1) * gap;
    const scale = Math.min(1, (300 * k * sx) / total);
    x.lineCap = 'round';
    x.lineJoin = 'round';
    chars.forEach((ch, i) => {
      x.save();
      x.translate(cx - (total * scale) / 2 + i * (w + gap) * scale, cy - (h * scale) / 2 + 6 * k);
      x.scale(sk * scale, sk * scale);
      x.lineWidth = pen / (sk * scale);
      x.stroke(new Path2D(SKELETON[ch] ?? ''));
      x.restore();
    });
  };
  const inScore = make((x) => drawScore(x, (TRIAL.includes('b') || SPARSE ? 56 : 40) * k));
  const nearScore = make((x) => drawScore(x, 74 * k));
  const inSmile = make((x) => {
    // A reel image is a screen tall: its smiley is bolder and spreads down the taller face.
    const ey = reel ? Math.min(sy, 1.5) : fs;
    const er = reel ? 1.25 : 1;
    x.beginPath();
    x.ellipse(cx - 66 * k * fs, cy - 60 * k * ey, 34 * k * fs * er, 50 * k * fs * er, 0, 0, Math.PI * 2);
    x.fill();
    x.beginPath();
    x.ellipse(cx + 66 * k * fs, cy - 60 * k * ey, 34 * k * fs * er, 50 * k * fs * er, 0, 0, Math.PI * 2);
    x.fill();
    x.lineWidth = (reel ? 68 : 50) * k * Math.max(1, fs * 0.9);
    x.lineCap = 'round';
    x.beginPath();
    x.save();
    x.translate(cx, cy - 20 * k * ey);
    x.scale(1, reel ? Math.min(ey, 1.25) : 1);
    x.arc(0, 0, (reel ? 128 : 118) * k * fs, 0.18 * Math.PI, 0.82 * Math.PI);
    x.restore();
    x.stroke();
  });
  // decoy strokes: short random lines, coloured like the score where they are clear of it
  const drand = rng(score.charCodeAt(0) * 977 + width);
  const inDecoy = make((x) => {
    if (!TRIAL.includes('d')) return;
    x.lineWidth = 34 * k;
    x.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const x0 = drand() * width;
      const y0 = drand() * height;
      const a = drand() * Math.PI;
      const l = (60 + drand() * 70) * k;
      x.beginPath();
      x.moveTo(x0, y0);
      x.quadraticCurveTo(x0 + Math.cos(a + 0.6) * l * 0.6, y0 + Math.sin(a + 0.6) * l * 0.6, x0 + Math.cos(a) * l, y0 + Math.sin(a) * l);
      x.stroke();
    }
  });
  return { inScore, nearScore, inSmile, inDecoy };
}

/** Colours of image 2 for `score`, one per blob (without `smile`: the score alone, nothing under blue). */
function revealColours(bs: Blob[], score: string, width: number, seed: number, reel = false, smile = true, scored = true): string[] {
  const { inScore, nearScore, inSmile, inDecoy } = masks(score, width, reel);
  const rand = rng(seed + 101);
  const pick = (a: string[]) => a[Math.floor(rand() * a.length)];
  const hit = (m: (x: number, y: number) => boolean, b: Blob) => {
    let n = 0;
    for (const [dx, dy] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) if (m(b.x + dx * b.s, b.y + dy * b.s)) n++;
    return n >= 3;
  };
  return bs.map((b) => {
    const s = scored && hit(inScore, b);
    const m = smile && hit(inSmile, b);
    // The smiley alone: under red it should look as busy as image 1, so scatter dark-under-red bits.
    // (on the smiley too, in colours dark under both, so its shape leaves no gap under red).
    if (!scored) return rand() < 0.3 ? pick(m ? BOTH : SCORE) : pick(m ? SMILE : NONE);
    if (s && !m && TRIAL.includes('b') && rand() < 0.28) return pick(NONE);
    if (!s && !m && !hit(nearScore, b) && hit(inDecoy, b)) return pick(SCORE);
    if (!s && !m && !hit(nearScore, b)) {
      const z = rand();
      // A reel image keeps blue-filter noise out, so its smiley stands alone.
      if (reel && z < NOISE * 0.45) return pick(SCORE);
      if (reel) return pick(NONE);
      if (z < NOISE * 0.45) return pick(SCORE);
      if (z < NOISE * 0.9) return pick(SMILE);
      if (z < NOISE) return pick(BOTH);
    }
    return pick(s && m ? BOTH : s ? SCORE : m ? SMILE : NONE);
  });
}

/** Image 1: image 2's colours shuffled; most of those that go dark under blue are swapped out. */
function plainColours(reveal: string[], seed: number): string[] {
  const rand = rng(seed + 202);
  const out = reveal.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  const safe = SCORE.concat(NONE);
  return out.map((c) => ((SMILE.includes(c) || BOTH.includes(c)) && rand() > KEEP_DARK ? safe[Math.floor(rand() * safe.length)] : c));
}

/**
 * The scribble drawing: image 1 (shown null) or image 2 for `shown`, then `extra` (whatever was
 * drawn on it, kept through switches).
 */
export function scribbleDrawing(
  seed: number,
  width: number,
  shown: string | null,
  id = uid(),
  extra: Stroke[] = [],
  reel?: { smile: boolean; score?: boolean },
): DrawingBlock | null {
  const strokes = scribbleStrokes(seed, width, shown, reel);
  const count = strokes.length;
  strokes.push(...extra);
  const out = exportDrawing(strokes, width, false);
  if (!out) return null;
  return { id, type: 'drawing', strokes, canvasWidth: width, fullCanvas: true, scribble: { seed, shown, strokes: count, ...(reel && { reel: true, smile: reel.smile, ...(reel.score === false && { score: false }) }) }, ...out };
}

/** The patch's own pen strokes (see scribbleDrawing). */
function scribbleStrokes(seed: number, width: number, shown: string | null, reel?: { smile: boolean; score?: boolean }): Stroke[] {
  const bs = blobs(seed, width, !!reel);
  // Image 1 takes its colour mix from a typical reveal (a 7) whatever is put in later.
  const reveal = revealColours(bs, shown ?? '7', width, seed, !!reel, shown === null || !reel || reel.smile, shown === null || reel?.score !== false);
  const colours = shown === null ? plainColours(reveal, seed) : reveal;
  const strokes: Stroke[] = [];
  bs.forEach((b, i) => {
    for (const points of blobStrokes(b, seed * 31 + i)) strokes.push({ tool: 'pen', color: colours[i], width: b.s * (SPARSE ? 0.42 : 0.34), points });
  });
  return strokes;
}

/**
 * The reel note: a title and thirty screen-sized scribble images. The first touch on the note puts
 * a digit in; see EditorScreen for how the images change while off screen. A reel image is drawn
 * from its seed onto a canvas whenever it is near the screen, so only its size is stored (and the
 * first one's picture, for the list's thumbnail).
 */
export const REEL_IMAGES = 30;
export async function reelNoteBlocks(width: number): Promise<Block[]> {
  const out: Block[] = [{ id: uid(), type: 'text', text: 'New Note' }];
  for (let i = 0; i < REEL_IMAGES; i++) {
    const seed = Math.floor(Math.random() * 1e9);
    const d = i === 0 ? scribbleDrawing(seed, width, null, uid(), [], { smile: false }) : null;
    const height = reelHeight(scribbleStrokes(seed, width, null, { smile: false }));
    out.push({
      id: uid(),
      type: 'drawing',
      strokes: [],
      canvasWidth: width,
      fullCanvas: true,
      src: d?.src ?? '',
      width,
      height,
      scribble: { seed, shown: null, strokes: 0, reel: true, smile: false },
    });
    await new Promise((r) => setTimeout(r)); // one at a time, so the page keeps responding
  }
  out.push({ id: uid(), type: 'text', text: '' });
  return out;
}

/** The height exportDrawing gives these strokes on a full canvas. */
function reelHeight(strokes: Stroke[]): number {
  let maxY = -Infinity;
  for (const s of strokes) for (let i = 1; i < s.points.length; i += 3) maxY = Math.max(maxY, s.points[i] + s.width);
  return Math.max(40, Math.ceil(maxY + 16));
}

/** What a reel image shows: image 1, the score alone, the score with the smiley, or the smiley alone. */
export type ReelState = 'plain' | 'num' | 'full' | 'smile';

/** Draws reel image `b` showing `state` for `digit` onto `canvas` (at twice its CSS size, like exportDrawing). */
export function drawReel(canvas: HTMLCanvasElement, b: DrawingBlock, state: ReelState, digit: number) {
  if (!b.scribble) return;
  const shown = state === 'plain' ? null : String(digit);
  const strokes = scribbleStrokes(b.scribble.seed, b.canvasWidth, shown, { smile: state === 'full' || state === 'smile', score: state !== 'smile' });
  canvas.width = Math.ceil(b.canvasWidth * 2);
  canvas.height = Math.ceil(b.height * 2);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(2, 2);
  drawAll(ctx, strokes);
}

/** Reel images from before they were drawn on the spot: drop the strokes and all but the first picture. */
export function slimReelNote(blocks: Block[]): Block[] {
  let first = true;
  return blocks.map((b) => {
    if (b.type !== 'drawing' || !b.scribble?.reel) return b;
    const keep = first;
    first = false;
    if (!b.strokes.length && (keep || !b.src)) return b;
    return { ...b, strokes: [], src: keep ? b.src : '', scribble: { ...b.scribble, strokes: 0 } };
  });
}

const REEL_WAIT_KEY = 'fake-note:reel-wait';
/** Seconds the reel must rest on one image before it becomes the chosen one. */
export function getReelWait(): number {
  try {
    const v = Number(localStorage.getItem(REEL_WAIT_KEY));
    return v >= 1 && v <= 10 ? v : 3;
  } catch {
    return 3;
  }
}
export function setReelWait(v: number) {
  try {
    localStorage.setItem(REEL_WAIT_KEY, String(v));
  } catch {
    /* private mode: this session only */
  }
}

/** The template: a title and the scribble patch. */
export function scribbleNoteBlocks(width: number): Block[] {
  const d = scribbleDrawing(Math.floor(Math.random() * 1e9), width, null);
  return [{ id: uid(), type: 'text', text: 'New Note' }, ...(d ? [d] : []), { id: uid(), type: 'text', text: '' }];
}

const SWITCH_KEY = 'fake-note:scribble-switch';
/** How image 1 turns into image 2: at once, or fading over a second. */
export type ScribbleSwitch = 'cut' | 'fade';
export function getScribbleSwitch(): ScribbleSwitch {
  try {
    return localStorage.getItem(SWITCH_KEY) === 'fade' ? 'fade' : 'cut';
  } catch {
    return 'cut';
  }
}
export function setScribbleSwitch(v: ScribbleSwitch) {
  try {
    localStorage.setItem(SWITCH_KEY, v);
  } catch {
    /* private mode: this session only */
  }
}

const WHEN_KEY = 'fake-note:scribble-when';
/** With a score read on the list: change after the first tap on the note, or show it straight away. */
export type ScribbleWhen = 'tap' | 'open';
export function getScribbleWhen(): ScribbleWhen {
  try {
    return localStorage.getItem(WHEN_KEY) === 'open' ? 'open' : 'tap';
  } catch {
    return 'tap';
  }
}
export function setScribbleWhen(v: ScribbleWhen) {
  try {
    localStorage.setItem(WHEN_KEY, v);
  } catch {
    /* private mode: this session only */
  }
}

const LAYOUT_KEY = 'fake-note:scribble-layout';
/** TRIAL: the patch as a face-sized oval, or filling the note like the filter note. */
export function getScribbleLayout(): 'face' | 'full' {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'full' ? 'full' : 'face';
  } catch {
    return 'face';
  }
}

const SMILE_WAIT_KEY = 'fake-note:reel-smile-wait';
/** Seconds the reel must stay back on the chosen image before the others take the smiley. */
export function getSmileWait(): number {
  try {
    const v = Number(localStorage.getItem(SMILE_WAIT_KEY));
    return v >= 1 && v <= 10 ? v : 2;
  } catch {
    return 2;
  }
}
export function setSmileWait(v: number) {
  try {
    localStorage.setItem(SMILE_WAIT_KEY, String(v));
  } catch {
    /* private mode: this session only */
  }
}
