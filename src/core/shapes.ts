// Shape outlines, drawn into any 2D context (canvas or the SVG recorder). Everything here is generated, no traced art.
import { rng } from './util.ts';

export type PathCtx = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'bezierCurveTo' | 'quadraticCurveTo' | 'closePath' | 'ellipse' | 'arc' | 'rect'>;
type Pt = [number, number];
type Draw = (c: PathCtx, w: number, h: number, r: number) => void;

const TAU = Math.PI * 2;
const poly = (pts: Pt[]): Draw => (c, w, h) => { pts.forEach(([x, y], i) => (i ? c.lineTo(x * w, y * h) : c.moveTo(x * w, y * h))); c.closePath(); };
/** Points on a circle, scaled so that the outline touches the box on every side. */
const ring = (n: number, radius: (i: number) => number, turn = -0.25): Pt[] => {
  const p = Array.from({ length: n }, (_, i): Pt => { const a = (i / n + turn) * TAU, r = radius(i); return [Math.cos(a) * r, Math.sin(a) * r]; });
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), W = Math.max(...xs) - x0, H = Math.max(...ys) - y0;
  return p.map(([x, y]) => [(x - x0) / W, (y - y0) / H]);
};
const star = (n: number, inner: number) => poly(ring(n * 2, (i) => (i % 2 ? inner : 1)));
/** Closed smooth curve through points (Catmull-Rom as Béziers). */
const smooth = (pts: Pt[], tension = 1 / 6): Draw => {
  const n = pts.length, p = (i: number) => pts[(i + n) % n];
  const curves = pts.map((b, i) => { const a = p(i - 1), d = p(i + 1), e = p(i + 2); return [b, [b[0] + (d[0] - a[0]) * tension, b[1] + (d[1] - a[1]) * tension], [d[0] - (e[0] - b[0]) * tension, d[1] - (e[1] - b[1]) * tension], d] as Pt[]; });
  // The curve swings past its points: scale it back so that it touches the box.
  const seen = curves.flatMap(([a, b, d, e]) => Array.from({ length: 24 }, (_, i): Pt => { const t = i / 24, u = 1 - t, at = (k: 0 | 1) => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * d[k] + t ** 3 * e[k]; return [at(0), at(1)]; }));
  const xs = seen.map((q) => q[0]), ys = seen.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), W = Math.max(...xs) - x0, H = Math.max(...ys) - y0;
  return (c, w, h) => {
    const f = ([x, y]: Pt): Pt => [((x - x0) / W) * w, ((y - y0) / H) * h];
    c.moveTo(...f(curves[0][0]));
    for (const [, b, d, e] of curves) c.bezierCurveTo(...f(b), ...f(d), ...f(e));
    c.closePath();
  };
};
const blob = (seed: number, n = 7, wild = 0.32) => { const r = rng(seed * 7919); const k = Array.from({ length: n }, () => 1 - r() * wild); return smooth(ring(n, (i) => k[i], r())); };
const petals = (n: number, depth: number) => smooth(ring(n * 2, (i) => (i % 2 ? 1 - depth : 1)), 0.24);

