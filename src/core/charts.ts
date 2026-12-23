// Charts drawn from a small data sheet. One axis, hairline grid, gaps instead of borders, text never in the data color.
import type { ChartEl } from './model.ts';
import type { Ctx } from './paint.ts';
import { type Measurer, cssFont } from './text.ts';
import { clamp, inkOn, withAlpha } from './util.ts';

export const CHARTS: [string, string][] = [['column', 'Columns'], ['stacked', 'Stacked columns'], ['bar', 'Bars'], ['line', 'Lines'], ['area', 'Areas'], ['pie', 'Pie'], ['donut', 'Donut'], ['radar', 'Radar'], ['scatter', 'Scatter'], ['funnel', 'Funnel'], ['gauge', 'Gauge']];
/** Order checked for color blindness: neighbours stay apart. */
export const CHART_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const SAMPLE = [['', 'This year', 'Last year'], ['Spring', '42', '31'], ['Summer', '58', '44'], ['Autumn', '49', '47'], ['Winter', '66', '52']];

export function parseNumber(s: string | undefined): number {
  let t = String(s ?? '').replace(/[^\d.,+\-e]/gi, '');
  if (/^[+-]?\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.'); // 3,5 is three and a half; 3,500 is thousands
  const v = parseFloat(t.replace(/,/g, ''));
  return Number.isFinite(v) ? v : 0;
}
export function parseData(data: string[][]) {
  const [head = [], ...rows] = data, n = Math.max(0, head.length - 1);
  return { names: head.slice(1), labels: rows.map((r) => r[0] ?? ''), values: Array.from({ length: n }, (_, j) => rows.map((r) => parseNumber(r[j + 1]))) };
}
/** Round steps that cover a range. */
export function ticks(lo: number, hi: number, n = 5): number[] {
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find((k) => k * p >= raw * 0.999)! * p;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(Math.round(v / step) * step);
  return out;
}
export const showNumber = (v: number, short = Math.abs(v) >= 10000) => {
  const tidy = (x: number) => String(Math.round(x * 100) / 100);
  if (!short) return Math.round(v * 100) / 100 === Math.round(v) ? Math.round(v).toLocaleString('en-US') : tidy(v);
  const a = Math.abs(v);
  return a >= 1e9 ? `${tidy(v / 1e9)}B` : a >= 1e6 ? `${tidy(v / 1e6)}M` : a >= 1e3 ? `${tidy(v / 1e3)}K` : tidy(v);
};

export function drawChart(c: Ctx, e: ChartEl, m: Measurer) {
  const S = e.style.size, ink = e.style.color, soft = withAlpha(ink, 0.72), hair = Math.max(1, S / 16), gap = hair * 2;
  const round = ['pie', 'donut', 'funnel', 'gauge'].includes(e.chart), { names, labels, values } = parseData(e.data);
  if (!values.length || !labels.length) return;
  const colorOf = (i: number) => e.colors[i % e.colors.length] ?? CHART_COLORS[i % 8];
  const width = (t: string, weight = 400, size = S) => { m.font = cssFont({ ...e.style, weight, size }); m.letterSpacing = '0px'; return m.measureText(t).width; };
  const text = (t: string, x: number, y: number, align: CanvasTextAlign = 'left', color = soft, weight = 400, size = S) => { c.font = cssFont({ ...e.style, weight, size }); c.letterSpacing = '0px'; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(t, x, y); };
  c.save();
  c.setLineDash([]);
  let top = S * 0.6;
  const key = round ? labels : names;
  if (e.legend && key.length > 1 && e.chart !== 'funnel' && e.chart !== 'gauge' && e.chart !== 'scatter') {
    let x = 0, y = S * 0.7;
    key.forEach((k, i) => {
      const w = S * 1.1 + width(k) + S * 1.3;
      if (x && x + w - S * 1.3 > e.w) { x = 0; y += S * 1.6; }
      c.fillStyle = colorOf(i); c.beginPath(); c.arc(x + S * 0.4, y, S * 0.36, 0, Math.PI * 2); c.closePath(); c.fill();
      text(k, x + S * 1.05, y);
      x += w;
    });
    top = y + S * 1.5;
  }
  if (e.chart === 'pie' || e.chart === 'donut') pie(); else if (e.chart === 'radar') radar(); else if (e.chart === 'funnel') funnel(); else if (e.chart === 'gauge') gauge(); else if (e.chart === 'bar') bars(); else if (e.chart === 'scatter') scatter(); else upright();
  c.restore();

  /** Bar with its data end rounded and its base square. dir: which side is the end. */
  function bar(x: number, y: number, w: number, h: number, dir: 'up' | 'down' | 'right' | 'left' | 'none') {
    if (w < 0.2 || h < 0.2) return;
    const r = dir === 'none' ? 0 : Math.min(S * 0.25, w / 2, h / 2), k = { up: [r, r, 0, 0], right: [0, r, r, 0], down: [0, 0, r, r], left: [r, 0, 0, r], none: [0, 0, 0, 0] }[dir];
    c.beginPath(); c.moveTo(x + k[0], y); c.lineTo(x + w - k[1], y); c.quadraticCurveTo(x + w, y, x + w, y + k[1]); c.lineTo(x + w, y + h - k[2]); c.quadraticCurveTo(x + w, y + h, x + w - k[2], y + h); c.lineTo(x + k[3], y + h); c.quadraticCurveTo(x, y + h, x, y + h - k[3]); c.lineTo(x, y + k[0]); c.quadraticCurveTo(x, y, x + k[0], y); c.closePath(); c.fill();
  }

  function upright() {
    const stacked = e.chart === 'stacked', lines = e.chart === 'line' || e.chart === 'area', all = stacked ? labels.map((_, i) => values.reduce((s, v) => s + Math.max(0, v[i]), 0)) : values.flat();
    const steps = ticks(Math.min(0, ...(stacked ? [0] : all)), Math.max(...all, 0)), lo = steps[0], hi = steps[steps.length - 1], short = hi >= 10000;
    const left = e.grid ? Math.max(...steps.map((v) => width(showNumber(v, short)))) + S * 0.7 : 0, bottom = e.h - S * 1.7, H = bottom - top;
    const Y = (v: number) => bottom - ((v - lo) / (hi - lo)) * H, W = e.w - left, band = W / labels.length;
    if (e.grid) for (const v of steps) { c.fillStyle = withAlpha(ink, v === 0 ? 0.42 : 0.13); c.fillRect(left, Y(v) - hair / 2, W, hair); text(showNumber(v, short), left - S * 0.7, Y(v), 'right'); }
    const X = (i: number) => (lines && labels.length > 1 ? left + S * 0.5 + (i * (W - S)) / (labels.length - 1) : left + band * (i + 0.5));
    const widest = Math.max(...labels.map((l) => width(l))) + S * 0.6, every = Math.max(1, Math.ceil(widest / (lines && labels.length > 1 ? (W - S) / (labels.length - 1) : band)));
    labels.forEach((l, i) => { if (i % every === 0) text(l, lines ? clamp(X(i), width(l) / 2, e.w - width(l) / 2) : X(i), bottom + S * 1.05, 'center'); });
    if (lines) {
      values.forEach((v, j) => {
        const path = () => { c.beginPath(); v.forEach((n, i) => (i ? c.lineTo(X(i), Y(n)) : c.moveTo(X(i), Y(n)))); };
        if (e.chart === 'area') { path(); c.lineTo(X(v.length - 1), Y(Math.max(lo, 0))); c.lineTo(X(0), Y(Math.max(lo, 0))); c.closePath(); c.fillStyle = withAlpha(colorOf(j), values.length > 1 ? 0.16 : 0.24); c.fill(); }
        path(); c.strokeStyle = colorOf(j); c.lineWidth = Math.max(2, S * 0.16); c.lineJoin = c.lineCap = 'round'; c.stroke();
        const n = v.length - 1; c.fillStyle = colorOf(j); c.beginPath(); c.arc(X(n), Y(v[n]), S * 0.32, 0, Math.PI * 2); c.closePath(); c.fill();
        if (e.labels) { const best = v.indexOf(Math.max(...v)); for (const i of new Set([best, n])) text(showNumber(v[i]), clamp(X(i), S, e.w - S), Y(v[i]) - S * 0.95, 'center', ink, 600); }
      });
      return;
    }
    if (stacked) {
      const w = Math.min(band * 0.62, S * 3.4);
      labels.forEach((_, i) => { let at = 0; const lastJ = values.findLastIndex((v) => v[i] > 0); values.forEach((v, j) => { const n = Math.max(0, v[i]); if (!n) return; const y1 = Y(at + n), y0 = Y(at) - (at ? gap : 0); c.fillStyle = colorOf(j); bar(X(i) - w / 2, y1, w, y0 - y1, j === lastJ ? 'up' : 'none'); if (e.labels && y0 - y1 > S * 1.5 && width(showNumber(n)) < w - S * 0.4) text(showNumber(n), X(i), (y0 + y1) / 2, 'center', inkOn(colorOf(j)), 600); at += n; }); });
      return;
    }
    const n = values.length, w = Math.min((band * 0.74 - gap * (n - 1)) / n, S * 3.2);
    labels.forEach((_, i) => values.forEach((v, j) => { const x = X(i) - (w * n + gap * (n - 1)) / 2 + j * (w + gap), y = Y(Math.max(0, v[i])), h = Math.abs(Y(v[i]) - Y(0)); c.fillStyle = colorOf(j); bar(x, y, w, h, v[i] < 0 ? 'down' : 'up'); if (e.labels && width(showNumber(v[i]), 600) < w + gap + S * 0.3) text(showNumber(v[i]), x + w / 2, v[i] < 0 ? y + h + S * 0.8 : y - S * 0.75, 'center', ink, 600); }));
  }

  function bars() {
    const steps = ticks(Math.min(0, ...values.flat()), Math.max(0, ...values.flat())), lo = steps[0], hi = steps[steps.length - 1], short = hi >= 10000;
    const left = Math.min(e.w * 0.4, Math.max(...labels.map((l) => width(l))) + S * 0.8), end = e.labels ? Math.max(...values.flat().map((v) => width(showNumber(v), 600))) + S * 0.6 : S * 0.8;
    const bottom = e.h - (e.grid ? S * 1.7 : 0), W = e.w - left - end, X = (v: number) => left + ((v - lo) / (hi - lo)) * W, band = (bottom - top) / labels.length;
    if (e.grid) for (const v of steps) { c.fillStyle = withAlpha(ink, v === 0 ? 0.42 : 0.13); c.fillRect(X(v) - hair / 2, top, hair, bottom - top); text(showNumber(v, short), X(v), bottom + S * 1.05, 'center'); }
    const n = values.length, h = Math.min((band * 0.74 - gap * (n - 1)) / n, S * 2.4);
    labels.forEach((l, i) => {
      const mid = top + band * (i + 0.5);
      text(l, left - S * 0.8, mid, 'right', ink);
      values.forEach((v, j) => { const y = mid - (h * n + gap * (n - 1)) / 2 + j * (h + gap), a = X(Math.min(0, v[i])), b = X(Math.max(0, v[i])); c.fillStyle = colorOf(j); bar(a, y, b - a, h, v[i] < 0 ? 'left' : 'right'); if (e.labels) text(showNumber(v[i]), b + S * 0.45, y + h / 2, 'left', ink, 600); });
    });
  }

  function pie() {
    const total = values[0].reduce((s, v) => s + Math.max(0, v), 0) || 1, room = e.labels ? S * 2.4 : 0, R = Math.max(4, Math.min(e.w / 2 - room * 1.4, (e.h - top) / 2 - room)), cx = e.w / 2, cy = top + (e.h - top) / 2, r = e.chart === 'donut' ? R * 0.62 : 0;
    let a = -Math.PI / 2;
    values[0].forEach((v, i) => {
      if (v <= 0) return;
      const sweep = (v / total) * Math.PI * 2, cut = sweep > 6.2 ? 0 : gap / 2, pad = Math.min(cut / R, sweep / 3), inner = r ? Math.min(cut / r, sweep / 3) : 0;
      c.fillStyle = colorOf(i); c.beginPath(); c.arc(cx, cy, R, a + pad, a + sweep - pad);
      if (r) c.arc(cx, cy, r, a + sweep - inner, a + inner, true); else c.lineTo(cx + (Math.cos(a + sweep / 2) * cut) / Math.sin(Math.min(Math.PI / 2, sweep / 2)), cy + (Math.sin(a + sweep / 2) * cut) / Math.sin(Math.min(Math.PI / 2, sweep / 2)));
      c.closePath(); c.fill();
      if (e.labels && sweep > 0.16) { const mid = a + sweep / 2, x = cx + Math.cos(mid) * (R + S * 0.8), y = cy + Math.sin(mid) * (R + S * 1.1); text(`${Math.round((v / total) * 100)}%`, x, y, Math.cos(mid) > 0.25 ? 'left' : Math.cos(mid) < -0.25 ? 'right' : 'center', ink, 600); }
      a += sweep;
    });
    if (r && R > S * 3) { text(showNumber(total), cx, cy, 'center', ink, 600, Math.min(S * 2.2, r * 0.6)); }
  }

  function radar() {
    const n = labels.length, cx = e.w / 2, cy = top + (e.h - top) / 2, R = Math.max(4, Math.min(e.w / 2 - Math.max(...labels.map((l) => width(l))) - S * 0.6, (e.h - top) / 2 - S * 1.8)), steps = ticks(0, Math.max(...values.flat()), 4), hi = steps[steps.length - 1];
    const at = (i: number, k: number): [number, number] => { const a = (i / n - 0.25) * Math.PI * 2; return [cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k]; };
    const web = (k: (i: number) => number) => { c.beginPath(); for (let i = 0; i < n; i++) (i ? c.lineTo(...at(i, k(i))) : c.moveTo(...at(i, k(i)))); c.closePath(); };
    c.lineJoin = 'round'; c.lineWidth = hair; c.strokeStyle = withAlpha(ink, 0.16);
    if (e.grid) { for (const v of steps.slice(1)) { web(() => v / hi); c.stroke(); } for (let i = 0; i < n; i++) { c.beginPath(); c.moveTo(cx, cy); c.lineTo(...at(i, 1)); c.stroke(); } }
    labels.forEach((l, i) => { const [x, y] = at(i, 1), dx = x - cx; text(l, x + (Math.abs(dx) < 2 ? 0 : Math.sign(dx) * S * 0.5), y + (y < cy - R * 0.9 ? -S * 0.8 : y > cy + R * 0.9 ? S * 0.8 : 0), Math.abs(dx) < 2 ? 'center' : dx > 0 ? 'left' : 'right', ink); });
    values.forEach((v, j) => { web((i) => Math.max(0, v[i]) / hi); c.fillStyle = withAlpha(colorOf(j), 0.14); c.fill(); c.strokeStyle = colorOf(j); c.lineWidth = Math.max(2, S * 0.14); c.stroke(); });
  }

  function scatter() {
    const [xs, ys = values[0], size] = values, tx = ticks(Math.min(0, ...xs), Math.max(...xs)), ty = ticks(Math.min(0, ...ys), Math.max(...ys)), big = size ? Math.max(...size) || 1 : 1;
    const left = Math.max(...ty.map((v) => width(showNumber(v)))) + S * 0.7, bottom = e.h - S * 3, up = S * 1.8;
    const X = (v: number) => left + ((v - tx[0]) / (tx[tx.length - 1] - tx[0])) * (e.w - left - S), Y = (v: number) => bottom - ((v - ty[0]) / (ty[ty.length - 1] - ty[0])) * (bottom - up);
    if (e.grid) { for (const v of ty) { c.fillStyle = withAlpha(ink, v === ty[0] ? 0.42 : 0.13); c.fillRect(left, Y(v) - hair / 2, e.w - left, hair); } }
    for (const v of ty) text(showNumber(v), left - S * 0.7, Y(v), 'right');
    for (const v of tx) text(showNumber(v), X(v), bottom + S * 1.05, 'center');
    text(names[0] ?? '', e.w, e.h - S * 0.6, 'right', ink); text(names[1] ?? '', 0, S * 0.6, 'left', ink);
    xs.forEach((x, i) => { const r = size ? S * 0.3 + Math.sqrt(Math.max(0, size[i]) / big) * S * 1.3 : S * 0.42; c.fillStyle = withAlpha(colorOf(0), size ? 0.6 : 0.9); c.beginPath(); c.arc(X(x), Y(ys[i]), r, 0, Math.PI * 2); c.closePath(); c.fill(); if (e.labels) text(labels[i], X(x), Y(ys[i]) - r - S * 0.7, 'center', ink); });
  }

  function funnel() {
    const v = values[0], big = Math.max(...v) || 1, h = (e.h - gap * (v.length - 1)) / v.length, side = Math.max(...labels.map((l) => width(l, 600))) + S, W = e.w - side;
    v.forEach((n, i) => { const w = Math.max(S * 0.3, (W * n) / big), y = i * (h + gap); c.fillStyle = withAlpha(colorOf(0), 1 - (i / Math.max(1, v.length)) * 0.55); bar(side + (W - w) / 2, y, w, h, 'none'); text(labels[i], 0, y + h / 2, 'left', ink, 600); const t = showNumber(n); if (width(t, 600) < w - S) text(t, side + W / 2, y + h / 2, 'center', i < v.length / 2 ? inkOn(colorOf(0)) : ink, 600); else text(t, side + W / 2 + w / 2 + S * 0.5, y + h / 2, 'left', ink, 600); });
  }

  function gauge() {
    const v = values[0][0], max = values[1]?.[0] || 100, R = Math.min(e.w / 2, e.h * 0.56), t = R * 0.2, cx = e.w / 2, cy = R, k = clamp(v / max, 0, 1), a0 = Math.PI * 0.82, span = Math.PI * 1.36;
    c.lineCap = 'round'; c.lineWidth = t;
    c.strokeStyle = withAlpha(colorOf(0), 0.2); c.beginPath(); c.arc(cx, cy, R - t / 2, a0, a0 + span); c.stroke();
    if (k > 0) { c.strokeStyle = colorOf(0); c.beginPath(); c.arc(cx, cy, R - t / 2, a0, a0 + span * k); c.stroke(); }
    text(max === 100 ? `${showNumber(v)}%` : showNumber(v), cx, cy, 'center', ink, 700, R * 0.48);
    text(labels[0], cx, cy + R * 0.42, 'center', soft, 400, Math.max(S, R * 0.13));
  }
}
