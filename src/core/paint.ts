// The one painter. Editor, thumbnails, slideshow, pictures, videos and (through SvgContext) SVG and PDF all draw here,
// so what you see is what you download.
import { getStroke } from 'perfect-freehand';
import { pose } from './animate.ts';
import { drawChart } from './charts.ts';
import { lineCurve } from './geometry.ts';
import type { Adjust, Crop, DrawEl, El, Fill, GridEl, ImageEl, LineEl, Page, Shadow, ShapeEl, Stroke, TableEl, TextBody, TextEl, VideoEl } from './model.ts';
import { FRAMES, SHAPES, tracePath } from './shapes.ts';
import { SvgContext } from './svg.ts';
import { type Measurer, bend, cellBody, cssFont, layoutText } from './text.ts';
import { mix, withAlpha } from './util.ts';

export type Ctx = CanvasRenderingContext2D;
export interface Pic { img: CanvasImageSource; w: number; h: number }
export interface Env {
  /** Target pixels per design pixel. Shadows ignore the canvas transform, and pictures choose their resolution with it. */
  scale: number;
  measure: Measurer;
  /** A picture with its corrections; `need` is how many pixels wide the whole picture would show. Null while loading. */
  picture(src: string, adjust: Adjust | undefined, need: number): Pic | null;
  graphic(src: string, colors?: Record<string, string>): Pic | null;
  frame?(e: VideoEl, time: number): Pic | null;
  canvas(w: number, h: number): Ctx;
  /** Seconds into the page. Undefined: everything in place, no movement. */
  time?: number;
  /** Editor only: draw what empty frames are waiting for. */
  hints?: boolean;
  /** Element drawn elsewhere (text being typed). */
  skip?: string;
}

const NONE = '#00000000';
const asSvg = (c: unknown) => (c instanceof SvgContext ? c : null);

export function setFill(c: Ctx, f: Fill, w: number, h: number) {
  if (typeof f === 'string') { c.fillStyle = f || NONE; return; }
  let g: CanvasGradient;
  if (f.kind === 'radial') g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
  else { // same angles as CSS: 180 = top to bottom
    const a = ((f.angle - 90) * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), k = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    g = c.createLinearGradient(w / 2 - dx * k, h / 2 - dy * k, w / 2 + dx * k, h / 2 + dy * k);
  }
  for (const [at, color] of f.stops) g.addColorStop(at, color);
  c.fillStyle = g;
}
function shade(c: Ctx, s: Shadow | undefined, env: Env) {
  if (!s) return;
  c.shadowColor = s.color; c.shadowBlur = s.blur * env.scale; c.shadowOffsetX = s.x * env.scale; c.shadowOffsetY = s.y * env.scale;
}
const unshade = (c: Ctx) => { c.shadowColor = NONE; c.shadowBlur = c.shadowOffsetX = c.shadowOffsetY = 0; };
function setStroke(c: Ctx, s: Stroke) {
  c.strokeStyle = s.color; c.lineWidth = s.width; c.lineJoin = 'round';
  c.lineCap = s.dash === 'dot' ? 'round' : 'butt';
  c.setLineDash(s.dash === 'dash' ? [s.width * 3.5, s.width * 2.5] : s.dash === 'dot' ? [0.01, s.width * 2.2] : []);
}

export function drawPage(c: Ctx, p: Page, w: number, h: number, env: Env) {
  c.save();
  if (p.bg) { setFill(c, p.bg, w, h); c.fillRect(0, 0, w, h); }
  if (p.bgImage) { c.globalAlpha *= p.bgImage.opacity; drawPicture(c, env, p.bgImage.src, p.bgImage.crop, p.bgImage.adjust, 0, 0, w, h); }
  c.restore();
  for (const e of p.els) if (!e.hidden && e.id !== env.skip) drawEl(c, e, env, p);
}

// Several overlapping parts: opacity must apply to the whole, not to each part.
const composite = (e: El) => e.type === 'table' || e.type === 'chart' || (e.type === 'shape' && !!(e.text || e.stroke)) || ((e.type === 'image' || e.type === 'video') && !!(('frame' in e && e.frame) || e.stroke || e.shadow)) || (e.type === 'text' && !!e.effect) || e.type === 'line';

