// What the buttons, menus and shortcuts do to the open design.
import { type AlignTo, type Box, alignShift, bounds, coverCrop, distribute, justified, rescale } from '../core/geometry.ts';
import { type CharStyle, type Crop, type Design, type El, type Fill, type GridEl, type ImageEl, type Page, type TextBody, type VideoEl, FULL, cloneEls, clonePage, make, newPage, plain } from '../core/model.ts';
import { cellRect, holeOf } from '../core/paint.ts';
import { parseCsv } from '../core/restyle.ts';
import { cellBody, commonStyle, replaceRange, styleRange } from '../core/text.ts';
import { clamp, inkOn, uid } from '../core/util.ts';
import { type Asset, addAsset, aspectOf, assetOf, kindOf } from './assets.ts';
import { importDesigns } from './files.ts';
import { type Caret, edit, editPage, get, goTo, pageOf, patchEls, select, selected, set } from './store.ts';

/** Elements that move as one with `e`: its outermost group, below the one that was entered. */
export function unitOf(els: El[], e: El, inside = get().inside): El[] {
  const g = e.groups?.[inside ? e.groups.indexOf(inside) + 1 : 0];
  return g ? els.filter((x) => x.groups?.includes(g)) : [e];
}
const units = (els: El[]) => { const out: El[][] = [], seen = new Set<string>(); for (const e of els) if (!seen.has(e.id)) { const u = unitOf(els, e); u.forEach((x) => seen.add(x.id)); out.push(u); } return out; };
const free = (els: El[]) => els.filter((e) => !e.locked);
const ids = (els: El[]) => els.map((e) => e.id);
export const isPicture = (e: El): e is ImageEl | VideoEl => e.type === 'image' || e.type === 'video';

