// Showing a design: full screen, or an audience window beside a view with notes and a timer.
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { hit } from '../core/geometry.ts';
import type { Design, Page } from '../core/model.ts';
import type { Ctx } from '../core/paint.ts';
import { clamp, rng } from '../core/util.ts';
import { makeEnv, picturesReady } from '../lib/assets.ts';
import { db } from '../lib/db.ts';
import { openLink } from '../lib/desktop.ts';
import { fontsReady } from '../lib/fonts.ts';
import { type Playing, drawAt, locate, pageStart, playFrom } from '../lib/player.ts';
import { settled } from '../lib/store.ts';
import { Btn, oops } from './bits.tsx';
import { Thumb } from './Thumb.tsx';
import { clock } from './Timeline.tsx';

interface Step { i: number; back?: boolean; auto?: boolean; veil?: '' | 'black' | 'white'; party?: number }
const LONG = 36000; // a page stays as long as the speaker wants
const arrived = (p: Page) => Math.max(0, ...p.els.map((e) => (e.start ?? 0) + (e.anim?.in ? e.anim.in.delay + e.anim.in.dur : 0)), p.trans?.dur ?? 0) + 0.01;

/** Runs the pages on a canvas: entrances, transitions, videos and sound. */
function useShow(ref: RefObject<HTMLCanvasElement | null>, d: Design, step: Step, onAuto: (i: number, over: boolean) => void) {
  const before = useRef<{ page: Page; at: number } | null>(null), party = useRef<{ at: number } | null>(null);
  useEffect(() => { if (step.party) party.current = { at: performance.now() }; }, [step.party]);
  useEffect(() => {
    let run: Playing | undefined, on = true;
    const paint = (show: (c: Ctx, k: number) => void) => {
      const c = ref.current?.getContext('2d'), b = ref.current?.parentElement;
      if (!c || !b) return;
      const s = devicePixelRatio || 1, k = Math.min(b.clientWidth / d.w, b.clientHeight / d.h), w = Math.round(d.w * k * s), h = Math.round(d.h * k * s);
      if (c.canvas.width !== w || c.canvas.height !== h) { c.canvas.width = w; c.canvas.height = h; c.canvas.style.width = `${w / s}px`; c.canvas.style.height = `${h / s}px`; }
      c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.scale(w / d.w, h / d.h); c.imageSmoothingQuality = 'high';
      show(c, w / d.w);
      if (party.current) { const t = (performance.now() - party.current.at) / 1000; if (t > 4) party.current = null; else confetti(c, d, t); }
    };
    void (async () => {
      if (step.auto) { run = playFrom(d, pageStart(d, step.i), (t) => { const at = locate(d, t).page; if (on) { paint((c, k) => drawAt(c, d, t, makeEnv(k))); if (at !== shown) { shown = at; onAuto(at, false); } } }, () => on && onAuto(shown, true)); return; }
      const page: Page = { ...d.pages[step.i], dur: LONG, hidden: false }, old = before.current, slow = old && !step.back && page.trans && page.trans.type !== 'none';
      // The page that leaves is shown as it stood, not after its exit.
      const lead: Page | null = slow ? { ...old.page, dur: Math.max(0.5, (performance.now() - old.at) / 1000), els: old.page.els.map((e) => (e.anim?.out ? { ...e, anim: { ...e.anim, out: undefined } } : e)) } : null;
      const mini: Design = { ...d, audio: [], pages: lead ? [lead, page] : [{ ...page, trans: undefined }] };
      before.current = { page, at: performance.now() };
      run = playFrom(mini, lead ? lead.dur : step.back ? arrived(page) : 0, (t) => on && paint((c, k) => drawAt(c, mini, t, makeEnv(k))), () => {});
    })();
    let shown = step.i;
    return () => { on = false; run?.stop(); };
  }, [d, step.i, step.back, step.auto]);
}
function confetti(c: Ctx, d: Design, t: number) {
  const r = rng(7), colors = ['#e2583e', '#f6c445', '#0e7c66', '#1c8fb3', '#ee7fac'], s = Math.min(d.w, d.h) / 60;
  for (let i = 0; i < 160; i++) { const side = i % 2 ? 1 : -1, x = d.w / 2 - side * d.w * 0.5 + side * (r() * 0.95 + 0.1) * d.w * 0.7 * Math.min(1.2, t), y = d.h * 0.9 - (r() * 1.1 + 0.5) * d.h * t * 1.2 + d.h * 0.55 * t * t; c.save(); c.translate(x, y); c.rotate(t * (r() * 12 - 6)); c.globalAlpha = clamp(4 - t, 0, 1); c.fillStyle = colors[i % colors.length]; c.fillRect(-s / 2, (-s / 4) * Math.cos(t * 9 + i), s, (s / 2) * Math.cos(t * 9 + i)); c.restore(); }
}

