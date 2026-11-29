/**
 * THE WORLD / news-image-20261128
 * Run: node main.ts
 * A completely self-contained newspaper: original vector lettering, illustration,
 * supersampled rasterizer, and PNG writer. No fonts, assets, packages, or network.
 * Editorial text is drawn solely from the competition's supplied headline digest.
 * The Reuters item is explicitly labelled 26 November context, not a new event.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { deflateSync } from 'node:zlib';

type Color = readonly [number, number, number];
type Point = readonly [number, number];
type Glyph = { w: number; d: string; feet?: number[][] };
type TextStyle = { size: number; color?: Color; weight?: number; tracking?: number; serif?: boolean };
const CANVAS_W = 1024, CANVAS_H = 1024, SS = 3;
const BUFFER_W = CANVAS_W * SS, BUFFER_H = CANVAS_H * SS;
const PAPER: Color = [247, 243, 232];
const INK: Color = [28, 43, 45];
const MUTED: Color = [80, 91, 89];
const RED: Color = [162, 55, 39];
const RULE: Color = [164, 164, 148];

// Layout constants for page margins and column positions.
const LEFT = 44;
const RIGHT = 980;
const COL_W = 289;
const GUTTER = 0.7;
const COL = [LEFT, LEFT + COL_W + GUTTER, LEFT + 2 * (COL_W + GUTTER)];
const pixels = new Uint8Array(BUFFER_W * BUFFER_H * 3);
let clip = { left: 0, top: 0, right: BUFFER_W, bottom: BUFFER_H };
for (let i = 0; i < pixels.length; i += 3) pixels.set(PAPER, i);

function rect(x: number, y: number, w: number, h: number, color: Color): void {
  const l = Math.max(clip.left, Math.round(x * SS)), r = Math.min(clip.right, Math.round((x + w) * SS));
  const t = Math.max(clip.top, Math.round(y * SS)), b = Math.min(clip.bottom, Math.round((y + h) * SS));
  for (let py = t; py < b; py++) for (let px = l; px < r; px++) {
    const i = (py * BUFFER_W + px) * 3;
    pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2];
  }
}
function polygon(points: Point[], color: Color): void {
  const ys = points.map(p => p[1] * SS);
  const top = Math.max(clip.top, Math.floor(Math.min(...ys))), bottom = Math.min(clip.bottom - 1, Math.ceil(Math.max(...ys)));
  for (let y = top; y <= bottom; y++) {
    const scan = (y + 0.5) / SS, hits: number[] = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[j], b = points[i];
      if ((a[1] <= scan && b[1] > scan) || (b[1] <= scan && a[1] > scan))
        hits.push((a[0] + (scan - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) * SS);
    }
    hits.sort((a, b) => a - b);
    for (let j = 0; j + 1 < hits.length; j += 2) {
      const l = Math.max(clip.left, Math.ceil(hits[j] - 0.5)), r = Math.min(clip.right - 1, Math.floor(hits[j + 1] - 0.5));
      for (let x = l; x <= r; x++) {
        const i = (y * BUFFER_W + x) * 3;
        pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2];
      }
    }
  }
}
function ellipse(cx: number, cy: number, rx: number, ry: number, color: Color): void {
  const top = Math.max(clip.top, Math.floor((cy - ry) * SS)), bottom = Math.min(clip.bottom, Math.ceil((cy + ry) * SS));
  for (let y = top; y < bottom; y++) {
    const dy = ((y + 0.5) / SS - cy) / ry;
    if (Math.abs(dy) > 1) continue;
    const dx = rx * Math.sqrt(1 - dy * dy);
    rect(cx - dx, y / SS, dx * 2, 1 / SS, color);
  }
}
function line(x1: number, y1: number, x2: number, y2: number, width: number, color: Color, round = true): void {
  const dx = x2 - x1, dy = y2 - y1, length = Math.hypot(dx, dy);
  if (length === 0) { ellipse(x1, y1, width / 2, width / 2, color); return; }
  const nx = -dy / length * width / 2, ny = dx / length * width / 2;
  polygon([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], color);
  if (round) { ellipse(x1, y1, width / 2, width / 2, color); ellipse(x2, y2, width / 2, width / 2, color); }
}
function path(points: Point[], width: number, color: Color): void {
  for (let i = 1; i < points.length; i++) line(...points[i - 1], ...points[i], width, color);
}

// Original centerline alphabets. Coordinates use a ten-unit cap height; lowercase
// has a seven-unit x-height and real ascenders/descenders, not scaled capitals.
const font: Record<string, Glyph> = {
  ' ': { w: 3.6, d: '' },
  A: { w: 8, d: 'M0 10 L4 0 L8 10 M1.6 6.2 L6.4 6.2', feet: [[0,10],[8,10]] },
  B: { w: 6.9, d: 'M0 10 L0 0 L3.6 0 C7.6 0 7.6 4.7 3.5 4.7 L0 4.7 M3.5 4.7 C8.3 4.7 8.3 10 3.5 10 L0 10', feet: [[0,0],[0,10]] },
  C: { w: 7.3, d: 'M7.1 1.3 C5.7 -0.6 0 -1 0 5 C0 11 5.7 10.6 7.1 8.7' },
  D: { w: 7.3, d: 'M0 10 L0 0 L2.5 0 C9.2 0 9.2 10 2.5 10 Z', feet: [[0,0],[0,10]] },
  E: { w: 6.1, d: 'M6.1 0 L0 0 L0 10 L6.1 10 M0 4.8 L5 4.8', feet: [[0,0],[0,10]] },
  F: { w: 6.1, d: 'M6.1 0 L0 0 L0 10 M0 4.8 L5 4.8', feet: [[0,0],[0,10]] },
  G: { w: 7.8, d: 'M7.1 1.3 C5.7 -0.6 0 -1 0 5 C0 11 5.7 10.6 7.4 8.6 L7.4 5.6 L4.5 5.6' },
  H: { w: 7.2, d: 'M0 0 L0 10 M7.2 0 L7.2 10 M0 4.8 L7.2 4.8', feet: [[0,0],[0,10],[7.2,0],[7.2,10]] },
  I: { w: 2.4, d: 'M1.2 0 L1.2 10', feet: [[1.2,0],[1.2,10]] },
  J: { w: 5.5, d: 'M5.5 0 L5.5 7.5 C5.5 11 -0.2 11 0 7.6', feet: [[5.5,0]] },
  K: { w: 7.1, d: 'M0 0 L0 10 M7 0 L0 6.3 M2.7 3.9 L7.1 10', feet: [[0,0],[0,10],[7,0],[7.1,10]] },
  L: { w: 5.9, d: 'M0 0 L0 10 L5.9 10', feet: [[0,0],[0,10]] },
  M: { w: 9, d: 'M0 10 L0 0 L4.5 7.5 L9 0 L9 10', feet: [[0,0],[0,10],[9,0],[9,10]] },
  N: { w: 7.3, d: 'M0 10 L0 0 L7.3 10 L7.3 0', feet: [[0,0],[0,10],[7.3,0],[7.3,10]] },
  O: { w: 7.8, d: 'M3.9 0 C-1.3 0 -1.3 10 3.9 10 C9.1 10 9.1 0 3.9 0 Z' },
  P: { w: 6.7, d: 'M0 10 L0 0 L3.3 0 C7.9 0 7.9 5.1 3.3 5.1 L0 5.1', feet: [[0,0],[0,10]] },
  Q: { w: 7.8, d: 'M3.9 0 C-1.3 0 -1.3 10 3.9 10 C9.1 10 9.1 0 3.9 0 Z M4.9 7.4 L8.4 11' },
  R: { w: 7.1, d: 'M0 10 L0 0 L3.3 0 C7.9 0 7.9 5.1 3.3 5.1 L0 5.1 M3.3 5.1 L7.1 10', feet: [[0,0],[0,10],[7.1,10]] },
  S: { w: 6.9, d: 'M6.6 1 C4.7 -0.9 0 -0.1 0 2.6 C0 5.5 6.9 4.1 6.9 7.4 C6.9 10.5 2.1 11 -0.1 8.9' },
  T: { w: 7.6, d: 'M0 0 L7.6 0 M3.8 0 L3.8 10', feet: [[3.8,10]] },
  U: { w: 7.2, d: 'M0 0 L0 6.9 C0 11.1 7.2 11.1 7.2 6.9 L7.2 0', feet: [[0,0],[7.2,0]] },
  V: { w: 7.8, d: 'M0 0 L3.9 10 L7.8 0', feet: [[0,0],[7.8,0]] },
  W: { w: 11.2, d: 'M0 0 L2.8 10 L5.6 2.7 L8.4 10 L11.2 0', feet: [[0,0],[11.2,0]] },
  X: { w: 7.3, d: 'M0 0 L7.3 10 M7.3 0 L0 10', feet: [[0,0],[0,10],[7.3,0],[7.3,10]] },
  Y: { w: 7.7, d: 'M0 0 L3.85 5.4 L7.7 0 M3.85 5.4 L3.85 10', feet: [[0,0],[7.7,0],[3.85,10]] },
  Z: { w: 7, d: 'M0 0 L7 0 L0 10 L7 10' },
  a: { w: 5.8, d: 'M5.8 3 L5.8 10 M5.8 4.2 C3.5 1.1 0 3.1 0 6.6 C0 10.4 3.8 11.2 5.8 8.5' },
  b: { w: 5.8, d: 'M0 0 L0 10 M0 4.5 C2.4 1.2 5.8 3.1 5.8 6.5 C5.8 10 2.4 11.5 0 8.5' },
  c: { w: 5.4, d: 'M5.4 3.8 C3.3 1.5 0 3.2 0 6.5 C0 10 3.3 11.4 5.4 9.2' },
  d: { w: 5.8, d: 'M5.8 0 L5.8 10 M5.8 4.5 C3.4 1.2 0 3.1 0 6.5 C0 10 3.4 11.5 5.8 8.5' },
  e: { w: 5.7, d: 'M0.1 6 L5.7 6 C5.7 1.5 0 1.9 0 6.5 C0 10.3 3.4 11 5.5 9.1' },
  f: { w: 3.8, d: 'M1.1 10 L1.1 2 C1.1 -0.3 2.8 -0.5 4 0.3 M0 3.2 L3.6 3.2' },
  g: { w: 5.8, d: 'M5.8 3 L5.8 10.8 C5.8 14.2 2 14.5 0.5 12.7 M5.8 4.4 C3.4 1.2 0 3.1 0 6.5 C0 10 3.4 11.4 5.8 8.4' },
  h: { w: 5.6, d: 'M0 0 L0 10 M0 5 C1.6 2.1 5.6 2 5.6 5.5 L5.6 10' },
  i: { w: 1.3, d: 'M0.65 3.2 L0.65 10 M0.65 0.2 L0.65 0.35' },
  j: { w: 2.2, d: 'M1.6 3.2 L1.6 11.2 C1.6 13.5 0.4 14 -1 13.2 M1.6 0.2 L1.6 0.35' },
  k: { w: 5.6, d: 'M0 0 L0 10 M5.3 3 L0 7 M2.5 5.1 L5.6 10' },
  l: { w: 1.5, d: 'M0.5 0 L0.5 10 L1.5 10' },
  m: { w: 9.2, d: 'M0 3 L0 10 M0 5 C1.2 2.1 4.6 2.1 4.6 5 L4.6 10 M4.6 5 C5.8 2.1 9.2 2.1 9.2 5 L9.2 10' },
  n: { w: 5.6, d: 'M0 3 L0 10 M0 5 C1.6 2.1 5.6 2 5.6 5.5 L5.6 10' },
  o: { w: 5.9, d: 'M2.95 3 C-1 3 -1 10 2.95 10 C6.9 10 6.9 3 2.95 3 Z' },
  p: { w: 5.8, d: 'M0 3 L0 13.7 M0 4.5 C2.4 1.2 5.8 3.1 5.8 6.5 C5.8 10 2.4 11.5 0 8.5' },
  q: { w: 5.8, d: 'M5.8 3 L5.8 13.7 M5.8 4.5 C3.4 1.2 0 3.1 0 6.5 C0 10 3.4 11.5 5.8 8.5' },
  r: { w: 3.9, d: 'M0 3 L0 10 M0 5.2 C0.8 3 2.6 2.5 3.9 3.2' },
  s: { w: 5.1, d: 'M4.9 3.7 C3.5 2.3 0 2.8 0 4.8 C0 7 5.1 5.8 5.1 8.2 C5.1 10.5 1.5 10.6 0 9.3' },
  t: { w: 3.9, d: 'M1.2 0.6 L1.2 8.3 C1.2 10.2 2.8 10.4 3.9 9.7 M0 3.2 L3.9 3.2' },
  u: { w: 5.6, d: 'M0 3 L0 7.5 C0 10.8 4 11 5.6 8 M5.6 3 L5.6 10' },
  v: { w: 5.9, d: 'M0 3 L2.95 10 L5.9 3' },
  w: { w: 8.7, d: 'M0 3 L2 10 L4.35 4.3 L6.7 10 L8.7 3' },
  x: { w: 5.6, d: 'M0 3 L5.6 10 M5.6 3 L0 10' },
  y: { w: 5.9, d: 'M0 3 L3 10 M5.9 3 L2 12.2 C1.5 13.6 0.7 14 -0.3 13.6' },
  z: { w: 5.3, d: 'M0 3 L5.3 3 L0 10 L5.3 10' },
  '0': { w: 6.3, d: 'M3.15 0 C-1.05 0 -1.05 10 3.15 10 C7.35 10 7.35 0 3.15 0 Z' },
  '1': { w: 3.7, d: 'M0 2 L2.3 0 L2.3 10 M0 10 L3.7 10' },
  '2': { w: 6.2, d: 'M0 1.7 C1.4 -1 6.2 -0.4 6.2 2.7 C6.2 5 2 6.6 0 10 L6.2 10' },
  '3': { w: 6.1, d: 'M0 1 C2.4 -1.1 6.1 0 6.1 2.5 C6.1 4.5 4 4.9 2.5 4.9 M2.5 4.9 C7.3 4.6 7.4 10 3.2 10 C1.6 10 0.5 9.5 0 8.8' },
  '4': { w: 6.6, d: 'M5.1 10 L5.1 0 L0 7 L6.6 7' },
  '5': { w: 6.1, d: 'M6 0 L0.5 0 L0 4.7 C4.1 3.2 6.5 5 6.1 7.5 C5.7 10.6 2 10.7 0 9' },
  '6': { w: 6.2, d: 'M5.7 0.6 C2.3 -1.4 0 1.7 0 6.5 C0 11.2 6.2 11.2 6.2 7.4 C6.2 3.7 1.5 3.4 0.1 6.2' },
  '7': { w: 6.2, d: 'M0 0 L6.2 0 L1.4 10' },
  '8': { w: 6.2, d: 'M3.1 0 C-0.9 0 -0.9 4.7 3.1 4.7 C7.2 4.7 7.2 10 3.1 10 C-1 10 -1 4.7 3.1 4.7 C7.1 4.7 7.1 0 3.1 0 Z' },
  '9': { w: 6.2, d: 'M0.5 9.4 C3.9 11.4 6.2 8.3 6.2 3.5 C6.2 -1.2 0 -1.2 0 2.6 C0 6.3 4.7 6.6 6.1 3.8' },
  '.': { w: 1.4, d: 'M0.7 9.8 L0.7 10' },
  ',': { w: 1.6, d: 'M1.1 9.6 L0.2 11.6' },
  ':': { w: 1.4, d: 'M0.7 3.2 L0.7 3.4 M0.7 9.6 L0.7 9.8' },
  ';': { w: 1.6, d: 'M0.9 3.2 L0.9 3.4 M1.1 9.6 L0.2 11.6' },
  "'": { w: 1.4, d: 'M0.9 0 L0.4 2' },
  '-': { w: 3.8, d: 'M0 5.5 L3.8 5.5' },
  '/': { w: 4.4, d: 'M0 10 L4.4 0' },
  '&': { w: 8, d: 'M7.8 5.3 C7.1 10.9 0 11.7 0 7.6 C0 4.7 5.6 3.8 5.6 1.9 C5.6 -0.8 1 -0.6 1 2.1 C1 4 4.8 7.5 8 10' },
  '+': { w: 5.6, d: 'M0 5 L5.6 5 M2.8 2.2 L2.8 7.8' },
};

const outlineCache = new Map<string, Point[][]>();
function outlines(d: string): Point[][] {
  const cached = outlineCache.get(d); if (cached) return cached;
  const tokens = d.match(/[MLCQZ]|-?\d*\.?\d+/g) ?? [];
  const result: Point[][] = []; let i = 0, x = 0, y = 0, current: Point[] = [];
  const number = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const op = tokens[i++];
    if (op === 'M') { current = [[x = number(), y = number()]]; result.push(current); }
    else if (op === 'L') current.push([x = number(), y = number()]);
    else if (op === 'Z') { if (current.length) { current.push(current[0]); [x, y] = current[0]; } }
    else if (op === 'C') {
      const x0 = x, y0 = y, a = number(), b = number(), c = number(), d1 = number(), ex = number(), ey = number();
      for (let k = 1; k <= 18; k++) {
        const t = k / 18, u = 1 - t;
        current.push([u*u*u*x0 + 3*u*u*t*a + 3*u*t*t*c + t*t*t*ex, u*u*u*y0 + 3*u*u*t*b + 3*u*t*t*d1 + t*t*t*ey]);
      }
      x = ex; y = ey;
    } else if (op === 'Q') {
      const x0 = x, y0 = y, a = number(), b = number(), ex = number(), ey = number();
      for (let k = 1; k <= 14; k++) { const t = k / 14, u = 1 - t; current.push([u*u*x0 + 2*u*t*a + t*t*ex, u*u*y0 + 2*u*t*b + t*t*ey]); }
      x = ex; y = ey;
    } else throw new Error(`Bad original glyph command: ${op}`);
  }
  outlineCache.set(d, result); return result;
}
function glyph(c: string): Glyph {
  const g = font[c]; if (!g) throw new Error(`Missing glyph ${JSON.stringify(c)}`); return g;
}
function measure(text: string, style: TextStyle): number {
  const tracking = style.tracking ?? style.size * 0.16;
  return [...text].reduce((sum, c) => sum + glyph(c).w * style.size / 10 + tracking, 0) - (text.length ? tracking : 0);
}
type LayoutBox = { label: string; x: number; y: number; w: number; h: number };
const textBounds: LayoutBox[] = [];
const reservedBounds: LayoutBox[] = [];
function intersects(a: LayoutBox, b: LayoutBox): boolean {
  return Math.min(a.x+a.w,b.x+b.w) > Math.max(a.x,b.x) && Math.min(a.y+a.h,b.y+b.h) > Math.max(a.y,b.y);
}
function divider(label: string, x: number, y: number, w: number, h: number, color: Color): void {
  reservedBounds.push({label,x,y,w,h});
  rect(x,y,w,h,color);
}
function validateTextGeometry(): void {
  for (let i=0; i<textBounds.length; i++) {
    const a = textBounds[i];
    if (a.x < 0 || a.y < 0 || a.x+a.w > CANVAS_W || a.y+a.h > CANVAS_H) throw new Error(`Clipped lettering: ${a.label}`);
    for (let j=0; j<i; j++) {
      const b = textBounds[j];
      if (intersects(a,b)) throw new Error(`Overlapping text: ${a.label} / ${b.label}`);
    }
    for (const b of reservedBounds) {
      if (intersects(a,b)) throw new Error(`Text touches a graphic or rule: ${a.label} / ${b.label}`);
    }
  }
}
function text(value: string, x: number, y: number, style: TextStyle): number {
  const size = style.size, color = style.color ?? INK, weight = style.weight ?? size * 0.075;
  const tracking = style.tracking ?? size * 0.16;
  const width = measure(value, style);
  if (x - weight < 0 || y - weight < 0 || x + width + weight > CANVAS_W || y + size * 1.42 + weight > CANVAS_H)
    throw new Error(`Text outside the page: ${value}`);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const include = (px: number, py: number, radius: number) => {
    minX = Math.min(minX,px-radius); minY = Math.min(minY,py-radius);
    maxX = Math.max(maxX,px+radius); maxY = Math.max(maxY,py+radius);
  };
  let cx = x;
  for (const c of value) {
    const g = glyph(c);
    for (const contour of outlines(g.d)) {
      const pts: Point[] = contour.map(([gx, gy]) => [cx + gx * size / 10, y + gy * size / 10]);
      for (const [px,py] of pts) include(px,py,weight/2);
      if (style.serif) {
        // Thick stems and fine crossbars give the display face a print-like contrast.
        for (let i=1;i<pts.length;i++) {
          const a=pts[i-1], b=pts[i], len=Math.hypot(b[0]-a[0],b[1]-a[1]);
          const contrast=len ? 0.43+0.57*Math.abs(b[1]-a[1])/len : 1;
          line(...a,...b,weight*contrast,color);
        }
      } else path(pts, weight, color);
    }
    if (style.serif) for (const [gx, gy] of g.feet ?? []) {
      const px = cx + gx * size / 10, py = y + gy * size / 10;
      line(px - size * 0.09, py, px + size * 0.09, py, weight * 0.44, color, false);
      include(px-size*0.09,py,weight*0.22); include(px+size*0.09,py,weight*0.22);
    }
    cx += g.w * size / 10 + tracking;
  }
  if (Number.isFinite(minX)) textBounds.push({label:value,x:minX,y:minY,w:maxX-minX,h:maxY-minY});
  return width;
}
function rightText(value: string, right: number, y: number, style: TextStyle): void {
  text(value, right - measure(value, style), y, style);
}
function paragraph(value: string, x: number, y: number, width: number, style: TextStyle, leading: number, bottom: number): number {
  const words = value.split(/\s+/); const lines: string[] = []; let current = '';
  for (const word of words) {
    if (measure(word, style) > width) throw new Error(`Word exceeds column: ${word}`);
    const next = current ? `${current} ${word}` : word;
    if (current && measure(next, style) > width) { lines.push(current); current = word; }
    else current = next;
  }
  if (current) lines.push(current);
  const lastBottom = y + (lines.length - 1) * leading + style.size * 1.4;
  if (lastBottom > bottom) throw new Error(`Copy exceeds allotted box (${lastBottom} > ${bottom}): ${value}`);
  lines.forEach((s, i) => text(s, x, y + i * leading, style));
  return lastBottom;
}
function rule(y: number, color: Color = INK, thickness = 1, left = LEFT, right = RIGHT): void {
  divider(`Horizontal rule at ${y}`,left,y,right-left,thickness,color);
}

// An original flat-vector editorial illustration: a clearing coastal storm,
// utility lines, flooded streets, and a repair truck. It is not a news photograph.
function stormIllustration(x: number, y: number, w: number, h: number): void {
  reservedBounds.push({label:'Lead illustration',x,y,w,h});
  // Clouds and cables deliberately extend past the crop. Clip every primitive so
  // they can never intrude on the deck, caption, neighboring copy, or page margin.
  const previousClip = clip;
  clip = {left:Math.round(x*SS),top:Math.round(y*SS),right:Math.round((x+w)*SS),bottom:Math.round((y+h)*SS)};
  const sx = w / 604, sy = h / 200;
  const P = (a: number, b: number): Point => [x + a * sx, y + b * sy];
  const box = (a: number, b: number, c: number, d: number, color: Color) => rect(x + a*sx, y + b*sy, c*sx, d*sy, color);
  const poly = (points: Point[], color: Color) => polygon(points.map(p => P(...p)), color);
  const seg = (a: number, b: number, c: number, d: number, sw: number, color: Color) => line(...P(a,b), ...P(c,d), sw*sx, color);
  const oval = (a: number, b: number, c: number, d: number, color: Color) => ellipse(...P(a,b), c*sx, d*sy, color);
  const sky: Color = [198, 216, 209], cloud: Color = [115, 150, 151], dark: Color = [41, 77, 82];
  const water: Color = [139, 177, 174], pale: Color = [222, 229, 212], warm: Color = [207, 137, 76];
  box(0,0,604,200,sky);
  oval(495,51,31,31,[233,194,116]);
  for (const [a,b,c,d] of [[458,12,452,4],[535,26,545,21],[532,63,544,68],[495,10,495,1]]) seg(a,b,c,d,1.4,warm);
  // A broad cloud bank leaves a clear patch above the eastern horizon.
  oval(47,23,94,35,cloud); oval(157,9,100,43,cloud); oval(266,12,77,28,cloud);
  poly([[0,0],[332,0],[332,24],[288,42],[213,37],[151,51],[54,46],[0,50]],cloud);
  for (let i = 0; i < 18; i++) { const a = 16 + i * 18; seg(a,61 + i%3*9,a-8,77+i%3*9,0.8,[153,180,176]); }
  // Far shoreline and a few low buildings, deliberately not a specific city.
  poly([[0,124],[72,118],[131,123],[199,107],[258,116],[318,109],[372,117],[425,110],[484,119],[548,112],[604,119],[604,151],[0,151]], [161,185,176]);
  for (const [a,b,c,d] of [[341,87,18,44],[363,96,28,35],[399,80,20,51],[425,97,30,34],[467,89,23,42],[501,99,37,32],[548,80,17,51]]) box(a,b,c,d,[143,169,161]);
  box(0,143,604,57,water);
  // Homes on the recovering shore.
  box(29,113,83,49,pale); poly([[20,115],[70,78],[122,115]],dark);
  box(47,125,13,17,cloud); box(79,125,13,17,cloud); box(62,143,18,24,dark);
  box(127,121,81,44,[213,209,183]); poly([[118,122],[165,91],[218,122]], [75,107,105]);
  box(140,133,13,15,dark); box(179,133,13,15,dark); box(161,143,12,22,cloud);
  box(48,92,10,12,dark);
  // A road raised above the flooded foreground.
  poly([[230,155],[604,147],[604,177],[224,177]], [100,127,122]);
  for (let i=0; i<5; i++) seg(264+i*68,166,291+i*68,165,1.3,pale);
  // Utility poles, braces, insulators, and gently hanging cables.
  seg(274,50,274,168,5,dark); seg(246,61,302,61,4,dark); seg(274,86,250,63,2,dark); seg(274,86,298,63,2,dark);
  seg(550,41,550,156,4,dark); seg(528,51,572,51,3,dark);
  for (const a of [251,268,294]) { seg(a,56,a,64,2,dark); box(a-3,53,6,4,pale); }
  for (const a of [532,547,568]) { seg(a,47,a,54,2,dark); box(a-2,44,4,3,pale); }
  function cable(a: number,b: number,c: number,d: number,sag: number): void {
    const points: Point[]=[];
    for(let k=0;k<=40;k++){const t=k/40; points.push(P(a+(c-a)*t,b+(d-b)*t+4*sag*t*(1-t)));}
    path(points,0.9*sx,dark);
  }
  cable(0,38,251,57,26); cable(0,50,268,57,22); cable(294,57,568,48,27); cable(268,57,547,48,24); cable(568,48,604,47,4);
  // Small repair vehicle and its amber warning lamp.
  box(376,133,51,25,warm); poly([[427,139],[449,139],[461,151],[461,160],[427,160]],warm);
  poly([[433,142],[446,142],[454,151],[433,151]],pale); box(371,156,94,6,dark);
  oval(391,162,8,8,dark); oval(446,162,8,8,dark); oval(391,162,3,3,pale); oval(446,162,3,3,pale);
  box(390,128,12,5,[224,177,93]);
  seg(391,135,418,135,1.2,[246,224,179]); seg(384,139,384,152,1.2,[246,224,179]);
  // Broken reflections and ripples keep the water graphic rather than photographic.
  for (const [a,b,c] of [[17,180,86],[105,187,45],[202,184,81],[308,192,59],[411,182,44],[490,190,83],[50,196,71],[538,179,45]]) seg(a,b,a+c,b,1.2,[185,207,194]);
  seg(274,176,274,195,2.5,[107,149,146]);
  // A restrained frame keeps the illustration precisely inside its column.
  rect(x,y,w,0.6,RULE); rect(x,y+h-0.6,w,0.6,RULE);
  clip = previousClip;
}

function compose(): void {
  const small: TextStyle = { size: 10.2, tracking: 1.5, weight: 0.85 };
  text('SATURDAY',44,29,{...small,color:RED});
  rightText('WORLD NEWS / ONE DAY / ONE PAGE',980,29,small);
  rule(49,INK,1.2);
  // The date is literally spelled out within the masthead, not just in metadata.
  // Larger letterforms with tighter spacing create a more cohesive wordmark.
  text('THE WORLD',51,67,{size:79,weight:6.6,tracking:5.2,serif:true});
  // A small engraved-style globe balances the masthead without a font asset.
  const globe: Point[] = [];
  for(let k=0;k<=96;k++){const t=k/96*Math.PI*2; globe.push([672+31*Math.cos(t),107+31*Math.sin(t)]);}
  path(globe,1.1,INK);
  for(const radius of [12,23]) {
    const meridian: Point[]=[];
    for(let k=0;k<=96;k++){const t=k/96*Math.PI*2; meridian.push([672+radius*Math.cos(t),107+31*Math.sin(t)]);}
    path(meridian,0.6,MUTED);
  }
  line(641,107,703,107,0.65,MUTED);
  line(645,92,699,92,0.65,MUTED); line(645,122,699,122,0.65,MUTED);
  reservedBounds.push({label:'Masthead globe',x:640,y:75,w:64,h:64});
  divider('Masthead date separator',734,68,1,76,RULE);
  text('28 NOVEMBER 2026',757,77,{size:14.4,weight:1.2,tracking:0.9});
  text('THE SATURDAY EDITION',757,106,{size:9.8,tracking:0.85,weight:0.8,color:MUTED});
  text('COMPILED BY THE WORLD DESK',757,129,{size:8.3,tracking:0.45,weight:0.7,color:MUTED});
  rule(160,INK,3); rule(167,INK,0.8);

  text('01 / UNITED STATES',LEFT,191,{size:11.7,weight:1.05,tracking:1.55,color:RED});
  rightText('WEATHER & RECOVERY',RIGHT,191,{size:10.5,weight:0.85,tracking:1.15,color:MUTED});
  text('EAST COAST',LEFT+6,223,{size:62,weight:4.9,tracking:3.3,serif:true});
  text('PICKS UP THE PIECES',LEFT+5,298,{size:45,weight:3.1,tracking:2.35,serif:true});
  // This quiet side note gives the lead headline a full-width editorial balance.
  divider('Lead side-note separator',799,224,3,111,RED);
  text('AFTER',820,230,{size:22,weight:1.45,tracking:1.8,color:RED});
  text('THANKSGIVING',820,269,{size:12.1,weight:1.0,tracking:0.75,color:RED});
  text('THE CLEANUP CONTINUES',820,310,{size:8.2,weight:0.7,tracking:0.55,color:MUTED});
  text('Power returns after the Thanksgiving storm;',LEFT+2,365,{size:19.2,weight:1.3,tracking:1.25});
  text('travel disruptions ease as the cleanup advances.',LEFT+2,397,{size:19.2,weight:1.3,tracking:1.25});

  stormIllustration(LEFT,441,604,190);
  text('ILLUSTRATION / THE EAST COAST AFTER THE STORM',LEFT,645,{size:8.1,weight:0.7,tracking:0.75,color:MUTED});
  divider('Lead copy gutter',669,441,GUTTER,217,RULE);
  paragraph('Heavy rain is easing after the Thanksgiving storm soaked the U.S. East Coast, leaving hundreds of thousands without power. Electricity is being restored as cleanup advances and travel disruptions ease.',691,444,COL_W,
    {size:14.6,weight:1.05,tracking:1.08},23.2,626);
  text('ABC NEWS / GMA',691,641,{size:9.2,weight:0.8,tracking:1,color:RED});

  rule(680,INK,1.5);
  const columns = COL;
  divider('Middle East column gutter',344,702,GUTTER,262,RULE);
  divider('Kuwait column gutter',666,702,GUTTER,262,RULE);
  // Repeated short accent rules and fine headline rules make each brief distinct.
  for (const x of columns) { rule(724,RED,1.7,x,x+42); rule(811,RULE,0.65,x,x+COL_W); }
  const labelStyle: TextStyle = {size:10.5,weight:0.9,tracking:1.0,color:RED};
  const titleStyle: TextStyle = {size:25.3,weight:1.85,tracking:1.2,serif:true};
  const bodyStyle: TextStyle = {size:13.6,weight:1.02,tracking:0.94};
  text('02 / MIDDLE EAST',COL[0],704,labelStyle);
  text('ISRAEL ON',COL[0]+1,737,titleStyle);
  text('HIGH ALERT',COL[0]+1,774,titleStyle);
  paragraph("Israel's military is on high alert for a possible Iranian attack. The Jerusalem Post reports that the alert comes amid coordination with U.S. Central Command.",COL[0],824,COL_W,bodyStyle,21.5,938);
  text('THE JERUSALEM POST',COL[0],953,{size:8.5,weight:0.75,tracking:0.8,color:MUTED});

  text('03 / DEFENCE & AI',370,704,labelStyle);
  text('AI JOINS A',371,737,titleStyle);
  text('CYBER DRILL',371,774,titleStyle);
  paragraph('A joint Israel-U.S. military cyber defence exercise incorporates artificial intelligence. NDTV reports this is the first time the partners have integrated AI into the drill.',370,824,COL_W,bodyStyle,21.5,938);
  text('NDTV / WORLD NEWS',370,953,{size:8.5,weight:0.75,tracking:0.8,color:MUTED});

  text('04 / KUWAIT',692,704,labelStyle);
  rightText('26 NOV CONTEXT',RIGHT,705,{size:8.0,weight:0.75,tracking:0.7,color:MUTED});
  text('TWO ITALIANS',693,737,{...titleStyle,size:23.2,tracking:0.95});
  text('KILLED IN ATTACK',693,774,{...titleStyle,size:20.5,tracking:0.8});
  paragraph('An attack on a site in Kuwait killed two Italians, according to a Reuters report dated 26 November. Iran denied involvement in the incident.',692,824,COL_W,bodyStyle,21.5,938);
  text('REUTERS / 26 NOVEMBER',692,953,{size:8.5,weight:0.75,tracking:0.8,color:MUTED});

  rule(975,INK,1.5); rule(980,INK,0.55);
  text('28 NOVEMBER 2026',LEFT,993,{size:8.5,weight:0.8,tracking:1.05});
  rightText('THE WORLD DESK / HEADLINE DIGEST / 01',RIGHT,993,{size:8.2,weight:0.75,tracking:0.85,color:MUTED});
}

// Minimal RGB PNG encoder, written here: filter 0 scanlines, standard CRC-32,
// IHDR/IDAT/IEND chunks, and Node's built-in DEFLATE. No image-library dependency.
function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit=0;bit<8;bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(name: string, data: Uint8Array): Buffer {
  const type = Buffer.from(name,'ascii'), content = Buffer.concat([type,data]);
  const head = Buffer.alloc(4), tail = Buffer.alloc(4);
  head.writeUInt32BE(data.length); tail.writeUInt32BE(crc32(content));
  return Buffer.concat([head,content,tail]);
}
function encodePNG(): Buffer {
  const raw = Buffer.alloc(CANVAS_H * (CANVAS_W*3 + 1));
  for (let y=0;y<CANVAS_H;y++) for(let x=0;x<CANVAS_W;x++) {
    const dst = y*(CANVAS_W*3+1)+1+x*3;
    for(let c=0;c<3;c++) {
      let sum=0;
      for(let yy=0;yy<SS;yy++) for(let xx=0;xx<SS;xx++) sum += pixels[(((y*SS+yy)*BUFFER_W+x*SS+xx)*3)+c];
      raw[dst+c] = Math.round(sum/(SS*SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(CANVAS_W,0); ihdr.writeUInt32BE(CANVAS_H,4); ihdr[8]=8; ihdr[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}

compose();
validateTextGeometry();
const png = encodePNG();
if (CANVAS_W>1024 || CANVAS_H>1024 || png.length>1024*1024) throw new Error('Competition output limit exceeded');
const dir = resolve(process.env.MAKEFUN_OUTPUT_DIR || './out');
mkdirSync(dir,{recursive:true});
const destination = join(dir,'entry.png');
writeFileSync(destination,png);
console.log(`Wrote ${destination} | ${CANVAS_W}x${CANVAS_H} | ${png.length} bytes | ${textBounds.length} checked text lines | ${reservedBounds.length} protected graphic regions`);
