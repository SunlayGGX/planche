// The desk: pages, selection, typing, cropping, drawing. One canvas shows the pages, a second one what is selected.
import { type DragEvent, type MouseEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Box, type Handle, type Targets, bounds, corners, hit, ports, rescale, resize, rotate, snap, snapBox, targetsOf, touches, turn } from '../core/geometry.ts';
import { type Design, type DrawEl, type El, PX_PER, cloneEls, lineBox, lineEnds, make, plain } from '../core/model.ts';
import { type Ctx, cellRect, drawEl, drawPage, insetOf, tableEdges } from '../core/paint.ts';
import { caretAt, indexAt, layoutText, lineAt } from '../core/text.ts';
import { clamp, lerp, round, uid } from '../core/util.ts';
import { addEls, addFiles, addPage, bodyOf, cropOf, deletePage, duplicatePage, isPicture, movePage, pictureEl, placeAsset, putCrop, reframe, setPicture, startTyping, stopTyping, swapCells, toggleStyle, typeText, unitOf, zoomCrop } from '../lib/actions.ts';
import { assetOf, makeEnv, measure, onArt, pictureOf } from '../lib/assets.ts';
import { setting } from '../lib/db.ts';
import { onFonts } from '../lib/fonts.ts';
import { drawAt, seek } from '../lib/player.ts';
import { type State, edit, editPage, get, goTo, hold, pageOf, patchEls, release, select, selected, set, subscribe, undo, redo, use } from '../lib/store.ts';
import { PICTURES, Btn, Icon, Menu, Pop, oops, pickFiles } from './bits.tsx';
import { useSettings } from './color.tsx';
import { dragged } from './dnd.ts';
import { QuickBar, contextItems } from './Quick.tsx';

const HEAD = 38, GAP = 26, PAD = 34, RULER = 20;
const ACCENT = '#0e7c66', SNAP = '#e2583e';

interface Metrics { w: number; h: number; pw: number; ph: number; left: number; top: (i: number) => number }
function metrics(d: Design, z: number, vw: number, vh: number): Metrics {
  const pw = d.w * z, ph = d.h * z, n = d.pages.length, all = n * (HEAD + ph + GAP) + 56, w = Math.max(vw, pw + PAD * 2), y0 = Math.max(8, (vh - all) / 2);
  return { w, h: Math.max(vh, all + y0), pw, ph, left: (w - pw) / 2, top: (i) => y0 + HEAD + i * (HEAD + ph + GAP) };
}

/** Lets buttons and shortcuts move the view. Filled in by the mounted Stage. */
export const view = {
  zoomTo: (_z: number, _at?: [number, number]) => {}, fit: () => {}, reveal: (_page: number) => {},
  /** Page point in the middle of the screen. */ middle: (): [number, number] | undefined => undefined,
};

interface Drag { move(e: PointerEvent): void; up?(e: PointerEvent): void; click?(): void }
interface Spot { kind: 'size' | 'turn' | 'end' | 'crop' | 'col' | 'row'; h: Handle; i?: number; x: number; y: number; cursor: string }
const CURSORS = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];
const cursorFor = ([hx, hy]: Handle, rot: number) => CURSORS[((Math.round((Math.atan2(hx, -hy) * 180) / Math.PI + rot) / 45 + 0.5) % 4 + 4) % 4 | 0];
const ALL: Handle[] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]];

/** Where the text of an element sits inside its box. */
export function frameOf(e: El, cell?: number[] | null) {
  const body = bodyOf(e, cell);
  if (!body) return null;
  if (e.type === 'text') return { x: 0, y: 0, w: e.curve ? Infinity : e.w, body };
  if (e.type === 'shape') { const [l, t, r, b] = insetOf(e), w = e.w - l - r; return { x: l, y: t + (e.h - t - b - layoutText(measure, body, w).h) / 2, w, body }; }
  if (e.type !== 'table' || !cell) return null;
  const { x, y } = tableEdges(e), pad = e.style.size * 0.5, w = x[cell[1] + 1] - x[cell[1]] - pad * 2;
  return { x: x[cell[1]] + pad, y: y[cell[0]] + (y[cell[0] + 1] - y[cell[0]] - layoutText(measure, body, w).h) / 2, w, body };
}
const toLocal = (e: El, x: number, y: number): [number, number] => { const [lx, ly] = rotate(x, y, e.x + e.w / 2, e.y + e.h / 2, -e.rot); return [e.flipX && e.type !== 'text' && e.type !== 'shape' ? e.w - lx + e.x : lx - e.x, e.flipY && e.type !== 'text' && e.type !== 'shape' ? e.h - ly + e.y : ly - e.y]; };
function cellAt(e: El, x: number, y: number): number[] | null {
  const [lx, ly] = toLocal(e, x, y);
  if (e.type === 'grid') { const i = e.cells.findIndex((_, k) => { const r = cellRect(e, k); return lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h; }); return i < 0 ? null : [i]; }
  if (e.type !== 'table') return null;
  const t = tableEdges(e), at = (v: number[], p: number) => clamp(v.findIndex((q) => p < q) - 1, 0, v.length - 2);
  return [at(t.y, ly), at(t.x, lx)];
}

