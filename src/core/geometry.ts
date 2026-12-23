// Boxes, handles, snapping, alignment and picture layouts. Pure math, tested in tests/geometry.test.ts.
import { type Crop, type El, type LineEl, lineBox, lineEnds } from './model.ts';
import { clamp, rng } from './util.ts';

export interface Box { x: number; y: number; w: number; h: number }
export interface RBox extends Box { rot: number }

export function rotate(x: number, y: number, cx: number, cy: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}
export function corners(e: RBox): [number, number][] {
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
  return ([[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]] as const).map(([x, y]) => rotate(x, y, cx, cy, e.rot));
}
/** Upright box around rotated boxes. */
export function bounds(els: RBox[]): Box {
  const pts = els.flatMap(corners), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const segDist = (px: number, py: number, [x1, y1]: number[], [x2, y2]: number[]) => {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
};
const OUT = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
/** Start, two bends, end of a line: corners of an elbow, control points of a curve. It leaves square to the side it is tied to, or along its longer side. */
export function lineCurve(e: LineEl): [number, number][] {
  const { a, b } = lineEnds(e), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, flat = e.w >= e.h;
  const p = e.from ? e.fromPort : undefined, q = e.to ? e.toPort : undefined, h1 = p === undefined ? flat : p % 2 === 1, h2 = q === undefined ? flat : q % 2 === 1;
  if (e.route === 'curve') {
    const k = Math.max(20, Math.hypot(e.w, e.h) * 0.4), c = ([x, y]: number[], port: number | undefined): [number, number] => port === undefined ? (flat ? [mx, y] : [x, my]) : [x + OUT[port][0] * k, y + OUT[port][1] * k];
    return [a, c(a, p), c(b, q), b];
  }
  if (h1 !== h2) { const k: [number, number] = h1 ? [b[0], a[1]] : [a[0], b[1]]; return [a, k, k, b]; }
  return h1 ? [a, [mx, a[1]], [mx, b[1]], b] : [a, [a[0], my], [b[0], my], b];
}
/** Middle of the top, right, bottom and left side. */
export const ports = (e: RBox): [number, number][] => { const cx = e.x + e.w / 2, cy = e.y + e.h / 2; return ([[cx, e.y], [e.x + e.w, cy], [cx, e.y + e.h], [e.x, cy]] as const).map(([x, y]) => rotate(x, y, cx, cy, e.rot)); };
/** Lines tied to elements follow them, on the sides that face each other unless pinned. Same array when nothing moved. */
export function connect(els: El[]): El[] {
  const by = new Map(els.map((e) => [e.id, e]));
  let moved = false;
  const out = els.map((e) => {
    if (e.type !== 'line' || (!e.from && !e.to)) return e;
    const A = by.get(e.from ?? ''), B = by.get(e.to ?? ''), { a, b } = lineEnds(e), pa = A ? ports(A) : [a], pb = B ? ports(B) : [b];
    let i = A ? e.fromPort ?? -1 : 0, j = B ? e.toPort ?? -1 : 0;
    if (!e.pin || i < 0 || j < 0) { let best = Infinity; pa.forEach((p, m) => pb.forEach((q, n) => { if (e.pin && ((i >= 0 && m !== i) || (j >= 0 && n !== j))) return; const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < best - 0.01) { best = d; i = m; j = n; } })); }
    const next = { ...e, ...lineBox(...pa[i], ...pb[j]), from: A && e.from, to: B && e.to, fromPort: A && i, toPort: B && j };
    if ((['x', 'y', 'w', 'h', 'flipX', 'flipY', 'from', 'to', 'fromPort', 'toPort'] as const).every((k) => (next[k] || 0) === (e[k] || 0) || (typeof next[k] === 'number' && Math.abs((next[k] as number) - ((e[k] as number) ?? 1e9)) < 0.01))) return e;
    moved = true;
    return next;
  });
  return moved ? out : els;
}
export function hit(e: El, x: number, y: number, tol = 4): boolean {
  if (e.type === 'line') {
    const [a, c, d, b] = lineCurve(e), reach = tol + e.stroke.width / 2;
    const pts = e.route === 'straight' ? [a, b] : e.route === 'elbow' ? [a, c, d, b] : Array.from({ length: 17 }, (_, i): [number, number] => { const t = i / 16, u = 1 - t, at = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * c[k] + 3 * u * t * t * d[k] + t * t * t * b[k]; return [at(0), at(1)]; });
    return pts.some((p, i) => i > 0 && segDist(x, y, pts[i - 1], p) <= reach);
  }
  const [lx, ly] = rotate(x, y, e.x + e.w / 2, e.y + e.h / 2, -e.rot);
  return lx >= e.x - tol && lx <= e.x + e.w + tol && ly >= e.y - tol && ly <= e.y + e.h + tol;
}
export const touches = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Handle as a direction: nw = [-1,-1], e = [1,0]... */
export type Handle = [-1 | 0 | 1, -1 | 0 | 1];

