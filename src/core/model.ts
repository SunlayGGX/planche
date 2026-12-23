// The document: plain JSON, always updated by copying (undo keeps the old copies, saving is JSON.stringify).
// Lengths are CSS pixels (96 per inch); `unit` only says how to show them.
import { uid } from './util.ts';

export type Unit = 'px' | 'mm' | 'cm' | 'in';
export const PX_PER: Record<Unit, number> = { px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };

export interface Gradient { kind: 'linear' | 'radial'; angle: number; stops: [number, string][] }
/** A color ('' = none) or a gradient. */
export type Fill = string | Gradient;
export interface Stroke { color: string; width: number; dash?: 'solid' | 'dash' | 'dot' }
export interface Shadow { x: number; y: number; blur: number; color: string }
/** Part of the source that shows, as fractions of its size. */
export interface Crop { x: number; y: number; w: number; h: number }
export const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };

/** Picture corrections, each -100..100 or 0..100. */
export interface Adjust {
  brightness?: number; contrast?: number; saturation?: number; vibrance?: number; warmth?: number; tint?: number;
  highlights?: number; shadows?: number; whites?: number; blacks?: number; fade?: number;
  sharpen?: number; blur?: number; vignette?: number; grain?: number; duotone?: [string, string];
}

export interface AnimStep { type: string; dur: number; delay: number }
export interface Anim { in?: AnimStep; out?: AnimStep; loop?: { type: string; speed: number } }

export interface Base {
  id: string; x: number; y: number; w: number; h: number; rot: number; opacity: number;
  name?: string; flipX?: boolean; flipY?: boolean; locked?: boolean; hidden?: boolean;
  /** Groups the element belongs to, outermost first. */
  groups?: string[];
  link?: string; alt?: string; shadow?: Shadow; blend?: string;
  anim?: Anim;
  /** When it shows inside its page, in seconds. */
  start?: number; end?: number;
}

export interface CharStyle { font: string; size: number; weight: number; italic: boolean; underline: boolean; strike: boolean; color: string }
export interface Run { t: string; s?: Partial<CharStyle> }
export interface TextBody {
  runs: Run[]; style: CharStyle; align: 'left' | 'center' | 'right' | 'justify';
  /** Multiple of the font size. */ lineHeight: number;
  /** Thousandths of an em. */ spacing: number;
  upper?: boolean; list?: 'bullet' | 'number';
}
export interface TextEffect { type: string; color?: string; color2?: string; size?: number; distance?: number; angle?: number; blur?: number; opacity?: number; radius?: number }

export interface TextEl extends Base { type: 'text'; body: TextBody; effect?: TextEffect; /** -100..100, 0 = straight */ curve?: number }
export interface ShapeEl extends Base { type: 'shape'; shape: string; fill: Fill; stroke?: Stroke; radius?: number; text?: TextBody }
/** `mask` is a shape id, `frame` an object the picture sits in (polaroid, phone). An empty `src` is a placeholder to fill. */
export interface ImageEl extends Base { type: 'image'; src: string; crop: Crop; adjust?: Adjust; mask?: string; frame?: string; radius?: number; stroke?: Stroke }
export interface VideoEl extends Base { type: 'video'; src: string; crop: Crop; mask?: string; radius?: number; stroke?: Stroke; from: number; to: number; volume: number; speed: number; loop: boolean }
/** Goes from one corner of its box to the opposite one; flipX / flipY choose which. */
export interface LineEl extends Base { type: 'line'; route: 'straight' | 'elbow' | 'curve'; stroke: Stroke; capStart: string; capEnd: string; /** elements the ends are tied to */ from?: string; to?: string; /** side they are tied to: top, right, bottom, left */ fromPort?: number; toPort?: number; /** keep those sides when things move */ pin?: boolean }
/** Points are fractions of the box, with pressure. */
export interface DrawEl extends Base { type: 'draw'; brush: 'pen' | 'marker' | 'highlighter'; pts: [number, number, number][]; color: string; size: number }
/** An icon, sticker, imported SVG or QR code; `colors` maps original colors to new ones. */
export interface GraphicEl extends Base { type: 'graphic'; src: string; colors?: Record<string, string> }
export interface GridCell { x: number; y: number; w: number; h: number; src: string; crop: Crop; fill?: Fill; adjust?: Adjust }
export interface GridEl extends Base { type: 'grid'; cells: GridCell[]; gap: number; radius: number }
export interface TableCell { t: string; fill?: string; color?: string; bold?: boolean; align?: 'left' | 'center' | 'right' }
export interface TableEl extends Base { type: 'table'; /** weights */ cols: number[]; rows: number[]; cells: TableCell[][]; style: CharStyle; border: Stroke; header: boolean; headFill: string; headColor: string; band: string }
export interface ChartEl extends Base { type: 'chart'; chart: string; /** first row = series names, first column = labels */ data: string[][]; colors: string[]; style: CharStyle; legend: boolean; grid: boolean; labels: boolean }

