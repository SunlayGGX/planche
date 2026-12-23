// Rich text: line breaking, caret positions, curved text, and edits on styled runs.
// The editor, the exports and the caret all use this one layout, so text never moves between screen and file.
import { rotate } from './geometry.ts';
import { type CharStyle, type El, type Run, type TextBody, plain } from './model.ts';

/** A 2D context used only to measure. */
export interface Measurer { font: string; letterSpacing: string; measureText(t: string): TextMetrics }

export interface Seg { text: string; style: CharStyle; x: number; w: number; /** index in the plain text */ from: number }
export interface Line { segs: Seg[]; x: number; y: number; w: number; h: number; /** baseline, from the top of the line */ base: number; from: number; to: number; marker?: { text: string; x: number; style: CharStyle } }
export interface Layout { lines: Line[]; w: number; h: number }

export const cssFont = (s: CharStyle) => `${s.italic ? 'italic ' : ''}${s.weight} ${Math.round(s.size * 100) / 100}px "${s.font}", "Segoe UI", system-ui, sans-serif`;

const widths = new Map<string, number>(), heights = new Map<string, [number, number]>();
let epoch = 0;
/** Call when a font finishes loading: every measure taken with its fallback is wrong. */
export const fontsChanged = () => { epoch++; widths.clear(); heights.clear(); };
export const fontEpoch = () => epoch;

export function widthOf(m: Measurer, t: string, s: CharStyle, spacing: number): number {
  const font = cssFont(s), key = `${font}|${spacing}|${t}`;
  let w = widths.get(key);
  if (w === undefined) {
    m.font = font; m.letterSpacing = `${(s.size * spacing) / 1000}px`;
    w = m.measureText(t).width;
    if (widths.size > 30000) widths.clear();
    widths.set(key, w);
  }
  return w;
}
function ascent(m: Measurer, s: CharStyle): [number, number] {
  const font = cssFont(s);
  let v = heights.get(font);
  if (!v) { m.font = font; const t = m.measureText('Hg'); v = [t.fontBoundingBoxAscent || s.size * 0.95, t.fontBoundingBoxDescent || s.size * 0.25]; heights.set(font, v); }
  return v;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const letters = (t: string) => [...graphemes.segment(t)].map((g) => g.segment);
/** Capitals that keep the length, so that text indexes stay valid (ß stays ß). */
const upper = (t: string) => [...t].map((c) => (c.toUpperCase().length === c.length ? c.toUpperCase() : c)).join('');

const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/, NO_START = /[\s、。，．！？：；）」』】,.!?:;)\]}]/;
function breaks(t: string): number[] {
  const out: number[] = [];
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1], b = t[i];
    if ((/\s/.test(a) && !/\s/.test(b)) || (a === '-' && /[^\s\d]/.test(b)) || ((CJK.test(a) || CJK.test(b)) && !NO_START.test(b))) out.push(i);
  }
  return [...out, t.length];
}

const cache = new WeakMap<TextBody, { width: number; epoch: number; layout: Layout }>();