/** Adds elements, in the middle of the page or centered on a point, and selects them. */
export function addEls(els: El[], at?: [number, number]) {
  const d = get().design!, b = bounds(els), n = pageOf().els.length % 6;
  const [cx, cy] = at ?? [d.w / 2, d.h / 2], off = at || !n ? 0 : (n * Math.min(d.w, d.h)) / 60;
  const dx = cx - b.x - b.w / 2 + off, dy = cy - b.y - b.h / 2 + off, put = els.map((e) => ({ ...e, x: e.x + dx, y: e.y + dy }) as El);
  editPage((p) => ({ ...p, els: [...p.els, ...put] }));
  select(ids(put), { tool: 'select' });
}
/** Box for something with this shape: a comfortable part of the page. */
export function roomFor(aspect: number, share = 0.42): { w: number; h: number } {
  const d = get().design!, side = Math.sqrt(d.w * d.h) * share, w = Math.min(side * Math.sqrt(aspect), d.w * 0.9), h = w / aspect;
  return h > d.h * 0.9 ? { w: d.h * 0.9 * aspect, h: d.h * 0.9 } : { w, h };
}
export function pictureEl(src: string, more: Partial<ImageEl> = {}): ImageEl {
  const a = src.startsWith('gen:') ? 1 : aspectOf(src), { w, h } = roomFor(a);
  return make.image(src, 0, 0, w, h, more);
}
/** Copies of ready-made elements, scaled to a part of the open design. */
export function sized(els: El[], share = 0.28): El[] {
  const b = bounds(els), w = Math.max(b.w, 1), h = Math.max(b.h, 1), a = clamp(w / h, 1 / 8, 8), r = roomFor(a, share), k = Math.min(r.w / w, r.h / h); // a flat line is not made as wide as the page
  return cloneEls(els).map((e) => { const n = rescale(e, { x: b.x, y: b.y, w, h }, { x: 0, y: 0, w: w * k, h: h * k }); return n.type === 'line' && els.length === 1 ? { ...n, stroke: { ...n.stroke, width: roomFor(1, 0.005).w } } : n; });
}
export function assetEl(a: Asset): El {
  const { w, h } = roomFor(a.w && a.h ? a.w / a.h : 1);
  if (a.kind === 'svg') return make.graphic(a.id, 0, 0, w * 0.6, h * 0.6);
  return a.kind === 'video' ? make.video(a.id, 0, 0, w, h, a.dur) : pictureEl(a.id);
}
/** Adds an uploaded file the way its kind wants: picture, video, sound track, font. */
export function placeAsset(a: Asset, at?: [number, number]) {
  if (a.kind === 'audio') { edit((d) => ({ ...d, audio: [...d.audio, { id: uid(), src: a.id, name: a.name.replace(/\.\w+$/, ''), start: 0, from: 0, to: a.dur, volume: 1, fadeIn: 0, fadeOut: 0 }] })); return; }
  if (a.kind === 'font') return;
  const into = target();
  if (into && a.kind === 'image' && !at) setPicture(into.id, a.id, into.cell); else addEls([assetEl(a)], at);
}
/** The empty frame or cell that is selected, if any. */
function target(): { id: string; cell?: number } | null {
  const s = get(), [e, more] = selected(s);
  if (!e || more) return null;
  if (e.type === 'grid') { const i = s.cell?.[0] ?? e.cells.findIndex((c) => !c.src); return i >= 0 ? { id: e.id, cell: i } : null; }
  return e.type === 'image' && !e.src ? { id: e.id } : null;
}
/** Puts a picture in a frame, a grid cell, or in place of another one. */
export function setPicture(id: string, src: string, cell?: number) {
  const a = aspectOf(src);
  patchEls([id], (e) => {
    if (e.type === 'grid' && cell !== undefined) { const r = cellRect(e, cell); return { ...e, cells: e.cells.map((c, i) => (i === cell ? { ...c, src, crop: coverCrop(a, r.w, r.h) } : c)) }; }
    if (e.type !== 'image') return e;
    const h = holeOf(e);
    return { ...e, src, crop: coverCrop(a, h.w, h.h) };
  });
}
/** Crop and visible box of a picture, a video or a grid cell. */
export const cropOf = (e: El, cell?: number) => (e.type === 'grid' ? (cell !== undefined && e.cells[cell]?.src ? { crop: e.cells[cell].crop, hole: cellRect(e, cell), src: e.cells[cell].src } : null) : isPicture(e) && e.src ? { crop: e.crop, hole: holeOf(e), src: e.src } : null);
export const putCrop = (e: El, crop: Crop, cell?: number): El => (e.type === 'grid' ? { ...e, cells: e.cells.map((c, i) => (i === cell ? { ...c, crop } : c)) } : isPicture(e) ? { ...e, crop } : e);
/** Closer (k < 1) or further, around the middle of what shows. */
export function zoomCrop(c: Crop, k: number): Crop {
  const f = Math.max(0.04 / Math.max(c.w, c.h), Math.min(k, 1 / c.w, 1 / c.h)), w = c.w * f, h = c.h * f;
  return { w, h, x: clamp(c.x + (c.w - w) / 2, 0, 1 - w), y: clamp(c.y + (c.h - h) / 2, 0, 1 - h) };
}
export function swapCells(id: string, a: number, b: number) {
  patchEls([id], (e) => { if (e.type !== 'grid') return e; const put = (c: GridEl['cells'][number], from: GridEl['cells'][number], i: number) => { const r = cellRect(e, i); return { ...c, src: from.src, fill: from.fill, adjust: from.adjust, crop: from.src ? coverCrop(aspectOf(from.src), r.w, r.h) : FULL }; }; return { ...e, cells: e.cells.map((c, i) => (i === a ? put(c, e.cells[b], i) : i === b ? put(c, e.cells[a], i) : c)) }; });
}

// ---------------------------------------------------------------- selection

