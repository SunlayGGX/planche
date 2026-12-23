// Pages and elements drawn small, by the same painter as the desk.
import { useEffect } from 'react';
import { bounds } from '../core/geometry.ts';
import { type El, type Page, make, newPage } from '../core/model.ts';
import { drawPage } from '../core/paint.ts';
import { type Asset, makeEnv, onArt, wasIncomplete } from '../lib/assets.ts';
import { onFonts } from '../lib/fonts.ts';
import { useSeen } from './bits.tsx';

// A few milliseconds per frame, so that a gallery filling up never blocks the pointer.
const queue = new Set<() => void>();
const later = (f: () => void) => { if (!queue.size) requestAnimationFrame(run); queue.add(f); };
function run() { const t = performance.now(); for (const f of queue) { queue.delete(f); f(); if (performance.now() - t > 10) break; } if (queue.size) requestAnimationFrame(run); }

/** A page `width` CSS pixels wide. Paints once in view, and again when its pictures or fonts arrive. */
export function Thumb({ page, w, h, width, className = '' }: { page: Page; w: number; h: number; width: number; className?: string }) {
  const [ref, seen] = useSeen<HTMLCanvasElement>();
  useEffect(() => {
    if (!seen) return;
    let missing = false;
    const paint = () => {
      const c = ref.current?.getContext('2d'), s = (width / w) * Math.min(2, devicePixelRatio || 1);
      if (!c) return;
      c.canvas.width = Math.max(1, Math.round(w * s)); c.canvas.height = Math.max(1, Math.round(h * s));
      c.imageSmoothingQuality = 'high'; c.scale(s, s);
      wasIncomplete(); drawPage(c, page, w, h, makeEnv(s, { hints: true })); missing = wasIncomplete();
    };
    later(paint);
    const off = [onArt(() => { if (missing) later(paint); }), onFonts(() => later(paint))];
    return () => { queue.delete(paint); off.forEach((f) => f()); };
  }, [seen, page, w, h, width]);
  return <canvas ref={ref} className={`thumb ${className}`} style={{ width, height: (h * width) / w }} />;
}

/** Elements on nothing, fitted in a tile. */
export interface Tile { page: Page; w: number; h: number }
export function tileOf(els: El[], pad = 0): Tile {
  const b = bounds(els), w = Math.max(b.w, 1) + pad * 2, h = Math.max(b.h, 1) + pad * 2;
  return { w, h, page: newPage('', els.map((e) => ({ ...e, x: e.x - b.x + pad, y: e.y - b.y + pad }))) };
}
export function TileView({ tile, size, tall = size }: { tile: Tile; size: number; tall?: number }) {
  return <Thumb page={tile.page} w={tile.w} h={tile.h} width={Math.min(size, (tall * tile.w) / tile.h)} className="bare" />;
}
const assets = new WeakMap<Asset, Tile>();
export function assetTile(a: Asset): Tile {
  let t = assets.get(a);
  if (!t) { const w = 160, h = a.w && a.h ? (160 * a.h) / a.w : 160; assets.set(a, (t = tileOf([a.kind === 'svg' ? make.graphic(a.id, 0, 0, w, h) : a.kind === 'video' ? make.video(a.id, 0, 0, w, h, a.dur) : make.image(a.id, 0, 0, w, h)]))); }
  return t;
}
const pictures = new Map<string, Tile>();
/** Square tile of a generated picture. */
export function textureTile(src: string): Tile { let t = pictures.get(src); if (!t) pictures.set(src, (t = tileOf([make.image(src, 0, 0, 120, 120)]))); return t; }