/** New box when `handle` moves by (dx, dy) in page space. The opposite side stays put, even on a rotated box. */
export function resize(e: RBox, [hx, hy]: Handle, dx: number, dy: number, keep: boolean, fromCenter = false, min = 4): RBox {
  const [lx, ly] = rotate(dx, dy, 0, 0, -e.rot), k = fromCenter ? 2 : 1;
  let w = Math.max(min, e.w + hx * lx * k), h = Math.max(min, e.h + hy * ly * k);
  if (keep && e.w > 0 && e.h > 0) {
    const s = hx && hy ? Math.max(w / e.w, h / e.h) : hx ? w / e.w : h / e.h;
    w = Math.max(min, e.w * s); h = Math.max(min, e.h * s);
  }
  const [ox, oy] = fromCenter ? [0, 0] : rotate((hx * (w - e.w)) / 2, (hy * (h - e.h)) / 2, 0, 0, e.rot);
  return { x: e.x + e.w / 2 + ox - w / 2, y: e.y + e.h / 2 + oy - h / 2, w, h, rot: e.rot };
}

/** Same element after its selection box went from `a` to `b` (uniform scale for anything rotated). */
export function rescale<T extends El>(e: T, a: Box, b: Box): T {
  const sx = a.w ? b.w / a.w : 1, sy = a.h ? b.h / a.h : 1, s = Math.sqrt(sx * sy);
  const cx = b.x + (e.x + e.w / 2 - a.x) * sx, cy = b.y + (e.y + e.h / 2 - a.y) * sy;
  const w = e.w * (e.rot % 180 ? s : sx), h = e.h * (e.rot % 180 ? s : sy);
  const out = { ...e, w, h, x: cx - w / 2, y: cy - h / 2 } as El;
  const stroke = 'stroke' in out && out.stroke ? { ...out.stroke, width: out.stroke.width * s } : undefined;
  if (stroke) (out as { stroke: typeof stroke }).stroke = stroke;
  if ('radius' in out && out.radius) out.radius *= s;
  if (out.type === 'text' || (out.type === 'shape' && out.text)) {
    const b0 = out.type === 'text' ? out.body : out.text!;
    const nb = { ...b0, style: { ...b0.style, size: b0.style.size * s }, runs: b0.runs.map((r) => (r.s?.size ? { ...r, s: { ...r.s, size: r.s.size * s } } : r)) };
    if (out.type === 'text') out.body = nb; else out.text = nb;
  }
  if (out.type === 'table' || out.type === 'chart') out.style = { ...out.style, size: out.style.size * s };
  if (out.type === 'grid') out.gap *= s;
  if (out.type === 'draw') out.size *= s;
  if (out.shadow) out.shadow = { ...out.shadow, x: out.shadow.x * s, y: out.shadow.y * s, blur: out.shadow.blur * s };
  return out as T;
}

