// Pages, sounds and the selected elements along time.
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { TRANSITIONS } from '../core/animate.ts';
import { type AudioClip, type El, designDuration } from '../core/model.ts';
import { clamp, round, uid } from '../core/util.ts';
import { addFiles, nameOf, placeAsset } from '../lib/actions.ts';
import { assetOf } from '../lib/assets.ts';
import { pageStart, seek, soundOf } from '../lib/player.ts';
import { edit, editPage, get, goTo, hold, patchEls, release, use } from '../lib/store.ts';
import { Btn, Drop, Icon, Pick, Pop, Slider, oops, pickFiles, rectOf } from './bits.tsx';
import { Thumb } from './Thumb.tsx';

export const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** Follows a horizontal drag as one step to undo. `start` is read when it begins. */
function slide<T>(pps: number, start: () => T, move: (from: T, seconds: number) => void, click?: (e: PointerEvent<HTMLElement>) => void) {
  let from: T, x0 = NaN, far = false;
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { if (e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); from = start(); x0 = e.clientX; far = false; hold(); },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { if (Number.isNaN(x0)) return; far ||= Math.abs(e.clientX - x0) > 3; if (far) move(from, (e.clientX - x0) / pps); },
    onPointerUp: (e: PointerEvent<HTMLElement>) => { if (Number.isNaN(x0)) return; x0 = NaN; release(); if (!far) click?.(e); },
    onPointerCancel: () => { if (!Number.isNaN(x0)) { x0 = NaN; release(); } },
  };
}
// The handlers above keep their state between two renders of the same drag.
function useSlide<T>(pps: number, start: () => T, move: (from: T, seconds: number) => void, click?: (e: PointerEvent<HTMLElement>) => void) {
  const now = useRef({ start, move, click, pps }); now.current = { start, move, click, pps };
  return useRef(slide<T>(1, () => now.current.start(), (f, px) => now.current.move(f, px / now.current.pps), (e) => now.current.click?.(e))).current;
}
function Bar({ left, width, className = '', title, children, pps, onMove, onLeft, onRight, onClick }: { left: number; width: number; className?: string; title: string; children?: ReactNode; pps: number; onMove?: [() => number, (from: number, s: number) => void]; onLeft?: [() => number, (from: number, s: number) => void]; onRight?: [() => number, (from: number, s: number) => void]; onClick?: (e: PointerEvent<HTMLElement>) => void }) {
  const none: [() => number, (f: number, s: number) => void] = [() => 0, () => {}], body = useSlide(pps, ...(onMove ?? none), onClick), l = useSlide(pps, ...(onLeft ?? none)), r = useSlide(pps, ...(onRight ?? none));
  return <div className={`bar ${className}`} title={title} style={{ left, width: Math.max(8, width) }} {...body}>{children}{onLeft && <i className="edge l" {...l} />}{onRight && <i className="edge r" {...r} />}</div>;
}

const peaks = new Map<string, number[]>();
function Wave({ clip, width }: { clip: AudioClip; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null), [ready, setReady] = useState(peaks.has(clip.src));
  useEffect(() => { let on = true; if (!ready) void soundOf(clip.src).then((b) => { if (!b) return; const n = Math.min(4000, Math.ceil(b.duration * 20)), d = b.getChannelData(0), step = d.length / n; peaks.set(clip.src, Array.from({ length: n }, (_, i) => { let m = 0; for (let k = Math.floor(i * step); k < (i + 1) * step; k += 16) m = Math.max(m, Math.abs(d[k])); return m; })); if (on) setReady(true); }); return () => { on = false; }; }, [clip.src, ready]);
  useEffect(() => {
    const p = peaks.get(clip.src), c = ref.current?.getContext('2d'), dur = assetOf(clip.src)?.dur ?? clip.to;
    if (!p || !c) return;
    const w = (c.canvas.width = Math.min(4000, Math.round(width))), h = (c.canvas.height = 26);
    c.fillStyle = getComputedStyle(c.canvas).color;
    for (let x = 0; x < w; x += 3) { const t = clip.from + (x / w) * (clip.to - clip.from), v = (p[Math.floor((t / dur) * p.length)] ?? 0) * clip.volume; c.fillRect(x, h / 2 - Math.max(0.5, (v * h) / 2), 2, Math.max(1, v * h)); }
  }, [ready, clip, width]);
  return <canvas ref={ref} />;
}
const patchClip = (id: string, f: (a: AudioClip) => Partial<AudioClip>, key?: string) => edit((d) => ({ ...d, audio: d.audio.map((a) => (a.id === id ? { ...a, ...f(a) } : a)) }), key);
const tenth = (v: number) => round(v, 1);