function useSteps(d: Design, first: number, close: () => void) {
  const [step, setStep] = useState<Step>({ i: d.pages[first].hidden ? d.pages.findIndex((p) => !p.hidden) : first }), now = useRef(step); now.current = step;
  const go = (by: 1 | -1) => { let i = now.current.i + by; while (d.pages[i]?.hidden) i += by; if (d.pages[i]) setStep((s) => ({ ...s, i, back: by < 0, auto: false, veil: '' })); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const k = e.key;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) go(1);
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) go(-1);
      else if (k === 'Home') setStep({ i: d.pages.findIndex((p) => !p.hidden), back: true });
      else if (k === 'End') setStep({ i: d.pages.findLastIndex((p) => !p.hidden) });
      else if (k === 'b' || k === 'w') { const v = k === 'b' ? 'black' : 'white'; setStep((s) => ({ ...s, veil: s.veil === v ? '' : v })); }
      else if (k === 'c') setStep((s) => ({ ...s, party: (s.party ?? 0) + 1 }));
      else if (k === 'p') setStep((s) => ({ ...s, auto: !s.auto, back: false }));
      else if (k === 'f') { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => {}); }
      else if (k === 'Escape') close(); else return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [d]);
  return { step, setStep, go };
}

/** Full screen. Click or keys move on, links in the design open. */
export function Present({ design, first, auto, onClose }: { design: Design; first: number; auto?: boolean; onClose: (page: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), [idle, setIdle] = useState(false), at = useRef(first), close = () => { if (document.fullscreenElement) void document.exitFullscreen(); onClose(at.current); }, { step, setStep, go } = useSteps(design, first, close);
  at.current = step.i;
  useEffect(() => { if (auto) setStep((s) => ({ ...s, auto: true })); void document.documentElement.requestFullscreen().catch(() => {}); let full = false; const f = () => { if (document.fullscreenElement) full = true; else if (full) onClose(at.current); }; document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  useShow(canvas, design, step, (i, over) => setStep((s) => ({ ...s, i: over ? s.i : i, auto: !over })));
  useEffect(() => { let t = 0; const move = () => { setIdle(false); clearTimeout(t); t = window.setTimeout(() => setIdle(true), 2200); }; move(); window.addEventListener('pointermove', move); return () => { clearTimeout(t); window.removeEventListener('pointermove', move); }; }, []);
  useEffect(() => { let lock: { release(): Promise<void> } | undefined; void navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {}); return () => void lock?.release(); }, []);
  const linkAt = (e: React.MouseEvent) => { const r = canvas.current!.getBoundingClientRect(), k = design.w / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k; return design.pages[step.i].els.findLast((q) => !q.hidden && hit(q, x, y, 0) && q.link)?.link; };
  return (
    <div className={`present ${idle ? 'idle' : ''}`} onClick={(e) => { const l = linkAt(e); if (l) openLink(l); else go(1); }} onContextMenu={(e) => { e.preventDefault(); go(-1); }}>
      <canvas ref={canvas} aria-label={`Page ${step.i + 1}`} />{step.veil && <div className="veil" style={{ background: step.veil }} />}
      <div className="present-bar" onClick={(e) => e.stopPropagation()}><Btn icon="arrow-left" label="Back" keys="Left" onClick={() => go(-1)} /><span>{step.i + 1} / {design.pages.length}</span><Btn icon="arrow-right" label="Next" keys="Right" onClick={() => go(1)} /><Btn icon={step.auto ? 'player-pause' : 'player-play'} label={step.auto ? 'Stop playing' : 'Play by itself'} keys="P" onClick={() => setStep((s) => ({ ...s, auto: !s.auto, back: false }))} /><Btn icon="confetti" label="Confetti" keys="C" onClick={() => setStep((s) => ({ ...s, party: (s.party ?? 0) + 1 }))} /><Btn icon="x" label="End" keys="Esc" onClick={close} /></div>
    </div>
  );
}

/** Notes, timer and the next page here; the pages alone in another window for the second screen. */
export function Presenter({ design, first, onClose }: { design: Design; first: number; onClose: (page: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), at = useRef(first), [began, setBegan] = useState(() => Date.now()), [, tick] = useState(0), { step, setStep, go } = useSteps(design, first, () => onClose(at.current)), channel = useMemo(() => new BroadcastChannel(`show:${design.id}`), [design.id]), last = useRef(step);
  at.current = step.i; last.current = step;
  useShow(canvas, design, step, (i, over) => setStep((s) => ({ ...s, i: over ? s.i : i, auto: !over })));
  useEffect(() => {
    const w = window.open(`${location.href.split('#')[0]}#/show/${design.id}`, 'planche-show', 'popup,width=1280,height=720'); // same page, audience route
    channel.onmessage = (m: MessageEvent<string>) => { if (m.data === 'hello') channel.postMessage(last.current); };
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => { clearInterval(t); channel.postMessage('over'); channel.close(); w?.close(); };
  }, []);
  useEffect(() => { if (!step.auto) channel.postMessage(step); }, [step]);
  const page = design.pages[step.i], next = design.pages.slice(step.i + 1).find((p) => !p.hidden);
  return (
    <div className="presenter">
      <div className="presenter-now"><div className="fit"><canvas ref={canvas} /></div></div>
      <aside>
        <div className="presenter-time"><b>{clock((Date.now() - began) / 1000).replace(/\.\d$/, '')}</b><Btn icon="refresh" label="Start the timer again" onClick={() => setBegan(Date.now())} /><span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
        <h3>Next</h3>{next ? <Thumb page={next} w={design.w} h={design.h} width={Math.min(300, (190 * design.w) / design.h)} /> : <p className="hint">This is the last page.</p>}
        <h3>Notes</h3><p className="presenter-notes">{page.notes || 'No notes for this page.'}</p>
        <div className="buttons left"><Btn kind="soft" icon="arrow-left" onClick={() => go(-1)}>Back</Btn><span>{step.i + 1} / {design.pages.length}</span><Btn kind="main" icon="arrow-right" onClick={() => go(1)}>Next</Btn></div>
        <div className="buttons left"><Btn on={step.veil === 'black'} onClick={() => setStep((s) => ({ ...s, veil: s.veil === 'black' ? '' : 'black' }))}>Black screen</Btn><Btn onClick={() => setStep((s) => ({ ...s, party: (s.party ?? 0) + 1 }))}>Confetti</Btn><Btn onClick={() => onClose(at.current)}>End</Btn></div>
      </aside>
    </div>
  );
}

/** The window the audience sees. It draws by itself and only listens for the page to show. */
export function Audience({ id }: { id: string }) {
  const [d, setD] = useState<Design | null>(null), [step, setStep] = useState<Step>({ i: 0 }), canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = new BroadcastChannel(`show:${id}`);
    c.onmessage = (m: MessageEvent<Step | 'over' | 'hello'>) => { if (m.data === 'over') window.close(); else if (m.data !== 'hello') setStep(m.data); };
    void db.get<Design>('designs', id).then(async (x) => { if (!x) throw new Error('This design no longer exists.'); const s = settled(x); await fontsReady(s); await picturesReady(s.pages, s.w, s.h, Math.min(1, innerWidth / s.w)); setD(s); c.postMessage('hello'); }).catch(oops);
    return () => c.close();
  }, [id]);
  return <div className="present" onClick={() => { if (!document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => {}); }}>{d ? <Screen d={d} step={step} canvas={canvas} /> : <p>Loading…</p>}{step.veil && <div className="veil" style={{ background: step.veil }} />}<p className="show-tip">Move this window to the second screen, then click it for full screen.</p></div>;
}
function Screen({ d, step, canvas }: { d: Design; step: Step; canvas: RefObject<HTMLCanvasElement | null> }) { useShow(canvas, d, step, () => {}); return <canvas ref={canvas} />; }