/** Turns an element around a point. Lines keep their ends instead of an angle. */
export function turn<T extends El>(e: T, cx: number, cy: number, deg: number): T {
  if (e.type === 'line') {
    const { a, b } = lineEnds(e);
    return { ...e, ...lineBox(...rotate(a[0], a[1], cx, cy, deg), ...rotate(b[0], b[1], cx, cy, deg)) };
  }
  const [x, y] = rotate(e.x + e.w / 2, e.y + e.h / 2, cx, cy, deg);
  return { ...e, x: x - e.w / 2, y: y - e.h / 2, rot: (((e.rot + deg) % 360) + 360) % 360 };
}

// ---------------------------------------------------------------- snapping and alignment

export interface Targets { x: number[]; y: number[] }
export function targetsOf(boxes: Box[]): Targets {
  return { x: boxes.flatMap((b) => [b.x, b.x + b.w / 2, b.x + b.w]), y: boxes.flatMap((b) => [b.y, b.y + b.h / 2, b.y + b.h]) };
}
/** Smallest shift that brings one of `vals` onto one of `targets`, and the target reached. */
export function snap(vals: number[], targets: number[], tol: number): { d: number; at: number[] } {
  let d = Infinity;
  for (const v of vals) for (const t of targets) if (Math.abs(t - v) < Math.abs(d)) d = t - v;
  if (Math.abs(d) > tol) return { d: 0, at: [] };
  return { d, at: [...new Set(targets.filter((t) => vals.some((v) => Math.abs(v + d - t) < 0.01)))] };
}
export function snapBox(b: Box, t: Targets, tol: number) {
  const sx = snap([b.x, b.x + b.w / 2, b.x + b.w], t.x, tol), sy = snap([b.y, b.y + b.h / 2, b.y + b.h], t.y, tol);
  return { dx: sx.d, dy: sy.d, guides: { x: sx.at, y: sy.at } };
}

export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
/** Shift that aligns a box inside `ref`. */
export function alignShift(b: Box, ref: Box, how: AlignTo): [number, number] {
  switch (how) {
    case 'left': return [ref.x - b.x, 0];
    case 'center': return [ref.x + ref.w / 2 - b.x - b.w / 2, 0];
    case 'right': return [ref.x + ref.w - b.x - b.w, 0];
    case 'top': return [0, ref.y - b.y];
    case 'middle': return [0, ref.y + ref.h / 2 - b.y - b.h / 2];
    case 'bottom': return [0, ref.y + ref.h - b.y - b.h];
  }
}
/** Shifts that leave the same gap between boxes along one axis; the outer two stay. */
export function distribute(boxes: Box[], axis: 'x' | 'y'): number[] {
  const size = axis === 'x' ? 'w' : 'h', order = boxes.map((_, i) => i).sort((a, b) => boxes[a][axis] - boxes[b][axis]);
  const first = boxes[order[0]], last = boxes[order[order.length - 1]];
  const gap = (last[axis] + last[size] - first[axis] - boxes.reduce((s, b) => s + b[size], 0)) / (boxes.length - 1);
  const out = boxes.map(() => 0);
  let at = first[axis];
  for (const i of order) { out[i] = at - boxes[i][axis]; at += boxes[i][size] + gap; }
  return out;
}

// ---------------------------------------------------------------- pictures in boxes

/** Largest centered crop of a picture (`aspect` = w/h) that fills a box, looking at the same spot as `prev`. */
export function coverCrop(aspect: number, w: number, h: number, prev?: Crop): Crop {
  const box = w / h;
  let cw = 1, ch = 1;
  if (aspect > box) cw = box / aspect; else ch = aspect / box;
  if (!prev) return { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch };
  // Keep the zoom: the previous crop's larger side relative to its own full cover.
  const zoom = clamp(Math.max(prev.w / cw, prev.h / ch), 0.02, 1), nw = cw * zoom, nh = ch * zoom;
  const cx = prev.x + prev.w / 2, cy = prev.y + prev.h / 2;
  return { x: clamp(cx - nw / 2, 0, 1 - nw), y: clamp(cy - nh / 2, 0, 1 - nh), w: nw, h: nh };
}