export function drawEl(c: Ctx, e: El, env: Env, page?: Pick<Page, 'dur'>) {
  const p = env.time === undefined || !page ? undefined : pose(e, page, env.time);
  if (p === null) return;
  c.save();
  c.translate(e.x + e.w / 2 + (p?.dx ?? 0), e.y + e.h / 2 + (p?.dy ?? 0));
  const turn = (e.type === 'line' ? 0 : e.rot) + (p?.rot ?? 0);
  if (turn) c.rotate((turn * Math.PI) / 180);
  if (p && p.scale !== 1) c.scale(p.scale, p.scale);
  c.translate(-e.w / 2, -e.h / 2);
  if (p?.clip) { const [l, t, r, b] = p.clip; c.beginPath(); c.rect(l * e.w - (l ? 0 : 40), t * e.h - (t ? 0 : 40), (r - l) * (e.w + 80), (b - t) * (e.h + 80)); c.clip(); }
  const alpha = e.opacity * (p?.alpha ?? 1), blend = e.blend ?? 'source-over', blur = p?.blur ?? 0;
  if (blur > 0.1 || (composite(e) && (alpha < 1 || e.blend))) layer(c, env, alpha, blend, blur, (k) => content(k, e, env, p?.reveal ?? 1));
  else { c.globalAlpha *= alpha; c.globalCompositeOperation = blend as GlobalCompositeOperation; content(c, e, env, p?.reveal ?? 1); }
  c.restore();
}

const pool: Ctx[] = [];
let depth = 0;
function layer(c: Ctx, env: Env, alpha: number, blend: string, blur: number, draw: (c: Ctx) => void) {
  const svg = asSvg(c);
  if (svg) { svg.group(alpha, blend, () => draw(c)); return; }
  const { width, height } = c.canvas;
  let s = pool[depth];
  if (!s || s.canvas.width !== width || s.canvas.height !== height) s = pool[depth] = env.canvas(width, height);
  depth++;
  s.save(); s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, width, height); s.setTransform(c.getTransform());
  draw(s);
  s.restore();
  depth--;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha *= alpha; c.globalCompositeOperation = blend as GlobalCompositeOperation;
  if (blur) c.filter = `blur(${blur * env.scale}px)`;
  c.drawImage(s.canvas, 0, 0);
  c.restore();
}

function content(c: Ctx, e: El, env: Env, reveal: number) {
  if (e.type === 'text') { drawTextEl(c, e, env, reveal); return; }
  if (e.type === 'line') { drawLine(c, e, env); return; }
  c.save();
  if (e.flipX || e.flipY) { c.translate(e.flipX ? e.w : 0, e.flipY ? e.h : 0); c.scale(e.flipX ? -1 : 1, e.flipY ? -1 : 1); }
  switch (e.type) {
    case 'shape': drawShape(c, e, env); break;
    case 'image': drawImageEl(c, e, env); break;
    case 'video': drawVideo(c, e, env); break;
    case 'graphic': { const g = env.graphic(e.src, e.colors); if (g) { shade(c, e.shadow, env); c.drawImage(g.img, 0, 0, e.w, e.h); unshade(c); } break; }
    case 'draw': drawStroke(c, e, env); break;
    case 'grid': drawGrid(c, e, env); break;
    case 'table': drawTable(c, e, env); break;
    case 'chart': drawChart(c, e, env.measure); break;
  }
  c.restore();
  if (e.type === 'shape' && e.text) { // never mirrored
    const [l, t, r, b] = insetOf(e), w = e.w - l - r, lay = layoutText(env.measure, e.text, w);
    drawBody(c, e.text, l, t + (e.h - t - b - lay.h) / 2, w, env);
  }
}

/** Room around the text of a shape, in pixels. */
export function insetOf(e: ShapeEl): [number, number, number, number] {
  const i = SHAPES[e.shape]?.inset, pad = Math.min(e.w, e.h) * 0.08;
  return i ? [i[0] * e.w, i[1] * e.h, i[2] * e.w, i[3] * e.h] : [pad, pad, pad, pad];
}

function drawShape(c: Ctx, e: ShapeEl, env: Env) {
  const def = SHAPES[e.shape];
  tracePath(c, e.shape, e.w, e.h, e.radius);
  if (e.fill) { shade(c, e.shadow, env); setFill(c, e.fill, e.w, e.h); c.fill(def?.hole ? 'evenodd' : 'nonzero'); unshade(c); }
  if (e.stroke?.width) { if (!e.fill) shade(c, e.shadow, env); setStroke(c, e.stroke); c.stroke(); unshade(c); }
}