function roundRect(c: PathCtx, x: number, y: number, w: number, h: number, r: number | number[]) {
  const m = Math.min(w, h) / 2, [a, b, d, e] = (Array.isArray(r) ? r : [r, r, r, r]).map((v) => Math.max(0, Math.min(v, m)));
  const k = 0.5523;
  c.moveTo(x + a, y);
  c.lineTo(x + w - b, y); if (b) c.bezierCurveTo(x + w - b + b * k, y, x + w, y + b - b * k, x + w, y + b);
  c.lineTo(x + w, y + h - d); if (d) c.bezierCurveTo(x + w, y + h - d + d * k, x + w - d + d * k, y + h, x + w - d, y + h);
  c.lineTo(x + e, y + h); if (e) c.bezierCurveTo(x + e - e * k, y + h, x, y + h - e + e * k, x, y + h - e);
  c.lineTo(x, y + a); if (a) c.bezierCurveTo(x, y + a - a * k, x + a - a * k, y, x + a, y);
  c.closePath();
}
/** Paper with torn edges on the chosen sides. */
const torn = (seed: number, top: boolean, right: boolean, bottom: boolean, left: boolean, depth = 0.03): Draw => (c, w, h) => {
  const r = rng(seed * 104729), d = Math.min(w, h) * depth, step = d * 0.9, bite = () => r() * d * (r() < 0.15 ? 1 : 0.55);
  const pts: Pt[] = [];
  const side = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, on: boolean) => {
    const len = Math.hypot(x1 - x0, y1 - y0), n = on ? Math.min(400, Math.max(2, Math.round(len / step))) : 1;
    for (let i = 0; i < n; i++) { const t = i / n, b = on ? bite() : 0; pts.push([x0 + (x1 - x0) * t + nx * b, y0 + (y1 - y0) * t + ny * b]); }
  };
  side(0, 0, w, 0, 0, 1, top); side(w, 0, w, h, -1, 0, right); side(w, h, 0, h, 0, -1, bottom); side(0, h, 0, 0, 1, 0, left);
  pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
  c.closePath();
};
/** Tape: long sides straight, short ends cut in zigzag. */
const tape: Draw = (c, w, h) => {
  const n = Math.max(3, Math.round(h / 6)), d = Math.min(w * 0.04, h / n);
  c.moveTo(0, 0); c.lineTo(w, 0);
  for (let i = 1; i <= n; i++) c.lineTo(i % 2 ? w - d : w, (h * i) / n);
  c.lineTo(0, h);
  for (let i = n - 1; i >= 0; i--) c.lineTo(i % 2 ? d : 0, (h * i) / n);
  c.closePath();
};
/** Rows of half circles around a box, like a stamp or a biscuit. */
const scallop: Draw = (c, w, h) => {
  const s = Math.min(w, h) / 8, nx = Math.max(2, Math.round(w / s)), ny = Math.max(2, Math.round(h / s)), rx = w / nx / 2, ry = h / ny / 2;
  c.moveTo(rx, ry);
  for (let i = 1; i < nx; i++) c.ellipse((2 * i + 0) * rx, ry, rx, ry, 0, Math.PI, TAU);
  for (let i = 1; i < ny; i++) c.ellipse(w - rx, 2 * i * ry, rx, ry, 0, -Math.PI / 2, Math.PI / 2);
  for (let i = nx - 1; i > 0; i--) c.ellipse(2 * i * rx, h - ry, rx, ry, 0, 0, Math.PI);
  for (let i = ny - 1; i > 0; i--) c.ellipse(rx, 2 * i * ry, rx, ry, 0, Math.PI / 2, Math.PI * 1.5);
  c.closePath();
};

export interface ShapeDef { name: string; group: string; draw: Draw; /** width / height when added */ aspect?: number; /** room for text: left, top, right, bottom, as fractions */ inset?: [number, number, number, number]; /** even-odd fill, for holes */ hole?: boolean; radius?: boolean }

const S: Record<string, ShapeDef> = {};
const add = (group: string, id: string, name: string, draw: Draw, more: Partial<ShapeDef> = {}) => { S[id] = { name, group, draw, ...more }; };

