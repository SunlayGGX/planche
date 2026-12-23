// Pictures, videos, sounds and fonts of the user, and everything the painter needs to draw them.
import { type Adjust, type Page, type VideoEl, assetsOf } from '../core/model.ts';
import { type Ctx, type Env, type Pic, drawPage } from '../core/paint.ts';
import { isPlain } from '../core/pictures.ts';
import { hrefs } from '../core/svg.ts';
import { db } from './db.ts';
import { addFont } from './fonts.ts';
import { cleanSvg, iconSvg, recolor } from './graphics.ts';
import type { Job } from './pixels.worker.ts';

export type AssetKind = 'image' | 'svg' | 'video' | 'audio' | 'font';
export interface Credit { by: string; license: string; url: string }
export interface Asset { id: string; kind: AssetKind; name: string; type: string; blob: Blob; w: number; h: number; dur: number; added: number; folder?: string; credit?: Credit; /** made by the app (cut-outs), not listed in uploads */ made?: boolean }

const known = new Map<string, Asset>(), listeners = new Set<() => void>(), artSubs = new Set<() => void>();
let listed: Asset[] = [];
export const assetOf = (id: string) => known.get(id);
export const allAssets = () => listed;
export const onAssets = (f: () => void) => { listeners.add(f); return () => void listeners.delete(f); };
/** Called when a picture finishes loading: whoever shows it paints again. */
export const onArt = (f: () => void) => { artSubs.add(f); return () => void artSubs.delete(f); };
let artQueued = false;
const artChanged = () => { if (!artQueued) { artQueued = true; setTimeout(() => { artQueued = false; artSubs.forEach((f) => f()); }, 16); } };
const relist = () => { listed = [...known.values()].filter((a) => !a.made).sort((a, b) => b.added - a.added); listeners.forEach((f) => f()); };

export async function loadAssets() {
  for (const a of await db.all<Asset>('assets')) known.set(a.id, a);
  for (const a of known.values()) if (a.kind === 'font') await addFont(a.name, a.blob).catch(() => {});
  relist();
}

const KIND: [RegExp, AssetKind][] = [[/\.svg$|image\/svg/i, 'svg'], [/^image\/|\.(png|jpe?g|webp|gif|avif|bmp|ico)$/i, 'image'], [/^video\/|\.(mp4|webm|mov|m4v|mkv)$/i, 'video'], [/^audio\/|\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i, 'audio'], [/^font\/|\.(ttf|otf|woff2?)$/i, 'font']];
export const kindOf = (f: { name: string; type: string }) => (KIND.find(([re]) => re.test(f.type)) ?? KIND.find(([re]) => re.test(f.name)))?.[1]; // a voice recording is audio/webm in a .webm file

const mediaInfo = (blob: Blob, tag: 'video' | 'audio') => new Promise<{ w: number; h: number; dur: number }>((ok, fail) => {
  const m = document.createElement(tag), url = URL.createObjectURL(blob);
  const done = () => { URL.revokeObjectURL(url); ok({ w: (m as HTMLVideoElement).videoWidth || 0, h: (m as HTMLVideoElement).videoHeight || 0, dur: Number.isFinite(m.duration) ? m.duration : 0 }); };
  m.preload = 'metadata';
  m.onloadedmetadata = () => { if (Number.isFinite(m.duration)) done(); else { m.ondurationchange = () => Number.isFinite(m.duration) && done(); m.currentTime = 1e9; } }; // recordings do not say how long they are
  m.onerror = () => { URL.revokeObjectURL(url); fail(new Error('This file cannot be played here.')); };
  m.src = url;
});

