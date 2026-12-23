// The clock of a design: which page shows at a given second, and the sound that goes with it.
import { transition } from '../core/animate.ts';
import { type Design, type Page, designDuration } from '../core/model.ts';
import { type Ctx, type Env, drawPage } from '../core/paint.ts';
import { assetOf, newCanvas, runVideos } from './assets.ts';
import { get, set } from './store.ts';

export const pageStart = (d: Pick<Design, 'pages'>, i: number) => d.pages.slice(0, i).reduce((s, p) => s + (p.hidden ? 0 : p.dur), 0);
/** Page and second inside it. The end of the design is the end of its last page. */
export function locate(d: Pick<Design, 'pages'>, time: number): { page: number; t: number } {
  let t = Math.max(0, time), last = 0;
  for (const [i, p] of d.pages.entries()) { if (p.hidden) continue; if (t < p.dur) return { page: i, t }; t -= p.dur; last = i; }
  return { page: last, t: d.pages[last].dur - 0.001 };
}

const sheets: Ctx[] = [];
/** One frame: the page of that second, or two pages while one gives way to the other. `c` is already scaled. */
export function drawAt(c: Ctx, d: Pick<Design, 'pages' | 'w' | 'h'>, time: number, env: Env) {
  const { page, t } = locate(d, time), p = d.pages[page], prev = d.pages.slice(0, page).findLast((q) => !q.hidden), move = p.trans;
  if (!prev || !move || move.type === 'none' || t >= move.dur) { drawPage(c, p, d.w, d.h, { ...env, time: t }); return; }
  const w = Math.ceil(d.w * env.scale), h = Math.ceil(d.h * env.scale);
  const [a, b] = ([[prev, prev.dur - 0.001], [p, t]] as [Page, number][]).map(([q, at], i) => {
    let s = sheets[i];
    if (!s || s.canvas.width !== w || s.canvas.height !== h) s = sheets[i] = newCanvas(w, h);
    s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, w, h); s.scale(env.scale, env.scale);
    drawPage(s, q, d.w, d.h, { ...env, time: at });
    return () => c.drawImage(s.canvas, 0, 0, d.w, d.h);
  });
  c.save(); c.beginPath(); c.rect(0, 0, d.w, d.h); c.clip();
  transition(c, move.type, t / move.dur, a, b, d.w, d.h);
  c.restore();
}

// ---------------------------------------------------------------- sound

