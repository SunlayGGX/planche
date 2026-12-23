// Heavy pixel work, off the interface thread.
import type { Adjust } from '../core/model.ts';
import type { Ctx } from '../core/paint.ts';
import { applyAdjust, cutOut } from '../core/pictures.ts';
import { extractPalette } from '../core/util.ts';
import { drawTexture } from './textures.ts';

export type Job =
  | { op: 'texture'; src: string; size: number }
  | { op: 'adjust'; image: ImageBitmap; adjust: Adjust }
  | { op: 'cut'; image: ImageBitmap; hint?: Uint8Array }
  | { op: 'palette'; image: ImageBitmap; n: number };

const canvas = (w: number, h: number) => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
function pixels(image: ImageBitmap, w = image.width, h = image.height, filter = 'none') {
  const c = canvas(w, h);
  c.imageSmoothingQuality = 'high'; c.filter = filter;
  if (filter !== 'none') { c.drawImage(image, -4, -4, w + 8, h + 8); c.filter = 'none'; c.globalCompositeOperation = 'destination-over'; } // no pale rim where the blur runs out of picture
  c.drawImage(image, 0, 0, w, h);
  return { c, p: c.getImageData(0, 0, w, h) };
}

function run(j: Job): { out: unknown; move: Transferable[] } {
  if (j.op === 'texture') {
    const c = canvas(j.size, j.size);
    drawTexture(c as unknown as Ctx, j.src);
    const out = c.canvas.transferToImageBitmap();
    return { out, move: [out] };
  }
  if (j.op === 'adjust') {
    const blur = ((j.adjust.blur ?? 0) / 100) * j.image.width * 0.03, { c, p } = pixels(j.image, undefined, undefined, blur ? `blur(${blur}px)` : 'none');
    applyAdjust(p, j.adjust);
    c.globalCompositeOperation = 'source-over'; c.putImageData(p, 0, 0);
    const out = c.canvas.transferToImageBitmap();
    return { out, move: [out] };
  }
  if (j.op === 'cut') { const out = cutOut(pixels(j.image).p, j.hint); return { out, move: [out.buffer as ArrayBuffer] }; }
  const k = Math.min(1, 160 / Math.max(j.image.width, j.image.height));
  return { out: extractPalette(pixels(j.image, Math.max(1, Math.round(j.image.width * k)), Math.max(1, Math.round(j.image.height * k))).p.data, j.n), move: [] };
}

const post = (self as unknown as { postMessage(m: unknown, move: Transferable[]): void });
self.onmessage = (m: MessageEvent<{ id: number; job: Job }>) => {
  try { const { out, move } = run(m.data.job); post.postMessage({ id: m.data.id, out }, move); }
  catch (e) { post.postMessage({ id: m.data.id, error: String(e) }, []); }
  if ('image' in m.data.job) m.data.job.image.close();
};