add('Basic', 'rect', 'Rectangle', (c, w, h, r) => roundRect(c, 0, 0, w, h, r), { radius: true });
add('Basic', 'round', 'Rounded rectangle', (c, w, h, r) => roundRect(c, 0, 0, w, h, r || Math.min(w, h) * 0.18), { radius: true });
add('Basic', 'pill', 'Pill', (c, w, h) => roundRect(c, 0, 0, w, h, Math.min(w, h) / 2), { aspect: 2.6 });
add('Basic', 'ellipse', 'Circle', (c, w, h) => { c.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, TAU); c.closePath(); }, { inset: [0.14, 0.14, 0.14, 0.14] });
add('Basic', 'squircle', 'Soft square', smooth([[0.5, 0], [0.9, 0.1], [1, 0.5], [0.9, 0.9], [0.5, 1], [0.1, 0.9], [0, 0.5], [0.1, 0.1]], 0.19));
add('Basic', 'triangle', 'Triangle', poly([[0.5, 0], [1, 1], [0, 1]]), { inset: [0.25, 0.48, 0.25, 0.04], aspect: 1.15 });
add('Basic', 'corner', 'Right triangle', poly([[0, 0], [1, 1], [0, 1]]), { inset: [0.05, 0.5, 0.45, 0.05] });
add('Basic', 'diamond', 'Diamond', poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]), { inset: [0.24, 0.24, 0.24, 0.24] });
add('Basic', 'parallelogram', 'Parallelogram', poly([[0.22, 0], [1, 0], [0.78, 1], [0, 1]]), { aspect: 1.6, inset: [0.2, 0.05, 0.2, 0.05] });
add('Basic', 'trapezoid', 'Trapezoid', poly([[0.2, 0], [0.8, 0], [1, 1], [0, 1]]), { aspect: 1.5, inset: [0.18, 0.05, 0.18, 0.05] });
for (const [n, name] of [[5, 'Pentagon'], [6, 'Hexagon'], [8, 'Octagon']] as const) add('Basic', `poly${n}`, name, poly(ring(n, () => 1, n === 8 ? -0.25 + 1 / 16 : -0.25)), { inset: [0.15, 0.18, 0.15, 0.12] });
add('Basic', 'half', 'Half circle', (c, w, h) => { c.moveTo(0, h); c.ellipse(w / 2, h, w / 2, h, 0, Math.PI, TAU); c.closePath(); }, { aspect: 2 });
add('Basic', 'quarter', 'Quarter circle', (c, w, h) => { c.moveTo(0, h); c.lineTo(0, 0); c.ellipse(0, h, w, h, 0, -Math.PI / 2, 0); c.closePath(); });
add('Basic', 'ring', 'Ring', (c, w, h) => { c.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, TAU); c.closePath(); c.moveTo(w * 0.8, h / 2); c.ellipse(w / 2, h / 2, w * 0.3, h * 0.3, 0, 0, TAU); c.closePath(); }, { hole: true });
add('Basic', 'plus', 'Plus', poly([[0.33, 0], [0.67, 0], [0.67, 0.33], [1, 0.33], [1, 0.67], [0.67, 0.67], [0.67, 1], [0.33, 1], [0.33, 0.67], [0, 0.67], [0, 0.33], [0.33, 0.33]]));

add('Arches and leaves', 'arch', 'Arch', (c, w, h) => { const r = Math.min(w / 2, h); c.moveTo(0, h); c.lineTo(0, r); c.ellipse(w / 2, r, w / 2, r, 0, Math.PI, TAU); c.lineTo(w, h); c.closePath(); }, { aspect: 0.7 });
add('Arches and leaves', 'window', 'Pointed arch', (c, w, h) => { const r = Math.min(w * 0.85, h * 0.7); c.moveTo(0, h); c.lineTo(0, r); c.quadraticCurveTo(0, r * 0.35, w / 2, 0); c.quadraticCurveTo(w, r * 0.35, w, r); c.lineTo(w, h); c.closePath(); }, { aspect: 0.65 });
add('Arches and leaves', 'leaf', 'Leaf', (c, w, h) => roundRect(c, 0, 0, w, h, [Math.min(w, h) / 2, 0, Math.min(w, h) / 2, 0]));
add('Arches and leaves', 'petal', 'Petal', (c, w, h) => { c.moveTo(w / 2, 0); c.bezierCurveTo(w * 1.16, h * 0.3, w * 1.02, h * 0.82, w / 2, h); c.bezierCurveTo(-w * 0.02, h * 0.82, -w * 0.16, h * 0.3, w / 2, 0); c.closePath(); }, { aspect: 0.6 });
add('Arches and leaves', 'drop', 'Drop', (c, w, h) => { c.moveTo(w / 2, 0); c.bezierCurveTo(w * 0.62, h * 0.24, w, h * 0.42, w, h * 0.66); c.bezierCurveTo(w, h * 0.86, w * 0.78, h, w / 2, h); c.bezierCurveTo(w * 0.22, h, 0, h * 0.86, 0, h * 0.66); c.bezierCurveTo(0, h * 0.42, w * 0.38, h * 0.24, w / 2, 0); c.closePath(); }, { aspect: 0.75 });
add('Arches and leaves', 'heart', 'Heart', (c, w, h) => { c.moveTo(w / 2, h); c.bezierCurveTo(w * 0.1, h * 0.66, 0, h * 0.5, 0, h * 0.29); c.bezierCurveTo(0, h * 0.08, w * 0.14, 0, w * 0.27, 0); c.bezierCurveTo(w * 0.38, 0, w * 0.46, h * 0.06, w / 2, h * 0.17); c.bezierCurveTo(w * 0.54, h * 0.06, w * 0.62, 0, w * 0.73, 0); c.bezierCurveTo(w * 0.86, 0, w, h * 0.08, w, h * 0.29); c.bezierCurveTo(w, h * 0.5, w * 0.9, h * 0.66, w / 2, h); c.closePath(); }, { aspect: 1.1, inset: [0.15, 0.18, 0.15, 0.3] });
add('Arches and leaves', 'moon', 'Crescent', (c, w, h) => { c.moveTo(w * 0.72, 0); c.bezierCurveTo(w * 0.3, -h * 0.02, 0, h * 0.2, 0, h * 0.5); c.bezierCurveTo(0, h * 0.8, w * 0.3, h * 1.02, w * 0.72, h); c.bezierCurveTo(w * 0.42, h * 0.86, w * 0.3, h * 0.7, w * 0.3, h * 0.5); c.bezierCurveTo(w * 0.3, h * 0.3, w * 0.42, h * 0.14, w * 0.72, 0); c.closePath(); }, { aspect: 0.8, inset: [0.02, 0.3, 0.7, 0.3] });
for (const [n, d] of [[5, 0.34], [6, 0.26], [8, 0.2], [12, 0.13]] as const) add('Arches and leaves', `flower${n}`, `Flower, ${n} petals`, petals(n, d), { inset: [0.2, 0.2, 0.2, 0.2] });

