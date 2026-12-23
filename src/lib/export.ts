// Everything you can download. No watermark, no paid tier: every format works for every design.
import { zipSync } from 'fflate';
import { bounds } from '../core/geometry.ts';
import { type Design, type Page, type VideoEl, PX_PER, assetsOf } from '../core/model.ts';
import { type Ctx, type Env, type Pic, drawPage } from '../core/paint.ts';
import { isPlain } from '../core/pictures.ts';
import { fitPage } from '../core/restyle.ts';
import { SvgContext, hrefs } from '../core/svg.ts';
import { assetOf, frameOf, makeEnv, measure, newCanvas, pictureOf, picturesReady, videoOf } from './assets.ts';
import { desktop, safeUrl } from './desktop.ts';
import { packDesigns } from './files.ts';
import { dataUrl, fontCss, fontsReady } from './fonts.ts';
import { type PdfPage, withDpi, writePdf } from './pdf.ts';

export type Format = 'png' | 'jpg' | 'webp' | 'pdf' | 'svg' | 'gif' | 'mp4' | 'webm' | 'pptx' | 'html' | 'planche';
export interface ExportOptions { format: Format; pages: number[]; scale: number; quality: number; transparent: boolean; /** millimeters outside the cut */ bleed: number; marks: boolean; fps: number; sound: boolean }
type Progress = (share: number) => void;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const toBlob = (c: Ctx, type = 'image/png', q?: number) => new Promise<Blob>((ok, fail) => c.canvas.toBlob((b) => (b ? ok(b) : fail(new Error('This picture is too large for this computer. Try a smaller size.'))), type, q));

/** Largest scale a canvas can hold for this design. */
export const maxScale = (d: { w: number; h: number }) => Math.min(16384 / Math.max(d.w, d.h), Math.sqrt(200e6 / (d.w * d.h)));

export async function renderPage(d: Pick<Design, 'w' | 'h'>, p: Page, scale: number, transparent = false): Promise<Ctx> {
  const s = Math.min(scale, maxScale(d)), c = newCanvas(d.w * s, d.h * s), page = transparent ? { ...p, bg: '', bgImage: undefined } : p;
  await fontsReady({ pages: [p] }); await postersReady([p]); await picturesReady([page], d.w, d.h, s);
  c.imageSmoothingQuality = 'high'; c.scale(c.canvas.width / d.w, c.canvas.height / d.h);
  drawPage(c, page, d.w, d.h, makeEnv(s));
  return c;
}
/** First frame of every video, for still exports. */
async function postersReady(pages: Page[]) {
  for (const e of pages.flatMap((p) => p.els)) if (e.type === 'video') {
    const v = videoOf(e);
    if (!v) continue;
    if (Math.abs(v.currentTime - e.from) > 0.04) { delete v.dataset.seen; v.currentTime = e.from; }
    for (let i = 0; i < 100 && (v.readyState < 2 || v.seeking || !v.dataset.seen); i++) await new Promise((ok) => setTimeout(ok, 50));
  }
}
/** How far shadows and outlines reach outside the boxes. */
export const reach = (els: Page['els']) => Math.max(0, ...els.map((e) => (e.shadow ? e.shadow.blur * 1.5 + Math.abs(e.shadow.x) + Math.abs(e.shadow.y) : 'stroke' in e && e.stroke ? e.stroke.width : 0)));
/** Just the selected elements, on nothing. */
export async function renderEls(d: Design, els: Page['els'], scale: number): Promise<Ctx> {
  const b = bounds(els), pad = reach(els);
  const w = b.w + pad * 2, h = b.h + pad * 2, moved = els.map((e) => ({ ...e, x: e.x - b.x + pad, y: e.y - b.y + pad }));
  return renderPage({ w, h }, { ...d.pages[0], bg: '', bgImage: undefined, els: moved }, scale, true);
}