export function deleteSel() {
  const s = get(), els = free(selected());
  if (s.cell && els[0]?.type === 'grid') { const i = s.cell[0]; patchEls(ids(els), (e) => (e.type === 'grid' ? { ...e, cells: e.cells.map((c, k) => (k === i ? { ...c, src: '', fill: undefined } : c)) } : e)); return; }
  if (!els.length) return;
  const gone = ids(els);
  editPage((p) => ({ ...p, els: p.els.filter((e) => !gone.includes(e.id)) }));
  select([]);
}
export function duplicateSel(dx?: number, dy?: number) {
  const d = get().design!, off = Math.min(d.w, d.h) * 0.025, copies = cloneEls(selected(), dx ?? off, dy ?? off).map((e) => ({ ...e, locked: undefined }));
  if (!copies.length) return;
  editPage((p) => ({ ...p, els: [...p.els, ...copies] }));
  select(ids(copies));
}
export function groupSel() {
  const els = selected(), inside = get().inside;
  if (units(els).length < 2) return;
  const g = uid(), own = new Set(ids(els));
  editPage((p) => { // a group is one layer: its parts come together, on top of the highest one
    const top = p.els.findLastIndex((e) => own.has(e.id)), part = p.els.filter((e) => own.has(e.id)).map((e) => { const gs = e.groups ?? [], k = inside ? gs.indexOf(inside) + 1 : 0; return { ...e, groups: [...gs.slice(0, k), g, ...gs.slice(k)] }; });
    return { ...p, els: [...p.els.slice(0, top + 1).filter((e) => !own.has(e.id)), ...part, ...p.els.slice(top + 1)] };
  });
}
export function ungroupSel() {
  const inside = get().inside;
  patchEls(get().sel, (e) => { const gs = e.groups ?? [], k = inside ? gs.indexOf(inside) + 1 : 0; return gs[k] ? { ...e, groups: gs.length > 1 ? gs.filter((_, i) => i !== k) : undefined } : e; });
}
export const isGrouped = (els: El[]) => els.length > 1 && !!els[0].groups?.some((g) => els.every((e) => e.groups?.includes(g)));
export function toggleLock() { const els = selected(), on = !els.every((e) => e.locked); patchEls(ids(els), (e) => ({ ...e, locked: on || undefined })); }

/** Moves the selection in the stack: to an end, or past the next thing it overlaps nothing with. */
export function order(how: 'front' | 'forward' | 'backward' | 'back') {
  const own = new Set(ids(free(selected())));
  if (!own.size) return;
  editPage((p) => {
    const us = units(p.els), mine = us.filter((u) => u.some((e) => own.has(e.id))), rest = us.filter((u) => !mine.includes(u));
    if (how === 'front') return { ...p, els: [...rest, ...mine].flat() };
    if (how === 'back') return { ...p, els: [...mine, ...rest].flat() };
    const at = how === 'forward' ? us.findLastIndex((u) => mine.includes(u)) : us.findIndex((u) => mine.includes(u)), below = us.slice(0, how === 'forward' ? at + 2 : Math.max(0, at - 1)).filter((u) => !mine.includes(u)).length;
    return { ...p, els: [...rest.slice(0, below), ...mine, ...rest.slice(below)].flat() };
  });
}
export function moveLayer(from: string, to: string, above: boolean) {
  editPage((p) => {
    const us = units(p.els), a = us.find((u) => u.some((e) => e.id === from))!, b = us.find((u) => u.some((e) => e.id === to))!;
    if (a === b) return p;
    const rest = us.filter((u) => u !== a), i = rest.indexOf(b) + (above ? 1 : 0);
    return { ...p, els: [...rest.slice(0, i), a, ...rest.slice(i)].flat() };
  });
}