for (let i = 1; i <= 8; i++) add('Blobs', `blob${i}`, `Blob ${i}`, blob(i, 5 + (i % 4), 0.26 + (i % 3) * 0.09), { inset: [0.18, 0.18, 0.18, 0.18], aspect: i % 2 ? 1 : 1.25 });
add('Blobs', 'cloud', 'Cloud', (c, w, h) => { c.moveTo(w * 0.24, h); c.bezierCurveTo(-w * 0.06, h, -w * 0.06, h * 0.52, w * 0.18, h * 0.5); c.bezierCurveTo(w * 0.17, h * 0.12, w * 0.47, -h * 0.12, w * 0.6, h * 0.22); c.bezierCurveTo(w * 0.76, h * 0.08, w * 0.9, h * 0.28, w * 0.84, h * 0.48); c.bezierCurveTo(w * 1.05, h * 0.52, w * 1.04, h, w * 0.78, h); c.closePath(); }, { aspect: 1.6, inset: [0.15, 0.35, 0.15, 0.1] });
add('Blobs', 'wave', 'Wave', (c, w, h) => { c.moveTo(0, h * 0.3); c.bezierCurveTo(w * 0.17, -h * 0.1, w * 0.33, -h * 0.1, w * 0.5, h * 0.3); c.bezierCurveTo(w * 0.67, h * 0.7, w * 0.83, h * 0.7, w, h * 0.3); c.lineTo(w, h); c.lineTo(0, h); c.closePath(); }, { aspect: 3, inset: [0.05, 0.55, 0.05, 0.05] });