// ---------------------------------------------------------------- pictures

function drawPicture(c: Ctx, env: Env, src: string, crop: Crop, adjust: Adjust | undefined, x: number, y: number, w: number, h: number, video = false): boolean {
  const p = src ? env.picture(src, adjust, (w / crop.w) * env.scale) : null;
  if (p) { c.drawImage(p.img, crop.x * p.w, crop.y * p.h, crop.w * p.w, crop.h * p.h, x, y, w, h); return true; }
  c.save();
  const shadow = c.shadowColor;
  c.fillStyle = '#d7dad2'; c.fillRect(x, y, w, h);
  c.shadowColor = NONE; void shadow;
  if (env.hints) { // hills and a sun: "put a picture here"
    const s = Math.min(w, h) * 0.34, ox = x + w / 2, oy = y + h / 2;
    c.fillStyle = '#b2b7ab'; c.beginPath();
    if (video) { c.moveTo(ox - s * 0.35, oy - s * 0.5); c.lineTo(ox + s * 0.55, oy); c.lineTo(ox - s * 0.35, oy + s * 0.5); c.closePath(); }
    else { c.moveTo(ox - s, oy + s * 0.6); c.lineTo(ox - s * 0.3, oy - s * 0.35); c.lineTo(ox + s * 0.15, oy + s * 0.2); c.lineTo(ox + s * 0.4, oy - s * 0.05); c.lineTo(ox + s, oy + s * 0.6); c.closePath(); c.moveTo(ox + s * 0.72, oy - s * 0.42); c.arc(ox + s * 0.52, oy - s * 0.42, s * 0.2, 0, Math.PI * 2); }
    c.fill();
  }
  c.restore();
  return false;
}

/** Where the picture of an image element goes. */
export function holeOf(e: ImageEl | VideoEl) {
  const f = 'frame' in e && e.frame ? FRAMES[e.frame] : undefined;
  return f ? f.hole(e.w, e.h) : { x: 0, y: 0, w: e.w, h: e.h, r: e.radius ?? 0 };
}

function drawImageEl(c: Ctx, e: ImageEl, env: Env) {
  const f = e.frame ? FRAMES[e.frame] : undefined, hole = holeOf(e);
  const part = (p: ReturnType<NonNullable<typeof f>['parts']>[number]) => { c.save(); c.translate(p.x, p.y); tracePath(c, p.shape, p.w, p.h, p.r); c.fillStyle = p.fill; c.fill(); c.restore(); };
  if (f) {
    const parts = f.parts(e.w, e.h);
    shade(c, e.shadow, env); part(parts[0]); unshade(c);
    for (const p of parts.slice(1)) if (!p.over) part(p);
    c.save(); c.translate(hole.x, hole.y); tracePath(c, 'rect', hole.w, hole.h, hole.r); c.clip();
    drawPicture(c, env, e.src, e.crop, e.adjust, 0, 0, hole.w, hole.h);
    c.restore();
    for (const p of parts) if (p.over) part(p);
    return;
  }
  const cut = e.mask || e.radius;
  if (!cut) { shade(c, e.shadow, env); drawPicture(c, env, e.src, e.crop, e.adjust, 0, 0, e.w, e.h); unshade(c); }
  else {
    if (e.shadow) { shade(c, e.shadow, env); tracePath(c, e.mask ?? 'rect', e.w, e.h, e.radius); c.fillStyle = '#ffffff'; c.fill(); unshade(c); }
    c.save(); tracePath(c, e.mask ?? 'rect', e.w, e.h, e.radius); c.clip(SHAPES[e.mask ?? 'rect']?.hole ? 'evenodd' : 'nonzero');
    drawPicture(c, env, e.src, e.crop, e.adjust, 0, 0, e.w, e.h);
    c.restore();
  }
  if (e.stroke?.width) { tracePath(c, e.mask ?? 'rect', e.w, e.h, e.radius); setStroke(c, e.stroke); c.stroke(); }
}

