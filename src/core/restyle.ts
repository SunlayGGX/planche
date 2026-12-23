// Changes to a whole design: colors, fonts, format, data merge, find and replace.
import { bounds, rescale } from './geometry.ts';
import { type CharStyle, type Design, type El, type Fill, type Page, type TextBody, clonePage, plain } from './model.ts';
import { replaceRange } from './text.ts';
import { contrast, luminance, parseColor, toHex } from './util.ts';

const solid = (c: string) => { const [r, g, b] = parseColor(c); return toHex(r, g, b); };
const alphaOf = (c: string) => (c.length === 9 ? c.slice(7) : '');

/** Runs `f` over every color of an element or page (text, fills, strokes, stickers, charts...). */
function mapFill(v: Fill, f: (c: string) => string): Fill { return typeof v === 'string' ? (v ? f(v) : v) : { ...v, stops: v.stops.map(([a, c]) => [a, f(c)]) }; }
const mapStyle = (s: CharStyle, f: (c: string) => string): CharStyle => ({ ...s, color: f(s.color) });
const mapBody = (b: TextBody, f: (c: string) => string): TextBody => ({ ...b, style: mapStyle(b.style, f), runs: b.runs.map((r) => (r.s?.color ? { ...r, s: { ...r.s, color: f(r.s.color) } } : r)) });
export function mapColors(e: El, f: (c: string) => string): El {
  const o = { ...e } as El;
  if ('stroke' in o && o.stroke) (o as { stroke: object }).stroke = { ...o.stroke, color: f(o.stroke.color) };
  switch (o.type) {
    case 'text': o.body = mapBody(o.body, f); if (o.effect) o.effect = { ...o.effect, ...(o.effect.color && { color: f(o.effect.color) }), ...(o.effect.color2 && { color2: f(o.effect.color2) }) }; break;
    case 'shape': o.fill = mapFill(o.fill, f); if (o.text) o.text = mapBody(o.text, f); break;
    case 'draw': o.color = f(o.color); break;
    case 'chart': o.colors = o.colors.map(f); o.style = mapStyle(o.style, f); break;
    case 'grid': o.cells = o.cells.map((c) => (c.fill ? { ...c, fill: mapFill(c.fill, f) } : c)); break;
    case 'table': o.style = mapStyle(o.style, f); o.border = { ...o.border, color: f(o.border.color) }; o.headFill = o.headFill && f(o.headFill); o.headColor = f(o.headColor); o.band = o.band && f(o.band); o.cells = o.cells.map((r) => r.map((c) => ({ ...c, ...(c.fill && { fill: f(c.fill) }), ...(c.color && { color: f(c.color) }) }))); break;
    case 'graphic': if (o.src.startsWith('icon:') || o.src.startsWith('qr:')) o.colors = { '#1d1f1e': f(o.colors?.['#1d1f1e'] ?? '#1d1f1e'), ...(o.colors?.['#ffffff'] && { '#ffffff': f(o.colors['#ffffff']) }) }; break;
  }
  return o;
}