export function Stage() {
  const box = useRef<HTMLDivElement>(null), main = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), area = useRef<HTMLTextAreaElement>(null), bar = useRef<HTMLDivElement>(null);
  const design = use((s) => s.design)!, zoom = use((s) => s.zoom), page = use((s) => s.page), caret = use((s) => s.caret), tool = use((s) => s.tool), sel = use((s) => s.sel), crop = use((s) => s.crop), playing = use((s) => s.playing), time = use((s) => s.time);
  const [size, setSize] = useState({ w: 800, h: 600 }), [menu, setMenu] = useState<{ x: number; y: number } | null>(null), [open, setOpen] = useState<string | null>(null);
  useSettings();
  const rulers = setting('rulers', false);
  const m = useMemo(() => metrics(design, zoom, size.w, size.h), [design.w, design.h, design.pages.length, zoom, size]);
  // What the pointer is doing; none of it needs React.
  const live = useRef({ drag: null as Drag | null, hover: null as string | null, guides: { x: [], y: [] } as Targets, marquee: null as Box | null, ink: null as DrawEl | null, line: null as El | null, ports: null as string | null, drop: null as { id: string; cell?: number } | null, tag: '', blink: true, main: true, queued: false, anchor: null as { x: number; y: number; vx: number; vy: number; page: number } | null, space: false, composing: false, own: -1 }).current;

  // ------------------------------------------------------------ coordinates

  const origin = (i = get().page, mm = metrics(get().design!, get().zoom, box.current!.clientWidth, box.current!.clientHeight)): [number, number] => [mm.left - box.current!.scrollLeft, mm.top(i) - box.current!.scrollTop];
  const local = (e: { clientX: number; clientY: number }): [number, number] => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const at = (e: { clientX: number; clientY: number }, i = get().page): [number, number] => { const [vx, vy] = local(e), [ox, oy] = origin(i), z = get().zoom; return [(vx - ox) / z, (vy - oy) / z]; };
  const pageUnder = (e: { clientX: number; clientY: number }) => { const [, vy] = local(e), d = get().design!, mm = metrics(d, get().zoom, box.current!.clientWidth, box.current!.clientHeight), y = vy + box.current!.scrollTop; return clamp(Math.floor((y - mm.top(0) + HEAD) / (HEAD + mm.ph + GAP)), 0, d.pages.length - 1); };

  // ------------------------------------------------------------ painting

  const request = (whole = true) => { if (whole) live.main = true; if (!live.queued) { live.queued = true; requestAnimationFrame(() => { live.queued = false; paint(); }); } };
  const sheet = (r: HTMLCanvasElement, vw: number, vh: number, k: number) => { const w = Math.round(vw * k), h = Math.round(vh * k), c = r.getContext('2d')!; if (r.width !== w || r.height !== h) { r.width = w; r.height = h; r.style.width = `${vw}px`; r.style.height = `${vh}px`; } c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); c.setTransform(k, 0, 0, k, 0, 0); return c; };

  function paint() {
    const s = get(), d = s.design, b = box.current;
    if (!d || !b || !main.current) return;
    const k = devicePixelRatio || 1, vw = b.clientWidth, vh = b.clientHeight, mm = metrics(d, s.zoom, vw, vh), z = s.zoom;
    if (live.main) {
      live.main = false;
      const c = sheet(main.current, vw, vh, k);
      c.imageSmoothingQuality = 'high';
      d.pages.forEach((p, i) => {
        const [x, y] = origin(i, mm);
        if (y > vh || y + mm.ph < 0) return;
        c.save();
        c.shadowColor = '#0000002e'; c.shadowBlur = 16 * k; c.shadowOffsetY = 3 * k; c.fillStyle = '#ffffff'; c.fillRect(x, y, mm.pw, mm.ph); c.shadowColor = 'transparent';
        c.beginPath(); c.rect(x, y, mm.pw, mm.ph); c.clip();
        if (!p.bg) { c.fillStyle = '#e7e9e4'; for (let r = 0; r * 10 < Math.min(mm.ph, 4000); r++) for (let q = r % 2; q * 10 < Math.min(mm.pw, 4000); q += 2) c.fillRect(x + q * 10, y + r * 10, 10, 10); }
        c.translate(x, y); c.scale(z, z);
        const typed = s.caret && i === s.page ? p.els.find((e) => e.id === s.caret!.id) : undefined, bent = typed?.type === 'text' && typed.curve ? typed : undefined, env = makeEnv(z * k, { hints: true, skip: bent?.id });
        if (s.time !== null && i === s.page) drawAt(c, d, s.time, env); else drawPage(c, p, d.w, d.h, env);
        if (bent) drawEl(c, { ...bent, curve: undefined, w: 1e5, rot: 0 } as El, { ...env, skip: undefined });
        c.restore();
        if (p.hidden) { c.fillStyle = '#e4e6e0b0'; c.fillRect(x, y, mm.pw, mm.ph); }
      });
    }
    paintOver(sheet(over.current!, vw, vh, k), s, d, mm, vw, vh);
  }

  function outline(c: Ctx, e: El, ox: number, oy: number, z: number, wide = 1.5) {
    c.lineWidth = wide; c.beginPath();
    (e.type === 'line' ? [lineEnds(e).a, lineEnds(e).b] : corners(e)).forEach(([x, y], i) => (i ? c.lineTo(ox + x * z, oy + y * z) : c.moveTo(ox + x * z, oy + y * z)));
    if (e.type !== 'line') c.closePath();
    c.stroke();
  }
  /** Runs `f` with the canvas turned and scaled like the element. */
  const inside = (c: Ctx, e: El, ox: number, oy: number, z: number, f: () => void) => { c.save(); c.translate(ox + (e.x + e.w / 2) * z, oy + (e.y + e.h / 2) * z); c.rotate((e.rot * Math.PI) / 180); c.scale(z, z); c.translate(-e.w / 2, -e.h / 2); f(); c.restore(); };

  function paintOver(c: Ctx, s: State, d: Design, mm: Metrics, vw: number, vh: number) {
    const [ox, oy] = origin(s.page, mm), z = s.zoom, els = pageOf(s).els, chosen = selected(s), busy = !!live.drag;
    c.strokeStyle = ACCENT;
    if (s.time !== null) { bar.current!.style.visibility = 'hidden'; return; }
    if (d.pages.length > 1) { c.lineWidth = 1.5; c.strokeRect(ox - 1, oy - 1, mm.pw + 2, mm.ph + 2); }
    c.lineWidth = 1;
    if (rulers) for (const [axis, list] of [['x', d.guides.x], ['y', d.guides.y]] as const) for (const v of list) { c.strokeStyle = '#2aa5a0'; c.beginPath(); if (axis === 'x') { c.moveTo(ox + v * z, oy); c.lineTo(ox + v * z, oy + mm.ph); } else { c.moveTo(ox, oy + v * z); c.lineTo(ox + mm.pw, oy + v * z); } c.stroke(); }
    c.strokeStyle = ACCENT;
    const hover = els.find((e) => e.id === live.hover);
    if (hover && !busy && !s.caret && !s.crop) for (const e of unitOf(els, hover)) if (!s.sel.includes(e.id)) outline(c, e, ox, oy, z);
    // The part of a picture outside its frame, while framing it.
    const cropped = s.crop && els.find((e) => e.id === s.crop!.id), k = cropped && cropOf(cropped, s.crop!.cell);
    if (cropped && k) {
      const W = k.hole.w / k.crop.w, H = k.hole.h / k.crop.h, x = k.hole.x - k.crop.x * W, y = k.hole.y - k.crop.y * H, pic = cropped.type === 'video' ? null : pictureOf(k.src, undefined, W * z);
      inside(c, cropped, ox, oy, z, () => {
        if (cropped.flipX || cropped.flipY) { c.translate(cropped.flipX ? cropped.w : 0, cropped.flipY ? cropped.h : 0); c.scale(cropped.flipX ? -1 : 1, cropped.flipY ? -1 : 1); }
        c.save(); c.beginPath(); c.rect(x, y, W, H); c.rect(k.hole.x, k.hole.y, k.hole.w, k.hole.h); c.clip('evenodd'); c.globalAlpha = 0.4;
        if (pic) c.drawImage(pic.img, x, y, W, H); else { c.fillStyle = '#888888'; c.fillRect(x, y, W, H); }
        c.restore();
        c.lineWidth = 1.5 / z; c.strokeRect(x, y, W, H); c.strokeStyle = '#ffffff'; c.lineWidth = 1 / z;
        for (const t of [1 / 3, 2 / 3]) { c.beginPath(); c.moveTo(k.hole.x + k.hole.w * t, k.hole.y); c.lineTo(k.hole.x + k.hole.w * t, k.hole.y + k.hole.h); c.moveTo(k.hole.x, k.hole.y + k.hole.h * t); c.lineTo(k.hole.x + k.hole.w, k.hole.y + k.hole.h * t); c.stroke(); }
      });
      c.strokeStyle = ACCENT;
    }
    if (chosen.length > 1) for (const e of chosen) outline(c, e, ox, oy, z, 1);
    if (chosen.length === 1) outline(c, chosen[0], ox, oy, z);
    const [one] = chosen;
    if (one && s.cell && !s.crop) inside(c, one, ox, oy, z, () => { c.lineWidth = 2.5 / z; if (one.type === 'grid') { const r = cellRect(one, s.cell![0]); c.strokeRect(r.x, r.y, r.w, r.h); } if (one.type === 'table') { const t = tableEdges(one), [r, q] = s.cell!; c.strokeRect(t.x[q], t.y[r], t.x[q + 1] - t.x[q], t.y[r + 1] - t.y[r]); } });
    if (s.caret && one) typing(c, one, s, ox, oy, z);
    const all = chosen.length ? bounds(chosen) : null;
    if (chosen.length > 1 && all) { c.lineWidth = 1.5; c.strokeRect(ox + all.x * z, oy + all.y * z, all.w * z, all.h * z); }
    if (!busy) for (const h of spots(s)) {
      const x = ox + h.x * z, y = oy + h.y * z;
      c.fillStyle = '#ffffff'; c.lineWidth = 1.5; c.beginPath();
      if (h.kind === 'turn') { c.arc(x, y, 9, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(x, y, 4.2, -0.4, 4.2); c.moveTo(x + 1.5, y - 3.6); c.lineTo(x + 4.6, y - 1.2); c.lineTo(x + 5.6, y - 5); c.stroke(); continue; }
      if (h.kind === 'col' || h.kind === 'row') continue;
      if (h.h[0] && h.h[1] || h.kind === 'end') c.arc(x, y, 5.5, 0, 7); else { c.save(); c.translate(x, y); c.rotate(((chosen.length === 1 ? one.rot : 0) * Math.PI) / 180); if (h.h[0]) c.roundRect(-3, -8, 6, 16, 3); else c.roundRect(-8, -3, 16, 6, 3); c.restore(); }
      c.fill(); c.stroke();
    }
    const near = els.find((e) => e.id === live.ports);
    if (near) for (const [x, y] of ports(near)) { c.fillStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); c.arc(ox + x * z, oy + y * z, 5, 0, 7); c.fill(); c.stroke(); }
    const spot = live.drop && els.find((e) => e.id === live.drop!.id);
    if (spot) inside(c, spot, ox, oy, z, () => { const r = spot.type === 'grid' ? cellRect(spot, live.drop!.cell!) : { x: 0, y: 0, w: spot.w, h: spot.h }; c.fillStyle = '#0e7c6655'; c.fillRect(r.x, r.y, r.w, r.h); c.lineWidth = 3 / z; c.strokeRect(r.x, r.y, r.w, r.h); });
    if (live.ink || live.line) { c.save(); c.translate(ox, oy); c.scale(z, z); drawEl(c, (live.ink ?? live.line)!, makeEnv(z * (devicePixelRatio || 1))); c.restore(); }
    c.strokeStyle = SNAP; c.lineWidth = 1; c.beginPath();
    for (const x of live.guides.x) { c.moveTo(ox + x * z, Math.max(0, oy - 12)); c.lineTo(ox + x * z, Math.min(vh, oy + mm.ph + 12)); }
    for (const y of live.guides.y) { c.moveTo(Math.max(0, ox - 12), oy + y * z); c.lineTo(Math.min(vw, ox + mm.pw + 12), oy + y * z); }
    c.stroke();
    if (live.marquee) { const b = live.marquee; c.fillStyle = '#0e7c661f'; c.strokeStyle = ACCENT; c.fillRect(ox + b.x * z, oy + b.y * z, b.w * z, b.h * z); c.strokeRect(ox + b.x * z, oy + b.y * z, b.w * z, b.h * z); }
    if (live.tag && all) { c.font = '600 12px "Instrument Sans"'; const w = c.measureText(live.tag).width + 16, x = clamp(ox + (all.x + all.w / 2) * z - w / 2, 4, vw - w - 4), y = clamp(oy + (all.y + all.h) * z + 12, 4, vh - 28); c.fillStyle = '#1d1f1e'; c.beginPath(); c.roundRect(x, y, w, 22, 6); c.fill(); c.fillStyle = '#ffffff'; c.textBaseline = 'middle'; c.fillText(live.tag, x + 8, y + 11.5); }
    if (rulers) drawRulers(c, d, ox, oy, z, vw, vh);
    const q = bar.current!, show = all && !busy && !s.caret?.cell && s.tool === 'select' && !s.crop;
    q.style.visibility = show ? 'visible' : 'hidden';
    if (show) { const w = q.offsetWidth, top = oy + all.y * z - q.offsetHeight - 14; q.style.transform = `translate(${Math.round(clamp(ox + (all.x + all.w / 2) * z - w / 2, 8, Math.max(8, vw - w - 8)))}px, ${Math.round(top > 8 ? top : clamp(oy + (all.y + all.h) * z + 44, 8, vh - q.offsetHeight - 8))}px)`; }
  }

  function typing(c: Ctx, e: El, s: State, ox: number, oy: number, z: number) {
    const f = frameOf(e, s.caret!.cell);
    if (!f) return;
    const l = layoutText(measure, f.body, f.w), a = Math.min(s.caret!.from, s.caret!.to), b = Math.max(s.caret!.from, s.caret!.to), flat = e.type === 'text' && e.curve ? ({ ...e, rot: 0 } as El) : e;
    inside(c, flat, ox, oy, z, () => {
      c.translate(f.x, f.y);
      if (a !== b) { c.fillStyle = '#0e7c6644'; for (let i = lineAt(l, a); i <= lineAt(l, b); i++) { const n = l.lines[i], x0 = i === lineAt(l, a) ? caretAt(measure, f.body, l, a).x : n.x, x1 = i === lineAt(l, b) ? caretAt(measure, f.body, l, b).x : n.x + n.w + f.body.style.size * 0.25; c.fillRect(x0, n.y, x1 - x0, n.h); } }
      const k = caretAt(measure, f.body, l, s.caret!.to);
      if (live.blink && a === b) { c.fillStyle = ACCENT; c.fillRect(k.x - 0.75 / z, k.y, 1.8 / z, k.h); }
      // The hidden text field follows the caret, so that input methods open at the right place.
      const t = c.getTransform(), r = devicePixelRatio || 1; if (area.current) area.current.style.transform = `translate(${clamp((t.a * k.x + t.c * k.y + t.e) / r, 0, size.w - 20)}px, ${clamp((t.b * k.x + t.d * k.y + t.f) / r, 0, size.h - 20)}px)`;
    });
  }

  function drawRulers(c: Ctx, d: Design, ox: number, oy: number, z: number, vw: number, vh: number) {
    const per = PX_PER[d.unit], raw = 70 / (z * per), p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((v) => v * p >= raw)! * p;
    c.fillStyle = '#f7f7f3'; c.fillRect(0, 0, vw, RULER); c.fillRect(0, 0, RULER, vh); c.fillStyle = '#6a6f69'; c.strokeStyle = '#b9bdb4'; c.font = '10px "Instrument Sans"'; c.textBaseline = 'top'; c.lineWidth = 1; c.beginPath();
    for (let v = Math.ceil((RULER - ox) / z / per / step) * step; ox + v * per * z < vw; v += step) { const x = Math.round(ox + v * per * z) + 0.5; c.moveTo(x, 4); c.lineTo(x, RULER); c.fillText(String(round(v, 2)), x + 3, 3); }
    for (let v = Math.ceil((RULER - oy) / z / per / step) * step; oy + v * per * z < vh; v += step) { const y = Math.round(oy + v * per * z) + 0.5; c.moveTo(4, y); c.lineTo(RULER, y); c.save(); c.translate(3, y - 3); c.rotate(-Math.PI / 2); c.fillText(String(round(v, 2)), 0, 0); c.restore(); }
    c.stroke(); c.fillStyle = '#f7f7f3'; c.fillRect(0, 0, RULER, RULER);
  }

  // ------------------------------------------------------------ handles

  function spots(s = get()): Spot[] {
    const els = selected(s), z = s.zoom, out: Spot[] = [];
    if (!els.length || s.tool !== 'select' || els.some((e) => e.locked)) return out;
    const [e] = els;
    if (s.crop) {
      const k = cropOf(e, s.crop.cell);
      if (!k || !isPicture(e) || ('frame' in e && e.frame)) return out;
      return ALL.map((h) => { const [x, y] = rotate(e.x + (e.w * (h[0] + 1)) / 2, e.y + (e.h * (h[1] + 1)) / 2, e.x + e.w / 2, e.y + e.h / 2, e.rot); return { kind: 'crop' as const, h, x, y, cursor: cursorFor(h, e.rot) }; });
    }
    if (els.length === 1 && e.type === 'line') { const { a, b } = lineEnds(e); return [a, b].map(([x, y], i) => ({ kind: 'end' as const, h: [0, 0] as Handle, i, x, y, cursor: 'crosshair' })); }
    const b = els.length === 1 ? e : { ...bounds(els), rot: 0 }, spot = (hx: number, hy: number, off = 0) => rotate(b.x + (b.w * (hx + 1)) / 2, b.y + (b.h * (hy + 1)) / 2 + off / z, b.x + b.w / 2, b.y + b.h / 2, b.rot);
    if (!s.caret) {
      const small = Math.min(b.w, b.h) * z < 34, sides = els.length > 1 || e.type === 'graphic' || e.type === 'draw' || (e.type === 'text' && e.curve) ? [] : e.type === 'text' ? [[1, 0], [-1, 0]] : small ? [] : ALL.slice(4);
      for (const h of [...ALL.slice(0, 4), ...sides] as Handle[]) { const [x, y] = spot(h[0], h[1]); out.push({ kind: 'size', h, x, y, cursor: cursorFor(h, b.rot) }); }
      const [x, y] = spot(0, 1, 26); out.push({ kind: 'turn', h: [0, 0], x, y, cursor: 'grab' });
    }
    if (els.length === 1 && e.type === 'table' && !e.rot) { const t = tableEdges(e); t.x.slice(1, -1).forEach((v, i) => out.push({ kind: 'col', h: [1, 0], i, x: e.x + v, y: NaN, cursor: 'col-resize' })); t.y.slice(1, -1).forEach((v, i) => out.push({ kind: 'row', h: [0, 1], i, x: NaN, y: e.y + v, cursor: 'row-resize' })); }
    return out;
  }
  const spotAt = (x: number, y: number) => { const z = get().zoom, [e] = selected(); return spots().find((h) => (h.kind === 'col' ? Math.abs(h.x - x) * z < 4 && y > e.y && y < e.y + e.h : h.kind === 'row' ? Math.abs(h.y - y) * z < 4 && x > e.x && x < e.x + e.w : Math.hypot(h.x - x, h.y - y) * z < (h.kind === 'turn' ? 12 : 10))); };
  const under = (x: number, y: number) => pageOf().els.filter((e) => !e.hidden && hit(e, x, y, 4 / get().zoom)).reverse();
  const targets = (skip: Set<string>): Targets => { const d = get().design!, t = targetsOf([{ x: 0, y: 0, w: d.w, h: d.h }, ...pageOf().els.filter((e) => !skip.has(e.id) && !e.hidden && e.type !== 'line').map((e) => bounds([e]))]); return rulers ? { x: [...t.x, ...d.guides.x], y: [...t.y, ...d.guides.y] } : t; };
  const showSize = (b: Box) => { const u = get().design!.unit, f = (v: number) => round(v / PX_PER[u], u === 'px' ? 0 : 1); live.tag = `${f(b.w)} × ${f(b.h)} ${u}`; };
  const portNear = (x: number, y: number, skip?: string) => { const z = get().zoom; for (const e of pageOf().els.toReversed()) if (e.type !== 'line' && e.id !== skip && !e.hidden) { const i = ports(e).findIndex(([px, py]) => Math.hypot(px - x, py - y) * z < 14); if (i >= 0) return { id: e.id, port: i, at: ports(e)[i] }; } return null; };
  const frameUnder = (x: number, y: number, skip?: Set<string>) => { for (const e of under(x, y)) { if (skip?.has(e.id)) continue; if (e.type === 'grid') { const c = cellAt(e, x, y); if (c) return { id: e.id, cell: c[0] }; } if (e.type === 'image' && (!e.src || e.frame || e.mask)) return { id: e.id }; if (e.type === 'image') return null; } return null; };

  // ------------------------------------------------------------ what a press starts

  function moving(p0: [number, number], click: () => void): Drag {
    let els = selected().filter((e) => !e.locked), started = false, t: Targets = { x: [], y: [] };
    const from = new Map(els.map((e) => [e.id, e])), b0 = bounds(els), ids = [...from.keys()];
    return {
      click, move(e) {
        const p = at(e), z = get().zoom;
        let dx = p[0] - p0[0], dy = p[1] - p0[1];
        if (!started) {
          if (Math.hypot(dx, dy) * z < 3 || !els.length) return;
          started = true; hold(); t = targets(new Set(ids));
          if (e.altKey) { const copies = cloneEls(els); editPage((q) => { const i = q.els.findIndex((x) => from.has(x.id)); return { ...q, els: [...q.els.slice(0, i), ...copies, ...q.els.slice(i)] }; }); }
        }
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        live.guides = { x: [], y: [] };
        if (!e.ctrlKey && !e.metaKey) { const s = snapBox({ ...b0, x: b0.x + dx, y: b0.y + dy }, t, 6 / z); dx += s.dx; dy += s.dy; live.guides = s.guides; }
        patchEls(ids, (x) => { const o = from.get(x.id)!; return { ...x, x: o.x + dx, y: o.y + dy }; });
        const only = els.length === 1 && els[0].type === 'image' && els[0].src ? els[0] : null;
        live.drop = only ? frameUnder(p[0], p[1], from as unknown as Set<string>) : null;
      },
      up(e) {
        if (!started) return;
        live.guides = { x: [], y: [] };
        const into = live.drop, other = pageUnder(e), here = get().page; live.drop = null;
        els = selected();
        if (into && els[0]?.type === 'image') { const src = els[0].src; editPage((q) => ({ ...q, els: q.els.filter((x) => x.id !== els[0].id) })); setPicture(into.id, src, into.cell); select([into.id], into.cell !== undefined ? { cell: [into.cell] } : {}); }
        else if (other !== here) { // dropped on another page
          const [x, y] = at(e, other), [px, py] = at(e), moved = els.map((q) => ({ ...q, x: q.x + x - px, y: q.y + y - py }));
          edit((d) => ({ ...d, pages: d.pages.map((q, i) => (i === here ? { ...q, els: q.els.filter((v) => !from.has(v.id)) } : i === other ? { ...q, els: [...q.els, ...moved] } : q)) }));
          set({ page: other, sel: ids });
        }
        release();
      },
    };
  }

  function sizing(p0: [number, number], spot: Spot): Drag {
    const els = selected(), from = new Map(els.map((e) => [e.id, e])), b0 = bounds(els), [one] = els, t = targets(new Set(from.keys())), [hx, hy] = spot.h;
    hold();
    return {
      move(e) {
        const p = at(e), z = get().zoom;
        let dx = p[0] - p0[0], dy = p[1] - p0[1];
        live.guides = { x: [], y: [] };
        const b = els.length === 1 ? one : { ...b0, rot: 0 };
        if (!b.rot && !e.ctrlKey && !e.altKey) {
          if (hx) { const s = snap([b.x + (hx > 0 ? b.w : 0) + dx], t.x, 6 / z); dx += s.d; live.guides.x = s.at; }
          if (hy) { const s = snap([b.y + (hy > 0 ? b.h : 0) + dy], t.y, 6 / z); dy += s.d; live.guides.y = s.at; }
        }
        if (els.length > 1) { const n = resize({ ...b0, rot: 0 }, spot.h, dx, dy, true, e.altKey, 8); showSize(n); patchEls([...from.keys()], (x) => rescale(from.get(x.id)!, b0, n)); return; }
        const corner = !!(hx && hy), natural = ['text', 'graphic', 'draw'].includes(one.type) || isPicture(one), keep = corner && (natural ? !e.shiftKey || one.type === 'text' : e.shiftKey), n = resize(one, spot.h, dx, dy, keep, e.altKey, one.type === 'text' ? one.body.style.size * 0.5 : 4);
        patchEls([one.id], () => {
          if (one.type === 'text') return corner ? { ...rescale({ ...one, rot: 0 }, { x: 0, y: 0, w: one.w, h: one.h }, { x: 0, y: 0, w: n.w, h: n.h }), ...n } : { ...one, ...n };
          if (one.type === 'draw') { const k = n.w / one.w; return { ...one, ...n, size: keep ? one.size * k : one.size }; }
          return keep && isPicture(one) && !('frame' in one && one.frame) ? { ...one, ...n } : reframe(one, n);
        });
        showSize(selected()[0]);
      }, up() { live.guides = { x: [], y: [] }; live.tag = ''; release(); },
    };
  }
  function turning(p0: [number, number]): Drag {
    const els = selected(), from = new Map(els.map((e) => [e.id, e])), b = bounds(els), cx = b.x + b.w / 2, cy = b.y + b.h / 2, a0 = Math.atan2(p0[1] - cy, p0[0] - cx), rot0 = els.length === 1 ? els[0].rot : 0;
    hold();
    return { move(e) {
      const p = at(e);
      let a = ((Math.atan2(p[1] - cy, p[0] - cx) - a0) * 180) / Math.PI + rot0;
      if (e.shiftKey) a = Math.round(a / 15) * 15; else if (Math.abs(a - Math.round(a / 45) * 45) < 3) a = Math.round(a / 45) * 45;
      live.tag = `${Math.round(((a % 360) + 360) % 360)}°`;
      patchEls([...from.keys()], (x) => turn(from.get(x.id)!, cx, cy, a - rot0));
    }, up() { live.tag = ''; release(); } };
  }
  function lineEnd(i: number): Drag {
    const [e0] = selected();
    hold();
    return { move(e) {
      if (e0.type !== 'line') return;
      const ends = lineEnds(e0), other = i ? ends.a : ends.b, near = portNear(...at(e), e0.id);
      let [x, y] = near?.at ?? at(e);
      if (e.shiftKey && !near) { const a = Math.round(Math.atan2(y - other[1], x - other[0]) / (Math.PI / 12)) * (Math.PI / 12), r = Math.hypot(x - other[0], y - other[1]); x = other[0] + Math.cos(a) * r; y = other[1] + Math.sin(a) * r; }
      const hoverEl = under(...at(e)).find((q) => q.type !== 'line'); live.ports = near?.id ?? hoverEl?.id ?? null;
      patchEls([e0.id], (l) => (l.type === 'line' ? { ...l, ...(i ? lineBox(...ends.a, x, y) : lineBox(x, y, ...ends.b)), ...(i ? { to: near?.id, toPort: near?.port } : { from: near?.id, fromPort: near?.port }), pin: !!near || l.pin } : l));
    }, up() { live.ports = null; release(); } };
  }
  function edgeDrag(spot: Spot): Drag {
    const [e0] = selected();
    hold();
    return { move(e) {
      if (e0.type !== 'table') return;
      const t = tableEdges(e0), i = spot.i!, col = spot.kind === 'col', v = [...(col ? t.x : t.y)], p = at(e)[col ? 0 : 1] - (col ? e0.x : e0.y), least = e0.style.size;
      v[i + 1] = clamp(p, v[i] + least, v[i + 2] - least);
      const w = v.slice(1).map((q, k) => q - v[k]);
      patchEls([e0.id], (x) => (x.type === 'table' ? { ...x, ...(col ? { cols: w } : { rows: w }) } : x));
    }, up: release };
  }
  function cropping(p0: [number, number], spot?: Spot): Drag {
    const s = get(), e0 = pageOf().els.find((x) => x.id === s.crop!.id)!, k = cropOf(e0, s.crop!.cell)!, W = k.hole.w / k.crop.w, H = k.hole.h / k.crop.h;
    hold();
    return { move(e) {
      const p = at(e), [lx, ly] = rotate(p[0] - p0[0], p[1] - p0[1], 0, 0, -e0.rot), fx = e0.flipX ? -1 : 1, fy = e0.flipY ? -1 : 1;
      if (!spot) { patchEls([e0.id], (x) => putCrop(x, { ...k.crop, x: clamp(k.crop.x - (lx * fx) / W, 0, 1 - k.crop.w), y: clamp(k.crop.y - (ly * fy) / H, 0, 1 - k.crop.h) }, s.crop!.cell)); return; }
      const [hx, hy] = spot.h, sx = hx * fx, sy = hy * fy; // side of the picture under the handle
      const w = clamp(e0.w + hx * lx, 12, sx > 0 ? (1 - k.crop.x) * W : (k.crop.x + k.crop.w) * W), h = clamp(e0.h + hy * ly, 12, sy > 0 ? (1 - k.crop.y) * H : (k.crop.y + k.crop.h) * H), nw = hx ? w : e0.w, nh = hy ? h : e0.h;
      const n = resize(e0, spot.h, ...rotate(hx * (nw - e0.w), hy * (nh - e0.h), 0, 0, e0.rot), false);
      patchEls([e0.id], (x) => putCrop({ ...x, ...n } as El, { x: sx < 0 ? k.crop.x + k.crop.w - nw / W : k.crop.x, y: sy < 0 ? k.crop.y + k.crop.h - nh / H : k.crop.y, w: nw / W, h: nh / H }));
    }, up: release };
  }
  function marquee(p0: [number, number], keep: string[]): Drag {
    return { move(e) {
      const p = at(e), b = { x: Math.min(p0[0], p[0]), y: Math.min(p0[1], p[1]), w: Math.abs(p[0] - p0[0]), h: Math.abs(p[1] - p0[1]) }, els = pageOf().els;
      if (!live.marquee && Math.max(b.w, b.h) * get().zoom < 3) return;
      live.marquee = b;
      const found = new Set(els.filter((x) => !x.locked && !x.hidden && touches(b, bounds([x]))).flatMap((x) => unitOf(els, x).map((q) => q.id)));
      select([...new Set([...keep, ...found])]);
    }, up() { live.marquee = null; } };
  }
  function inking(p0: [number, number], first: PointerEvent): Drag {
    const { ink } = get(), pts: [number, number, number][] = [[...p0, first.pointerType === 'mouse' ? 0.5 : first.pressure || 0.5]];
    const shape = (): DrawEl => {
      const r = ink.size / 2, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.min(...xs) - r, y = Math.min(...ys) - r, w = Math.max(...xs) + r - x, h = Math.max(...ys) + r - y;
      return { id: live.ink?.id ?? uid(), type: 'draw', x, y, w, h, rot: 0, opacity: 1, brush: ink.brush, color: ink.color, size: ink.size, pts: pts.map(([a, b, c]) => [(a - x) / w, (b - y) / h, round(c, 3)]) };
    };
    live.ink = shape();
    return { move(e) {
      for (const q of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) {
        const [x, y] = at(q), last = pts.at(-1)!, far = Math.hypot(x - last[0], y - last[1]);
        if (far * get().zoom < 1) continue;
        const p = e.pointerType === 'mouse' ? lerp(last[2], 0.8 - Math.min(0.55, (far / ink.size) * 0.3), 0.3) : q.pressure || 0.5; // a mouse has no pressure: fast is thin
        if (e.shiftKey) pts.splice(1); pts.push([x, y, p]);
      }
      live.ink = shape();
    }, up() { const e = live.ink!; live.ink = null; editPage((p) => ({ ...p, els: [...p.els, e] })); } };
  }
  function erasing(): Drag {
    hold();
    return { move(e) {
      const p = at(e), reach = Math.max(6 / get().zoom, get().ink.size / 2), gone = pageOf().els.filter((x) => x.type === 'draw' && !x.locked && hit(x, ...p, reach) && (() => { const [lx, ly] = toLocal(x, ...p); return x.pts.some(([a, b], i) => { const [c, d] = x.pts[i + 1] ?? [a, b], n = Math.hypot((c - a) * x.w, (d - b) * x.h), t = n ? clamp((((lx - a * x.w) * (c - a) * x.w + (ly - b * x.h) * (d - b) * x.h)) / (n * n), 0, 1) : 0; return Math.hypot(lx - (a + (c - a) * t) * x.w, ly - (b + (d - b) * t) * x.h) < reach + x.size / 2; }); })());
      if (gone.length) editPage((q) => ({ ...q, els: q.els.filter((x) => !gone.includes(x)) }));
    }, up: release };
  }
  function lining(p0: [number, number]): Drag {
    const a = portNear(...p0), d = get().design!, width = Math.max(1, round(Math.min(d.w, d.h) / 260)), start = a?.at ?? p0;
    return { move(e) {
      const b = portNear(...at(e), a?.id), [x, y] = b?.at ?? at(e); live.ports = b?.id ?? under(...at(e)).find((q) => q.type !== 'line')?.id ?? null;
      live.line = make.line(...start, x, y, { color: '#1d1f1e', width }, { capEnd: 'arrow', route: a || b ? 'elbow' : 'straight', from: a?.id, fromPort: a?.port, to: b?.id, toPort: b?.port, pin: a || b ? true : undefined });
    }, up() { const l = live.line; live.line = null; live.ports = null; if (l && Math.hypot(l.w, l.h) * get().zoom > 6) { editPage((p) => ({ ...p, els: [...p.els, l] })); select([l.id], { tool: 'select' }); } else set({ tool: 'select' }); } };
  }
  function guiding(axis: 'x' | 'y', i: number): Drag {
    hold();
    return { move(e) { const v = at(e)[axis === 'x' ? 0 : 1]; edit((d) => ({ ...d, guides: { ...d.guides, [axis]: d.guides[axis].map((q, k) => (k === i ? v : q)) } })); }, up(e) { const v = at(e)[axis === 'x' ? 0 : 1], d = get().design!; if (v < 0 || v > (axis === 'x' ? d.w : d.h)) edit((q) => ({ ...q, guides: { ...q.guides, [axis]: q.guides[axis].filter((_, k) => k !== i) } })); release(); } };
  }

  function down(e: PointerEvent) {
    setMenu(null);
    if (e.button === 2) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (get().time !== null) seek(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = get(), [vx, vy] = local(e);
    if (e.button === 1 || s.tool === 'hand' || live.space) { const b = box.current!, x = e.clientX + b.scrollLeft, y = e.clientY + b.scrollTop; live.drag = { move(q) { b.scrollLeft = x - q.clientX; b.scrollTop = y - q.clientY; } }; return; }
    if (rulers && (vx < RULER || vy < RULER)) { const axis = vx < RULER ? 'x' : 'y', n = s.design!.guides[axis].length; edit((d) => ({ ...d, guides: { ...d.guides, [axis]: [...d.guides[axis], -1] } })); live.drag = guiding(axis, n); return; }
    // Handles may stick out over a neighbour page: they win over changing page.
    const spot = spotAt(...at(e)), on = pageUnder(e);
    if (!spot && on !== s.page && !s.crop) { stopTyping(); live.own = on; goTo(on); }
    const p = at(e), now = get(), els = pageOf().els;
    if (now.caret) {
      const el = els.find((x) => x.id === now.caret!.id), f = el && frameOf(el, now.caret.cell);
      if (el && f && (hit(el, ...p, 6 / now.zoom) || (el.type === 'text' && el.curve)) && (el.type !== 'table' || String(cellAt(el, ...p)) === String(now.caret.cell))) {
        const l = layoutText(measure, f.body, f.w), base = el.type === 'text' && el.curve ? ({ ...el, rot: 0 } as El) : el, index = (q: PointerEvent) => { const [lx, ly] = toLocal(base, ...at(q)); return indexAt(measure, f.body, l, lx - f.x, ly - f.y); }, i = index(e);
        const from = e.shiftKey ? now.caret.from : i; set({ caret: { ...now.caret, from, to: i } }); area.current!.focus({ preventScroll: true });
        live.drag = { move(q) { set({ caret: { ...get().caret!, from, to: index(q) } }); } };
        return;
      }
      if (!spot) stopTyping();
    }
    if (now.tool === 'draw') { live.drag = inking(p, e); return; }
    if (now.tool === 'erase') { live.drag = erasing(); live.drag.move(e); return; }
    if (now.tool === 'line') { live.drag = lining(p); return; }
    if (now.tool === 'comment') { const id = uid(); edit((d) => ({ ...d, comments: [...d.comments, { id, page: pageOf().id, x: p[0], y: p[1], text: '', at: Date.now() }] })); set({ tool: 'select' }); setOpen(id); return; }
    if (now.crop) {
      const el = els.find((x) => x.id === now.crop!.id), k = el && cropOf(el, now.crop.cell);
      if (spot) { live.drag = cropping(p, spot); return; }
      if (el && k) { const [lx, ly] = toLocal(el, ...p), W = k.hole.w / k.crop.w, H = k.hole.h / k.crop.h, x = k.hole.x - k.crop.x * W, y = k.hole.y - k.crop.y * H; if (lx >= x && lx <= x + W && ly >= y && ly <= y + H) { live.drag = cropping(p); return; } }
      set({ crop: null });
    }
    if (spot) { live.drag = spot.kind === 'turn' ? turning(p) : spot.kind === 'end' ? lineEnd(spot.i!) : spot.kind === 'size' ? sizing(p, spot) : edgeDrag(spot); return; }
    if (rulers) for (const axis of ['x', 'y'] as const) { const i = now.design!.guides[axis].findIndex((v) => Math.abs(v - p[axis === 'x' ? 0 : 1]) * now.zoom < 4); if (i >= 0) { live.drag = guiding(axis, i); return; } }
    const found = under(...p), top = found[0], more = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!top || (top.locked && !now.sel.includes(top.id))) {
      if (!more) select([], { inside: undefined });
      live.drag = { ...marquee(p, more ? now.sel : []), click() { if (top) select(unitOf(els, top).map((x) => x.id)); } };
      return;
    }
    if (now.inside && !top.groups?.includes(now.inside)) set({ inside: undefined });
    const unit = unitOf(els, top).map((x) => x.id), had = unit.every((i) => now.sel.includes(i));
    if (more) { select(had ? now.sel.filter((i) => !unit.includes(i)) : [...new Set([...now.sel, ...unit])]); return; }
    const under2 = !had && now.sel.length > 0 && found.some((x) => now.sel.includes(x.id)), cell = cellAt(top, ...p);
    if (!had && !under2) select(unit);
    if (had && now.sel.length === 1 && top.type === 'grid' && cell && top.cells[cell[0]].src && now.cell?.[0] === cell[0]) { // drag a picture from one cell to another
      let far = false; const p1 = p;
      live.drag = { move(q) { const v = at(q); if (!far && Math.hypot(v[0] - p1[0], v[1] - p1[1]) * now.zoom < 5) return; far = true; const f = frameUnder(...v); live.drop = f?.id === top.id && f.cell !== cell[0] ? f : null; }, up() { if (live.drop) swapCells(top.id, cell[0], live.drop.cell!); live.drop = null; } };
      return;
    }
    live.drag = moving(p, () => { if (under2 || (had && now.sel.length > unit.length)) select(unit); else if (cell && had && unit.length === 1) set({ cell }); else if (!had) return; else if (now.cell) set({ cell: null }); });
  }
  function move(e: PointerEvent) {
    if (live.drag) { live.drag.move(e); request(false); return; }
    const s = get(), p = at(e), v = box.current!, spot = s.tool === 'select' ? spotAt(...p) : undefined, top = s.tool === 'select' && !spot && pageUnder(e) === s.page ? under(...p)[0] : undefined, id = top && !top.locked ? top.id : null;
    v.style.cursor = live.space || s.tool === 'hand' ? 'grab' : s.tool === 'draw' || s.tool === 'line' || s.tool === 'comment' ? 'crosshair' : s.tool === 'erase' ? 'cell' : spot ? spot.cursor : s.crop ? 'move' : s.caret && top?.id === s.caret.id ? 'text' : id ? 'move' : 'default';
    if (id !== live.hover) { live.hover = id; request(false); }
    if (s.tool === 'line') { const n = portNear(...p)?.id ?? under(...p).find((q) => q.type !== 'line')?.id ?? null; if (n !== live.ports) { live.ports = n; request(false); } }
  }
  function up(e: PointerEvent) {
    const d = live.drag;
    if (!d) return;
    const moved = live.marquee || get().design !== pressed.current;
    live.drag = null; if (!moved) d.click?.(); d.up?.(e); request(false);
  }
  const pressed = useRef<Design | null>(null);

  function twice(e: MouseEvent) {
    const s = get(), p = at(e), els = pageOf().els;
    if (s.tool !== 'select' || s.crop) { if (s.crop) set({ crop: null }); return; }
    if (s.caret) { const el = els.find((x) => x.id === s.caret!.id)!, t = plain(bodyOf(el, s.caret.cell)!), i = s.caret.to, a = t.slice(0, i).search(/[\p{L}\p{N}_'’-]+$/u), z = t.slice(i).search(/[^\p{L}\p{N}_'’-]|$/u); set({ caret: { ...s.caret, from: a < 0 ? i : a, to: i + z } }); return; }
    const top = under(...p)[0];
    if (!top) return;
    const unit = unitOf(els, top);
    if (unit.length > 1) { const g = top.groups![s.inside ? top.groups!.indexOf(s.inside) + 1 : 0]; set({ inside: g }); select(unitOf(els, top, g).map((x) => x.id)); return; }
    edit2(top, p);
  }
  /** Opens an element for editing: its words, or the framing of its picture. */
  function edit2(e: El, p?: [number, number]) {
    if (e.locked) return;
    const cell = p && cellAt(e, ...p);
    if (e.type === 'text' || e.type === 'shape') startTyping(e.id, undefined, true);
    else if (e.type === 'table') startTyping(e.id, (cell ?? [0, 0]) as [number, number], true);
    else if (e.type === 'grid' && cell && e.cells[cell[0]].src) set({ sel: [e.id], cell, crop: { id: e.id, cell: cell[0] } });
    else if (isPicture(e) && e.src) set({ sel: [e.id], crop: { id: e.id } });
    else if (e.type === 'image' || e.type === 'grid') void pickFiles(PICTURES, false).then((f) => addFiles(f)).then(([a]) => a && setPicture(e.id, a.id, cell?.[0])).catch(oops);
  }

  // ------------------------------------------------------------ things dropped on the desk

  function overDrop(e: DragEvent) {
    const item = dragged();
    if (!item && !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    const picture = !item || item.src || item.fetch || (item.asset && assetOf(item.asset)?.kind === 'image');
    if (pageUnder(e) !== get().page) goTo((live.own = pageUnder(e)));
    live.drop = picture ? frameUnder(...at(e)) : null; request(false);
  }
  async function drop(e: DragEvent) {
    const item = dragged(), p = at(e), into = live.drop, files = [...e.dataTransfer.files];
    e.preventDefault(); live.drop = null;
    if (item?.els) { addEls(item.els(), p); return; }
    let src = item?.src ?? (item?.fetch ? await item.fetch() : undefined);
    const a = item?.asset ? assetOf(item.asset) : undefined;
    if (a?.kind === 'image') src = a.id;
    if (src) { if (into) setPicture(into.id, src, into.cell); else addEls([pictureEl(src)], p); return; }
    if (a) { placeAsset(a, p); return; }
    if (files.length) { const added = await addFiles(files, into ? undefined : p); if (into) { const [first, ...rest] = added; if (first?.kind === 'image') setPicture(into.id, first.id, into.cell); rest.forEach((x) => placeAsset(x, p)); } }
  }

  // ------------------------------------------------------------ typing

  function typed() {
    const s = get(), c = s.caret, e = c && pageOf(s).els.find((x) => x.id === c.id), b = e && bodyOf(e, c.cell), v = area.current!.value;
    if (!c || !b) return;
    const old = plain(b);
    if (old === v) return;
    const end = area.current!.selectionEnd;
    let a = 0; while (a < old.length && a < v.length && old[a] === v[a] && a < end) a++;
    let z = 0; while (z < old.length - a && z < v.length - a && old[old.length - 1 - z] === v[v.length - 1 - z]) z++;
    typeText(c, a, old.length - z, v.slice(a, v.length - z));
    set({ caret: { ...get().caret!, from: end, to: end } });
  }
  function keyed(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const s = get(), c = s.caret;
    if (!c || live.composing) return;
    e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey, el = pageOf(s).els.find((x) => x.id === c.id)!, f = frameOf(el, c.cell)!, l = layoutText(measure, f.body, f.w), go = (to: number) => { e.preventDefault(); set({ caret: { ...c, from: e.shiftKey ? c.from : to, to } }); };
    if (e.key === 'Escape') { e.preventDefault(); stopTyping(); return; }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (mod && 'biu'.includes(e.key.toLowerCase()) && e.key.length === 1) { e.preventDefault(); toggleStyle(e.key.toLowerCase()); return; }
    if (e.key === 'Tab' && el.type === 'table' && c.cell) { // to the next cell, as in a spreadsheet
      e.preventDefault(); const cols = el.cols.length, i = c.cell[0] * cols + c.cell[1] + (e.shiftKey ? -1 : 1);
      if (i >= 0 && i < cols * el.rows.length) startTyping(el.id, [Math.floor(i / cols), i % cols], true); return;
    }
    const line = lineAt(l, c.to), k = caretAt(measure, f.body, l, c.to);
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const n = l.lines[line + (e.key === 'ArrowUp' ? -1 : 1)]; go(n ? indexAt(measure, f.body, l, k.x, n.y + n.h / 2) : e.key === 'ArrowUp' ? 0 : plain(f.body).length); }
    if (!mod && e.key === 'Home') go(l.lines[line].from);
    if (!mod && e.key === 'End') { const n = l.lines[line], last = line === l.lines.length - 1 || plain(f.body)[n.to] === '\n'; go(last ? n.to : Math.max(n.from, n.to - 1)); }
  }
  /** Left and right, whole words, select all: the text field does them, the caret follows. */
  const follow = () => { const c = get().caret, a = area.current!; if (!c || live.composing || document.activeElement !== a) return; const back = a.selectionDirection === 'backward', from = back ? a.selectionEnd : a.selectionStart, to = back ? a.selectionStart : a.selectionEnd; if (from !== c.from || to !== c.to) set({ caret: { ...c, from, to } }); };

  useLayoutEffect(() => {
    const a = area.current!, el = caret && design.pages[page].els.find((x) => x.id === caret.id), b = el && bodyOf(el, caret.cell);
    if (!caret || !b) { a.blur(); return; } // or the shortcuts would think someone still types
    const t = plain(b);
    if (!live.composing) { if (a.value !== t) a.value = t; if (a.selectionStart !== Math.min(caret.from, caret.to) || a.selectionEnd !== Math.max(caret.from, caret.to)) a.setSelectionRange(Math.min(caret.from, caret.to), Math.max(caret.from, caret.to), caret.to < caret.from ? 'backward' : 'forward'); }
    if (!document.activeElement?.matches('input,select,textarea,dialog *')) a.focus({ preventScroll: true });
    live.blink = true;
  }, [caret, design, page]);
  useEffect(() => { if (!caret) return; const t = setInterval(() => { live.blink = !live.blink; request(false); }, 530); return () => clearInterval(t); }, [caret]);

  // ------------------------------------------------------------ view

  useLayoutEffect(() => {
    const o = new ResizeObserver(() => { const b = box.current!; setSize({ w: b.clientWidth, h: b.clientHeight }); request(); });
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    view.zoomTo = (z, p) => { const b = box.current!, vx = p?.[0] ?? b.clientWidth / 2, vy = p?.[1] ?? b.clientHeight / 2, r = b.getBoundingClientRect(), q = { clientX: vx + r.left, clientY: vy + r.top }, i = p ? pageUnder(q) : get().page, [x, y] = at(q, i); live.anchor = { x, y, vx, vy, page: i }; set({ zoom: clamp(z, 0.02, 24) }); };
    view.fit = () => { const b = box.current!, d = get().design!; set({ zoom: clamp(Math.min((b.clientWidth - PAD * 2) / d.w, (b.clientHeight - HEAD - 46) / d.h), 0.02, 4) }); live.anchor = null; requestAnimationFrame(() => view.reveal(get().page)); };
    view.reveal = (i) => { const b = box.current!, mm = metrics(get().design!, get().zoom, b.clientWidth, b.clientHeight), y = mm.top(i); if (y - HEAD < b.scrollTop || y + Math.min(mm.ph, b.clientHeight - HEAD) > b.scrollTop + b.clientHeight) b.scrollTo({ top: Math.max(0, y - Math.max(HEAD, (b.clientHeight - mm.ph) / 2)), left: (mm.w - b.clientWidth) / 2 }); };
    view.middle = () => { const b = box.current, d = get().design; if (!b || !d) return undefined; const r = b.getBoundingClientRect(), [x, y] = at({ clientX: r.left + b.clientWidth / 2, clientY: r.top + b.clientHeight / 2 }); return x > 0 && y > 0 && x < d.w && y < d.h ? [x, y] : undefined; };
    view.fit();
    let prev = get();
    const off = [subscribe(() => { const s = get(); request(s.design !== prev.design || s.zoom !== prev.zoom || s.time !== prev.time || s.page !== prev.page || s.caret?.id !== prev.caret?.id || s.crop !== prev.crop); prev = s; }), onArt(() => request()), onFonts(() => request())];
    const b = box.current!, wheel = (e: WheelEvent) => {
      const c = get().crop;
      if (c && !e.ctrlKey) { e.preventDefault(); patchEls([c.id], (x) => { const k = cropOf(x, c.cell); return k ? putCrop(x, zoomCrop(k.crop, Math.exp(e.deltaY * 0.0012)), c.cell) : x; }, 'crop-zoom'); return; }
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); view.zoomTo(get().zoom * Math.exp(-clamp(e.deltaY, -120, 120) * 0.0032), local(e)); }
    };
    const space = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as Element).matches?.('input,textarea,select,button')) { live.space = e.type === 'keydown'; b.style.cursor = live.space ? 'grab' : 'default'; e.preventDefault(); } };
    b.addEventListener('wheel', wheel, { passive: false }); window.addEventListener('keydown', space); window.addEventListener('keyup', space); document.addEventListener('selectionchange', follow);
    return () => { off.forEach((f) => f()); b.removeEventListener('wheel', wheel); window.removeEventListener('keydown', space); window.removeEventListener('keyup', space); document.removeEventListener('selectionchange', follow); };
  }, []);
  useEffect(() => view.fit(), [design.id, design.w, design.h]);
  // Keep the point under the mouse in place while zooming.
  useLayoutEffect(() => { const a = live.anchor, b = box.current!; if (a) { b.scrollLeft = m.left + a.x * zoom - a.vx; b.scrollTop = m.top(a.page) + a.y * zoom - a.vy; live.anchor = null; } request(); }, [m]);
  // A page chosen anywhere but on the desk comes into view.
  useEffect(() => { if (live.own !== page || time !== null) view.reveal(page); live.own = -1; }, [page, time !== null]);
  useEffect(() => request(), [rulers]);

  const chosen = selected(), notes = design.comments;
  return (
    <div className={`stage ${tool}`} ref={box} onScroll={() => request()} onDragOver={overDrop} onDragLeave={() => { live.drop = null; request(false); }} onDrop={(e) => void drop(e).catch(oops)}>
      <div className="stage-size" style={{ width: m.w, height: m.h }}>
        <div className="stage-view" style={{ width: size.w, height: size.h }}
          onPointerDown={(e) => { down(e); pressed.current = get().design; }} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (live.hover) { live.hover = null; request(false); } }}
          onDoubleClick={twice} onClick={(e) => { const c = get().caret; if (e.detail === 3 && c) { const t = plain(bodyOf(pageOf().els.find((x) => x.id === c.id), c.cell)!), a = t.lastIndexOf('\n', c.to - 1) + 1, z = t.indexOf('\n', c.to); set({ caret: { ...c, from: a, to: z < 0 ? t.length : z } }); } }}
          onContextMenu={(e) => { e.preventDefault(); const p = at(e), top = under(...p)[0]; if (top && !get().sel.includes(top.id)) select(unitOf(pageOf().els, top).map((x) => x.id)); if (!top) select([]); setMenu({ x: e.clientX, y: e.clientY }); }}>
          <canvas ref={main} /><canvas ref={over} />
          <textarea ref={area} className="typing" aria-label="Text being edited" tabIndex={-1} spellCheck={false} autoComplete="off" onInput={typed} onKeyDown={keyed} onCompositionStart={() => { live.composing = true; }} onCompositionEnd={() => { live.composing = false; typed(); }} />
          <div ref={bar} className="quick" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>{sel.length > 0 && !crop && <QuickBar els={chosen} more={(x, y) => setMenu({ x, y })} edit={() => edit2(chosen[0])} />}</div>
        </div>
        {!playing && design.pages.map((p, i) => (
          <div key={p.id} className={`page-head ${i === page ? 'on' : ''}`} style={{ left: m.left, top: m.top(i) - HEAD, width: Math.max(m.pw, 250) }}>
            <span>{i + 1}</span><input aria-label={`Name of page ${i + 1}`} placeholder="Name this page" value={p.name ?? ''} onFocus={() => { live.own = i; goTo(i); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); }} onChange={(e) => { const name = e.target.value; editPage((q) => ({ ...q, name: name || undefined }), `page-name:${p.id}`, i); }} />
            {design.pages.length > 1 && <><Btn icon="arrow-up" size={16} label="Move page up" disabled={!i} onClick={() => movePage(i, i - 1)} /><Btn icon="arrow-down" size={16} label="Move page down" disabled={i === design.pages.length - 1} onClick={() => movePage(i, i + 1)} /></>}
            <Btn icon="copy" size={16} label="Duplicate page" onClick={() => duplicatePage(i)} /><Btn icon="trash" size={16} label="Delete page" onClick={() => deletePage(i)} />
          </div>
        ))}
        {!playing && notes.map((n) => { const i = design.pages.findIndex((p) => p.id === n.page); return i < 0 ? null : (
          <div key={n.id} className={`pin ${n.done ? 'done' : ''}`} style={{ left: m.left + n.x * zoom, top: m.top(i) + n.y * zoom }}>
            <button type="button" aria-label="Comment" onClick={() => setOpen(open === n.id ? null : n.id)}><Icon n="message" size={16} /></button>
            {open === n.id && <div className="note"><textarea autoFocus aria-label="Comment text" placeholder="Write a comment" value={n.text} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => { const text = e.target.value; edit((d) => ({ ...d, comments: d.comments.map((c) => (c.id === n.id ? { ...c, text } : c)) }), `note:${n.id}`); }} /><div><time>{new Date(n.at).toLocaleString()}</time><Btn icon="check" size={16} label={n.done ? 'Open again' : 'Done'} on={n.done} onClick={() => edit((d) => ({ ...d, comments: d.comments.map((c) => (c.id === n.id ? { ...c, done: !c.done } : c)) }))} /><Btn icon="trash" size={16} label="Delete comment" onClick={() => { setOpen(null); edit((d) => ({ ...d, comments: d.comments.filter((c) => c.id !== n.id) })); }} /></div></div>}
          </div>); })}
        {!playing && <div className="add-page" style={{ left: m.left, top: m.top(design.pages.length) - HEAD, width: Math.max(m.pw, 250) }}><Btn kind="soft" icon="plus" onClick={() => { addPage(undefined, design.pages.length); }}>Add a page</Btn></div>}
      </div>
      {menu && <Pop at={menu} onClose={() => setMenu(null)}><Menu items={contextItems()} close={() => setMenu(null)} /></Pop>}
    </div>
  );
}