/** Every picture of some pages as a data URL, so that SVG, PDF and web pages carry their own files. */
async function embed(pages: Page[], w: number, h: number, scale: number): Promise<Env> {
  await fontsReady({ pages }); await postersReady(pages); await picturesReady(pages, w, h, scale);
  const need = new Map<string, { src: string; adjust: Parameters<Env['picture']>[1]; need: number }>(), films = new Map<string, VideoEl>(), stubs = new Map<string, Pic>();
  const key = (src: string, a: unknown) => `${src}|${JSON.stringify(a ?? {})}`;
  const spy = makeEnv(scale, { picture: (src, adjust, n) => { const k = key(src, adjust), o = need.get(k); need.set(k, { src, adjust, need: Math.max(n, o?.need ?? 0) }); return null; }, frame: (e) => { films.set(e.id, e); return null; } });
  for (const p of pages) drawPage(newCanvas(1, 1), p, w, h, spy);
  const stub = (k: string, w0: number, h0: number, url: string) => { const img = { width: w0, height: h0 }; hrefs.set(img, url); stubs.set(k, { img: img as unknown as CanvasImageSource, w: w0, h: h0 }); };
  const flat = (pic: Pic, type: string) => { const c = newCanvas(pic.w, pic.h); c.drawImage(pic.img, 0, 0); return c.canvas.toDataURL(type, 0.92); };
  for (const [k, n] of need) {
    const a = assetOf(n.src), pic = pictureOf(n.src, n.adjust, n.need);
    if (a && isPlain(n.adjust) && a.blob.size < 1.5e6 && /jpeg|png|webp/.test(a.type)) stub(k, a.w, a.h, await dataUrl(a.blob));
    else if (pic) stub(k, pic.w, pic.h, flat(pic, a && a.type !== 'image/jpeg' ? 'image/png' : 'image/jpeg'));
  }
  for (const [id, e] of films) { const f = frameOf(e, 0); if (f) stub(id, f.w, f.h, flat(f, 'image/jpeg')); }
  return makeEnv(scale, { picture: (src, adjust) => stubs.get(key(src, adjust)) ?? null, frame: (e) => stubs.get(e.id) ?? null });
}
const linksOf = (p: Page) => p.els.flatMap((e) => { const url = e.link && !e.hidden ? safeUrl(e.link) : ''; return url ? [{ ...bounds([e]), url }] : []; });

export async function pageSvg(d: Design, p: Page, env: Env, css: string, prefix = 'p', transparent = false): Promise<string> {
  const c = new SvgContext(measure, prefix);
  c.rect(0, 0, d.w, d.h); c.clip();
  drawPage(c as unknown as Ctx, transparent ? { ...p, bg: '', bgImage: undefined } : p, d.w, d.h, env);
  return c.toString(d.w, d.h, css, linksOf(p).map((l) => `<a href="${esc(l.url)}" target="_blank"><rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" fill="transparent"/></a>`).join(''));
}

/** Page with its bleed and cut marks: everything that touches the edge continues past it. */
function sheet(d: Design, p: Page, o: ExportOptions) {
  const b = (o.bleed || 0) * PX_PER.mm, m = o.marks ? 7 * PX_PER.mm : 0, w = d.w + b * 2, h = d.h + b * 2, page = b ? fitPage(p, d, { w, h }, 1) : p;
  return { w: w + m * 2, h: h + m * 2, off: b + m, page, draw(c: Ctx, env: Env) {
    c.save(); c.translate(m, m); c.beginPath(); c.rect(0, 0, w, h); c.clip(); drawPage(c, page, w, h, env); c.restore();
    if (!m) return;
    c.strokeStyle = '#000000'; c.lineWidth = 0.5; c.beginPath();
    for (const x of [m + b, m + b + d.w]) { c.moveTo(x, 0); c.lineTo(x, m * 0.7); c.moveTo(x, h + m * 2); c.lineTo(x, h + m * 1.3); }
    for (const y of [m + b, m + b + d.h]) { c.moveTo(0, y); c.lineTo(m * 0.7, y); c.moveTo(w + m * 2, y); c.lineTo(w + m * 1.3, y); }
    c.stroke();
  } };
}

