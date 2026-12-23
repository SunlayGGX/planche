// Picture corrections on raw RGBA pixels, the ready-made looks, and background removal.
import type { Adjust } from './model.ts';
import { clamp, parseColor, rng } from './util.ts';

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

export const ADJUST_KEYS = ['brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'saturation', 'vibrance', 'warmth', 'tint', 'fade', 'sharpen', 'blur', 'vignette', 'grain'] as const;
/** Sliders that only go one way. */
export const ONE_WAY = new Set<string>(['fade', 'sharpen', 'blur', 'vignette', 'grain']);
export const isPlain = (a?: Adjust) => !a || (!a.duotone && ADJUST_KEYS.every((k) => !a[k]));

export const LOOKS: { id: string; name: string; adjust: Adjust }[] = [
  { id: 'none', name: 'Original', adjust: {} },
  { id: 'linen', name: 'Linen', adjust: { brightness: 6, contrast: -14, saturation: -18, warmth: 14, fade: 22 } },
  { id: 'orchard', name: 'Orchard', adjust: { contrast: 10, saturation: 16, warmth: 12, vibrance: 18, shadows: 10 } },
  { id: 'harbour', name: 'Harbour', adjust: { warmth: -24, contrast: 8, saturation: -10, tint: -6, fade: 8 } },
  { id: 'ember', name: 'Ember', adjust: { warmth: 34, contrast: 12, highlights: -14, saturation: 8, vignette: 24 } },
  { id: 'chalk', name: 'Chalk', adjust: { brightness: 14, contrast: -22, saturation: -34, whites: 16, fade: 14 } },
  { id: 'fern', name: 'Fern', adjust: { tint: -22, saturation: -8, contrast: 6, shadows: -8, fade: 12 } },
  { id: 'dusk', name: 'Dusk', adjust: { tint: 18, warmth: -8, brightness: -8, contrast: 14, fade: 14, vignette: 20 } },
  { id: 'crisp', name: 'Crisp', adjust: { contrast: 18, sharpen: 40, vibrance: 14, whites: 10, blacks: -8 } },
  { id: 'archive', name: 'Archive', adjust: { saturation: -38, warmth: 26, contrast: -8, fade: 28, grain: 34, vignette: 18 } },
  { id: 'overcast', name: 'Overcast', adjust: { saturation: -46, contrast: 4, warmth: -10, highlights: -18 } },
  { id: 'neonight', name: 'Night walk', adjust: { brightness: -14, contrast: 26, vibrance: 34, tint: 12, warmth: -18 } },
  { id: 'silver', name: 'Silver', adjust: { saturation: -100, contrast: 10, highlights: 6 } },
  { id: 'ink', name: 'Ink', adjust: { saturation: -100, contrast: 46, blacks: -22, whites: 14, grain: 14 } },
  { id: 'fog', name: 'Fog', adjust: { saturation: -100, contrast: -24, brightness: 10, fade: 30 } },
  { id: 'tea', name: 'Tea', adjust: { duotone: ['#2b1d14', '#f6ead6'] } },
  { id: 'blueprint', name: 'Blueprint', adjust: { duotone: ['#10264d', '#e8f0ff'] } },
  { id: 'risotto', name: 'Riso coral', adjust: { duotone: ['#1f3b57', '#ff8f70'] } },
  { id: 'moss', name: 'Moss', adjust: { duotone: ['#16281c', '#e3ecc4'] } },
  { id: 'plum', name: 'Plum', adjust: { duotone: ['#32142c', '#ffd9c2'] } },
];
export const scaleLook = (a: Adjust, k: number): Adjust => Object.fromEntries(Object.entries(a).map(([key, v]) => [key, typeof v === 'number' ? Math.round(v * k) : v]));

/** Applies every correction except blur (done by the canvas before this). Changes `p` in place. */
export function applyAdjust(p: Pixels, a: Adjust) {
  const { data, width, height } = p, v = (k: (typeof ADJUST_KEYS)[number]) => (a[k] ?? 0) / 100;
  if (v('sharpen')) sharpen(p, v('sharpen') * 1.4);
  // Tone: one curve for the three channels.
  const lut = new Float32Array(256), c = v('contrast'), k = c >= 0 ? 1 + c * 1.6 : 1 + c * 0.8, br = v('brightness') * 0.36;
  for (let i = 0; i < 256; i++) {
    let x = i / 255;
    x += br * (1 - (2 * x - 1) ** 2 * 0.55);
    x += v('highlights') * 0.32 * clamp((x - 0.45) / 0.55, 0, 1) ** 1.4 * (1 - x * 0.35);
    x += v('shadows') * 0.32 * clamp((0.55 - x) / 0.55, 0, 1) ** 1.4 * (0.35 + x);
    x += v('whites') * 0.22 * x ** 4;
    x += v('blacks') * 0.22 * (1 - x) ** 4;
    x = (x - 0.5) * k + 0.5;
    x = x * (1 - v('fade') * 0.28) + v('fade') * 0.17;
    lut[i] = clamp(x, 0, 1) * 255;
  }
  const sat = 1 + v('saturation'), vib = v('vibrance'), warm = v('warmth') * 30, tint = v('tint') * 24, vig = v('vignette'), grain = v('grain') * 46;
  const duo = a.duotone && a.duotone.map(parseColor), r = rng(7);
  const cx = width / 2, cy = height / 2;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (!data[i + 3]) { if (grain) r(); continue; }
      let R = lut[data[i]], G = lut[data[i + 1]], B = lut[data[i + 2]];
      const L = 0.299 * R + 0.587 * G + 0.114 * B;
      let s = sat;
      if (vib) s += vib * (1 - (Math.max(R, G, B) - Math.min(R, G, B)) / 255); // dull colors gain more than vivid ones
      if (s !== 1) { R = L + (R - L) * s; G = L + (G - L) * s; B = L + (B - L) * s; }
      if (warm) { R += warm; B -= warm; G += warm * 0.12; }
      if (tint) { G -= tint; R += tint * 0.5; B += tint * 0.5; }
      if (duo) { const t = clamp((0.299 * R + 0.587 * G + 0.114 * B) / 255, 0, 1); R = duo[0][0] + (duo[1][0] - duo[0][0]) * t; G = duo[0][1] + (duo[1][1] - duo[0][1]) * t; B = duo[0][2] + (duo[1][2] - duo[0][2]) * t; }
      if (vig) { const d = ((x - cx) / cx) ** 2 + ((y - cy) / cy) ** 2, m = 1 - vig * 0.75 * clamp((d - 0.35) / 1.65, 0, 1) ** 1.1; R *= m; G *= m; B *= m; }
      if (grain) { const n = (r() + r() - 1) * grain; R += n; G += n; B += n; }
      data[i] = R; data[i + 1] = G; data[i + 2] = B;
    }
  }
}

