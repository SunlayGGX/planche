// Turns a pile of pictures into a finished board: layout, title, note and the colors found in the pictures.
import { type Box, coverCrop, cols, justified, masonry, rows, scatter } from '../core/geometry.ts';
import { type El, type Page, make, newPage } from '../core/model.ts';
import type { FontPair } from '../core/restyle.ts';
import { FRAMES } from '../core/shapes.ts';
import { luminance, mergePalettes, mix, rng } from '../core/util.ts';

export type BoardLayout = 'rows' | 'columns' | 'feature' | 'pinned' | 'overlap';
export const BOARD_LAYOUTS: [BoardLayout, string][] = [['rows', 'Rows'], ['columns', 'Columns'], ['feature', 'One big'], ['pinned', 'Pinned'], ['overlap', 'Samples']];
export interface BoardOptions { w: number; h: number; pictures: { src: string; aspect: number }[]; layout: BoardLayout; gap: number; radius: number; title: string; note: string; colors: string[]; swatches: 'strip' | 'dots' | 'none'; bg: string; fonts: FontPair; seed: number }

/** Colors that sum up several pictures. */
export const boardColors = (palettes: string[][], n = 6) => mergePalettes(palettes, n);

export function makeBoard(o: BoardOptions): Page {
  const { w, h } = o, u = Math.sqrt(w * h) / 100, m = u * 3.4, els: El[] = [], dark = luminance(o.bg) < 0.35, ink = dark ? '#ffffff' : (o.colors[0] && luminance(o.colors[0]) < 0.12 ? o.colors[0] : '#1d1f1e'), dim = mix(ink, o.bg, 0.3);
  const head = o.title || o.note ? u * (o.note ? 11.5 : 8.5) : 0, foot = o.swatches !== 'none' && o.colors.length ? u * 8.5 : 0;
  const area: Box = { x: m, y: m + head, w: w - m * 2, h: h - m * 2 - head - foot }, gap = o.gap * u * 0.1, n = o.pictures.length, aspects = o.pictures.map((p) => p.aspect), r = rng(o.seed);
  if (o.title) els.push(make.text(o.title, m, m - u * 0.8, w * 0.72, { ...o.fonts.head, size: u * 5.4, color: ink }, { lineHeight: 1.1 }));
  if (o.note) els.push(make.text(o.note, m, m + (o.title ? u * 5.9 : 0), w * 0.6, { ...o.fonts.body, size: u * 1.75, color: dim }, { lineHeight: 1.35 }));
  const shadow = { x: 0, y: u * 0.35, blur: u * 1.1, color: '#00000047' };
  if (o.layout === 'pinned') scatter(aspects.map((a) => (a > 1.25 ? 1.2 : 0.84)), area.w, area.h, o.seed).forEach((b, i) => {
    const frame = r() < 0.55 ? 'polaroid' : 'print', hole = FRAMES[frame].hole(b.w, b.h);
    els.push(make.image(o.pictures[i].src, area.x + b.x, area.y + b.y, b.w, b.h, { frame, rot: b.rot, shadow, crop: coverCrop(aspects[i], hole.w, hole.h) }));
    if (r() < 0.6) els.push(make.shape('tape', area.x + b.x + b.w / 2 - u * 3.6, area.y + b.y - u * 1, u * 7.2, u * 2, `${o.colors[Math.floor(r() * o.colors.length)] ?? '#f6c445'}b0`, { rot: b.rot + (r() - 0.5) * 14 }));
  });
  else if (o.layout === 'overlap') scatter(aspects.map((a) => Math.min(1.5, Math.max(0.7, a))), area.w, area.h, o.seed).forEach((b, i) => {
    const k = 1.12 + r() * 0.16, bw = Math.min(b.w * k, area.w), bh = Math.min(b.h * k, area.h);
    els.push(make.image(o.pictures[i].src, area.x + Math.min(Math.max(0, b.x - (bw - b.w) / 2), area.w - bw), area.y + Math.min(Math.max(0, b.y - (bh - b.h) / 2), area.h - bh), bw, bh, { shadow, radius: o.radius * u * 0.1 || undefined, crop: coverCrop(aspects[i], bw, bh) }));
  });
  else if (n) {
    const wide = area.w >= area.h, cells = o.layout === 'rows' ? justified(aspects, area.w, area.h) : o.layout === 'columns' ? masonry(aspects, area.w, area.h, Math.max(1, Math.round(Math.sqrt((n * area.w) / area.h)))) : n === 1 ? [{ x: 0, y: 0, w: 1, h: 1 }] : feature(n, wide);
    const g = make.grid(cells, area.x, area.y, area.w, area.h, gap);
    g.radius = o.radius * u * 0.1;
    g.cells = g.cells.map((c, i) => ({ ...c, src: o.pictures[i].src, crop: coverCrop(aspects[i], c.w * area.w, c.h * area.h) }));
    els.push(g);
  }
  if (foot) {
    const y = h - m - u * 6, k = o.colors.length;
    o.colors.forEach((c, i) => els.push(o.swatches === 'dots' ? make.shape('ellipse', m + i * u * 7, y, u * 6, u * 6, c) : make.shape('rect', m + (i * area.w) / k, y, area.w / k + 0.5, u * 6, c)));
  }
  return { ...newPage(o.bg, els), name: o.title || undefined };
}
/** One large picture beside the others. */
const feature = (n: number, wide: boolean): Box[] => {
  const rest = n - 1, lines = rest <= 3 ? 1 : 2, a = Math.ceil(rest / lines), f = wide ? cols : rows;
  return f([lines === 1 ? 1.6 : 1.3, [1]], ...(lines === 1 ? [[1, Array(rest).fill(1)] as [number, number[]]] : [[1, Array(a).fill(1)] as [number, number[]], [1, Array(rest - a).fill(1)] as [number, number[]]]));
};