/** Colors of a design, most used first. */
export function colorsOf(pages: Page[]): string[] {
  const n = new Map<string, number>(), count = (c: string) => { if (alphaOf(c) !== '00') n.set(solid(c), (n.get(solid(c)) ?? 0) + 1); return c; };
  for (const p of pages) { mapFill(p.bg, count); p.els.forEach((e) => mapColors(e, count)); }
  return [...n].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
export function replaceColor(d: Design, from: string, to: string): Design {
  const f = (c: string) => (solid(c) === solid(from) ? solid(to) + alphaOf(c) : c);
  return { ...d, pages: d.pages.map((p) => ({ ...p, bg: mapFill(p.bg, f), els: p.els.map((e) => mapColors(e, f)) })) };
}

/** New colors by rank of lightness: the darkest stays darkest, the page stays the page. Text that ends up unreadable takes the best palette color. */
export function applyPalette(d: Design, palette: string[], shift = 0): Design {
  const used = colorsOf(d.pages).sort((a, b) => luminance(a) - luminance(b)), pal = [...palette].sort((a, b) => luminance(a) - luminance(b));
  const map = new Map(used.map((c, i) => {
    const k = used.length < 2 ? pal.length - 1 : Math.round((i / (used.length - 1)) * (pal.length - 1)), edge = i === 0 || i === used.length - 1;
    return [c, pal[edge || pal.length < 4 ? k : 1 + ((k - 1 + shift + pal.length * 9) % (pal.length - 2))]];
  }));
  const f = (c: string) => (map.get(solid(c)) ?? c) + alphaOf(c);
  return { ...d, pages: d.pages.map((p) => {
    const bg = mapFill(p.bg, f), els = p.els.map((e) => mapColors(e, f));
    return { ...p, bg, els: els.map((e, i) => {
      if (e.type !== 'text' && !(e.type === 'shape' && e.text)) return e;
      const under = e.type === 'shape' ? e.fill : (els.slice(0, i).findLast((u) => u.type === 'shape' && u.fill && u.x <= e.x + 1 && u.y <= e.y + 1 && u.x + u.w >= e.x + e.w - 1 && u.y + u.h >= e.y + e.h - 1) as { fill: Fill } | undefined)?.fill ?? bg;
      const behind = typeof under === 'string' ? under : under.stops[0][1];
      if (!behind) return e;
      const read = (c: string) => (contrast(c, behind) >= 3 ? c : [...pal, '#ffffff', '#141414'].reduce((a, b) => (contrast(b, behind) > contrast(a, behind) ? b : a)));
      return e.type === 'text' ? { ...e, body: mapBody(e.body, read) } : { ...e, text: mapBody(e.text!, read) };
    }) };
  }) };
}

export interface FontPair { name: string; head: Pick<CharStyle, 'font' | 'weight'>; body: Pick<CharStyle, 'font' | 'weight'> }
/** Titles take one font, everything smaller the other. */
export function applyFonts(d: Design, pair: FontPair): Design {
  const bodies = d.pages.flatMap((p) => p.els.flatMap((e) => (e.type === 'text' ? [e.body] : e.type === 'shape' && e.text ? [e.text] : []))), sizes = bodies.map((b) => b.style.size);
  const limit = Math.sqrt(Math.min(...sizes) * Math.max(...sizes));
  const set = (s: CharStyle, size = s.size): CharStyle => ({ ...s, ...(size > limit || sizes.length < 2 ? pair.head : pair.body) });
  const fix = (b: TextBody): TextBody => ({ ...b, style: set(b.style), runs: b.runs.map((r) => { if (!r.s?.font) return r; const { font: _, ...s } = r.s; return { t: r.t, s }; }) });
  return { ...d, pages: d.pages.map((p) => ({ ...p, els: p.els.map((e) => (e.type === 'text' ? { ...e, body: fix(e.body) } : e.type === 'shape' && e.text ? { ...e, text: fix(e.text) } : e.type === 'table' || e.type === 'chart' ? { ...e, style: { ...e.style, ...pair.body } } : e)) })) };
}

/** Page of size `a` on a page of size `b`: content scaled by `s` and centered, what reached an edge still does. */
export function fitPage(p: Page, a: { w: number; h: number }, b: { w: number; h: number }, s: number): Page {
  const ox = (b.w - a.w * s) / 2, oy = (b.h - a.h * s) / 2, tol = 2;
  return { ...p, els: p.els.map((e) => {
    const o = rescale(e, { x: 0, y: 0, w: a.w, h: a.h }, { x: ox, y: oy, w: a.w * s, h: a.h * s }), k = bounds([e]);
    if (e.type === 'text' || e.type === 'line' || e.type === 'draw' || e.rot || e.groups?.length) return o;
    const l = k.x <= tol, r = k.x + k.w >= a.w - tol, t = k.y <= tol, u = k.y + k.h >= a.h - tol;
    if (l && r) { o.x = 0; o.w = b.w; } else if (l) { o.w += o.x; o.x = 0; } else if (r) o.w = b.w - o.x;
    if (t && u) { o.y = 0; o.h = b.h; } else if (t) { o.h += o.y; o.y = 0; } else if (u) o.h = b.h - o.y;
    return o;
  }) };
}
export function resizeDesign(d: Design, w: number, h: number): Design {
  const s = Math.min(w / d.w, h / d.h), ox = (w - d.w * s) / 2, oy = (h - d.h * s) / 2;
  return { ...d, w, h, guides: { x: d.guides.x.map((v) => v * s + ox), y: d.guides.y.map((v) => v * s + oy) }, comments: d.comments.map((c) => ({ ...c, x: c.x * s + ox, y: c.y * s + oy })), pages: d.pages.map((p) => fitPage(p, d, { w, h }, s)) };
}

const texts = (e: El, f: (b: TextBody) => TextBody): El => {
  if (e.type === 'text') return { ...e, body: f(e.body) };
  if (e.type === 'shape' && e.text) return { ...e, text: f(e.text) };
  return e;
};
function swap(b: TextBody, find: (t: string) => { from: number; to: number; text: string }[]): TextBody {
  let out = b;
  for (const m of find(plain(b)).reverse()) out = replaceRange(out, m.from, m.to, m.text);
  return out;
}
const matches = (t: string, re: RegExp, to: (m: RegExpMatchArray) => string) => [...t.matchAll(re)].map((m) => ({ from: m.index, to: m.index + m[0].length, text: to(m) }));

export const FIELD = /\{\{\s*([^{}]+?)\s*\}\}/g;
/** Names between double braces, in reading order. */
export const fieldsOf = (d: Design) => [...new Set(d.pages.flatMap((p) => p.els.flatMap((e) => { const b = e.type === 'text' ? e.body : e.type === 'shape' ? e.text : undefined; const cells = e.type === 'table' ? e.cells.flat().map((c) => c.t).join('\n') : ''; return [...(b ? plain(b) : cells).matchAll(FIELD)].map((m) => m[1]); })))];
/** One copy of the pages per row of the sheet, with {{names}} replaced. First row = names. */
export function mergeData(d: Design, sheet: string[][]): Page[] {
  const [head, ...rows] = sheet, col = new Map(head.map((n, i) => [n.trim().toLowerCase(), i]));
  return rows.filter((r) => r.some((c) => c.trim())).flatMap((row) => {
    const value = (m: RegExpMatchArray) => { const i = col.get(m[1].toLowerCase()); return i === undefined ? m[0] : row[i] ?? ''; };
    return d.pages.map((p) => { const c = clonePage(p); return { ...c, els: c.els.map((e) => (e.type === 'table' ? { ...e, cells: e.cells.map((r) => r.map((k) => ({ ...k, t: k.t.replace(FIELD, (...a) => value(a as unknown as RegExpMatchArray)) }))) } : texts(e, (b) => swap(b, (t) => matches(t, FIELD, value))))) }; });
  });
}

/** Replaces text everywhere; returns the new design and how many places changed. */
export function replaceText(d: Design, find: string, to: string, exact: boolean): { design: Design; count: number } {
  let count = 0;
  if (!find) return { design: d, count };
  const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), exact ? 'g' : 'gi');
  const design = { ...d, pages: d.pages.map((p) => ({ ...p, els: p.els.map((e) => (e.type === 'table' ? { ...e, cells: e.cells.map((r) => r.map((c) => ({ ...c, t: c.t.replace(re, () => { count++; return to; }) }))) } : texts(e, (b) => swap(b, (t) => { const m = matches(t, re, () => to); count += m.length; return m; })))) })) };
  return { design, count };
}

/** Rows and columns of pasted or imported data: tabs, commas or semicolons, with quoted cells. */
export function parseCsv(text: string): string[][] {
  const first = text.slice(0, text.search(/\n|$/)), sep = first.includes('\t') ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1)!.push(cell.replace(/\r$/, ''));
  const kept = rows.filter((r) => r.some((c) => c.trim())), n = Math.max(1, ...kept.map((r) => r.length));
  return kept.map((r) => [...r, ...Array(n - r.length).fill('')]);
}
