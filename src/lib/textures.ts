// Pictures drawn by code: landscapes, still lifes, fabrics, stones and patterns. They fill the templates, serve as
// backgrounds, and work offline. A source is "gen:<name>:<seed>:<colors without #, comma separated>".
import { applyAdjust } from '../core/pictures.ts';
import { tracePath } from '../core/shapes.ts';
import { clamp, lerp, mix, rng, withAlpha } from '../core/util.ts';

type C = CanvasRenderingContext2D;
interface Tools { c: C; w: number; h: number; s: number; k: string[]; r: () => number; n: (x: number, y: number) => number }
interface Texture { name: string; group: 'Scenes' | 'Materials' | 'Patterns' | 'Gradients'; colors: string[]; /** photo-like: gets film grain */ grain?: number; draw: (t: Tools) => void }

/** Smooth noise, -1..1. */
function noise(seed: number) {
  const r = rng(seed), g = Array.from({ length: 1024 }, () => r() * 2 - 1), at = (x: number, y: number) => g[(x * 57 + y * 131) & 1023], f = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => { const X = Math.floor(x), Y = Math.floor(y), u = f(x - X), v = f(y - Y); return lerp(lerp(at(X, Y), at(X + 1, Y), u), lerp(at(X, Y + 1), at(X + 1, Y + 1), u), v); };
}
const fall = (c: C, y0: number, y1: number, ...stops: string[]) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach((k, i) => g.addColorStop(stops.length > 1 ? i / (stops.length - 1) : 0, k)); return g; };
const across = (c: C, x0: number, x1: number, ...stops: string[]) => { const g = c.createLinearGradient(x0, 0, x1, 0); stops.forEach((k, i) => g.addColorStop(i / (stops.length - 1), k)); return g; };
const disc = (c: C, x: number, y: number, r: number, fill: string | CanvasGradient) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); c.fill(); };
const halo = (c: C, x: number, y: number, r: number, color: string, a: number) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, withAlpha(color, a)); g.addColorStop(1, withAlpha(color, 0)); disc(c, x, y, r, g); };
/** Ground under a height line. */
const land = ({ c, w, h }: Tools, y: (x: number) => number, fill: string | CanvasGradient) => { c.fillStyle = fill; c.beginPath(); c.moveTo(0, h); for (let i = 0; i <= 160; i++) c.lineTo((i / 160) * w, y(i / 160)); c.lineTo(w, h); c.closePath(); c.fill(); };
const at = (c: C, x: number, y: number, turn: number, draw: () => void) => { c.save(); c.translate(x, y); c.rotate(turn); draw(); c.restore(); };
const shape = (c: C, id: string, x: number, y: number, w: number, h: number, fill: string | CanvasGradient, r = 0) => { c.save(); c.translate(x, y); tracePath(c, id, w, h, r); c.fillStyle = fill; c.fill(); c.restore(); };
const leaf = (c: C, len: number, wide: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.42, -wide, len, 0); c.quadraticCurveTo(len * 0.42, wide, 0, 0); c.fill(); };
/** A bending stem with leaves on both sides. */
function branch(c: C, len: number, leaves: number, size: number, color: string, stem: string, r: () => number) {
  c.strokeStyle = stem; c.lineWidth = Math.max(1, size * 0.07); c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -len * 0.12, len, 0); c.stroke();
  for (let i = 1; i <= leaves; i++) { const t = i / (leaves + 0.5), x = len * t, y = -len * 0.24 * t * (1 - t); at(c, x, y, (i % 2 ? -1 : 1) * (0.75 + r() * 0.3), () => leaf(c, size * (1.15 - t * 0.45), size * 0.3, color)); }
  at(c, len, 0, 0, () => leaf(c, size * 0.75, size * 0.24, color));
}