/** Rows of cells: rows([2, [1, 1]], [1, [1, 1, 1]]) is a tall row of two over a short row of three. */
export function rows(...spec: [number, number[]][]): Box[] {
  const H = spec.reduce((s, r) => s + r[0], 0);
  let y = 0;
  return spec.flatMap(([h, ws]) => {
    const W = ws.reduce((s, v) => s + v, 0);
    let x = 0;
    const line = ws.map((w) => { const c = { x: x / W, y: y / H, w: w / W, h: h / H }; x += w; return c; });
    y += h;
    return line;
  });
}
export const cols = (...spec: [number, number[]][]): Box[] => rows(...spec).map((c) => ({ x: c.y, y: c.x, w: c.h, h: c.w }));

/** Cells (fractions of w × h) that show pictures with these aspect ratios in rows, cropping as little as possible. */
export function justified(aspects: number[], w: number, h: number): Box[] {
  if (!aspects.length) return [];
  const total = aspects.reduce((s, a) => s + a, 0);
  let best: Box[] = [], cost = Infinity;
  for (let n = 1; n <= aspects.length; n++) {
    const lines: number[][] = [];
    let line: number[] = [], sum = 0;
    aspects.forEach((a, i) => {
      line.push(i); sum += a;
      const left = aspects.length - i - 1, need = n - lines.length - 1;
      if (need > 0 && (sum >= total / n - a / 2 || left <= need)) { lines.push(line); line = []; sum = 0; }
    });
    if (line.length) lines.push(line);
    const heights = lines.map((l) => w / l.reduce((s, i) => s + aspects[i], 0)), H = heights.reduce((s, v) => s + v, 0);
    const c = Math.abs(Math.log(H / h)) + 0.05 * (Math.max(...heights) / Math.min(...heights) - 1);
    if (c < cost) {
      cost = c;
      let y = 0;
      best = lines.flatMap((l, r) => {
        const rowH = heights[r] / H, W = l.reduce((s, i) => s + aspects[i], 0);
        let x = 0;
        const cells = l.map((i) => { const cell = { x: x / W, y, w: aspects[i] / W, h: rowH }; x += aspects[i]; return cell; });
        y += rowH;
        return cells;
      });
    }
  }
  return best;
}

/** Cells in columns of equal width, like stacked prints; every column ends at the bottom edge. */
export function masonry(aspects: number[], w: number, h: number, n = 3): Box[] {
  const k = Math.max(1, Math.min(n, aspects.length)), colW = w / k;
  const tall = Array(k).fill(0) as number[], put: [number, number, number][] = [];
  for (const a of aspects) { const c = tall.indexOf(Math.min(...tall)); put.push([c, tall[c], colW / a]); tall[c] += colW / a; }
  return put.map(([c, y, ch]) => ({ x: c / k, y: y / tall[c], w: 1 / k, h: ch / tall[c] }));
}

/** Pictures thrown on a board: spread over a loose grid, tilted, sized like prints. */
export function scatter(aspects: number[], w: number, h: number, seed = 1): RBox[] {
  const r = rng(seed), n = aspects.length, k = Math.max(1, Math.round(Math.sqrt((n * w) / h))), lines = Math.ceil(n / k);
  const cw = w / k, ch = h / lines;
  return aspects.map((a, i) => {
    const row = Math.floor(i / k), inRow = Math.min(k, n - row * k), col = i % k;
    const size = 1.06 + r() * 0.16, bw = Math.min(cw * size, ch * size * a, w * 0.94, h * 0.94 * a), bh = bw / a;
    const cx = (col + 0.5 + (k - inRow) / 2) * cw + (r() - 0.5) * cw * 0.16, cy = (row + 0.5) * ch + (r() - 0.5) * ch * 0.16;
    return { x: clamp(cx - bw / 2, 0, w - bw), y: clamp(cy - bh / 2, 0, h - bh), w: bw, h: bh, rot: (r() - 0.5) * 12 };
  });
}