function sharpen({ data, width: w, height: h }: Pixels, amount: number) {
  const src = new Uint8ClampedArray(data);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let c = 0, i = (y * w + x) * 4; c < 3; c++, i++) {
    const around = (src[i - 4] + src[i + 4] + src[i - w * 4] + src[i + w * 4]) / 4;
    data[i] = src[i] + (src[i] - around) * amount;
  }
}

// ---------------------------------------------------------------- background removal

/**
 * Finds the subject: learns the background's colors from the picture's edge and the subject's from the middle, then cuts
 * between them where the picture itself has an edge (GrabCut, with the cut solved on a pixel graph).
 * `hint`: 255 = surely subject, 0 = surely background, 128 = decide. Returns coverage 0..255 per pixel.
 * shortcut: color models only, so a subject dressed in the background's colors needs the brush. A trained network would do better.
 */
export function cutOut(p: Pixels, hint?: Uint8Array, rounds = 4): Uint8Array {
  const { width: w, height: h, data } = p, n = w * h;
  const mark = new Uint8Array(n); // 0 background, 1 maybe, 2 subject
  const edge = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const t = hint ? hint[i] : 128;
    mark[i] = t === 255 ? 2 : t === 0 ? 0 : x < edge || x >= w - edge || y < edge ? (hint ? 1 : 0) : 1; // the bottom edge often cuts the subject
    if (data[i * 4 + 3] < 20) mark[i] = 0;
  }
  let fg: Uint8Array = new Uint8Array(n);
  for (let i = 0; i < n; i++) fg[i] = mark[i] ? 1 : 0;
  if (!hint) { // first guess: far from every common edge color
    const rim = kmeans(p, (i) => mark[i] === 0, 6);
    const dist = (i: number) => Math.min(...rim.map((c) => (data[i * 4] - c.m[0]) ** 2 + (data[i * 4 + 1] - c.m[1]) ** 2 + (data[i * 4 + 2] - c.m[2]) ** 2));
    for (let i = 0; i < n; i++) if (mark[i] === 1) fg[i] = dist(i) > 700 ? 1 : 0;
  }
  // Contrast between neighbours: cutting across a real edge is cheap.
  let diff = 0;
  const d2 = (i: number, j: number) => (data[i * 4] - data[j * 4]) ** 2 + (data[i * 4 + 1] - data[j * 4 + 1]) ** 2 + (data[i * 4 + 2] - data[j * 4 + 2]) ** 2;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (x + 1 < w) diff += d2(i, i + 1); if (y + 1 < h) diff += d2(i, i + w); }
  const beta = 1 / Math.max(1e-6, (2 * diff) / (2 * n));
  const right = new Float32Array(n), down = new Float32Array(n);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (x + 1 < w) right[i] = 4 + 46 * Math.exp(-beta * d2(i, i + 1)); if (y + 1 < h) down[i] = 4 + 46 * Math.exp(-beta * d2(i, i + w)); }
  for (let round = 0; round < rounds; round++) {
    const A = kmeans(p, (i) => fg[i] === 1, 5), B = kmeans(p, (i) => fg[i] === 0, 5);
    if (!A.length || !B.length) break;
    const s = new Float32Array(n), t = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (mark[i] === 2) { s[i] = 1e6; continue; }
      if (mark[i] === 0) { t[i] = 1e6; continue; }
      s[i] = Math.min(60, cost(B, data, i)); t[i] = Math.min(60, cost(A, data, i));
    }
    const next = minCut(w, h, s, t, right, down);
    let changed = 0;
    for (let i = 0; i < n; i++) if (next[i] !== fg[i]) changed++;
    fg = next;
    if (changed < n * 0.001) break;
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = fg[i] ? 255 : 0;
  return keepBig(out, w, h);
}