add('Stars and badges', 'star4', 'Sparkle', (c, w, h) => { const k = 0.12, p = (x: number, y: number): Pt => [x * w, y * h], m = p(0.5, 0.5); c.moveTo(...p(0.5, 0)); for (const [x, y, cx, cy] of [[1, 0.5, 0.5 + k, 0.5 - k], [0.5, 1, 0.5 + k, 0.5 + k], [0, 0.5, 0.5 - k, 0.5 + k], [0.5, 0, 0.5 - k, 0.5 - k]]) c.quadraticCurveTo(...p(cx, cy), ...p(x, y)); void m; c.closePath(); });
add('Stars and badges', 'star5', 'Star', star(5, 0.42), { inset: [0.28, 0.36, 0.28, 0.26] });
add('Stars and badges', 'star6', 'Star, 6 points', star(6, 0.58), { inset: [0.22, 0.25, 0.22, 0.25] });
add('Stars and badges', 'star8', 'Star, 8 points', star(8, 0.68), { inset: [0.2, 0.2, 0.2, 0.2] });
add('Stars and badges', 'burst', 'Seal', star(20, 0.88), { inset: [0.16, 0.16, 0.16, 0.16] });
add('Stars and badges', 'sun', 'Sunburst', star(24, 0.6), { inset: [0.24, 0.24, 0.24, 0.24] });
add('Stars and badges', 'shield', 'Shield', (c, w, h) => { c.moveTo(w / 2, 0); c.quadraticCurveTo(w * 0.75, h * 0.14, w, h * 0.13); c.bezierCurveTo(w * 1.02, h * 0.6, w * 0.82, h * 0.86, w / 2, h); c.bezierCurveTo(w * 0.18, h * 0.86, -w * 0.02, h * 0.6, 0, h * 0.13); c.quadraticCurveTo(w * 0.25, h * 0.14, w / 2, 0); c.closePath(); }, { aspect: 0.85, inset: [0.15, 0.2, 0.15, 0.25] });
add('Stars and badges', 'scallop', 'Stamp', scallop, { inset: [0.1, 0.1, 0.1, 0.1], aspect: 0.85 });
add('Stars and badges', 'ticket', 'Ticket', (c, w, h) => { const r = h * 0.16; c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h / 2 - r); c.arc(w, h / 2, r, -Math.PI / 2, Math.PI / 2, true); c.lineTo(w, h); c.lineTo(0, h); c.lineTo(0, h / 2 + r); c.arc(0, h / 2, r, Math.PI / 2, -Math.PI / 2, true); c.closePath(); }, { aspect: 2.2, inset: [0.12, 0.05, 0.12, 0.05] });
add('Stars and badges', 'label', 'Label', (c, w, h) => { const d = Math.min(w, h) * 0.18; c.moveTo(d, 0); c.lineTo(w - d, 0); c.quadraticCurveTo(w - d, d, w, d); c.lineTo(w, h - d); c.quadraticCurveTo(w - d, h - d, w - d, h); c.lineTo(d, h); c.quadraticCurveTo(d, h - d, 0, h - d); c.lineTo(0, d); c.quadraticCurveTo(d, d, d, 0); c.closePath(); }, { aspect: 1.5 });
add('Stars and badges', 'ribbon', 'Ribbon', poly([[0, 0], [1, 0], [0.9, 0.5], [1, 1], [0, 1], [0.1, 0.5]]), { aspect: 4, inset: [0.12, 0.05, 0.12, 0.05] });
add('Stars and badges', 'flag', 'Bookmark', poly([[0, 0], [1, 0], [1, 1], [0.5, 0.8], [0, 1]]), { aspect: 0.6, inset: [0.08, 0.05, 0.08, 0.25] });

add('Arrows', 'arrow', 'Arrow', poly([[0, 0.28], [0.6, 0.28], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.72], [0, 0.72]]), { aspect: 1.6, inset: [0.04, 0.3, 0.2, 0.3] });
add('Arrows', 'arrow2', 'Double arrow', poly([[0, 0.5], [0.28, 0], [0.28, 0.28], [0.72, 0.28], [0.72, 0], [1, 0.5], [0.72, 1], [0.72, 0.72], [0.28, 0.72], [0.28, 1]]), { aspect: 1.9, inset: [0.16, 0.3, 0.16, 0.3] });
add('Arrows', 'chevron', 'Chevron', poly([[0, 0], [0.7, 0], [1, 0.5], [0.7, 1], [0, 1], [0.3, 0.5]]), { aspect: 1.5, inset: [0.3, 0.05, 0.22, 0.05] });
add('Arrows', 'step', 'Step', poly([[0, 0], [0.8, 0], [1, 0.5], [0.8, 1], [0, 1]]), { aspect: 2, inset: [0.05, 0.05, 0.2, 0.05] });
add('Arrows', 'bend', 'Bent arrow', (c, w, h) => { c.moveTo(0, h); c.lineTo(0, h * 0.62); c.quadraticCurveTo(0, h * 0.2, w * 0.42, h * 0.2); c.lineTo(w * 0.62, h * 0.2); c.lineTo(w * 0.62, 0); c.lineTo(w, h * 0.34); c.lineTo(w * 0.62, h * 0.68); c.lineTo(w * 0.62, h * 0.48); c.lineTo(w * 0.42, h * 0.48); c.quadraticCurveTo(w * 0.28, h * 0.48, w * 0.28, h * 0.62); c.lineTo(w * 0.28, h); c.closePath(); }, { inset: [0.2, 0.2, 0.12, 0.52] });

