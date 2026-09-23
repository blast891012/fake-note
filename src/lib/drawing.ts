import type { Stroke, ToolId } from '../types';

export interface ToolSpec {
  id: ToolId;
  label: string;
  color: string;
  widths: number[];
}

export const TOOLS: ToolSpec[] = [
  { id: 'pen', label: 'Pen', color: '#000000', widths: [2, 3.5, 6] },
  { id: 'monoline', label: 'Monoline', color: '#000000', widths: [1.5, 2.5, 4] },
  { id: 'highlighter', label: 'Highlighter', color: '#ffd60a', widths: [12, 18, 26] },
  { id: 'eraser', label: 'Eraser', color: '#000000', widths: [12, 24, 40] },
  { id: 'pencil', label: 'Pencil', color: '#3a3a3c', widths: [1.5, 2.5, 4] },
  { id: 'fountain', label: 'Fountain Pen', color: '#000000', widths: [2.5, 4, 6] },
];

export const PALETTE = [
  '#000000', '#8e8e93', '#ffffff', '#007aff', '#34c759', '#ffd60a',
  '#ff9500', '#ff3b30', '#af52de', '#ff2d55', '#a2845e', '#5ac8fa',
];

function strokeStyle(ctx: CanvasRenderingContext2D, s: Stroke) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  switch (s.tool) {
    case 'eraser':
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = ctx.fillStyle = '#000';
      break;
    case 'highlighter':
      ctx.globalAlpha = 0.4;
      ctx.lineCap = 'butt';
      break;
    case 'pencil':
      ctx.globalAlpha = 0.8;
      break;
  }
}

function avgPressure(points: number[]): number {
  let sum = 0;
  let n = 0;
  for (let i = 2; i < points.length; i += 3) {
    sum += points[i];
    n++;
  }
  return n ? sum / n : 0.5;
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.points;
  const n = p.length / 3;
  if (!n) return;
  ctx.save();
  strokeStyle(ctx, s);
  const pressureScale = s.tool === 'pen' || s.tool === 'fountain' ? 0.6 + avgPressure(p) * 0.8 : 1;
  ctx.lineWidth = s.width * pressureScale;
  if (n === 1) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 1; i < n - 1; i++) {
    const x = p[i * 3];
    const y = p[i * 3 + 1];
    const mx = (x + p[(i + 1) * 3]) / 2;
    const my = (y + p[(i + 1) * 3 + 1]) / 2;
    ctx.quadraticCurveTo(x, y, mx, my);
  }
  ctx.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]);
  ctx.stroke();
  ctx.restore();
}

export function drawAll(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  for (const s of strokes) drawStroke(ctx, s);
}

export function scaleStrokes(strokes: Stroke[], factor: number): Stroke[] {
  if (factor === 1) return strokes;
  return strokes.map((s) => ({
    ...s,
    width: s.width * factor,
    points: s.points.map((v, i) => (i % 3 === 2 ? v : v * factor)),
  }));
}

const PAD = 16;

/** Canvas y that the exported image starts at (the image top in stroke coordinates). */
export function drawingOriginY(strokes: Stroke[], cropTop = true): number {
  if (!cropTop) return 0;
  let minY = Infinity;
  for (const s of strokes) {
    if (s.tool === 'eraser') continue;
    for (let i = 1; i < s.points.length; i += 3) minY = Math.min(minY, s.points[i] - s.width);
  }
  return Number.isFinite(minY) ? Math.max(0, minY - PAD) : 0;
}

/** Renders strokes to a PNG cropped vertically to the ink. Returns null when nothing visible remains. */
export function exportDrawing(
  strokes: Stroke[],
  canvasWidth: number,
  cropTop = true,
): { src: string; width: number; height: number } | null {
  const ink = strokes.filter((s) => s.tool !== 'eraser');
  if (!ink.length) return null;
  let maxY = -Infinity;
  for (const s of ink) {
    for (let i = 1; i < s.points.length; i += 3) maxY = Math.max(maxY, s.points[i] + s.width);
  }
  const top = drawingOriginY(strokes, cropTop);
  const height = Math.max(40, Math.ceil(maxY + PAD - top));
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(canvasWidth * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.translate(0, -top);
  drawAll(ctx, strokes);
  // Bail out if the eraser removed everything.
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let visible = false;
  for (let i = 3; i < pixels.length; i += 16) {
    if (pixels[i] > 8) {
      visible = true;
      break;
    }
  }
  if (!visible) return null;
  return { src: canvas.toDataURL('image/png'), width: canvasWidth, height };
}

/** Downscale an uploaded image so it fits comfortably in IndexedDB. */
export function loadImageFile(file: File, maxSize = 1600): Promise<{ src: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * scale);
      const h = Math.round(img.naturalHeight * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      resolve({ src: canvas.toDataURL(type, 0.85), width: w, height: h });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unable to load image'));
    };
    img.src = url;
  });
}