async function pdf(d: Design, o: ExportOptions, progress: Progress, signal: AbortSignal): Promise<Blob> {
  const pages = o.pages.map((i) => d.pages[i]), sheets = pages.map((p) => sheet(d, p, o)), { w, h, off } = sheets[0], raster = Math.min(o.scale, maxScale({ w, h }));
  if (desktop) {
    const env = await embed(sheets.map((s) => s.page), w, h, raster), css = await fontCss(pages.flatMap((p) => p.els)), out: string[] = [];
    for (const [i, s] of sheets.entries()) {
      signal.throwIfAborted();
      const c = new SvgContext(measure, `s${i}-`);
      s.draw(c as unknown as Ctx, env);
      out.push(`<section>${c.toString(w, h)}${linksOf(pages[i]).map((l) => `<a href="${esc(l.url)}" style="left:${l.x + off}px;top:${l.y + off}px;width:${l.w}px;height:${l.h}px"></a>`).join('')}</section>`);
      progress(((i + 1) / sheets.length) * 0.7);
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.name)}</title><style>${css}@page{size:${w}px ${h}px;margin:0}html,body{margin:0}section{position:relative;width:${w}px;height:${h}px;overflow:hidden;break-after:page}section:last-child{break-after:auto}svg{display:block}a{position:absolute;display:block}</style></head><body>${out.join('')}</body></html>`;
    return new Blob([(await desktop.pdf(html)) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
  }
  const out: PdfPage[] = [];
  for (const [i, s] of sheets.entries()) {
    signal.throwIfAborted();
    await fontsReady({ pages: [s.page] }); await postersReady([s.page]); await picturesReady([s.page], w, h, raster);
    const c = newCanvas(w * raster, h * raster);
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.scale(raster, raster);
    s.draw(c, makeEnv(raster));
    out.push({ jpeg: new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.93)).arrayBuffer()), w: c.canvas.width, h: c.canvas.height, pw: w * 0.75, ph: h * 0.75, links: linksOf(pages[i]).map((l) => ({ url: l.url, x: (l.x + off) * 0.75, y: (l.y + off) * 0.75, w: l.w * 0.75, h: l.h * 0.75 })) });
    progress((i + 1) / sheets.length);
  }
  return writePdf(out, d.name);
}

export async function exportDesign(d: Design, o: ExportOptions, progress: Progress, signal: AbortSignal): Promise<{ blob: Blob; name: string }> {
  const chosen = o.pages.map((i) => d.pages[i]), part = { ...d, pages: chosen.map((p) => ({ ...p, hidden: false })) }, done = (blob: Blob, ext: string = o.format) => ({ blob, name: `${d.name}.${ext}` });
  if (o.format === 'planche') return done(await packDesigns([d]));
  if (o.format === 'pdf') return done(await pdf(d, o, progress, signal));
  if (o.format === 'mp4' || o.format === 'webm' || o.format === 'gif') {
    const { exportMovie } = await import('./movie.ts'), size = Math.round(Math.max(d.w, d.h) * o.scale);
    return done(await exportMovie({ ...part, audio: o.pages.length === d.pages.length ? d.audio : [] }, { format: o.format, size, fps: o.fps, sound: o.sound }, progress, signal));
  }
  if (o.format === 'pptx') { const { exportPptx } = await import('./pptx.ts'); return done(await exportPptx(part, progress, signal)); }
  if (o.format === 'html') {
    const env = await embed(chosen, d.w, d.h, 2), css = await fontCss(chosen.flatMap((p) => p.els)), out: string[] = [];
    for (const [i, p] of chosen.entries()) { signal.throwIfAborted(); out.push(await pageSvg(d, p, env, '', `s${i}-`)); progress((i + 1) / chosen.length); }
    const bg = chosen[0].bg;
    return done(new Blob([`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.name)}</title><style>${css}body{margin:0;background:${typeof bg === 'string' && bg ? esc(bg) : '#ffffff'}}svg{display:block;width:100%;height:auto;max-width:${d.w}px;margin:0 auto}</style></head><body>${out.join('')}</body></html>`], { type: 'text/html' }));
  }
  const files: { blob: Blob; name: string }[] = [], print = d.unit !== 'px', many = chosen.length > 1;
  const env = o.format === 'svg' ? await embed(chosen, d.w, d.h, Math.max(2, o.scale)) : null;
  for (const [i, p] of chosen.entries()) {
    signal.throwIfAborted();
    const ext = o.format, name = many ? `${d.name} ${String(o.pages[i] + 1).padStart(String(d.pages.length).length, '0')}.${ext}` : `${d.name}.${ext}`;
    if (env) files.push({ name, blob: new Blob([await pageSvg(d, p, env, await fontCss(p.els), 'p', o.transparent)], { type: 'image/svg+xml' }) });
    else {
      const clear = o.transparent && ext !== 'jpg', c = await renderPage(d, p, o.scale, clear), type = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
      let from = c;
      if (ext === 'jpg') { from = newCanvas(c.canvas.width, c.canvas.height); from.fillStyle = '#ffffff'; from.fillRect(0, 0, c.canvas.width, c.canvas.height); from.drawImage(c.canvas, 0, 0); }
      const blob = await toBlob(from, type, o.quality);
      files.push({ name, blob: print ? await withDpi(blob, Math.round(96 * Math.min(o.scale, maxScale(d)))) : blob });
    }
    progress((i + 1) / chosen.length);
  }
  if (!many) return files[0];
  const zip: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (const f of files) zip[f.name.replace(/[\\/:*?"<>|]+/g, ' ')] = [new Uint8Array(await f.blob.arrayBuffer()), { level: o.format === 'svg' ? 6 : 0 }];
  return { blob: new Blob([zipSync(zip) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), name: `${d.name}.zip` };
}

/** Who to thank for the photos of a design. */
export function creditsOf(d: Design): string[] {
  return assetsOf(d).flatMap((s) => { const c = assetOf(s)?.credit; return c ? [`${assetOf(s)!.name.replace(/\.\w+$/, '')}, ${c.by}, ${c.license}, ${c.url}`] : []; });
}