const shift = (els: El[], dx: number, dy: number) => new Map(els.map((e) => [e.id, [dx, dy] as const]));
const applyShifts = (m: Map<string, readonly [number, number]>, key?: string) => patchEls([...m.keys()], (e) => { const [dx, dy] = m.get(e.id)!; return { ...e, x: e.x + dx, y: e.y + dy }; }, key);
/** One thing aligns on the page, several on their common box. */
export function align(how: AlignTo) {
  const d = get().design!, us = units(free(selected())), ref: Box = us.length > 1 ? bounds(us.flat()) : { x: 0, y: 0, w: d.w, h: d.h };
  applyShifts(new Map(us.flatMap((u) => [...shift(u, ...alignShift(bounds(u), ref, how))])));
}
export function spread(axis: 'x' | 'y') {
  const us = units(free(selected()));
  if (us.length < 3) return;
  const by = distribute(us.map(bounds), axis);
  applyShifts(new Map(us.flatMap((u, i) => [...shift(u, axis === 'x' ? by[i] : 0, axis === 'y' ? by[i] : 0)])));
}
/** Arranges the selection in tidy rows inside its own box. */
export function tidy(gap = 12) {
  const els = free(selected()).filter((e) => e.type !== 'line');
  if (els.length < 2) return;
  const b = bounds(els), order = [...els].sort((p, q) => p.y + p.h / 2 - q.y - q.h / 2 || p.x - q.x), cells = justified(order.map((e) => e.w / e.h), b.w, b.h);
  patchEls(ids(els), (e) => {
    const c = cells[order.findIndex((x) => x.id === e.id)], box = { x: b.x + c.x * b.w + (c.x > 0.001 ? gap / 2 : 0), y: b.y + c.y * b.h + (c.y > 0.001 ? gap / 2 : 0) }, w = c.w * b.w - (c.x > 0.001 ? gap / 2 : 0) - (c.x + c.w < 0.999 ? gap / 2 : 0), h = c.h * b.h - (c.y > 0.001 ? gap / 2 : 0) - (c.y + c.h < 0.999 ? gap / 2 : 0);
    return reframe({ ...e, rot: 0 }, { ...box, w, h });
  });
}
/** Same element in another box; pictures are cropped again instead of stretched. */
export function reframe<T extends El>(e: T, b: Box): T {
  const n = { ...e, ...b } as El;
  if (isPicture(n)) { const h = holeOf(n); n.crop = coverCrop(n.type === 'image' ? aspectOf(n.src) : aspectOf(n.src), h.w, h.h, (e as unknown as ImageEl).crop); }
  if (n.type === 'grid') n.cells = n.cells.map((c, i) => { const r = cellRect(n, i); return c.src ? { ...c, crop: coverCrop(aspectOf(c.src), r.w, r.h, c.crop) } : c; });
  return n as T;
}
export function nudge(dx: number, dy: number) { applyShifts(shift(free(selected()), dx, dy), 'nudge'); }
/** Fills the page with the selected picture, behind everything. */
export function toBackground() {
  const [e] = selected(), d = get().design!;
  if (e?.type !== 'image' || !e.src) return;
  editPage((p) => ({ ...p, bgImage: { src: e.src, crop: coverCrop(aspectOf(e.src), d.w, d.h), adjust: e.adjust, opacity: e.opacity }, els: p.els.filter((x) => x.id !== e.id) }));
  select([]);
}
export function fromBackground() {
  const d = get().design!, b = pageOf().bgImage;
  if (!b) return;
  const e = make.image(b.src, 0, 0, d.w, d.h, { crop: b.crop, adjust: b.adjust, opacity: b.opacity });
  editPage((p) => ({ ...p, bgImage: undefined, els: [e, ...p.els] })); select([e.id]);
}
let look: { base: Partial<El>; body?: TextBody } | null = null;
/** Copies the style of the selection; the next call with `paste` gives it to another one. */
export function copyLook() { const [e] = selected(); if (!e) return; const { opacity, shadow, blend } = e; look = { base: { opacity, shadow, blend, ...('fill' in e && { fill: e.fill }), ...('stroke' in e && { stroke: e.stroke }), ...('radius' in e && { radius: e.radius }), ...('adjust' in e && { adjust: e.adjust }), ...('effect' in e && { effect: e.effect }) } as Partial<El>, body: bodyOf(e) ?? undefined }; }
export function pasteLook() {
  if (!look) return;
  const { base, body } = look;
  patchEls(get().sel, (e) => {
    const n = { ...e } as Record<string, unknown>;
    for (const [k, v] of Object.entries(base)) if (k in e || ['opacity', 'shadow', 'blend'].includes(k) || (k === 'effect' && e.type === 'text') || (k === 'adjust' && e.type === 'image') || (k === 'stroke' && ['shape', 'image', 'video'].includes(e.type)) || (k === 'radius' && ['shape', 'image', 'video'].includes(e.type))) n[k] = v;
    const own = bodyOf(e);
    return own && body ? setBody(n as unknown as El, { ...body, runs: [{ t: plain(own) }] }) : (n as unknown as El);
  });
}