function drawVideo(c: Ctx, e: VideoEl, env: Env) {
  const v = env.frame?.(e, env.time ?? 0);
  if (e.shadow) { shade(c, e.shadow, env); tracePath(c, e.mask ?? 'rect', e.w, e.h, e.radius); c.fillStyle = '#000000'; c.fill(); unshade(c); }
  c.save(); tracePath(c, e.mask ?? 'rect', e.w, e.h, e.radius); c.clip();
  if (v) c.drawImage(v.img, e.crop.x * v.w, e.crop.y * v.h, e.crop.w * v.w, e.crop.h * v.h, 0, 0, e.w, e.h);
  else drawPicture(c, env, '', e.crop, undefined, 0, 0, e.w, e.h, true);
  c.restore();
  if (e.stroke?.width) { tracePath(c, e.mask ?? 'rect', e.w, e.h, e.radius); setStroke(c, e.stroke); c.stroke(); }
}

/** Box of a grid cell inside its element: gaps only between cells, never around. */
export function cellRect(e: GridEl, i: number) {
  const k = e.cells[i], g = e.gap / 2, x0 = k.x * e.w + (k.x > 0.001 ? g : 0), y0 = k.y * e.h + (k.y > 0.001 ? g : 0);
  const x1 = (k.x + k.w) * e.w - (k.x + k.w < 0.999 ? g : 0), y1 = (k.y + k.h) * e.h - (k.y + k.h < 0.999 ? g : 0);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}
function drawGrid(c: Ctx, e: GridEl, env: Env) {
  e.cells.forEach((k, i) => {
    const r = cellRect(e, i);
    c.save(); c.translate(r.x, r.y);
    if (e.shadow) { shade(c, e.shadow, env); tracePath(c, 'rect', r.w, r.h, e.radius); c.fillStyle = '#ffffff'; c.fill(); unshade(c); }
    if (e.radius) { tracePath(c, 'rect', r.w, r.h, e.radius); c.clip(); }
    if (k.fill) { setFill(c, k.fill, r.w, r.h); c.fillRect(0, 0, r.w, r.h); }
    if (k.src || !k.fill) drawPicture(c, env, k.src, k.crop, k.adjust, 0, 0, r.w, r.h);
    c.restore();
  });
}

// ---------------------------------------------------------------- lines and freehand

function drawLine(c: Ctx, e: LineEl, env: Env) {
  const s = e.stroke, k = lineCurve(e).map(([x, y]) => [x - e.x, y - e.y]), [a, c1, c2, b] = k, L = Math.max(7, s.width * 3.6);
  const dir = (from: number[], to: number[]) => { const dx = to[0] - from[0], dy = to[1] - from[1], n = Math.hypot(dx, dy) || 1; return [dx / n, dy / n]; };
  const inA = e.route === 'straight' ? dir(b, a) : dir(Math.hypot(c1[0] - a[0], c1[1] - a[1]) > 0.5 ? c1 : b, a), inB = e.route === 'straight' ? dir(a, b) : dir(Math.hypot(c2[0] - b[0], c2[1] - b[1]) > 0.5 ? c2 : a, b);
  const short = (cap: string) => (cap === 'arrow' ? L * 0.8 : cap === 'diamond' || cap === 'dot' || cap === 'square' ? L * 0.4 : 0);
  const a2 = [a[0] - inA[0] * short(e.capStart), a[1] - inA[1] * short(e.capStart)], b2 = [b[0] - inB[0] * short(e.capEnd), b[1] - inB[1] * short(e.capEnd)];
  shade(c, e.shadow, env);
  setStroke(c, s);
  if (!s.dash || s.dash === 'solid') c.lineCap = e.capStart === 'none' && e.capEnd === 'none' ? 'butt' : 'round';
  c.beginPath(); c.moveTo(a2[0], a2[1]);
  if (e.route === 'curve') c.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], b2[0], b2[1]);
  else { if (e.route === 'elbow') { c.lineTo(c1[0], c1[1]); c.lineTo(c2[0], c2[1]); } c.lineTo(b2[0], b2[1]); }
  c.stroke();
  c.setLineDash([]); c.lineCap = 'round';
  for (const [kind, p, d] of [[e.capStart, a, inA], [e.capEnd, b, inB]] as [string, number[], number[]][]) {
    if (kind === 'none') continue;
    c.save(); c.translate(p[0], p[1]); c.transform(d[0], d[1], -d[1], d[0], 0, 0); c.fillStyle = s.color; c.beginPath(); // +x points out of the line
    if (kind === 'arrow') { c.moveTo(0, 0); c.lineTo(-L, L * 0.52); c.lineTo(-L, -L * 0.52); c.closePath(); c.fill(); }
    else if (kind === 'open') { c.moveTo(-L * 0.8, L * 0.6); c.lineTo(-s.width * 0.4, 0); c.lineTo(-L * 0.8, -L * 0.6); c.stroke(); }
    else if (kind === 'dot') { c.arc(-L * 0.4, 0, L * 0.4, 0, Math.PI * 2); c.closePath(); c.fill(); }
    else if (kind === 'square') { c.rect(-L * 0.75, -L * 0.375, L * 0.75, L * 0.75); c.fill(); }
    else if (kind === 'diamond') { c.moveTo(0, 0); c.lineTo(-L * 0.5, L * 0.5); c.lineTo(-L, 0); c.lineTo(-L * 0.5, -L * 0.5); c.closePath(); c.fill(); }
    else if (kind === 'bar') { c.moveTo(-s.width / 2, -L * 0.6); c.lineTo(-s.width / 2, L * 0.6); c.stroke(); }
    c.restore();
  }
  unshade(c);
}