add('Speech', 'speech', 'Speech bubble', (c, w, h) => { const b = h * 0.8, r = Math.min(w, b) * 0.16; c.moveTo(r, 0); c.lineTo(w - r, 0); c.quadraticCurveTo(w, 0, w, r); c.lineTo(w, b - r); c.quadraticCurveTo(w, b, w - r, b); c.lineTo(w * 0.42, b); c.lineTo(w * 0.2, h); c.lineTo(w * 0.24, b); c.lineTo(r, b); c.quadraticCurveTo(0, b, 0, b - r); c.lineTo(0, r); c.quadraticCurveTo(0, 0, r, 0); c.closePath(); }, { aspect: 1.35, inset: [0.06, 0.05, 0.06, 0.24] });
add('Speech', 'speech2', 'Round bubble', (c, w, h) => { c.moveTo(w * 0.24, h * 0.79); c.lineTo(w * 0.12, h); c.lineTo(w * 0.44, h * 0.86); c.bezierCurveTo(w * 0.8, h * 0.9, w, h * 0.68, w, h * 0.43); c.bezierCurveTo(w, h * 0.18, w * 0.78, 0, w / 2, 0); c.bezierCurveTo(w * 0.22, 0, 0, h * 0.18, 0, h * 0.43); c.bezierCurveTo(0, h * 0.58, w * 0.09, h * 0.71, w * 0.24, h * 0.79); c.closePath(); }, { aspect: 1.2, inset: [0.14, 0.12, 0.14, 0.26] });
add('Speech', 'shout', 'Shout', (() => { const r = rng(42); const k = Array.from({ length: 28 }, (_, i) => (i % 2 ? 0.66 + r() * 0.08 : 0.86 + r() * 0.14)); return poly(ring(28, (i) => k[i])); })(), { aspect: 1.4, inset: [0.22, 0.22, 0.22, 0.22] });

add('Paper', 'torn1', 'Torn paper', torn(3, true, true, true, true), { aspect: 1.3, inset: [0.06, 0.06, 0.06, 0.06] });
add('Paper', 'torn2', 'Torn at the bottom', torn(5, false, false, true, false, 0.05), { aspect: 1.2, inset: [0.05, 0.05, 0.05, 0.1] });
add('Paper', 'torn3', 'Torn strip', torn(8, true, false, true, false, 0.14), { aspect: 5, inset: [0.04, 0.16, 0.04, 0.16] });
add('Paper', 'tape', 'Tape', tape, { aspect: 3.6, inset: [0.06, 0.05, 0.06, 0.05] });
add('Paper', 'note', 'Folded note', poly([[0, 0], [1, 0], [1, 0.82], [0.82, 1], [0, 1]]), { inset: [0.08, 0.08, 0.08, 0.1] });

export const SHAPES: Readonly<Record<string, ShapeDef>> = S;

/** Starts a path with the outline of `id`; the caller fills, strokes or clips it. */
export function tracePath(c: PathCtx, id: string, w: number, h: number, radius = 0) {
  c.beginPath();
  (S[id] ?? S.rect).draw(c, w, h, radius);
}

// ---------------------------------------------------------------- frames: objects that hold a picture