// ---------------------------------------------------------------- text

/** Text of an element, or of a table cell. */
export function bodyOf(e: El | undefined, cell?: [number, number] | number[] | null): TextBody | null {
  if (e?.type === 'text') return e.body;
  if (e?.type === 'shape') return e.text ?? null;
  if (e?.type === 'table' && cell && e.cells[cell[0]]?.[cell[1]]) return cellBody(e.style, e.cells[cell[0]][cell[1]], e.header && cell[0] === 0, e.headColor);
  return null;
}
export function setBody(e: El, b: TextBody, cell?: number[] | null): El {
  if (e.type === 'text') return { ...e, body: b };
  if (e.type === 'shape') return { ...e, text: b };
  if (e.type === 'table' && cell) return { ...e, cells: e.cells.map((r, i) => (i === cell[0] ? r.map((c, j) => (j === cell[1] ? { ...c, t: plain(b), align: b.align === 'justify' ? 'left' : b.align } : c)) : r)) };
  return e;
}
/** Looks of the selected letters, or of every selected text. */
export function restyleText(patch: Partial<CharStyle>, key?: string) {
  const { caret, sel, cell } = get();
  if (caret && caret.from !== caret.to && !caret.cell) { patchEls([caret.id], (e) => setBody(e, styleRange(bodyOf(e)!, Math.min(caret.from, caret.to), Math.max(caret.from, caret.to), patch)), key); return; }
  patchEls(sel, (e) => {
    if (e.type === 'table') {
      if (!cell) return { ...e, style: { ...e.style, ...patch } };
      return { ...e, ...((patch.font || patch.size) && { style: { ...e.style, ...(patch.font && { font: patch.font }), ...(patch.size && { size: patch.size }) } }), cells: e.cells.map((r, i) => (i === cell[0] ? r.map((c, j) => (j === cell[1] ? { ...c, ...(patch.color && { color: patch.color }), ...(patch.weight && { bold: patch.weight >= 600 }) } : c)) : r)) };
    }
    if (e.type === 'chart') return { ...e, style: { ...e.style, ...patch } };
    const b = bodyOf(e);
    return b ? setBody(e, styleRange(b, 0, Infinity, patch)) : e;
  }, key);
}
/** Style shared by the selected letters, or by every selected text; `body` is the first of them. */
export function textLook(): { style: Partial<CharStyle>; body: TextBody } | null {
  const { caret, cell } = get(), part = caret && caret.from !== caret.to && !caret.cell ? [Math.min(caret.from, caret.to), Math.max(caret.from, caret.to)] : [0, Infinity];
  const looks = selected().flatMap((e) => {
    if (e.type === 'chart' || (e.type === 'table' && !cell)) return [{ style: e.style as Partial<CharStyle>, body: cellBody(e.style, e.type === 'table' ? e.cells[0][0] : { t: '' }, false, '') }];
    const b = bodyOf(e, cell);
    return b ? [{ style: commonStyle(b, part[0], part[1]), body: b }] : [];
  });
  if (!looks.length) return null;
  return { body: looks[0].body, style: Object.fromEntries(Object.entries(looks[0].style).filter(([k, v]) => looks.every((l) => l.style[k as keyof CharStyle] === v))) };
}
export function toggleStyle(k: string) {
  const s = textLook()?.style;
  if (s) restyleText(k === 'b' ? { weight: (s.weight ?? 400) >= 600 ? 400 : 700 } : k === 'i' ? { italic: !s.italic } : { underline: !s.underline });
}
export function patchBody(patch: Partial<TextBody>, key?: string) {
  const { cell } = get();
  patchEls(get().sel, (e) => { if (e.type === 'table') return patch.align ? { ...e, cells: e.cells.map((r, i) => r.map((c, j) => (!cell || (cell[0] === i && cell[1] === j) ? { ...c, align: patch.align === 'justify' ? 'left' : patch.align } : c))) } : e; const b = bodyOf(e); return b ? setBody(e, { ...b, ...patch }) : e; }, key);
}
export function typeText(c: Caret, from: number, to: number, t: string) {
  patchEls([c.id], (e) => { const b = bodyOf(e, c.cell); return b ? setBody(e, replaceRange(b, from, to, t), c.cell) : e; }, `type:${c.id}`);
  set({ caret: { ...c, from: from + t.length, to: from + t.length } });
}
/** Starts typing; a shape without text gets one. */
export function startTyping(id: string, cell?: [number, number], all = false) {
  let e = pageOf().els.find((x) => x.id === id);
  if (e?.type === 'shape' && !e.text) {
    const size = Math.max(8, Math.min(e.w, e.h) * 0.16), dark = typeof e.fill === 'string' && e.fill;
    patchEls([id], (x) => ({ ...x, text: make.text('', 0, 0, 1, { size, color: dark ? inkOn(dark) : '#1d1f1e' }, { align: 'center' }).body }) as El);
    e = pageOf().els.find((x) => x.id === id);
  }
  const b = bodyOf(e, cell);
  if (!b || e?.locked) return;
  const n = plain(b).length;
  set({ sel: [id], cell: cell ?? null, crop: null, caret: { id, cell, from: all ? 0 : n, to: n } });
}
/** Ends typing. An empty text box goes away. */
export function stopTyping() {
  const { caret } = get();
  if (!caret) return;
  const e = pageOf().els.find((x) => x.id === caret.id);
  set({ caret: null });
  if (e?.type === 'text' && !plain(e.body).trim()) { editPage((p) => ({ ...p, els: p.els.filter((x) => x.id !== e.id) }), `type:${e.id}`); select([]); }
}