export function layoutText(m: Measurer, b: TextBody, width: number): Layout {
  const old = cache.get(b);
  if (old && old.width === width && old.epoch === epoch) return old.layout;
  const text = plain(b), shown = b.upper ? upper(text) : text;
  const spans: { from: number; to: number; style: CharStyle }[] = [];
  let pos = 0;
  for (const r of b.runs) if (r.t) { spans.push({ from: pos, to: pos + r.t.length, style: r.s ? { ...b.style, ...r.s } : b.style }); pos += r.t.length; }
  const pieces = (from: number, to: number) => spans.filter((s) => s.from < to && s.to > from).map((s) => { const a = Math.max(from, s.from); return { text: shown.slice(a, Math.min(to, s.to)), style: s.style, from: a }; });
  const measure = (from: number, to: number) => pieces(from, to).reduce((s, p) => s + widthOf(m, p.text, p.style, b.spacing), 0);
  const styleAt = (i: number) => (spans.findLast((s) => s.from < i || (s.from === 0 && i === 0)) ?? { style: b.style }).style;
  const trimmed = (from: number, to: number) => { while (to > from && /\s/.test(text[to - 1])) to--; return to; };

  const indent = b.list ? b.style.size * (b.list === 'number' ? 1.6 : 1.1) : 0, room = Math.max(1, width - indent);
  const lines: Line[] = [];
  let y = 0, start = 0, item = 0;
  const push = (from: number, to: number, last: boolean, first: boolean) => {
    const parts = pieces(from, trimmed(from, to));
    let segs: Seg[] = [], w = 0;
    for (const p of parts) { const pw = widthOf(m, p.text, p.style, b.spacing); segs.push({ ...p, x: w, w: pw }); w += pw; }
    const tail = segs.length ? (segs[segs.length - 1].style.size * b.spacing) / 1000 : 0; // spacing after the last letter does not count
    if (b.align === 'justify' && !last && Number.isFinite(room)) {
      const words = segs.flatMap((s) => { let x = s.x, i = s.from; return (s.text.match(/\s+|\S+/g) ?? []).map((t) => { const ww = widthOf(m, t, s.style, b.spacing), o = { text: t, style: s.style, x, w: ww, from: i }; x += ww; i += t.length; return o; }); });
      const gaps = words.filter((s) => /^\s/.test(s.text)).length, extra = gaps ? (room - w + tail) / gaps : 0;
      let shift = 0;
      segs = words.map((s) => { const o = { ...s, x: s.x + shift }; if (/^\s/.test(s.text)) { shift += extra; o.w += extra; } return o; });
      w += shift;
    }
    const free = Number.isFinite(room) ? room - w + tail : 0, x0 = indent + (b.align === 'center' ? free / 2 : b.align === 'right' ? free : 0);
    const styles = segs.length ? segs.map((s) => s.style) : [styleAt(from)];
    let base = 0, under = 0;
    for (const s of styles) { const [a, d] = ascent(m, s), h = s.size * b.lineHeight, up = (h - a - d) / 2 + a; base = Math.max(base, up); under = Math.max(under, h - up); }
    const line: Line = { segs: segs.map((s) => ({ ...s, x: s.x + x0 })), x: x0, y, w: w - tail, h: base + under, base, from, to };
    if (b.list && first) {
      const t = b.list === 'bullet' ? '•' : `${item}.`, s = styles[0];
      line.marker = { text: t, style: s, x: x0 - (b.list === 'bullet' ? s.size * 0.75 : widthOf(m, t, s, 0) + s.size * 0.35) };
    }
    lines.push(line);
    y += line.h;
  };
  for (const para of text.split('\n')) {
    const end = start + para.length;
    let from = start, at = start, first = true;
    item++;
    const flush = (to: number, last: boolean) => { push(from, to, last, first); from = to; first = false; };
    for (const c of breaks(para)) {
      const cut = start + c;
      if (at > from && measure(from, trimmed(from, cut)) > room + 0.01) flush(at, false);
      // A word wider than the box breaks between letters.
      while (Number.isFinite(room) && measure(from, trimmed(from, cut)) > room + 0.01) {
        let to = from;
        for (const g of letters(text.slice(from, cut))) { if (to > from && measure(from, to + g.length) > room) break; to += g.length; }
        if (to >= cut) break;
        flush(to, false);
      }
      at = cut;
    }
    flush(end, true);
    start = end + 1;
  }
  // Unlimited width: align the lines on the longest one.
  const w = Math.max(...lines.map((l) => l.x + l.w - (b.align === 'left' || b.align === 'justify' ? 0 : indent)), 1);
  if (!Number.isFinite(room) && b.align !== 'left' && b.align !== 'justify') for (const l of lines) { const d = (w - l.w) * (b.align === 'center' ? 0.5 : 1); l.x += d; for (const s of l.segs) s.x += d; if (l.marker) l.marker.x += d; }
  const layout = { lines, w, h: y };
  cache.set(b, { width, epoch, layout });
  return layout;
}

// ---------------------------------------------------------------- caret