const inks = new WeakMap<object, { key: string; poly: number[][] }>();
export const BRUSH = { pen: { thinning: 0.62, smoothing: 0.5, streamline: 0.45 }, marker: { thinning: 0, smoothing: 0.5, streamline: 0.45 }, highlighter: { thinning: 0, smoothing: 0.5, streamline: 0.55, start: { cap: false }, end: { cap: false } } };
function drawStroke(c: Ctx, e: DrawEl, env: Env) {
  const key = `${e.w}|${e.h}|${e.size}|${e.brush}`;
  let ink = inks.get(e.pts);
  if (ink?.key !== key) { ink = { key, poly: getStroke(e.pts.map(([x, y, p]) => [x * e.w, y * e.h, p]), { size: e.size, simulatePressure: false, ...BRUSH[e.brush] }) }; inks.set(e.pts, ink); }
  const p = ink!.poly;
  if (p.length < 3) return;
  if (e.brush === 'highlighter') { c.globalAlpha *= 0.45; if (!e.blend) c.globalCompositeOperation = 'multiply'; }
  shade(c, e.shadow, env);
  c.fillStyle = e.color; c.beginPath(); c.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  c.closePath(); c.fill();
  unshade(c);
}

// ---------------------------------------------------------------- tables

/** Column and row edges in pixels. */
export function tableEdges(e: TableEl) {
  const run = (v: number[], size: number) => { const sum = v.reduce((s, x) => s + x, 0); let at = 0; return [0, ...v.map((x) => (at += (x / sum) * size))]; };
  return { x: run(e.cols, e.w), y: run(e.rows, e.h) };
}
function drawTable(c: Ctx, e: TableEl, env: Env) {
  const { x, y } = tableEdges(e), pad = e.style.size * 0.5;
  shade(c, e.shadow, env);
  e.cells.forEach((row, r) => row.forEach((cell, k) => {
    const head = e.header && r === 0, fill = cell.fill ?? (head ? e.headFill : e.band && (r - (e.header ? 1 : 0)) % 2 ? e.band : '');
    if (fill) { c.fillStyle = fill; c.fillRect(x[k], y[r], x[k + 1] - x[k], y[r + 1] - y[r]); }
  }));
  unshade(c);
  if (e.border.width) {
    setStroke(c, e.border); c.beginPath();
    for (const v of x) { c.moveTo(v, 0); c.lineTo(v, e.h); }
    for (const v of y) { c.moveTo(0, v); c.lineTo(e.w, v); }
    c.stroke(); c.setLineDash([]);
  }
  e.cells.forEach((row, r) => row.forEach((cell, k) => {
    if (!cell.t) return;
    const b = cellBody(e.style, cell, e.header && r === 0, e.headColor), w = x[k + 1] - x[k] - pad * 2, lay = layoutText(env.measure, b, w);
    drawBody(c, b, x[k] + pad, y[r] + (y[r + 1] - y[r] - lay.h) / 2, w, env);
  }));
}

// ---------------------------------------------------------------- text