// ---------------------------------------------------------------- pages

export function addPage(p: Page = newPage(typeof pageOf().bg === 'string' ? (pageOf().bg as Fill) : '#ffffff'), at = get().page + 1) { edit((d) => ({ ...d, pages: [...d.pages.slice(0, at), p, ...d.pages.slice(at)] })); goTo(at); }
export const duplicatePage = (i = get().page) => addPage(clonePage(get().design!.pages[i]), i + 1);
export function deletePage(i = get().page) {
  const n = get().design!.pages.length;
  if (n === 1) { edit((d) => ({ ...d, pages: [newPage()] })); select([]); return; }
  edit((d) => ({ ...d, pages: d.pages.filter((_, k) => k !== i) }));
  set({ page: Math.max(0, Math.min(i, n - 2)), sel: [], caret: null, crop: null, cell: null });
}
export function movePage(from: number, to: number) {
  if (to < 0 || to >= get().design!.pages.length || from === to) return;
  edit((d) => { const p = [...d.pages], [x] = p.splice(from, 1); p.splice(to, 0, x); return { ...d, pages: p }; });
  set({ page: to, sel: [] });
}

// ---------------------------------------------------------------- clipboard

const TYPE = 'application/x-planche';
let copied = '', copiedText = '';
export function copySel(e?: ClipboardEvent) {
  const els = selected();
  if (!els.length) return false;
  copied = JSON.stringify(els);
  copiedText = els.map((x) => bodyOf(x)).filter(Boolean).map((b) => plain(b!)).join('\n') || 'Planche elements';
  if (e?.clipboardData) { e.clipboardData.setData(TYPE, copied); e.clipboardData.setData('text/plain', copiedText); e.preventDefault(); } else void navigator.clipboard?.writeText(copiedText).catch(() => {});
  return true;
}
export function pasteEls(json = copied) {
  if (!json) return;
  const els = cloneEls(JSON.parse(json) as El[]), d = get().design!, b = bounds(els), here = new Set(pageOf().els.map((e) => `${Math.round(e.x)},${Math.round(e.y)}`));
  const off = els.some((e) => here.has(`${Math.round(e.x)},${Math.round(e.y)}`)) ? Math.min(d.w, d.h) * 0.025 : 0, out = b.x > d.w || b.y > d.h || b.x + b.w < 0 || b.y + b.h < 0;
  if (out) { addEls(els); return; }
  const put = els.map((e) => ({ ...e, x: e.x + off, y: e.y + off }));
  editPage((p) => ({ ...p, els: [...p.els, ...put] })); select(ids(put));
}
/** From the keyboard: the event carries the clipboard. */
export function pasteEvent(e: ClipboardEvent) {
  const c = e.clipboardData;
  if (!c) return Promise.resolve();
  e.preventDefault();
  return paste(c.getData(TYPE), [...c.files].filter((f) => kindOf(f)), c.getData('text/plain'));
}
/** From a menu: the clipboard has to be asked, and may refuse. */
export async function pasteMenu() {
  const files: File[] = [];
  let text = '';
  for (const i of await navigator.clipboard.read().catch(() => [])) {
    const picture = i.types.find((t) => t.startsWith('image/'));
    if (picture) files.push(new File([await i.getType(picture)], 'pasted.png', { type: picture })); else if (i.types.includes('text/plain')) text = await (await i.getType('text/plain')).text();
  }
  if (!files.length && copied && (!text || text === copiedText)) pasteEls(); else await paste('', files, text);
}
/** Elements, pictures, tables and text from anywhere. */
async function paste(own: string, files: File[], text: string) {
  const add = async (list: File[]) => { for (const a of await addFiles(list)) placeAsset(a); };
  if (own) pasteEls(own);
  else if (files.length) await add(files);
  else if (/^\s*<svg[\s>]/i.test(text)) await add([new File([text], 'pasted.svg', { type: 'image/svg+xml' })]);
  else if (text.includes('\t')) { const t = parseCsv(text), d = get().design!; addEls([make.table(t, 0, 0, d.w * 0.7, Math.min(d.h * 0.8, t.length * d.h * 0.06), { size: Math.min(d.w, d.h) * 0.022 })]); }
  else if (text.trim()) { const d = get().design!; addEls([make.text(text.replace(/\r/g, '').trim(), 0, 0, d.w * 0.6, { size: Math.max(12, Math.min(d.w, d.h) * 0.035) })]); }
}
/** Keeps files as assets. Design files are opened instead. */
export async function addFiles(files: File[], at?: [number, number]): Promise<Asset[]> {
  const out: Asset[] = [], designs: Design[] = [];
  for (const f of files) if (/\.planche$/i.test(f.name)) designs.push(...(await importDesigns(f))); else out.push(await addAsset(f, f.name));
  if (designs.length) location.hash = designs.length === 1 ? `#/d/${designs[0].id}` : '#/';
  if (at && get().design) out.forEach((a, i) => placeAsset(a, [at[0] + i * 30, at[1] + i * 30]));
  return out;
}
export const nameOf = (e: El) => e.name || (e.type === 'text' ? plain(e.body).slice(0, 40) || 'Text' : e.type === 'shape' && e.text && plain(e.text) ? plain(e.text).slice(0, 40) : e.type === 'image' ? assetOf(e.src)?.name.replace(/\.\w+$/, '') ?? (e.src ? 'Picture' : 'Empty frame') : e.type === 'graphic' ? (e.src.startsWith('qr:') ? 'QR code' : e.src.startsWith('a:') ? assetOf(e.src)?.name ?? 'Drawing' : e.src.replace(/^\w+:/, '').replace(/-/g, ' ')) : ({ shape: 'Shape', video: 'Video', line: 'Line', draw: 'Drawing', grid: 'Picture grid', table: 'Table', chart: 'Chart' } as Record<string, string>)[e.type]);