/** Keeps a copy of a file. The same file twice is one asset. */
export async function addAsset(blob: Blob, name: string, more: Partial<Asset> = {}): Promise<Asset> {
  const kind = kindOf({ name, type: blob.type });
  if (!kind) throw new Error(`${name}: this kind of file is not supported.`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), id = `a:${[...digest.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  const old = known.get(id);
  if (old) { const a = { ...old, added: Date.now(), made: old.made && more.made }; known.set(id, a); await db.put('assets', a); relist(); return a; }
  let size = { w: 0, h: 0, dur: 0 };
  if (kind === 'svg') {
    const text = cleanSvg(await blob.text()), vb = /viewBox="([^"]+)"/.exec(text)![1].split(/[\s,]+/).map(Number);
    blob = new Blob([text], { type: 'image/svg+xml' }); size = { w: vb[2], h: vb[3], dur: 0 };
  } else if (kind === 'image') {
    const b = await createImageBitmap(blob).catch(() => { throw new Error(`${name}: this picture cannot be read.`); });
    size = { w: b.width, h: b.height, dur: 0 }; b.close();
  } else if (kind === 'font') await addFont(name, blob);
  else size = await mediaInfo(blob, kind).catch(() => { throw new Error(`${name}: this file cannot be played here.`); });
  const a: Asset = { id, kind, name, type: blob.type, blob, ...size, added: Date.now(), ...more };
  await db.put('assets', a);
  known.set(id, a); shown.delete(id); relist(); artChanged();
  return a;
}
export async function updateAsset(id: string, patch: Partial<Asset>) { const a = { ...known.get(id)!, ...patch }; known.set(id, a); await db.put('assets', a); relist(); }
export async function removeAsset(id: string) { await db.del('assets', id); known.delete(id); relist(); }

/** Width / height of a picture source; 1 when unknown (code-drawn pictures fit any box). */
export const aspectOf = (src: string) => { const a = known.get(src); return a && a.w && a.h ? a.w / a.h : 1; };

// ---------------------------------------------------------------- workers

const count = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
const workers: { w: Worker; busy: number }[] = [], waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();
let jobs = 0;
export function pixelJob<T>(job: Job, move: Transferable[] = []): Promise<T> {
  if (workers.length < count) {
    const w = { w: new Worker(new URL('./pixels.worker.ts', import.meta.url), { type: 'module' }), busy: 0 };
    w.w.onmessage = (m: MessageEvent<{ id: number; out?: unknown; error?: string }>) => { w.busy--; const p = waiting.get(m.data.id); waiting.delete(m.data.id); if (m.data.error) p?.fail(new Error(m.data.error)); else p?.ok(m.data.out); };
    workers.push(w);
  }
  const id = ++jobs, w = workers.reduce((a, b) => (b.busy < a.busy ? b : a));
  w.busy++;
  return new Promise((ok, fail) => { waiting.set(id, { ok: ok as (v: unknown) => void, fail }); w.w.postMessage({ id, job }, move); });
}

// ---------------------------------------------------------------- pictures at the size they show

interface Shown { src: string; levels: Map<number, ImageBitmap>; loading: Map<number, Promise<void>>; used: number; failed?: boolean }
const shown = new Map<string, Shown>(), latest = new Map<string, string>();
let clock = 0, incomplete = false;
/** True when something drawn since the last call was missing or blurry, so a second paint is worth it. */
export const wasIncomplete = () => { const v = incomplete; incomplete = false; return v; };

const MAX = 8192;
const levelFor = (need: number, natural: number) => { let l = 128; while (l < need * 0.9 && l < natural && l < MAX) l *= 2; return Math.min(l, natural, MAX); };
const best = (s: Shown) => { let b: [number, ImageBitmap] | undefined; for (const x of s.levels) if (!b || x[0] > b[0]) b = x; return b; };
const keyOf = (src: string, a?: Adjust) => (isPlain(a) ? src : `${src}|${JSON.stringify(a)}`);

async function load(s: Shown, level: number, adjust?: Adjust) {
  const plain = isPlain(adjust);
  let image: ImageBitmap;
  if (!plain) {
    await want(s.src, undefined, level);
    const from = shown.get(s.src)!, b = [...from.levels].sort((a, c) => a[0] - c[0]).find(([l]) => l >= level) ?? best(from);
    if (!b) throw new Error('missing');
    const copy = await createImageBitmap(b[1], { resizeWidth: level, resizeQuality: 'high' });
    image = await pixelJob<ImageBitmap>({ op: 'adjust', image: copy, adjust: adjust! }, [copy]);
  } else if (s.src.startsWith('gen:')) image = await pixelJob<ImageBitmap>({ op: 'texture', src: s.src, size: level });
  else {
    const a = known.get(s.src);
    if (!a) throw new Error('missing');
    image = await createImageBitmap(a.blob, level < a.w ? { resizeWidth: level, resizeQuality: 'high' } : undefined);
  }
  s.levels.set(level, image);
}
function want(src: string, adjust: Adjust | undefined, need: number): Promise<void> {
  const key = keyOf(src, adjust), natural = src.startsWith('gen:') ? 2048 : known.get(src)?.w ?? 0;
  let s = shown.get(key);
  if (!s) shown.set(key, (s = { src, levels: new Map(), loading: new Map(), used: 0 }));
  s.used = ++clock;
  if (!natural) { s.failed = true; return Promise.resolve(); }
  const level = levelFor(need, natural), top = best(s);
  if ((top && top[0] >= level) || s.failed) return Promise.resolve();
  let p = s.loading.get(level);
  if (!p) {
    const now = s;
    p = load(now, level, adjust).catch(() => { now.failed = true; }).then(() => { now.loading.delete(level); latest.set(src, key); trim(); artChanged(); });
    s.loading.set(level, p);
  }
  return p;
}
/** Forgets the pictures seen longest ago once they fill too much memory. */
function trim() {
  let total = 0;
  const all = [...shown].sort((a, b) => b[1].used - a[1].used);
  for (const [key, s] of all) {
    const size = [...s.levels.values()].reduce((n, b) => n + b.width * b.height, 0);
    total += size;
    if (total > 220e6 && clock - s.used > 400 && !s.loading.size) { shown.delete(key); s.levels.forEach((b) => b.close()); total -= size; }
    else { const top = best(s); for (const [l, b] of s.levels) if (top && l < top[0] && l > 256) { s.levels.delete(l); b.close(); } }
  }
}
export function pictureOf(src: string, adjust: Adjust | undefined, need: number): Pic | null {
  const key = keyOf(src, adjust), busy = !isPlain(adjust) && [...shown.values()].some((s) => s.src === src && s !== shown.get(key) && s.loading.size);
  if (!busy) void want(src, adjust, isPlain(adjust) ? need : Math.min(need, screenCap)); else incomplete = true;
  const s = shown.get(key), top = s && best(s);
  if (top) { if (s!.loading.size) incomplete = true; return { img: top[1], w: top[1].width, h: top[1].height }; }
  if (!s?.failed) incomplete = true;
  // While a correction is being computed, show the previous one instead of flashing.
  const prev = shown.get(latest.get(src) ?? src) ?? shown.get(src), b = prev && best(prev);
  return b ? { img: b[1], w: b[1].width, h: b[1].height } : null;
}
let screenCap = 2048;

const drawn = new Map<string, HTMLImageElement | null>();
export function graphicOf(src: string, colors?: Record<string, string>): Pic | null {
  const key = `${src}|${JSON.stringify(colors ?? {})}`, img = drawn.get(key);
  if (img === undefined) { drawn.set(key, null); void loadGraphic(src, colors, key); }
  if (!img) { incomplete = true; return null; }
  return { img, w: img.width, h: img.height };
}
export const svgOf = async (src: string) => (src.startsWith('a:') ? known.get(src)?.blob.text() : iconSvg(src));
async function loadGraphic(src: string, colors: Record<string, string> | undefined, key: string) {
  const raw = await svgOf(src);
  if (!raw) return;
  const svg = recolor(raw, colors), img = new Image();
  img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await img.decode().catch(() => {});
  hrefs.set(img, /\sid="/.test(svg) ? `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}` : svg); // ids could clash once inlined
  drawn.set(key, img); artChanged();
}

// ---------------------------------------------------------------- the painter's surroundings

export const newCanvas = (w: number, h: number): Ctx => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c.getContext('2d')!; };
export const measure = newCanvas(1, 1);

const videos = new Map<string, HTMLVideoElement>();
/** The player of a video element, created on first use. */
export function videoOf(e: VideoEl): HTMLVideoElement | null {
  let v = videos.get(e.id);
  if (!v || v.dataset.src !== e.src) {
    const a = known.get(e.src);
    if (!a) return null;
    v = document.createElement('video');
    v.dataset.src = e.src; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(a.blob); v.currentTime = e.from;
    v.onseeked = v.onloadeddata = artChanged;
    // A seek ends before its picture is there. Only this callback tells that there is one to draw.
    const el = v, seen = () => { el.dataset.seen = '1'; if (!playing) artChanged(); el.requestVideoFrameCallback(seen); };
    el.requestVideoFrameCallback(seen);
    videos.set(e.id, v);
  }
  return v;
}
/** Second of the file that shows `t` seconds after the element appears. */
export const videoTime = (e: VideoEl, t: number) => { const len = Math.max(0.05, e.to - e.from), at = Math.max(0, t - (e.start ?? 0)) * e.speed; return e.from + (e.loop ? at % len : Math.min(at, len - 0.04)); };
let playing = false;
/** Lets videos run on their own during playback instead of jumping to every frame. */
export function runVideos(on: boolean) { playing = on; if (!on) for (const v of videos.values()) v.pause(); }
export function frameOf(e: VideoEl, t: number): Pic | null {
  const v = videoOf(e);
  if (!v) return null;
  const at = videoTime(e, t);
  if (playing) { v.playbackRate = e.speed; if (Math.abs(v.currentTime - at) > 0.3 && !v.seeking) v.currentTime = at; if (v.paused) void v.play().catch(() => {}); }
  else if (Math.abs(v.currentTime - at) > 0.04 && !v.seeking) v.currentTime = at;
  if (v.readyState < 2) { incomplete = true; return null; }
  return { img: v, w: v.videoWidth, h: v.videoHeight };
}

export const makeEnv = (scale: number, more: Partial<Env> = {}): Env => ({ scale, measure, canvas: newCanvas, picture: pictureOf, graphic: graphicOf, frame: frameOf, ...more });

/** Loads everything some pages need at a given scale, so that the next paint is complete. */
export async function picturesReady(pages: Page[], w: number, h: number, scale: number) {
  const keep = screenCap;
  screenCap = MAX;
  try {
    for (let round = 0; round < 60; round++) { // painting tells which size every picture needs
      wasIncomplete();
      const c = newCanvas(1, 1);
      for (const p of pages) drawPage(c, p, w, h, makeEnv(scale, { frame: () => null }));
      const busy = [...shown.values()].flatMap((s) => [...s.loading.values()]);
      if (!busy.length && !wasIncomplete()) return;
      await Promise.all([...busy, new Promise((ok) => setTimeout(ok, busy.length ? 0 : 25))]);
    }
  } finally { screenCap = keep; }
}
export const missingAssets = (pages: Page[]) => assetsOf({ pages, audio: [] }).filter((s) => s.startsWith('a:') && !known.has(s));

/** Main colors of a picture. */
export async function paletteOf(src: string, n = 6): Promise<string[]> {
  await want(src, undefined, 256);
  const b = shown.get(src) && best(shown.get(src)!);
  if (!b) return [];
  const copy = await createImageBitmap(b[1], { resizeWidth: Math.min(160, b[1].width) });
  return pixelJob<string[]>({ op: 'palette', image: copy, n }, [copy]);
}
/** The whole picture as a bitmap, at most `max` wide. The caller closes it. */
export async function bitmapOf(src: string, max: number): Promise<ImageBitmap> {
  const a = known.get(src);
  if (a) return createImageBitmap(a.blob, a.w > max ? { resizeWidth: max, resizeQuality: 'high' } : undefined);
  return pixelJob<ImageBitmap>({ op: 'texture', src, size: Math.min(max, 2048) });
}