export interface FrameDef { name: string; aspect: number; /** where the picture goes */ hole: (w: number, h: number) => { x: number; y: number; w: number; h: number; r: number }; parts: (w: number, h: number) => { fill: string; shape: string; x: number; y: number; w: number; h: number; r?: number; over?: boolean }[] }
export const FRAMES: Readonly<Record<string, FrameDef>> = {
  polaroid: { name: 'Instant photo', aspect: 0.84, hole: (w, h) => ({ x: w * 0.06, y: w * 0.06, w: w * 0.88, h: h - w * 0.28, r: 0 }), parts: (w, h) => [{ fill: '#fbfaf6', shape: 'rect', x: 0, y: 0, w, h, r: w * 0.012 }] },
  print: { name: 'Print with border', aspect: 0.75, hole: (w, h) => ({ x: w * 0.05, y: w * 0.05, w: w * 0.9, h: h - w * 0.1, r: 0 }), parts: (w, h) => [{ fill: '#ffffff', shape: 'rect', x: 0, y: 0, w, h }] },
  taped: { name: 'Taped print', aspect: 0.8, hole: (w, h) => ({ x: w * 0.05, y: h * 0.09, w: w * 0.9, h: h * 0.87, r: 0 }), parts: (w, h) => [{ fill: '#ffffff', shape: 'rect', x: 0, y: h * 0.055, w, h: h * 0.945 }, { fill: '#e9c46acc', shape: 'tape', x: w * 0.32, y: 0, w: w * 0.36, h: h * 0.09, over: true }] },
  film: { name: 'Film strip', aspect: 1.5, hole: (w, h) => ({ x: w * 0.03, y: h * 0.17, w: w * 0.94, h: h * 0.66, r: h * 0.02 }), parts: (w, h) => { const n = Math.max(4, Math.round(w / (h * 0.14))), s = w / n; return [{ fill: '#16171a', shape: 'rect', x: 0, y: 0, w, h }, ...Array.from({ length: n * 2 }, (_, i) => ({ fill: '#e9eae6', shape: 'rect', x: (i % n) * s + s * 0.25, y: i < n ? h * 0.045 : h * 0.875, w: s * 0.5, h: h * 0.08, r: h * 0.014 }))]; } },
  phone: { name: 'Phone', aspect: 0.49, hole: (w, h) => ({ x: w * 0.045, y: w * 0.045, w: w * 0.91, h: h - w * 0.09, r: w * 0.11 }), parts: (w, h) => [{ fill: '#202225', shape: 'rect', x: 0, y: 0, w, h, r: w * 0.15 }, { fill: '#202225', shape: 'pill', x: w * 0.36, y: w * 0.085, w: w * 0.28, h: w * 0.07, over: true }] },
  tablet: { name: 'Tablet', aspect: 0.75, hole: (w, h) => ({ x: w * 0.05, y: w * 0.05, w: w * 0.9, h: h - w * 0.1, r: w * 0.02 }), parts: (w, h) => [{ fill: '#202225', shape: 'rect', x: 0, y: 0, w, h, r: w * 0.06 }] },
  laptop: { name: 'Laptop', aspect: 1.62, hole: (w, h) => ({ x: w * 0.12, y: h * 0.045, w: w * 0.76, h: h * 0.79, r: w * 0.004 }), parts: (w, h) => [{ fill: '#202225', shape: 'rect', x: w * 0.1, y: 0, w: w * 0.8, h: h * 0.9, r: w * 0.018 }, { fill: '#c5c9cc', shape: 'rect', x: 0, y: h * 0.9, w, h: h * 0.055, r: w * 0.004 }, { fill: '#a3a8ac', shape: 'trapezoid', x: 0, y: h * 0.955, w, h: h * 0.045 }] },
  browser: { name: 'Browser window', aspect: 1.45, hole: (w, h) => ({ x: 0, y: w * 0.06, w, h: h - w * 0.06, r: 0 }), parts: (w, h) => [{ fill: '#e4e6e1', shape: 'rect', x: 0, y: 0, w, h, r: w * 0.014 }, { fill: '#ffffff', shape: 'pill', x: w * 0.16, y: w * 0.014, w: w * 0.68, h: w * 0.032 }, ...[0, 1, 2].map((i) => ({ fill: '#b3b8b0', shape: 'ellipse', x: w * (0.022 + i * 0.027), y: w * 0.021, w: w * 0.018, h: w * 0.018 }))] },
  poster: { name: 'Framed poster', aspect: 0.72, hole: (w, h) => ({ x: w * 0.12, y: w * 0.12, w: w * 0.76, h: h - w * 0.24, r: 0 }), parts: (w, h) => [{ fill: '#3a2c22', shape: 'rect', x: 0, y: 0, w, h }, { fill: '#f7f5ef', shape: 'rect', x: w * 0.035, y: w * 0.035, w: w * 0.93, h: h - w * 0.07 }] },
};
