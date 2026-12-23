// Movement: how an element looks at a given second, and how one page gives way to the next.
import type { AnimStep, El, Page } from './model.ts';
import { clamp, lerp } from './util.ts';

export const ENTRANCES: [string, string][] = [['fade', 'Fade'], ['rise', 'Rise'], ['fall', 'Fall'], ['fromLeft', 'From the left'], ['fromRight', 'From the right'], ['grow', 'Grow'], ['settle', 'Settle'], ['bounce', 'Bounce'], ['wipe', 'Wipe'], ['unroll', 'Unroll'], ['swing', 'Swing'], ['focus', 'Focus'], ['type', 'Typewriter']];
export const LOOPS: [string, string][] = [['float', 'Float'], ['pulse', 'Pulse'], ['sway', 'Sway'], ['spin', 'Spin'], ['blink', 'Blink'], ['shake', 'Shake'], ['drift', 'Drift']];
export const TRANSITIONS: [string, string][] = [['none', 'None'], ['dissolve', 'Dissolve'], ['push', 'Push left'], ['pushUp', 'Push up'], ['cover', 'Cover'], ['wipe', 'Wipe'], ['iris', 'Iris'], ['zoom', 'Zoom through'], ['blinds', 'Blinds'], ['black', 'Through black']];

export interface Pose { dx: number; dy: number; scale: number; rot: number; alpha: number; blur: number; /** visible part, as fractions */ clip?: [number, number, number, number]; /** share of the letters shown */ reveal: number }
const STILL: Pose = { dx: 0, dy: 0, scale: 1, rot: 0, alpha: 1, blur: 0, reveal: 1 };

const out3 = (t: number) => 1 - (1 - t) ** 3;
const inOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const back = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const bounce = (t: number) => { const k = 7.5625, d = 2.75; if (t < 1 / d) return k * t * t; if (t < 2 / d) return k * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return k * (t -= 2.25 / d) * t + 0.9375; return k * (t -= 2.625 / d) * t + 0.984375; };

/** `t` runs from 0 (hidden) to 1 (in place); leaving plays it backwards. */
function step(type: string, t: number, e: El): Partial<Pose> {
  const far = Math.min(120, 40 + Math.min(e.w, e.h) * 0.3), o = out3(t), soft = clamp(t * 1.6, 0, 1);
  switch (type) {
    case 'fade': return { alpha: inOut(t) };
    case 'rise': return { dy: (1 - o) * far, alpha: soft };
    case 'fall': return { dy: (o - 1) * far, alpha: soft };
    case 'fromLeft': return { dx: (o - 1) * far * 2, alpha: soft };
    case 'fromRight': return { dx: (1 - o) * far * 2, alpha: soft };
    case 'grow': return { scale: Math.max(0.001, back(t)), alpha: soft };
    case 'settle': return { scale: lerp(1.35, 1, o), alpha: soft };
    case 'bounce': return { dy: (bounce(t) - 1) * far * 2.2, alpha: clamp(t * 4, 0, 1) };
    case 'wipe': return { clip: [0, 0, inOut(t), 1] };
    case 'unroll': return { clip: [0, 0, 1, inOut(t)] };
    case 'swing': return { rot: (1 - back(t)) * -28, alpha: soft };
    case 'focus': return { blur: (1 - o) * 24, alpha: soft };
    case 'type': return e.type === 'text' ? { reveal: t } : { alpha: inOut(t) };
    default: return {};
  }
}
function loop(type: string, t: number, e: El): Partial<Pose> {
  const s = Math.sin(t * Math.PI * 2), amp = Math.min(24, 6 + Math.min(e.w, e.h) * 0.05);
  switch (type) {
    case 'float': return { dy: s * amp };
    case 'pulse': return { scale: 1 + s * 0.045 };
    case 'sway': return { rot: s * 4 };
    case 'spin': return { rot: (t * 360) % 360 };
    case 'blink': return { alpha: 0.6 + 0.4 * Math.cos(t * Math.PI * 2) };
    case 'shake': return { dx: Math.sin(t * Math.PI * 12) * amp * 0.25 * Math.max(0, s) };
    case 'drift': return { dx: s * amp, dy: Math.cos(t * Math.PI * 2) * amp * 0.5 };
    default: return {};
  }
}
const add = (a: Pose, b: Partial<Pose>): Pose => ({ dx: a.dx + (b.dx ?? 0), dy: a.dy + (b.dy ?? 0), scale: a.scale * (b.scale ?? 1), rot: a.rot + (b.rot ?? 0), alpha: a.alpha * (b.alpha ?? 1), blur: a.blur + (b.blur ?? 0), clip: b.clip ?? a.clip, reveal: a.reveal * (b.reveal ?? 1) });