interface Cluster { m: number[]; inv: number[]; k: number }
/** Color clusters with their spread, from a sample of the chosen pixels. */
function kmeans({ data, width, height }: Pixels, take: (i: number) => boolean, k: number): Cluster[] {
  const pts: number[][] = [], n = width * height, step = Math.max(1, Math.floor(n / 9000)) | 1;
  for (let i = 0; i < n; i += step) if (take(i)) pts.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  if (pts.length < 8) return [];
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  let m = [pts[0]];
  while (m.length < k) { let far = pts[0], fd = -1; for (const q of pts) { const d = Math.min(...m.map((c) => d2(q, c))); if (d > fd) { fd = d; far = q; } } if (fd < 40) break; m.push(far); }
  let own: number[] = [];
  for (let it = 0; it < 6; it++) {
    own = pts.map((q) => { let b = 0, bd = Infinity; m.forEach((c, i) => { const d = d2(q, c); if (d < bd) { bd = d; b = i; } }); return b; });
    m = m.map((c, i) => { const g = pts.filter((_, j) => own[j] === i); return g.length ? [0, 1, 2].map((z) => g.reduce((s, q) => s + q[z], 0) / g.length) : c; });
  }
  return m.flatMap((c, i) => {
    const g = pts.filter((_, j) => own[j] === i);
    if (g.length < 3) return [];
    const v = [0, 1, 2].map((z) => g.reduce((s, q) => s + (q[z] - c[z]) ** 2, 0) / g.length + 30);
    return [{ m: c, inv: v.map((q) => 1 / (2 * q)), k: -Math.log(g.length / pts.length) + 0.5 * Math.log(v[0] * v[1] * v[2]) }];
  });
}
const cost = (cs: Cluster[], d: Uint8ClampedArray, i: number) => {
  let best = Infinity;
  for (const c of cs) best = Math.min(best, c.k + (d[i * 4] - c.m[0]) ** 2 * c.inv[0] + (d[i * 4 + 1] - c.m[1]) ** 2 * c.inv[1] + (d[i * 4 + 2] - c.m[2]) ** 2 * c.inv[2]);
  return Math.max(0, best);
};