function letter(c: Ctx, b: TextBody, s: TextBody['style']) { c.font = cssFont(s); c.letterSpacing = `${(s.size * b.spacing) / 1000}px`; }

/** Plain text at a place: shapes, tables, and the base of every text effect. */
export function drawBody(c: Ctx, b: TextBody, x: number, y: number, w: number, env: Env, color?: string | CanvasGradient, limit = Infinity) {
  for (const line of layoutText(env.measure, b, w).lines) {
    const by = y + line.y + line.base;
    if (line.marker && line.from <= limit) { letter(c, b, line.marker.style); c.fillStyle = color ?? line.marker.style.color; c.fillText(line.marker.text, x + line.marker.x, by); }
    for (const s of line.segs) {
      const t = s.from + s.text.length <= limit ? s.text : s.text.slice(0, Math.max(0, limit - s.from));
      if (!t) continue;
      letter(c, b, s.style); c.fillStyle = color ?? s.style.color;
      c.fillText(t, x + s.x, by);
      if (s.style.underline) c.fillRect(x + s.x, by + s.style.size * 0.11, s.w, s.style.size * 0.055);
      if (s.style.strike) c.fillRect(x + s.x, by - s.style.size * 0.3, s.w, s.style.size * 0.055);
    }
  }
}

export const TEXT_EFFECTS: { id: string; name: string; uses: ('color' | 'color2' | 'size' | 'distance' | 'angle' | 'blur' | 'opacity' | 'radius')[]; preset: NonNullable<TextEl['effect']> }[] = [
  { id: 'shadow', name: 'Shadow', uses: ['distance', 'angle', 'blur', 'opacity', 'color'], preset: { type: 'shadow', distance: 50, angle: 45, blur: 20, opacity: 45, color: '#1d1f1e' } },
  { id: 'lift', name: 'Lift', uses: ['size'], preset: { type: 'lift', size: 50 } },
  { id: 'outline', name: 'Outline', uses: ['size', 'color'], preset: { type: 'outline', size: 40, color: '#ffffff' } },
  { id: 'hollow', name: 'Hollow', uses: ['size'], preset: { type: 'hollow', size: 40 } },
  { id: 'misprint', name: 'Misprint', uses: ['size', 'distance', 'angle', 'color'], preset: { type: 'misprint', size: 30, distance: 45, angle: 40, color: '#f6c445' } },
  { id: 'echo', name: 'Echo', uses: ['distance', 'angle', 'color'], preset: { type: 'echo', distance: 60, angle: 45, color: '#0e7c66' } },
  { id: 'split', name: 'Color split', uses: ['distance', 'angle', 'color', 'color2'], preset: { type: 'split', distance: 30, angle: 10, color: '#00b8c4', color2: '#ff4d5e' } },
  { id: 'glow', name: 'Glow', uses: ['size', 'color'], preset: { type: 'glow', size: 60, color: '#0e7c66' } },
  { id: 'block', name: 'Block', uses: ['distance', 'angle', 'color'], preset: { type: 'block', distance: 60, angle: 45, color: '#0e7c66' } },
  { id: 'highlight', name: 'Highlight', uses: ['size', 'radius', 'opacity', 'color'], preset: { type: 'highlight', size: 50, radius: 30, opacity: 100, color: '#f6c445' } },
  { id: 'gradient', name: 'Gradient', uses: ['angle', 'color', 'color2'], preset: { type: 'gradient', angle: 90, color: '#0e7c66', color2: '#f6c445' } },
];