export const TEXTURES: Record<string, Texture> = {
  dunes: { name: 'Dunes', group: 'Scenes', grain: 10, colors: ['#f3dcc0', '#e8b98f', '#fff3dc', '#d98f5c', '#7d4226'], draw: (t) => {
    const { c, w, h, s, k, r, n } = t;
    c.fillStyle = fall(c, 0, h * 0.7, k[0], k[1]); c.fillRect(0, 0, w, h);
    const sx = w * (0.25 + r() * 0.5), sy = h * (0.2 + r() * 0.14); halo(c, sx, sy, s * 0.4, k[2], 0.75); disc(c, sx, sy, s * 0.05, k[2]);
    for (let i = 0; i < 5; i++) {
      const f = i / 4, y0 = h * (0.46 + f * 0.42), ph = r() * 6, amp = h * (0.05 + f * 0.05), line = (x: number) => y0 + Math.sin(x * (2.6 + i * 0.4) + ph) * amp + n(x * 3, i * 9) * amp * 0.4;
      land(t, line, fall(c, y0 - amp, y0 + h * 0.34, mix(k[1], k[3], 0.25 + f * 0.75), mix(k[3], k[4], 0.2 + f * 0.7)));
      c.fillStyle = withAlpha(k[4], 0.13 + f * 0.12); c.beginPath(); // shaded side of the crest
      for (let q = 0; q <= 160; q++) { const x = q / 160; c.lineTo(x * w, line(x)); }
      for (let q = 160; q >= 0; q--) { const x = q / 160; c.lineTo(x * w, line(x) + Math.max(0, Math.cos(x * (2.6 + i * 0.4) + ph)) * h * 0.13); }
      c.fill();
    }
  } },
  ridge: { name: 'Misty ridges', group: 'Scenes', grain: 10, colors: ['#e9eeec', '#c4d2cf', '#5d7f7c', '#16302f'], draw: (t) => {
    const { c, w, h, k, r } = t;
    c.fillStyle = fall(c, 0, h, k[0], k[1]); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      const f = i / 5, y0 = h * (0.34 + f * 0.48), n = noise(Math.floor(r() * 1e6)), col = f < 0.5 ? mix(k[1], k[2], f * 2) : mix(k[2], k[3], f * 2 - 1);
      land(t, (x) => y0 - (Math.abs(n(x * 3.2, 0)) * 0.2 + n(x * 9, 3) * 0.04 + n(x * 28, 7) * 0.012) * h * (1.1 - f * 0.45), fall(c, y0 - h * 0.16, y0 + h * 0.2, col, mix(col, k[0], 0.55 * (1 - f))));
    }
  } },
  sea: { name: 'Sea', group: 'Scenes', grain: 10, colors: ['#f6d9c4', '#f2b5a0', '#fff1dd', '#41798a', '#123644'], draw: ({ c, w, h, s, k, r }) => {
    const y = h * 0.52, sx = w * (0.3 + r() * 0.4);
    c.fillStyle = fall(c, 0, y, k[0], k[1]); c.fillRect(0, 0, w, y + 1);
    halo(c, sx, y - s * 0.1, s * 0.5, k[2], 0.8); disc(c, sx, y - s * 0.1, s * 0.07, k[2]);
    c.fillStyle = fall(c, y, h, k[3], k[4]); c.fillRect(0, y, w, h - y);
    for (let i = 0; i < 900; i++) { const d = r() ** 1.7, yy = y + d * (h - y), near = Math.exp(-(((r() - 0.5) * 4) ** 2)), x = r() < 0.55 ? sx + (r() - 0.5) * s * (0.12 + d * 0.5) : r() * w, len = s * (0.006 + d * 0.06) * (0.4 + r()); c.fillStyle = withAlpha(r() < 0.6 ? k[2] : k[4], (0.06 + 0.24 * near) * (1 - d * 0.5)); c.fillRect(x - len / 2, yy, len, Math.max(1, s * 0.0012 + d * s * 0.004)); }
  } },
  shadows: { name: 'Window light', group: 'Scenes', grain: 12, colors: ['#e9d9c6', '#fbf0df', '#8d6f58'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = across(c, 0, w, mix(k[0], k[2], 0.16), k[0]); c.fillRect(0, 0, w, h);
    c.save(); c.filter = `blur(${s * 0.006}px)`; c.translate(w * 0.5, h * 0.48); c.transform(1, -0.26, 0.12, 1, 0, 0); c.fillStyle = withAlpha(k[1], 0.95);
    const pw = s * 0.26, ph = s * 0.3; for (let i = -1; i < 1; i++) for (let j = -1; j < 1; j++) c.fillRect(i * pw + s * 0.012, j * ph + s * 0.012, pw - s * 0.024, ph - s * 0.024);
    c.restore();
    c.save(); c.filter = `blur(${s * 0.009}px)`;
    for (let i = 0; i < 5; i++) at(c, w * (0.02 + r() * 0.3), h * (1.02 - r() * 0.3), -0.5 - r() * 0.9, () => branch(c, s * (0.5 + r() * 0.35), 9, s * 0.13, withAlpha(k[2], 0.34), withAlpha(k[2], 0.34), r));
    c.restore();
  } },
  still: { name: 'Still life', group: 'Scenes', grain: 12, colors: ['#e7ded2', '#cdbba7', '#b5573a', '#2f3e36', '#f6efe5'], draw: ({ c, w, h, s, k, r }) => {
    const y = h * 0.72; c.fillStyle = across(c, 0, w, k[0], mix(k[0], k[1], 0.75)); c.fillRect(0, 0, w, h); c.fillStyle = fall(c, y, h, k[1], mix(k[1], '#000000', 0.18)); c.fillRect(0, y, w, h - y);
    const body = (x: number, bw: number, bh: number, neck: number, col: string, base = y + s * 0.05) => {
      c.save(); c.filter = `blur(${s * 0.012}px)`; c.fillStyle = 'rgba(30,20,10,.28)'; c.beginPath(); c.ellipse(x + bw * 0.5, base, bw * 0.95, bw * 0.13, 0, 0, 7); c.fill(); c.restore();
      c.fillStyle = across(c, x - bw / 2, x + bw / 2, mix(col, '#ffffff', 0.22), col, mix(col, '#000000', 0.42)); c.beginPath();
      c.moveTo(x - neck / 2, base - bh); c.bezierCurveTo(x - neck / 2, base - bh * 0.72, x - bw * 0.62, base - bh * 0.7, x - bw / 2, base - bh * 0.34); c.bezierCurveTo(x - bw * 0.42, base - bh * 0.04, x - bw * 0.3, base, x, base); c.bezierCurveTo(x + bw * 0.3, base, x + bw * 0.42, base - bh * 0.04, x + bw / 2, base - bh * 0.34); c.bezierCurveTo(x + bw * 0.62, base - bh * 0.7, x + neck / 2, base - bh * 0.72, x + neck / 2, base - bh); c.closePath(); c.fill();
      c.fillStyle = mix(col, '#000000', 0.5); c.beginPath(); c.ellipse(x, base - bh, neck / 2, neck * 0.13, 0, 0, 7); c.fill();
    };
    const x = w * 0.42, base = y + s * 0.05; for (let i = 0; i < 6; i++) at(c, x, base - s * 0.36, -Math.PI / 2 + (i - 2.5) * 0.24 + (r() - 0.5) * 0.1, () => branch(c, s * (0.3 + r() * 0.14), 7, s * 0.075, i % 2 ? k[3] : mix(k[3], k[4], 0.22), mix(k[3], '#000000', 0.2), r));
    body(x, s * 0.23, s * 0.37, s * 0.08, k[2]); body(w * 0.68, s * 0.17, s * 0.19, s * 0.1, k[4], y + s * 0.09);
    const o = w * 0.2, q = y + s * 0.07; const g = c.createRadialGradient(o - s * 0.02, q - s * 0.03, 0, o, q, s * 0.075); g.addColorStop(0, mix(k[2], '#ffffff', 0.45)); g.addColorStop(1, mix(k[2], '#000000', 0.25)); disc(c, o, q, s * 0.055, g);
  } },
  arcade: { name: 'Arcade', group: 'Scenes', grain: 10, colors: ['#f1d7bd', '#c9764f', '#7f3b2a', '#9fc4cf', '#fbeede'], draw: ({ c, w, h, s, k }) => {
    c.fillStyle = fall(c, 0, h * 0.6, k[3], mix(k[3], k[4], 0.7)); c.fillRect(0, 0, w, h);
    c.fillStyle = across(c, 0, w, k[1], mix(k[1], k[0], 0.4)); c.fillRect(0, h * 0.16, w, h);
    const n = Math.max(2, Math.round(w / (s * 0.3))), bw = w / n, top = h * 0.3, ah = h * 0.56;
    for (let i = 0; i < n; i++) { const x = i * bw + bw * 0.16, aw = bw * 0.68; shape(c, 'arch', x, top, aw, ah, mix(k[2], '#000000', 0.12)); c.save(); c.translate(x, top); tracePath(c, 'arch', aw, ah); c.clip(); c.fillStyle = across(c, 0, aw, k[0], mix(k[0], k[1], 0.45)); c.fillRect(0, 0, aw * 0.26, ah); c.fillStyle = withAlpha(k[4], 0.85); c.beginPath(); c.moveTo(aw * 0.26, ah); c.lineTo(aw * 0.92, ah); c.lineTo(aw * 0.26, ah * 0.52); c.fill(); c.restore(); }
    c.fillStyle = withAlpha(k[4], 0.7); c.fillRect(0, h * 0.16, w, h * 0.02); c.fillStyle = fall(c, h * 0.86, h, k[0], mix(k[0], k[2], 0.35)); c.fillRect(0, h * 0.86, w, h);
  } },
  foliage: { name: 'Foliage', group: 'Scenes', grain: 10, colors: ['#0f2419', '#1f4a31', '#3d7a4c', '#9dc08b'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { const f = i / 70, col = f < 0.5 ? mix(k[0], k[1], f * 2) : mix(k[1], r() < 0.2 ? k[3] : k[2], f * 2 - 1), len = s * (0.18 + r() * 0.2); at(c, r() * w, r() * h, r() * 7, () => { leaf(c, len, len * 0.3, col); c.strokeStyle = withAlpha(k[3], 0.12 + f * 0.2); c.lineWidth = s * 0.0016; c.beginPath(); c.moveTo(0, 0); c.lineTo(len * 0.96, 0); for (let q = 1; q < 7; q++) { const x = (len * q) / 7.5; c.moveTo(x, 0); c.lineTo(x + len * 0.09, -len * 0.09); c.moveTo(x, 0); c.lineTo(x + len * 0.09, len * 0.09); } c.stroke(); }); }
  } },
  sky: { name: 'Clouds', group: 'Scenes', grain: 8, colors: ['#5f9cc9', '#cfe4ee', '#ffffff'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = fall(c, 0, h, k[0], k[1]); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) { const x = r() * w, y = h * (0.2 + r() * 0.75), z = s * (0.07 + r() * 0.13); for (let q = 0; q < 26; q++) halo(c, x + (r() - 0.5) * z * 4.4, y + (r() - 0.7) * z * 0.9, z * (0.4 + r() * 0.7), k[2], 0.2); }
  } },
  night: { name: 'Night', group: 'Scenes', grain: 8, colors: ['#0b1026', '#27305a', '#c7b8e8', '#fdf3d0'], draw: (t) => {
    const { c, w, h, s, k, r, n } = t; c.fillStyle = fall(c, 0, h, k[0], k[1], mix(k[1], k[2], 0.4)); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) disc(c, r() * w, r() ** 1.4 * h * 0.8, s * (0.0006 + r() ** 5 * 0.003), withAlpha('#ffffff', 0.3 + r() * 0.7));
    halo(c, w * 0.72, h * 0.24, s * 0.24, k[3], 0.4); disc(c, w * 0.72, h * 0.24, s * 0.06, k[3]); for (let i = 0; i < 3; i++) land(t, (x) => h * (0.74 + i * 0.08) - Math.abs(n(x * (3 + i), i * 5)) * h * 0.13, mix(k[1], k[0], 0.45 + i * 0.26));
  } },
  drape: { name: 'Drape', group: 'Materials', grain: 8, colors: ['#c98f86', '#5c2c2e', '#f2cdc3'], draw: ({ c, w, h, s, k, n }) => {
    const step = Math.max(1, s / 900);
    for (let x = 0; x < w; x += step) { const u = (x / s) * 9, a = Math.sin(u + n(u * 0.5, 1) * 2.2), b = Math.sin(u + 0.7 + n(u * 0.5, 4) * 2.2), col = (v: number) => (v < 0 ? mix(k[0], k[1], -v * 0.85) : mix(k[0], k[2], v * 0.8)); c.fillStyle = fall(c, 0, h, col(a), col(lerp(a, b, 0.6)), col(b)); c.fillRect(x, 0, step + 1, h); }
  } },
  linen: { name: 'Linen', group: 'Materials', colors: ['#e6ddcf', '#a8977c'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 260;
    for (let y = 0; y < h; y += g) { c.fillStyle = withAlpha(r() < 0.5 ? k[1] : '#ffffff', r() * 0.3); c.fillRect(0, y, w, g * (0.4 + r() * 0.5)); }
    for (let x = 0; x < w; x += g) { c.fillStyle = withAlpha(r() < 0.5 ? k[1] : '#ffffff', r() * 0.3); c.fillRect(x, 0, g * (0.4 + r() * 0.5), h); }
    for (let i = 0; i < 130; i++) { c.fillStyle = withAlpha(k[1], 0.2 + r() * 0.2); if (r() < 0.5) c.fillRect(r() * w, r() * h, s * (0.02 + r() * 0.07), g * 0.9); else c.fillRect(r() * w, r() * h, g * 0.9, s * (0.02 + r() * 0.07)); }
  } },
  paper: { name: 'Paper', group: 'Materials', grain: 9, colors: ['#f4f1e9', '#b9b09b'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) halo(c, r() * w, r() * h, s * (0.05 + r() * 0.16), r() < 0.5 ? k[1] : '#ffffff', 0.07);
    c.lineWidth = s * 0.0009; for (let i = 0; i < 420; i++) { const x = r() * w, y = r() * h, a = r() * 7, l = s * (0.004 + r() * 0.02); c.strokeStyle = withAlpha(k[1], 0.1 + r() * 0.25); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.9) * l * 1.6, y + Math.sin(a + 0.9) * l * 1.6); c.stroke(); }
  } },
  plaster: { name: 'Plaster', group: 'Materials', grain: 12, colors: ['#d9c4b1', '#b3957d', '#f3e6d8'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); c.lineCap = 'round';
    for (let i = 0; i < 900; i++) { const x = r() * w, y = r() * h, R = s * (0.06 + r() * 0.2), a = r() * 7; c.strokeStyle = withAlpha(r() < 0.5 ? k[1] : k[2], 0.05 + r() * 0.09); c.lineWidth = s * (0.004 + r() * 0.03); c.beginPath(); c.arc(x, y, R, a, a + 0.5 + r()); c.stroke(); }
  } },
  marble: { name: 'Marble', group: 'Materials', grain: 5, colors: ['#f3f1ee', '#8d8a8c', '#c9b27c'], draw: ({ c, w, h, s, k, r, n }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) halo(c, r() * w, r() * h, s * (0.12 + r() * 0.25), k[1], 0.09);
    c.lineCap = c.lineJoin = 'round'; const tilt = 0.6 + r() * 0.5;
    for (let i = 0; i < 26; i++) { let x = r() * w * 1.4 - w * 0.4, y = -s * 0.05; const gold = i % 7 === 3, wide = s * (0.0008 + r() ** 4 * 0.007); for (let q = 0; q < 160; q++) { const a = tilt + n(x / s * 5 + i, y / s * 5) * 1.5, l = s * 0.014; const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l; c.strokeStyle = withAlpha(gold ? k[2] : k[1], (0.14 + 0.3 * Math.abs(n(q * 0.1, i))) * (gold ? 1.3 : 1)); c.lineWidth = wide * (0.5 + Math.abs(n(q * 0.07, i + 9)) * 2); c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); x = nx; y = ny; } }
  } },
  terrazzo: { name: 'Terrazzo', group: 'Materials', colors: ['#f2ece3', '#c8553d', '#2d5d5b', '#e6b655', '#8f9a94', '#3c3a3d'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const area = (w * h) / (s * s);
    for (let i = 0; i < 520 * area; i++) { const x = r() * w, y = r() * h, z = s * (0.004 + r() ** 3 * 0.034), m = 4 + Math.floor(r() * 4); c.fillStyle = k[1 + Math.floor(r() * (k.length - 1))]; c.beginPath(); for (let q = 0; q < m; q++) { const a = (q / m) * Math.PI * 2 + r() * 0.6, d = z * (0.6 + r() * 0.5); c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } c.fill(); }
  } },
  wood: { name: 'Wood', group: 'Materials', grain: 6, colors: ['#c99c6c', '#7d5130', '#e8c79c'], draw: ({ c, w, h, s, k, r, n }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 210;
    for (let y = -s * 0.1; y < h + s * 0.1; y += g) { c.strokeStyle = withAlpha(r() < 0.6 ? k[1] : k[2], 0.1 + r() * 0.34); c.lineWidth = g * (0.3 + r() * 1.3); c.beginPath(); for (let i = 0; i <= 50; i++) { const x = (i / 50) * w; c.lineTo(x, y + n((x / s) * 1.5, (y / s) * 5) * s * 0.045 + n((x / s) * 5, (y / s) * 9) * s * 0.006); } c.stroke(); }
  } },
  tiles: { name: 'Glazed tiles', group: 'Materials', colors: ['#2f7d78', '#7fc0b2', '#0f3f44', '#efe9dd'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[3]; c.fillRect(0, 0, w, h); const g = s / 9;
    for (let y = 0; y < h; y += g) for (let x = 0; x < w; x += g) { const v = r(), col = v < 0.5 ? mix(k[0], k[2], v) : mix(k[0], k[1], v - 0.4), a = r() * 7; const q = c.createLinearGradient(x + g / 2 - Math.cos(a) * g / 2, y + g / 2 - Math.sin(a) * g / 2, x + g / 2 + Math.cos(a) * g / 2, y + g / 2 + Math.sin(a) * g / 2); q.addColorStop(0, mix(col, '#ffffff', 0.16)); q.addColorStop(1, mix(col, '#000000', 0.12)); at(c, x + g / 2, y + g / 2, (r() - 0.5) * 0.02, () => shape(c, 'rect', -g * 0.475, -g * 0.475, g * 0.95, g * 0.95, q, g * 0.03)); }
  } },
  pebbles: { name: 'Pebbles', group: 'Materials', grain: 10, colors: ['#3a3834', '#a79f93', '#d8d0c4', '#6f7674'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 8;
    for (let y = -g; y < h + g; y += g * 0.72) for (let x = -g; x < w + g; x += g * 0.95) { const z = g * (0.75 + r() * 0.55), col = mix(k[1 + Math.floor(r() * 3)], k[2], r() * 0.4), px = x + (r() - 0.5) * g * 0.5, py = y + (r() - 0.5) * g * 0.4; at(c, px, py, r() * 3, () => { shape(c, `blob${1 + Math.floor(r() * 8)}`, -z / 2 + z * 0.04, -z * 0.36 + z * 0.06, z, z * 0.76, withAlpha('#000000', 0.35)); const q = c.createRadialGradient(-z * 0.15, -z * 0.15, 0, 0, 0, z * 0.7); q.addColorStop(0, mix(col, '#ffffff', 0.35)); q.addColorStop(1, mix(col, '#000000', 0.35)); shape(c, `blob${1 + Math.floor(r() * 8)}`, -z / 2, -z * 0.38, z, z * 0.76, q); }); }
  } },
  citrus: { name: 'Citrus', group: 'Patterns', colors: ['#fbe3c0', '#f08a24', '#ffd08a', '#fff6e6'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 3.6;
    for (let j = -1; j * g * 0.88 < h + g; j++) for (let i = -1; i * g < w + g; i++) at(c, i * g + (j % 2 ? g / 2 : 0), j * g * 0.88, r() * 7, () => { const R = g * 0.42; disc(c, 0, 0, R, k[1]); disc(c, 0, 0, R * 0.9, k[3]); for (let q = 0; q < 9; q++) at(c, 0, 0, (q / 9) * Math.PI * 2, () => { c.fillStyle = q % 2 ? k[1] : mix(k[1], k[2], 0.35); c.beginPath(); c.moveTo(R * 0.09, 0); c.lineTo(R * 0.78, -R * 0.24); c.quadraticCurveTo(R * 0.92, 0, R * 0.78, R * 0.24); c.closePath(); c.fill(); }); });
  } },
  contour: { name: 'Contour lines', group: 'Patterns', colors: ['#f2efe6', '#35594f'], draw: ({ c, w, h, s, k, n }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); c.strokeStyle = k[1]; const g = s / 150, v = (x: number, y: number) => n((x / s) * 3.2, (y / s) * 3.2) + n((x / s) * 7, (y / s) * 7 + 20) * 0.35;
    for (let l = -10; l <= 10; l++) { const L = l * 0.11; c.lineWidth = s * (l % 5 ? 0.0013 : 0.0028); c.beginPath(); for (let y = 0; y < h; y += g) for (let x = 0; x < w; x += g) { const a = v(x, y) - L, b = v(x + g, y) - L, d = v(x + g, y + g) - L, e = v(x, y + g) - L, p: [number, number][] = []; if (a * b < 0) p.push([x + (g * a) / (a - b), y]); if (b * d < 0) p.push([x + g, y + (g * b) / (b - d)]); if (e * d < 0) p.push([x + (g * e) / (e - d), y + g]); if (a * e < 0) p.push([x, y + (g * a) / (a - e)]); for (let i = 0; i + 1 < p.length; i += 2) { c.moveTo(...p[i]); c.lineTo(...p[i + 1]); } } c.stroke(); }
  } },
  gingham: { name: 'Gingham', group: 'Patterns', colors: ['#fbf8f1', '#c8553d'], draw: ({ c, w, h, s, k }) => { c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 14; c.fillStyle = withAlpha(k[1], 0.5); for (let x = 0; x < w; x += g * 2) c.fillRect(x, 0, g, h); for (let y = 0; y < h; y += g * 2) c.fillRect(0, y, w, g); } },
  stripes: { name: 'Awning stripes', group: 'Patterns', colors: ['#fdf6e8', '#2d5d5b'], draw: ({ c, w, h, s, k }) => { c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 16; c.fillStyle = k[1]; for (let x = 0; x < w; x += g * 2) c.fillRect(x, 0, g, h); } },
  check: { name: 'Checkerboard', group: 'Patterns', colors: ['#f4ead9', '#1f2a2c'], draw: ({ c, w, h, s, k }) => { c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 10; c.fillStyle = k[1]; for (let j = 0; j * g < h; j++) for (let i = j % 2; i * g < w; i += 2) c.fillRect(i * g, j * g, g, g); } },
  dots: { name: 'Dots', group: 'Patterns', colors: ['#2f3e36', '#f6c445'], draw: ({ c, w, h, s, k }) => { c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 14; for (let j = 0; j * g * 0.87 < h + g; j++) for (let i = 0; i * g < w + g; i++) disc(c, i * g + (j % 2 ? g / 2 : 0), j * g * 0.87, g * 0.17, k[1]); } },
  waves: { name: 'Waves', group: 'Patterns', colors: ['#123a4a', '#efe3cd'], draw: ({ c, w, h, s, k }) => { c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 9; c.strokeStyle = k[1]; for (let j = 0; j * g * 0.5 < h + g; j++) for (let i = -1; i * g < w + g; i++) { const x = i * g + (j % 2 ? g / 2 : 0), y = j * g * 0.5; for (const f of [0.48, 0.32, 0.16]) { c.beginPath(); c.arc(x, y, g * f, 0, 7); c.fillStyle = k[0]; c.fill(); c.lineWidth = g * 0.035; c.stroke(); } } } },
  cutouts: { name: 'Cut-outs', group: 'Patterns', colors: ['#f7efe2', '#e2583e', '#2f6f62', '#f2b63d', '#27344c', '#f0a9a0'], draw: ({ c, w, h, s, k, r }) => {
    c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const g = s / 4, ids = ['arch', 'half', 'leaf', 'blob2', 'blob5', 'flower6', 'ellipse', 'quarter', 'petal', 'sun'];
    for (let y = 0; y < h; y += g) for (let x = 0; x < w; x += g) { const bg = r() < 0.4 ? k[1 + Math.floor(r() * 5)] : k[0]; c.fillStyle = bg; c.fillRect(x, y, g + 1, g + 1); let col = bg; while (col === bg) col = k[1 + Math.floor(r() * 5)]; at(c, x + g / 2, y + g / 2, (Math.floor(r() * 4) * Math.PI) / 2, () => shape(c, ids[Math.floor(r() * ids.length)], -g * 0.38, -g * 0.38, g * 0.76, g * 0.76, col)); }
  } },
  mesh: { name: 'Soft mesh', group: 'Gradients', grain: 8, colors: ['#f6c8a8', '#e4718a', '#6b4e9b', '#f9e6c8'], draw: ({ c, w, h, s, k, r }) => { c.fillStyle = k[0]; c.fillRect(0, 0, w, h); for (let i = 0; i < 9; i++) halo(c, r() * w, r() * h, s * (0.4 + r() * 0.35), k[i % k.length], 0.9); } },
  aurora: { name: 'Aurora', group: 'Gradients', grain: 8, colors: ['#081b29', '#1fbf9a', '#8be0c0', '#3b5bdb'], draw: ({ c, w, h, s, k, n }) => { c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const st = Math.max(1, s / 420); for (let q = 1; q < 4; q++) for (let x = 0; x < w; x += st) { const u = x / s, y = h * (0.3 + q * 0.13) + n(u * 2.4, q * 8) * h * 0.2, l = h * (0.32 + n(u * 7, q * 3) * 0.12); c.fillStyle = fall(c, y - l, y + l * 0.25, withAlpha(k[q], 0), withAlpha(k[q], 0.42), withAlpha(k[q], 0)); c.fillRect(x, y - l, st + 0.6, l * 1.25); } } },
  duo: { name: 'Two tones', group: 'Gradients', grain: 10, colors: ['#ef8354', '#2d3a5e'], draw: ({ c, w, h, k }) => { const g = c.createLinearGradient(0, 0, w * 0.6, h); g.addColorStop(0, k[0]); g.addColorStop(1, k[1]); c.fillStyle = g; c.fillRect(0, 0, w, h); } },
  orb: { name: 'Orb', group: 'Gradients', grain: 12, colors: ['#f4ede2', '#ef7b45', '#d64550'], draw: ({ c, w, h, s, k }) => { c.fillStyle = k[0]; c.fillRect(0, 0, w, h); const R = Math.min(w, h) * 0.36, g = c.createLinearGradient(0, h / 2 - R, 0, h / 2 + R); g.addColorStop(0, k[2]); g.addColorStop(0.6, k[1]); g.addColorStop(1, withAlpha(k[1], 0)); disc(c, w / 2, h / 2, R, g); void s; } },
};

export interface TextureSource { id: string; seed: number; colors: string[] }
export const textureSrc = (id: string, seed = 1, colors?: string[]) => `gen:${id}:${seed}${colors ? `:${colors.map((c) => c.replace('#', '')).join(',')}` : ''}`;
export function parseTexture(src: string): TextureSource {
  const [, id, seed, colors] = src.split(':'), t = TEXTURES[id] ?? TEXTURES.mesh;
  return { id: TEXTURES[id] ? id : 'mesh', seed: Number(seed) || 1, colors: colors ? t.colors.map((c, i) => (colors.split(',')[i] ? `#${colors.split(',')[i]}` : c)) : t.colors };
}
/** Draws a generated picture over the whole canvas. */
export function drawTexture(c: C, src: string) {
  const { id, seed, colors } = parseTexture(src), t = TEXTURES[id], { width: w, height: h } = c.canvas;
  c.save(); t.draw({ c, w, h, s: Math.max(w, h), k: colors, r: rng(seed * 7717 + 13), n: noise(seed * 31 + 5) }); c.restore();
  if (t.grain) { const p = c.getImageData(0, 0, w, h); applyAdjust(p, { grain: clamp(t.grain, 0, 100) }); c.putImageData(p, 0, 0); }
}