/** Minimum cut on the 4-neighbour pixel grid (Dinic). Returns 1 where a pixel stays with the source (subject). */
export function minCut(w: number, h: number, s: Float32Array, t: Float32Array, right: Float32Array, down: Float32Array): Uint8Array {
  const n = w * h, cap = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)]; // right, left, down, up
  const step = [1, -1, w, -w], S = new Float32Array(n), T = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m = Math.min(s[i], t[i]); S[i] = s[i] - m; T[i] = t[i] - m;
    if ((i + 1) % w) { cap[0][i] = right[i]; cap[1][i + 1] = right[i]; }
    if (i + w < n) { cap[2][i] = down[i]; cap[3][i + w] = down[i]; }
  }
  const level = new Int32Array(n), queue = new Int32Array(n), next = new Uint8Array(n), path = new Int32Array(n), via = new Uint8Array(n);
  for (;;) {
    level.fill(-1); next.fill(0);
    let qh = 0, qt = 0, reach = false;
    for (let i = 0; i < n; i++) if (S[i] > 1e-4) { level[i] = 0; queue[qt++] = i; }
    while (qh < qt) {
      const i = queue[qh++];
      if (T[i] > 1e-4) reach = true;
      for (let d = 0; d < 4; d++) if (cap[d][i] > 1e-4) { const j = i + step[d]; if (level[j] < 0) { level[j] = level[i] + 1; queue[qt++] = j; } }
    }
    if (!reach) break;
    for (let root = 0; root < n; root++) {
      while (S[root] > 1e-4 && level[root] === 0) {
        // Walk down the levels to a pixel with room towards the sink, backing out of dead ends.
        let i = root, len = 0, found = false;
        for (;;) {
          if (T[i] > 1e-4) { found = true; break; }
          let moved = false;
          for (; next[i] < 4; next[i]++) {
            const d = next[i], j = i + step[d];
            if (cap[d][i] > 1e-4 && level[j] === level[i] + 1) { path[len] = i; via[len++] = d; i = j; moved = true; break; }
          }
          if (moved) continue;
          if (!len) break;
          level[i] = -1; i = path[--len]; next[i]++;
        }
        if (!found) break;
        let f = Math.min(S[root], T[i]);
        for (let q = 0; q < len; q++) f = Math.min(f, cap[via[q]][path[q]]);
        S[root] -= f; T[i] -= f;
        for (let q = 0; q < len; q++) { const d = via[q], a = path[q]; cap[d][a] -= f; cap[d ^ 1][a + step[d]] += f; }
      }
    }
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = level[i] >= 0 ? 1 : 0;
  return out;
}

/** Drops specks and fills pinholes smaller than half a percent of the picture. */
function keepBig(m: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h, seen = new Uint8Array(n), small = n * 0.005, stack: number[] = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const v = m[i], part = [i];
    seen[i] = 1; stack.push(i);
    while (stack.length) {
      const q = stack.pop()!, x = q % w;
      for (const j of [x ? q - 1 : -1, x + 1 < w ? q + 1 : -1, q - w, q + w]) if (j >= 0 && j < n && !seen[j] && m[j] === v) { seen[j] = 1; stack.push(j); part.push(j); }
    }
    if (part.length < small) for (const j of part) m[j] = 255 - v;
  }
  return m;
}
