// Video and GIF files. Frames come from the same painter as the screen, sound from the same mixer as playback.
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec } from 'mediabunny';
import { type Design, designDuration } from '../core/model.ts';
import type { Pic } from '../core/paint.ts';
import { assetOf, makeEnv, newCanvas, picturesReady, videoTime } from './assets.ts';
import { fontsReady } from './fonts.ts';
import { drawAt, locate, mix, pageStart } from './player.ts';

export interface MovieOptions { format: 'mp4' | 'webm' | 'gif'; /** pixels of the longer side */ size: number; fps: number; sound: boolean }
type Progress = (share: number) => void;

/** Frames of every video element, decoded one after the other in the order they show. */
async function videoFrames(d: Design, times: number[]) {
  const reels = new Map<string, { from: number; next: AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null, void, unknown> }>(), now = new Map<string, Pic>(), inputs: Input[] = [];
  for (const [i, p] of d.pages.entries()) for (const e of p.els) {
    if (e.type !== 'video' || e.hidden || p.hidden) continue;
    const a = assetOf(e.src), t0 = pageStart(d, i);
    if (!a) continue;
    const input = new Input({ source: new BlobSource(a.blob), formats: ALL_FORMATS }), track = await input.getPrimaryVideoTrack();
    inputs.push(input);
    if (!track) continue;
    const mine = times.filter((t) => locate(d, t).page === i).map((t) => videoTime(e, t - t0));
    // A looping clip goes back in time: one pass per loop keeps the decoder going forward only.
    const passes: number[][] = [[]];
    mine.forEach((t, k) => { if (k && t < mine[k - 1]) passes.push([]); passes.at(-1)!.push(t); });
    const sink = new CanvasSink(track, { poolSize: 0 });
    reels.set(e.id, { from: i, next: (async function* () { for (const ts of passes) yield* sink.canvasesAtTimestamps(ts); })() });
  }
  return {
    async step(page: number) { await Promise.all([...reels].filter(([, r]) => r.from === page).map(async ([id, r]) => { const f = (await r.next.next()).value; if (f) now.set(id, { img: f.canvas, w: f.canvas.width, h: f.canvas.height }); })); },
    frame: (id: string) => now.get(id) ?? null,
    close: () => inputs.forEach((i) => i.dispose()),
  };
}

export async function exportMovie(d: Design, o: MovieOptions, progress: Progress, signal: AbortSignal): Promise<Blob> {
  const total = designDuration(d), n = Math.max(1, Math.round(total * o.fps)), k = o.size / Math.max(d.w, d.h), even = (v: number) => Math.max(2, Math.round((v * k) / 2) * 2);
  const w = even(d.w), h = even(d.h), scale = w / d.w, c = newCanvas(w, h), times = Array.from({ length: n }, (_, i) => i / o.fps);
  await fontsReady(d); await picturesReady(d.pages.filter((p) => !p.hidden), d.w, d.h, scale);
  const reels = await videoFrames(d, times), env = makeEnv(scale, { frame: (e) => reels.frame(e.id) });
  const paint = async (t: number) => {
    signal.throwIfAborted();
    await reels.step(locate(d, t).page);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.scale(w / d.w, h / d.h);
    drawAt(c, d, t, env);
  };
  try {
    if (o.format === 'gif') {
      const gif = GIFEncoder();
      for (const [i, t] of times.entries()) {
        await paint(t);
        const { data } = c.getImageData(0, 0, w, h), palette = quantize(data, 256);
        gif.writeFrame(applyPalette(data, palette), w, h, { palette, delay: Math.round(1000 / o.fps) });
        progress((i + 1) / n);
        await new Promise((ok) => setTimeout(ok)); // lets the window breathe
      }
      gif.finish();
      return new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: 'image/gif' });
    }
    const mp4 = o.format === 'mp4', out = new Output({ format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target: new BufferTarget() });
    const codec = await getFirstEncodableVideoCodec(mp4 ? ['avc', 'hevc', 'av1', 'vp9'] : ['vp9', 'av1', 'vp8'], { width: w, height: h });
    if (!codec) throw new Error('This computer cannot encode this video. Try a smaller size, WebM or GIF.');
    const video = new CanvasSource(c.canvas, { codec, bitrate: QUALITY_HIGH });
    out.addVideoTrack(video, { frameRate: o.fps });
    let sound: AudioBuffer | undefined, track: AudioBufferSource | undefined;
    if (o.sound) {
      const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * 48000)), 48000), { count } = await mix(ctx, d, 0, () => 0);
      const ac = count ? await getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus', 'mp3'] : ['opus', 'vorbis'], { numberOfChannels: 2, sampleRate: 48000 }) : null;
      if (ac) { sound = await ctx.startRendering(); track = new AudioBufferSource({ codec: ac, bitrate: 192e3 }); out.addAudioTrack(track); }
    }
    await out.start();
    try {
      if (sound) { await track!.add(sound); track!.close(); }
      for (const [i, t] of times.entries()) { await paint(t); await video.add(t, 1 / o.fps); progress((i + 1) / n); }
      video.close();
      await out.finalize();
    } catch (e) { await out.cancel(); throw e; }
    return new Blob([out.target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' });
  } finally { reels.close(); }
}
