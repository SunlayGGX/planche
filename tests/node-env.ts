// The painter's surroundings when there is no browser: tests and scripts/preview.ts render with @napi-rs/canvas (Skia).
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas';
import { existsSync, readFileSync } from 'node:fs';
import type { Adjust, Design } from '../src/core/model.ts';
import { type Ctx, type Env, type Pic, drawPage } from '../src/core/paint.ts';
import { applyAdjust, isPlain } from '../src/core/pictures.ts';
import { iconSvg, recolor } from '../src/lib/graphics.ts';
import { drawTexture } from '../src/lib/textures.ts';

let ready = false;
/** Registers the bundled fonts (run `npm run prepare:files` first). */
export function loadFonts() {
  if (ready || !existsSync('src/lib/fonts.gen.json')) return;
  ready = true;
  for (const f of JSON.parse(readFileSync('src/lib/fonts.gen.json', 'utf8')) as { family: string; files: { f: string }[] }[]) for (const x of f.files) if (!/latin-ext|italic/.test(x.f)) GlobalFonts.register(readFileSync(`public/fonts/${x.f}`), f.family);
}
export const canvas = (w: number, h: number) => createCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))).getContext('2d') as unknown as Ctx;

export const env = (scale = 1, more: Partial<Env> = {}): Env => ({
  scale, measure: canvas(8, 8), canvas,
  picture(src, adjust) { return pictures.get(key(src, adjust)) ?? texture(src, adjust); },
  graphic(src, colors) { return pictures.get(key(src, colors)) ?? null; },
  ...more,
});
const pictures = new Map<string, Pic>(), key = (src: string, a?: object) => `${src}|${JSON.stringify(a ?? {})}`;
function texture(src: string, adjust?: Adjust): Pic | null {
  if (!src.startsWith('gen:')) return null;
  const c = canvas(900, 900);
  drawTexture(c, src);
  if (!isPlain(adjust)) { const p = c.getImageData(0, 0, 900, 900); applyAdjust(p, adjust!); c.putImageData(p, 0, 0); }
  const pic = { img: c.canvas, w: 900, h: 900 };
  pictures.set(key(src, adjust), pic);
  return pic;
}

export async function render(d: Pick<Design, 'w' | 'h' | 'pages'>, page: number, width: number): Promise<Buffer> {
  loadFonts();
  const scale = width / d.w, p = d.pages[page], c = canvas(width, d.h * scale);
  for (const e of p.els) if (e.type === 'graphic' && !pictures.has(key(e.src, e.colors))) {
    const svg = await iconSvg(e.src);
    if (svg) { const img = await loadImage(Buffer.from(recolor(svg, e.colors))); pictures.set(key(e.src, e.colors), { img: img as unknown as CanvasImageSource, w: img.width, h: img.height }); }
  }
  c.scale(scale, scale);
  drawPage(c, p, d.w, d.h, env(scale));
  return (c.canvas as unknown as { toBuffer(t: string): Buffer }).toBuffer('image/png');
}