function drawTextEl(target: Ctx, e: TextEl, env: Env, reveal: number) {
  let c = target;
  const m = env.measure, b = e.body, size = b.style.size, fx = e.effect, arc = e.curve ? bend(m, b, e.curve) : null;
  const count = b.runs.reduce((n, r) => n + r.t.length, 0), limit = reveal >= 1 ? Infinity : Math.floor(count * reveal);
  const put = (how: 'fill' | 'stroke', dx = 0, dy = 0, color?: string | CanvasGradient, width = 0) => {
    if (how === 'stroke') { c.lineWidth = width; c.lineJoin = 'round'; }
    if (arc) {
      for (const g of arc.glyphs) {
        if (g.n >= limit) continue;
        c.save(); c.translate(g.x + dx, g.y + dy); c.rotate(g.a); letter(c, b, g.style);
        if (how === 'fill') { c.fillStyle = color ?? g.style.color; c.fillText(g.text, -g.w / 2, 0); } else { c.strokeStyle = color ?? g.style.color; c.strokeText(g.text, -g.w / 2, 0); }
        c.restore();
      }
    } else if (how === 'fill') drawBody(c, b, dx, dy, e.w, env, color, limit);
    else for (const l of layoutText(m, b, e.w).lines) for (const s of l.segs) { const t = s.text.slice(0, Math.max(0, limit - s.from)); if (t) { letter(c, b, s.style); c.strokeStyle = color ?? s.style.color; c.strokeText(t, s.x + dx, l.y + l.base + dy); } }
  };
  /** Outline without the seams of overlapping parts inside letters: a thick line, then the letters cut out of it. */
  const hollow = (width: number) => {
    const svg = asSvg(c), line = () => put('stroke', 0, 0, undefined, width), letters = () => put('fill', 0, 0, '#000000');
    if (svg) { svg.knockout(line, letters); return; }
    layer(target, env, 1, 'source-over', 0, (k) => { c = k; line(); k.globalCompositeOperation = 'destination-out'; letters(); c = target; });
  };
  if (!fx) { shade(c, e.shadow, env); put('fill'); unshade(c); return; }
  const a = ((fx.angle ?? 45) * Math.PI) / 180, d = ((fx.distance ?? 50) / 100) * size * 0.2, dx = Math.cos(a) * d, dy = Math.sin(a) * d, color = fx.color ?? '#1d1f1e', k = (fx.size ?? 50) / 100;
  const glow = (col: string, blur: number, x = 0, y = 0) => { c.shadowColor = col; c.shadowBlur = blur * env.scale; c.shadowOffsetX = x * env.scale; c.shadowOffsetY = y * env.scale; };
  switch (fx.type) {
    case 'shadow': glow(withAlpha(color, (fx.opacity ?? 45) / 100), ((fx.blur ?? 0) / 100) * size * 0.5, dx, dy); put('fill'); unshade(c); break;
    case 'lift': glow(withAlpha('#000000', 0.2 + k * 0.5), size * (0.1 + k * 0.3), 0, size * 0.05 * (1 + k)); put('fill'); unshade(c); break;
    case 'outline': put('stroke', 0, 0, color, size * 0.02 + k * size * 0.26); put('fill'); break;
    case 'hollow': hollow(size * 0.014 + k * size * 0.1); break;
    case 'misprint': put('fill', dx, dy, color); hollow(size * 0.014 + k * size * 0.1); break;
    case 'echo': put('fill', dx * 2, dy * 2, withAlpha(color, 0.25)); put('fill', dx, dy, withAlpha(color, 0.5)); put('fill'); break;
    case 'split': put('fill', -dx / 2, -dy / 2, color); put('fill', dx / 2, dy / 2, fx.color2 ?? '#ff4d5e'); put('fill'); break;
    case 'glow': for (const r of [0.55, 0.28, 0.12]) { glow(color, size * r * (0.4 + k * 1.6)); put('fill', 0, 0, mix(color, '#ffffff', 0.72)); } unshade(c); break;
    case 'block': { const n = Math.min(60, Math.max(2, Math.ceil(d * 3 * env.scale))); for (let i = n; i > 0; i--) put('fill', (dx * 3 * i) / n, (dy * 3 * i) / n, color); put('fill'); break; }
    case 'highlight': {
      const pad = size * k * 0.5;
      c.fillStyle = withAlpha(color, (fx.opacity ?? 100) / 100);
      if (!arc) for (const l of layoutText(m, b, e.w).lines) if (l.segs.length && l.from < limit) { c.save(); c.translate(l.x - pad, l.y + l.h / 2 - size * 0.62 - pad * 0.4); tracePath(c, 'rect', l.w + pad * 2, size * 1.24 + pad * 0.8, ((fx.radius ?? 0) / 100) * size * 0.75); c.fill(); c.restore(); }
      put('fill'); break;
    }
    case 'gradient': { setFill(c, { kind: 'linear', angle: fx.angle ?? 90, stops: [[0, color], [1, fx.color2 ?? '#f6c445']] }, e.w, e.h); put('fill', 0, 0, c.fillStyle as CanvasGradient); break; }
    default: put('fill');
  }
}