export function Timeline() {
  const d = use((s) => s.design)!, time = use((s) => s.time), page = use((s) => s.page), sel = use((s) => s.sel), playing = use((s) => s.playing), [pps, setPps] = useState(36), [open, setOpen] = useState<{ id: string; at: ReturnType<typeof rectOf> } | null>(null), scroll = useRef<HTMLDivElement>(null);
  const total = designDuration(d), end = Math.max(total, ...d.audio.map((a) => a.start + a.to - a.from)), step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * pps >= 56) ?? 300, els = d.pages[page].els.filter((e) => sel.includes(e.id)).slice(0, 6), start = pageStart(d, page), clip = open && d.audio.find((a) => a.id === open.id);
  useEffect(() => { if (time === null || !playing) return; const s = scroll.current!, x = time * pps; if (x < s.scrollLeft || x > s.scrollLeft + s.clientWidth - 40) s.scrollLeft = x - 40; }, [time, playing]);
  const scrub = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); seek(clamp((e.clientX - r.left) / pps, 0, total)); };
  const span = (e: El): [number, number] => [e.start ?? 0, e.end ?? d.pages[page].dur];
  return (
    <div className="timeline">
      <div className="timeline-tools"><Btn icon="music-plus" onClick={() => void pickFiles('audio/*,video/*').then((f) => addFiles(f)).then((a) => a.forEach((x) => { if (x.kind === 'audio') placeAsset(x); })).catch(oops)}>Add a sound</Btn><span className="grow" /><Btn icon="zoom-out" size={16} label="Longer view" onClick={() => setPps(Math.max(4, pps / 1.4))} /><Btn icon="zoom-in" size={16} label="Closer view" onClick={() => setPps(Math.min(240, pps * 1.4))} /></div>
      <div className="timeline-scroll" ref={scroll}><div className="timeline-size" style={{ width: (end + 4) * pps }}>
        <div className="ticks" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }} onPointerMove={(e) => { if (e.buttons) scrub(e); }}>{Array.from({ length: Math.min(400, Math.ceil(end / step) + 1) }, (_, i) => <span key={i} style={{ left: i * step * pps }}>{step < 1 ? (i * step).toFixed(1) : clock(i * step).replace(/\.0$/, '')}</span>)}</div>
        <div className="track pages">{d.pages.map((p, i) => p.hidden ? null : (
          <Bar key={p.id} pps={pps} left={pageStart(d, i) * pps} width={p.dur * pps - 2} className={i === page ? 'on' : ''} title={`Page ${i + 1}, ${p.dur} s`} onClick={() => { seek(null); goTo(i); }} onRight={[() => get().design!.pages[i].dur, (from, s) => editPage((x) => ({ ...x, dur: tenth(clamp(from + s, 0.5, 600)) }), undefined, i)]}>
            <Thumb page={p} w={d.w} h={d.h} width={Math.min(70, (40 * d.w) / d.h)} /><small>{p.dur} s</small>
            {i > 0 && <span className="cut" onPointerDown={(e) => e.stopPropagation()}><Drop button={(o) => <button type="button" title="Transition" aria-label="Transition" className={p.trans ? 'on' : ''} onClick={o}><Icon n="transition-right" size={13} /></button>}>{() => <div className="pad"><Pick label="Transition" value={p.trans?.type ?? 'none'} options={TRANSITIONS} onChange={(type) => editPage((x) => ({ ...x, trans: type === 'none' ? undefined : { dur: 0.8, ...x.trans, type } }), undefined, i)} />{p.trans && <Slider label="Lasts" value={p.trans.dur} min={0.2} max={3} step={0.1} unit=" s" onChange={(dur) => editPage((x) => ({ ...x, trans: x.trans && { ...x.trans, dur } }), 'trans', i)} />}</div>}</Drop></span>}
          </Bar>))}</div>
        {els.map((e) => { const [a, b] = span(e); return <div className="track" key={e.id}><Bar pps={pps} className="el" title={nameOf(e)} left={(start + a) * pps} width={(b - a) * pps}
          onMove={[() => a, (from, s) => patchEls([e.id], (x) => { const len = b - a, at = clamp(tenth(from + s), 0, d.pages[page].dur - len); return { ...x, start: at || undefined, end: at + len >= d.pages[page].dur - 0.05 ? undefined : tenth(at + len) }; })]}
          onLeft={[() => a, (from, s) => patchEls([e.id], (x) => ({ ...x, start: clamp(tenth(from + s), 0, b - 0.2) || undefined }))]} onRight={[() => b, (from, s) => patchEls([e.id], (x) => { const v = clamp(tenth(from + s), a + 0.2, d.pages[page].dur); return { ...x, end: v >= d.pages[page].dur - 0.05 ? undefined : v }; })]}>{nameOf(e)}</Bar></div>; })}
        {d.audio.map((a) => { const dur = assetOf(a.src)?.dur ?? a.to, w = (a.to - a.from) * pps; return <div className="track" key={a.id}><Bar pps={pps} className={`sound ${open?.id === a.id ? 'on' : ''}`} title={a.name} left={a.start * pps} width={w} onClick={(e) => setOpen({ id: a.id, at: rectOf(e.currentTarget) })}
          onMove={[() => a.start, (from, s) => patchClip(a.id, () => ({ start: Math.max(0, tenth(from + s)) }))]}
          onLeft={[() => a.start, (from, s) => patchClip(a.id, (x) => { const start = clamp(tenth(from + s), Math.max(0, x.start - x.from), x.start + x.to - x.from - 0.3); return { start, from: x.from + start - x.start }; })]} onRight={[() => a.to, (from, s) => patchClip(a.id, (x) => ({ to: clamp(from + s, x.from + 0.3, dur) }))]}><Wave clip={a} width={w} /><span>{a.name}</span></Bar></div>; })}
        {time !== null && <div className="playhead" style={{ left: time * pps }} />}
      </div></div>
      {clip && open && <Pop at={open.at} className="wide" onClose={() => setOpen(null)}><div className="pad">
        <input className="text" aria-label="Name of the sound" value={clip.name} onChange={(e) => { const name = e.target.value; patchClip(clip.id, () => ({ name }), 'clip'); }} />
        <Slider label="Volume" value={round(clip.volume * 100)} max={200} unit="%" rest={100} onChange={(v) => patchClip(clip.id, () => ({ volume: v / 100 }), 'clip')} /><Slider label="Fades in" value={clip.fadeIn} max={10} step={0.1} unit=" s" onChange={(fadeIn) => patchClip(clip.id, () => ({ fadeIn }), 'clip')} /><Slider label="Fades out" value={clip.fadeOut} max={10} step={0.1} unit=" s" onChange={(fadeOut) => patchClip(clip.id, () => ({ fadeOut }), 'clip')} />
        <div className="buttons left"><Btn icon="cut" disabled={time === null || time <= clip.start + 0.2 || time >= clip.start + clip.to - clip.from - 0.2} onClick={() => { const at = clip.from + time! - clip.start; edit((x) => ({ ...x, audio: x.audio.flatMap((a) => (a.id === clip.id ? [{ ...a, to: at, fadeOut: 0 }, { ...a, id: uid(), start: time!, from: at, fadeIn: 0 }] : [a])) })); setOpen(null); }}>Split here</Btn><Btn icon="trash" onClick={() => { setOpen(null); edit((x) => ({ ...x, audio: x.audio.filter((a) => a.id !== clip.id) })); }}>Delete</Btn></div>
      </div></Pop>}
    </div>
  );
}