/** Look of an element `t` seconds into its page, or null when it does not show. */
export function pose(e: El, page: Pick<Page, 'dur'>, t: number): Pose | null {
  const from = e.start ?? 0, to = Math.min(e.end ?? page.dur, page.dur), a = e.anim;
  if (t < from || (t > to && to < page.dur)) return null;
  if (!a) return STILL;
  let p = STILL;
  const run = (s: AnimStep, at: number) => clamp((at - s.delay) / Math.max(0.01, s.dur), 0, 1);
  if (a.in) { const k = run(a.in, t - from); if (k < 1) { if (k === 0 && t - from < a.in.delay) return null; p = add(p, step(a.in.type, k, e)); } }
  if (a.out) { const k = run(a.out, to - t); if (k < 1) p = add(p, step(a.out.type, k, e)); }
  if (a.loop) p = add(p, loop(a.loop.type, (t - from) * a.loop.speed * 0.5, e));
  return p;
}

/** One entrance for the whole page, element after element in reading order. */
export function animatePage(p: Page, type: string, gap = 0.12): Page {
  if (type === 'none') return { ...p, els: p.els.map((e) => ({ ...e, anim: undefined })) };
  const seen = new Map<string, number>();
  [...p.els].sort((a, b) => a.y - b.y || a.x - b.x).forEach((e) => { const k = e.groups?.[0] ?? e.id; if (!seen.has(k)) seen.set(k, seen.size); });
  const step = Math.min(gap, 1.2 / Math.max(1, seen.size));
  return { ...p, els: p.els.map((e) => ({ ...e, anim: { ...e.anim, in: { type: type === 'type' && e.type !== 'text' ? 'fade' : type, dur: type === 'type' ? 1.2 : 0.7, delay: seen.get(e.groups?.[0] ?? e.id)! * step } } })) };
}

type Draw = () => void;
/** Draws page `b` taking over from page `a`, `t` from 0 to 1. */
export function transition(c: CanvasRenderingContext2D, type: string, t: number, a: Draw, b: Draw, w: number, h: number) {
  const k = inOut(clamp(t, 0, 1)), at = (x: number, y: number, s: number, alpha: number, d: Draw) => { c.save(); c.globalAlpha *= alpha; c.translate(x + (w * (1 - s)) / 2, y + (h * (1 - s)) / 2); c.scale(s, s); d(); c.restore(); };
  const clipped = (path: Draw, d: Draw) => { c.save(); c.beginPath(); path(); c.clip(); d(); c.restore(); };
  switch (type) {
    case 'dissolve': a(); at(0, 0, 1, k, b); break;
    case 'push': at(-w * k, 0, 1, 1, a); at(w * (1 - k), 0, 1, 1, b); break;
    case 'pushUp': at(0, -h * k, 1, 1, a); at(0, h * (1 - k), 1, 1, b); break;
    case 'cover': a(); at(w * (1 - k), 0, 1, 1, b); break;
    case 'wipe': a(); clipped(() => c.rect(0, 0, w * k, h), b); break;
    case 'iris': a(); clipped(() => c.arc(w / 2, h / 2, (Math.hypot(w, h) / 2) * k, 0, Math.PI * 2), b); break;
    case 'zoom': if (k < 0.5) at(0, 0, 1 + k * 1.2, 1 - k * 2, a); else at(0, 0, 0.7 + k * 0.3, k * 2 - 1, b); break;
    case 'blinds': a(); clipped(() => { for (let i = 0; i < 10; i++) c.rect(0, (h * i) / 10, w, (h / 10) * k); }, b); break;
    case 'black': if (k < 0.5) at(0, 0, 1, 1 - k * 2, a); else at(0, 0, 1, k * 2 - 1, b); break;
    default: b();
  }
}