export type El = TextEl | ShapeEl | ImageEl | VideoEl | LineEl | DrawEl | GraphicEl | GridEl | TableEl | ChartEl;
export type ElType = El['type'];

export interface Page {
  id: string; name?: string; bg: Fill; bgImage?: { src: string; crop: Crop; adjust?: Adjust; opacity: number };
  els: El[]; notes?: string; /** seconds on screen */ dur: number; trans?: { type: string; dur: number }; hidden?: boolean;
}
export interface AudioClip { id: string; src: string; name: string; /** when it begins in the design */ start: number; /** part of the file */ from: number; to: number; volume: number; fadeIn: number; fadeOut: number }
export interface Comment { id: string; page: string; x: number; y: number; text: string; at: number; done?: boolean }
export interface Design {
  id: string; name: string; kind: string; w: number; h: number; unit: Unit; pages: Page[]; audio: AudioClip[];
  guides: { x: number[]; y: number[] }; comments: Comment[]; created: number; modified: number;
  folder?: string; starred?: boolean; trashed?: number; template?: boolean;
}

// ---------------------------------------------------------------- factories

export const TEXT_STYLE: CharStyle = { font: 'Instrument Sans', size: 32, weight: 400, italic: false, underline: false, strike: false, color: '#1d1f1e' };

const base = (x: number, y: number, w: number, h: number): Base => ({ id: uid(), x, y, w, h, rot: 0, opacity: 1 });

export function body(t: string, style: Partial<CharStyle> = {}, more: Partial<TextBody> = {}): TextBody {
  return { runs: [{ t }], style: { ...TEXT_STYLE, ...style }, align: 'left', lineHeight: 1.25, spacing: 0, ...more };
}
export const make = {
  text: (t: string, x: number, y: number, w: number, style: Partial<CharStyle> = {}, more: Partial<TextBody> = {}): TextEl =>
    ({ ...base(x, y, w, (style.size ?? 32) * 1.25), type: 'text', body: body(t, style, more) }),
  shape: (shape: string, x: number, y: number, w: number, h: number, fill: Fill = '#c9ccc5', more: Partial<ShapeEl> = {}): ShapeEl =>
    ({ ...base(x, y, w, h), type: 'shape', shape, fill, ...more }),
  image: (src: string, x: number, y: number, w: number, h: number, more: Partial<ImageEl> = {}): ImageEl =>
    ({ ...base(x, y, w, h), type: 'image', src, crop: FULL, ...more }),
  graphic: (src: string, x: number, y: number, w: number, h: number, colors?: Record<string, string>): GraphicEl =>
    ({ ...base(x, y, w, h), type: 'graphic', src, colors }),
  line: (x1: number, y1: number, x2: number, y2: number, stroke: Stroke, more: Partial<LineEl> = {}): LineEl =>
    ({ ...base(0, 0, 0, 0), type: 'line', route: 'straight', stroke, capStart: 'none', capEnd: 'none', ...lineBox(x1, y1, x2, y2), ...more }),
  grid: (cells: Pick<GridCell, 'x' | 'y' | 'w' | 'h'>[], x: number, y: number, w: number, h: number, gap = 12): GridEl =>
    ({ ...base(x, y, w, h), type: 'grid', gap, radius: 0, cells: cells.map((c) => ({ ...c, src: '', crop: FULL })) }),
  video: (src: string, x: number, y: number, w: number, h: number, dur: number): VideoEl =>
    ({ ...base(x, y, w, h), type: 'video', src, crop: FULL, from: 0, to: dur, volume: 1, speed: 1, loop: true }),
  table: (rows: string[][], x: number, y: number, w: number, h: number, style: Partial<CharStyle> = {}): TableEl => ({
    ...base(x, y, w, h), type: 'table', cols: rows[0].map(() => 1), rows: rows.map(() => 1), cells: rows.map((r) => r.map((t) => ({ t }))),
    style: { ...TEXT_STYLE, size: 18, ...style }, border: { color: '#c9ccc5', width: 1 }, header: true, headFill: '#1d1f1e', headColor: '#ffffff', band: '',
  }),
  chart: (chart: string, data: string[][], x: number, y: number, w: number, h: number, colors: string[], style: Partial<CharStyle> = {}): ChartEl =>
    ({ ...base(x, y, w, h), type: 'chart', chart, data, colors, style: { ...TEXT_STYLE, size: 16, ...style }, legend: true, grid: true, labels: false }),
};