export function lineAt(l: Layout, index: number): number {
  let i = 0;
  while (i + 1 < l.lines.length && l.lines[i + 1].from <= index) i++;
  return i;
}
export function caretAt(m: Measurer, b: TextBody, l: Layout, index: number) {
  const line = l.lines[lineAt(l, index)];
  let x = line.x;
  for (const s of line.segs) {
    if (index <= s.from) break;
    const n = index - s.from;
    x = n >= s.text.length ? s.x + s.w : s.x + widthOf(m, s.text.slice(0, n), s.style, b.spacing);
  }
  const last = line.segs.at(-1), over = last ? index - last.from - last.text.length : 0;
  if (last && over > 0) x += widthOf(m, ' '.repeat(over), last.style, b.spacing); // spaces typed at the end of a line
  return { x, y: line.y, h: line.h };
}
export function indexAt(m: Measurer, b: TextBody, l: Layout, x: number, y: number): number {
  const i = l.lines.findIndex((n) => y < n.y + n.h), line = l.lines[i < 0 ? l.lines.length - 1 : i];
  if (!line.segs.length || x <= line.segs[0].x) return line.from;
  for (const s of line.segs) {
    if (x > s.x + s.w) continue;
    let n = 0, left = 0;
    for (const g of letters(s.text)) {
      const right = widthOf(m, s.text.slice(0, n + g.length), s.style, b.spacing);
      if (x < s.x + (left + right) / 2) return s.from + n;
      n += g.length; left = right;
    }
    return s.from + n;
  }
  const last = line.segs.at(-1)!;
  return last.from + last.text.length;
}

// ---------------------------------------------------------------- curved text

export interface Glyph { text: string; style: CharStyle; /** middle of the letter on the baseline */ x: number; y: number; a: number; w: number; n: number }
/** Letters along an arc: 100 closes the circle, negative values smile instead of arching. */
export function bend(m: Measurer, b: TextBody, curve: number): { glyphs: Glyph[]; w: number; h: number } {
  const l = layoutText(m, b, Infinity), up = curve > 0 ? 1 : -1, sweep = (Math.abs(curve) / 100) * Math.PI * 1.94, R = l.w / sweep;
  const glyphs: Glyph[] = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
  for (const line of l.lines) {
    const base = line.y + line.base, r = Math.max(1, R + up * (l.lines[0].base - base));
    for (const s of line.segs) {
      let x = s.x;
      for (const g of letters(s.text)) {
        const w = widthOf(m, g, s.style, b.spacing), a = (up * (x + w / 2 - l.w / 2)) / R;
        const px = Math.sin(a) * r * up, py = up * (R - Math.cos(a) * r) + l.lines[0].base;
        glyphs.push({ text: g, style: s.style, x: px, y: py, a, w, n: n++ });
        const [asc, desc] = ascent(m, s.style), c = Math.cos(a), k = Math.sin(a);
        for (const [cx, cy] of [[-w / 2, -asc * 0.8], [w / 2, -asc * 0.8], [-w / 2, desc], [w / 2, desc]]) {
          const qx = px + cx * c - cy * k, qy = py + cx * k + cy * c;
          x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy);
        }
        x += w;
      }
    }
  }
  if (!glyphs.length) return { glyphs, w: 1, h: l.h };
  for (const g of glyphs) { g.x -= x0; g.y -= y0; }
  return { glyphs, w: x1 - x0, h: y1 - y0 };
}

