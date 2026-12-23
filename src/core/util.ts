// Small helpers shared by the document model, the painter and the UI. No DOM here: tests run them in Node.

export const uid = () => Math.random().toString(36).slice(2, 10); // unique enough inside one design
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const round = (v: number, d = 0) => { const k = 10 ** d; return Math.round(v * k) / k; };

/** Repeatable random numbers: the same seed always draws the same blob, texture or layout. */
export function rng(seed: number | string) {
  let a = typeof seed === 'string' ? hash(seed) : seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------- colors: '#rrggbb' or '#rrggbbaa'

export type RGB = [number, number, number];

export function parseColor(c: string): [number, number, number, number] {
  let h = c.replace('#', '');
  if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return [0, 0, 0, 1];
  return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
}

const hex2 = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
export const toHex = (r: number, g: number, b: number, a = 1) => `#${hex2(r)}${hex2(g)}${hex2(b)}${a < 1 ? hex2(a * 255) : ''}`;
export const withAlpha = (c: string, a: number) => { const [r, g, b] = parseColor(c); return toHex(r, g, b, a); };

export function mix(a: string, b: string, t: number) {
  const x = parseColor(a), y = parseColor(b);
  return toHex(lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t), lerp(x[3], y[3], t));
}

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const gam = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(c: string) {
  const [r, g, b] = parseColor(c);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
export function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** White text, or near-black where white would be hard to read. */
export const inkOn = (c: string) => (contrast(c, '#ffffff') >= 2.7 ? '#ffffff' : '#141414');

/** OKLab: distances in it match what the eye calls similar. */
export function toLab([r, g, b]: RGB | number[]): RGB {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function fromLab([L, a, b]: RGB): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp(gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), 0, 255),
    clamp(gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), 0, 255),
    clamp(gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s), 0, 255),
  ];
}

/** The `n` colors that sum up an image, most present first. `data` is RGBA. */
export function extractPalette(data: Uint8ClampedArray | Uint8Array, n = 6): string[] {
  const pts: RGB[] = [];
  const step = Math.max(1, Math.floor(data.length / 4 / 6000)) * 4;
  for (let i = 0; i < data.length; i += step) if (data[i + 3] > 200) pts.push(toLab([data[i], data[i + 1], data[i + 2]]));
  if (!pts.length) return [];
  const d2 = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 * 2 + (a[2] - b[2]) ** 2 * 2; // hue counts more than lightness
  // Farthest-point start keeps small vivid accents that random starts would drown in the average.
  const centers: RGB[] = [pts[0]];
  while (centers.length < n) {
    let best = pts[0], bd = -1;
    for (const p of pts) { const d = Math.min(...centers.map((c) => d2(p, c))); if (d > bd) { bd = d; best = p; } }
    if (bd < 0.0004) break;
    centers.push(best);
  }
  let counts: number[] = [];
  for (let it = 0; it < 12; it++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let k = 0, bd = Infinity;
      centers.forEach((c, i) => { const d = d2(p, c); if (d < bd) { bd = d; k = i; } });
      const s = sum[k]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    sum.forEach((s, i) => { if (s[3]) centers[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    counts = sum.map((s) => s[3]);
  }
  return centers.map((c, i) => ({ c, n: counts[i] })).filter((x) => x.n).sort((a, b) => b.n - a.n).map((x) => toHex(...fromLab(x.c)));
}

/** The `n` most different colors of several palettes, dark to light. The first palette colors weigh more. */
export function mergePalettes(palettes: string[][], n: number): string[] {
  const all = palettes.flatMap((p) => p.map((c, i) => ({ c, lab: toLab(parseColor(c)), k: 1 / (1 + i * 0.25) })));
  const out = all.slice(0, 1), far = (x: (typeof all)[number]) => Math.min(...out.map((o) => Math.hypot(o.lab[0] - x.lab[0], (o.lab[1] - x.lab[1]) * 1.6, (o.lab[2] - x.lab[2]) * 1.6)));
  while (out.length < Math.min(n, all.length)) { const next = all.reduce((a, b) => (far(b) * b.k > far(a) * a.k ? b : a)); if (far(next) < 0.03) break; out.push(next); }
  return out.map((o) => o.c).sort((a, b) => luminance(a) - luminance(b));
}