/** Box and flips of a line between two points. */
export const lineBox = (x1: number, y1: number, x2: number, y2: number) =>
  ({ x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), flipX: x2 < x1, flipY: y2 < y1, rot: 0 });
export const lineEnds = (e: LineEl) => ({
  a: [e.flipX ? e.x + e.w : e.x, e.flipY ? e.y + e.h : e.y] as [number, number],
  b: [e.flipX ? e.x : e.x + e.w, e.flipY ? e.y : e.y + e.h] as [number, number],
});

export const newPage = (bg: Fill = '#ffffff', els: El[] = []): Page => ({ id: uid(), bg, els, dur: 5 });
export function newDesign(name: string, kind: string, w: number, h: number, unit: Unit = 'px', pages: Page[] = [newPage()]): Design {
  const now = Date.now();
  return { id: crypto.randomUUID(), name, kind, w, h, unit, pages, audio: [], guides: { x: [], y: [] }, comments: [], created: now, modified: now };
}

/** Copies with new ids, keeping groups and line attachments together. */
export function cloneEls(els: El[], dx = 0, dy = 0): El[] {
  const ids = new Map<string, string>();
  const id = (old: string) => { if (!ids.has(old)) ids.set(old, uid()); return ids.get(old)!; };
  const own = new Set(els.map((e) => e.id));
  return els.map((e) => {
    const c = { ...structuredClone(e), id: id(e.id), x: e.x + dx, y: e.y + dy } as El;
    if (e.groups) c.groups = e.groups.map(id);
    if (c.type === 'line') { c.from = c.from && own.has(c.from) ? id(c.from) : undefined; c.to = c.to && own.has(c.to) ? id(c.to) : undefined; }
    return c;
  });
}
export const clonePage = (p: Page): Page => ({ ...structuredClone(p), id: uid(), els: cloneEls(p.els) });

export const plain = (b: TextBody) => b.runs.map((r) => r.t).join('');
export const designDuration = (d: Design) => d.pages.reduce((s, p) => s + (p.hidden ? 0 : p.dur), 0);

/** Every picture, sound or video the design needs. */
export function assetsOf(d: Pick<Design, 'pages' | 'audio'>): string[] {
  const out = new Set<string>();
  for (const p of d.pages) {
    if (p.bgImage) out.add(p.bgImage.src);
    for (const e of p.els) {
      if ('src' in e && e.src) out.add(e.src);
      if (e.type === 'grid') for (const c of e.cells) if (c.src) out.add(c.src);
    }
  }
  for (const a of d.audio) out.add(a.src);
  return [...out];
}