/** Same element with the size its text needs. */
export function fit<T extends El>(e: T, m: Measurer): T {
  if (e.type === 'text') {
    if (e.curve) { const c = bend(m, e.body, e.curve); return near(c.w, e.w) && near(c.h, e.h) ? e : { ...e, w: c.w, h: c.h, x: e.x + (e.w - c.w) / 2 }; }
    const h = layoutText(m, e.body, e.w).h, [ox, oy] = rotate(0, (h - e.h) / 2, 0, 0, e.rot);
    return near(h, e.h) ? e : { ...e, h, x: e.x + ox, y: e.y + oy - (h - e.h) / 2 }; // the first line stays put, turned or not
  }
  if (e.type === 'table') {
    const W = e.cols.reduce((s, v) => s + v, 0), H = e.rows.reduce((s, v) => s + v, 0);
    let grew = false;
    const px = e.rows.map((r, i) => {
      const need = Math.max(...e.cells[i].map((c, j) => layoutText(m, cellBody(e.style, c, e.header && i === 0, e.headColor), (e.w * e.cols[j]) / W - e.style.size).h)) + e.style.size * 0.7;
      const now = (e.h * r) / H;
      if (need > now + 0.5) grew = true;
      return Math.max(now, need);
    });
    return grew ? { ...e, rows: px, h: px.reduce((s, v) => s + v, 0) } : e;
  }
  return e;
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

const cells = new WeakMap<object, { style: CharStyle; head: boolean; headColor: string; body: TextBody }>();
export function cellBody(style: CharStyle, c: { t: string; color?: string; bold?: boolean; align?: 'left' | 'center' | 'right' }, head: boolean, headColor: string): TextBody {
  const old = cells.get(c);
  if (old && old.style === style && old.head === head && old.headColor === headColor) return old.body;
  const body: TextBody = { runs: [{ t: c.t }], style: { ...style, weight: head || c.bold ? 700 : style.weight, color: c.color ?? (head ? headColor : style.color) }, align: c.align ?? 'left', lineHeight: 1.3, spacing: 0 };
  cells.set(c, { style, head, headColor, body });
  return body;
}

// ---------------------------------------------------------------- edits on runs

const same = (a?: Partial<CharStyle>, b?: Partial<CharStyle>) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());
function tidy(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (!r.t) continue;
    const s = r.s && Object.keys(r.s).length ? r.s : undefined, last = out.at(-1);
    if (last && same(last.s, s)) last.t += r.t; else out.push(s ? { t: r.t, s } : { t: r.t });
  }
  return out.length ? out : [{ t: '', s: runs[0]?.s }];
}
function split(runs: Run[], from: number, to: number): [Run[], Run[], Run[]] {
  const out: [Run[], Run[], Run[]] = [[], [], []];
  let at = 0;
  for (const r of runs) {
    const cut = (a: number, b: number) => r.t.slice(Math.max(0, a - at), Math.max(0, b - at));
    out[0].push({ ...r, t: cut(at, Math.min(from, at + r.t.length)) });
    out[1].push({ ...r, t: cut(Math.max(from, at), Math.min(to, at + r.t.length)) });
    out[2].push({ ...r, t: cut(Math.max(to, at), at + r.t.length) });
    at += r.t.length;
  }
  return out;
}
/** Replaces a range; new text looks like what it replaces, or like the character before it. */
export function replaceRange(b: TextBody, from: number, to: number, t: string): TextBody {
  const [a, mid, z] = split(b.runs, from, to), like = mid.find((r) => r.t) ?? a.findLast((r) => r.t) ?? z.find((r) => r.t) ?? b.runs[0];
  return { ...b, runs: tidy([...a, { t, s: like?.s }, ...z]) };
}
/** Styles a range; the whole text restyles the element itself, so later typing keeps the look. */
export function styleRange(b: TextBody, from: number, to: number, patch: Partial<CharStyle>): TextBody {
  if (from <= 0 && to >= plain(b).length) {
    const drop = (s?: Partial<CharStyle>) => s && Object.fromEntries(Object.entries(s).filter(([k]) => !(k in patch)));
    return { ...b, style: { ...b.style, ...patch }, runs: tidy(b.runs.map((r) => ({ t: r.t, s: drop(r.s) }))) };
  }
  const [a, mid, z] = split(b.runs, from, to);
  return { ...b, runs: tidy([...a, ...mid.map((r) => ({ t: r.t, s: { ...r.s, ...patch } })), ...z]) };
}
/** Style shared by a range; a property that varies is undefined. */
export function commonStyle(b: TextBody, from = 0, to = Infinity): Partial<CharStyle> {
  const [, mid] = split(b.runs, from, Math.min(to, plain(b).length)), used = mid.filter((r) => r.t);
  const styles = (used.length ? used : [{ t: '', s: b.runs[0]?.s }]).map((r) => ({ ...b.style, ...r.s }));
  return Object.fromEntries((Object.keys(b.style) as (keyof CharStyle)[]).filter((k) => styles.every((s) => s[k] === styles[0][k])).map((k) => [k, styles[0][k]]));
}