const sounds = new Map<string, Promise<AudioBuffer | null>>();
/** Decoded sound of a music or video file; null when it has none. */
export function soundOf(src: string): Promise<AudioBuffer | null> {
  let s = sounds.get(src);
  if (!s) sounds.set(src, (s = (async () => { const a = assetOf(src); return a ? new OfflineAudioContext(1, 1, 48000).decodeAudioData(await a.blob.arrayBuffer()).catch(() => null) : null; })()));
  return s;
}
/** Schedules everything that is heard from second `at` on. The same code plays in the editor and writes the video file. */
export async function mix(ctx: BaseAudioContext, d: Design, at: number, when = () => ctx.currentTime): Promise<{ stop: () => void; count: number }> {
  const clips = [
    ...d.audio.map((a) => ({ src: a.src, start: a.start, len: a.to - a.from, from: a.from, to: a.to, volume: a.volume, fadeIn: a.fadeIn, fadeOut: a.fadeOut, rate: 1, loop: false })),
    ...d.pages.flatMap((p, i) => (p.hidden ? [] : p.els.flatMap((e) => (e.type === 'video' && e.volume > 0 && !e.hidden ? [{ src: e.src, start: pageStart(d, i) + (e.start ?? 0), len: (e.loop ? Infinity : (e.to - e.from) / e.speed), from: e.from, to: e.to, volume: e.volume, fadeIn: 0, fadeOut: 0, rate: e.speed, loop: e.loop, end: pageStart(d, i) + Math.min(e.end ?? p.dur, p.dur) }] : [])))),
  ].map((c) => ({ ...c, end: Math.min('end' in c ? (c.end as number) : Infinity, c.start + c.len, designDuration(d)) })).filter((c) => c.end > at + 0.02);
  const buffers = await Promise.all(clips.map((c) => soundOf(c.src))), t0 = when(), nodes: AudioBufferSourceNode[] = [];
  clips.forEach((c, i) => {
    const b = buffers[i];
    if (!b) return;
    const n = new AudioBufferSourceNode(ctx, { buffer: b, playbackRate: c.rate, loop: c.loop, loopStart: c.from, loopEnd: c.to }), g = new GainNode(ctx, { gain: c.volume });
    const begin = t0 + Math.max(0, c.start - at), inside = Math.max(0, at - c.start), end = t0 + c.end - at, span = Math.max(0.05, c.to - c.from);
    if (c.fadeIn > inside) { g.gain.setValueAtTime(c.volume * (inside / c.fadeIn), begin); g.gain.linearRampToValueAtTime(c.volume, begin + c.fadeIn - inside); }
    if (c.fadeOut) { g.gain.setValueAtTime(c.volume, Math.max(begin, end - c.fadeOut)); g.gain.linearRampToValueAtTime(0, end); }
    n.connect(g).connect(ctx.destination);
    n.start(begin, c.from + (c.loop ? (inside * c.rate) % span : inside * c.rate)); n.stop(end);
    nodes.push(n);
  });
  return { stop: () => nodes.forEach((n) => { try { n.stop(); } catch { /* already over */ } }), count: nodes.length };
}

// ---------------------------------------------------------------- playback

let audio: AudioContext | undefined, run = 0;
export interface Playing { stop(): void }
/** Runs from second `at`; `tick` gets the time of every frame, `end` is called at the end only. */
export function playFrom(d: Design, at: number, tick: (t: number) => void, end: () => void): Playing {
  const mine = ++run, total = designDuration(d);
  let sound: { stop: () => void } | undefined, over = false;
  audio ??= new AudioContext();
  const ctx = audio;
  const stop = () => { if (over) return; over = true; sound?.stop(); runVideos(false); };
  void (async () => {
    await Promise.race([ctx.resume(), new Promise((ok) => setTimeout(ok, 500))]);
    // A window nobody clicked in may not play sound: pictures go on with another clock.
    const heard = ctx.state === 'running', now = heard ? () => ctx.currentTime : () => performance.now() / 1000, s = heard ? await mix(ctx, d, at) : { stop: () => {} }, t0 = now();
    if (over || mine !== run) { s.stop(); return; }
    sound = s; runVideos(true);
    const frame = () => {
      if (over) return;
      if (mine !== run) { stop(); return; }
      const t = at + now() - t0;
      if (t >= total) { stop(); tick(total - 0.001); end(); return; }
      tick(t); requestAnimationFrame(frame);
    };
    frame();
  })();
  return { stop };
}

let current: Playing | undefined;
export function pause() { current?.stop(); current = undefined; if (get().playing) set({ playing: false }); }
/** Play and pause in the editor, from the playhead or the page being edited. */
export function togglePlay() {
  const { design: d, playing, time, page } = get();
  if (!d) return;
  if (playing) { pause(); return; }
  const total = designDuration(d), from = time !== null && time < total - 0.05 ? time : pageStart(d, page);
  set({ playing: true, sel: [], caret: null, crop: null, cell: null });
  current = playFrom(d, from, (t) => set({ time: t, page: locate(d, t).page }), () => set({ playing: false }));
}
/** Shows one moment, or goes back to editing with `null`. */
export function seek(t: number | null) {
  const { design: d, playing } = get();
  if (playing) pause();
  set(t === null || !d ? { time: null } : { time: Math.max(0, Math.min(t, designDuration(d) - 0.001)), page: locate(d, t).page });
}
