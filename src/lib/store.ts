// The open design, what is selected, and undo. Components read it with use(); everything else calls the functions.
import { useSyncExternalStore } from 'react';
import { connect } from '../core/geometry.ts';
import { type Design, type El, type Page, plain } from '../core/model.ts';
import { drawPage } from '../core/paint.ts';
import { fit } from '../core/text.ts';
import { makeEnv, measure, newCanvas, picturesReady } from './assets.ts';
import { type Version, db } from './db.ts';
import { fontsReady, onFonts } from './fonts.ts';

/** Text being typed: `from` is where the selection began, `to` where the caret is. `cell` = row and column of a table. */
export interface Caret { id: string; cell?: [number, number]; from: number; to: number }
export type Tool = 'select' | 'hand' | 'draw' | 'erase' | 'comment' | 'line';
export interface State {
  design: Design | null; page: number; sel: string[];
  /** Group that was entered with a double click. */ inside?: string;
  caret: Caret | null;
  /** Picture being framed; `cell` in a grid. */ crop: { id: string; cell?: number } | null;
  /** Selected cell of a grid [i] or a table [row, column]. */ cell: number[] | null;
  tool: Tool; ink: { brush: 'pen' | 'marker' | 'highlighter'; color: string; size: number };
  panel: string; zoom: number; /** Seconds into the design while playing or scrubbing. */ time: number | null; playing: boolean;
  saved: boolean; undo: number; redo: number;
}
let state: State = { design: null, page: 0, sel: [], caret: null, crop: null, cell: null, tool: 'select', ink: { brush: 'pen', color: '#1d1f1e', size: 8 }, panel: 'templates', zoom: 0.5, time: null, playing: false, saved: true, undo: 0, redo: 0 };
const subs = new Set<() => void>();
export const get = () => state;
export function set(p: Partial<State>) { state = { ...state, ...p }; subs.forEach((f) => f()); }
export const subscribe = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
/** Value read from the store. `pick` must return something already in the store, not a new object. */
export const use = <T,>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state));

// ---------------------------------------------------------------- undo

interface Snap { design: Design; page: number; sel: string[] }
let past: Snap[] = [], future: Snap[] = [], lastKey = '', lastAt = 0, held = 0, heldFrom: Design | null = null;
const snap = (): Snap => ({ design: state.design!, page: state.page, sel: state.sel });
const counts = () => ({ undo: past.length, redo: future.length });

/** One change. Calls with the same `key` in quick succession are one step to undo. */
export function edit(f: (d: Design) => Design, key = '') {
  const d = state.design;
  if (!d) return;
  const n = f(d);
  if (n === d) return;
  const now = Date.now(), merge = held > 0 || (key !== '' && key === lastKey && now - lastAt < 1000);
  if (!merge) { past.push(snap()); if (past.length > 300) past.shift(); }
  future = []; lastKey = key; lastAt = now;
  set({ design: { ...n, modified: now }, page: Math.min(state.page, n.pages.length - 1), saved: false, ...counts() });
  saveSoon();
}
/** Everything between hold() and release() is one step: a drag, a slider. */
export function hold() { if (!held++ && state.design) { heldFrom = state.design; past.push(snap()); } }
export function release() { if (held && !--held) { if (state.design === heldFrom) past.pop(); lastKey = ''; set(counts()); } }
function travel(from: Snap[], to: Snap[]) {
  const s = from.pop();
  if (!s || held) return;
  to.push(snap()); lastKey = '';
  const c = state.caret, e = c && s.design.pages[s.page].els.find((x) => x.id === c.id), len = e?.type === 'text' ? plain(e.body).length : e?.type === 'shape' && e.text ? plain(e.text).length : -1;
  set({ design: { ...s.design, modified: Date.now() }, page: s.page, sel: c && len >= 0 ? [c.id] : s.sel, caret: c && len >= 0 && !c.cell ? { ...c, from: Math.min(c.from, len), to: Math.min(c.to, len) } : null, crop: null, cell: null, saved: false, ...counts() });
  saveSoon();
}
export const undo = () => travel(past, future);
export const redo = () => travel(future, past);

/** Texts get the height they need, and tied lines follow. Only what changed is measured. */
function settle(old: Page | undefined, p: Page): Page {
  const before = new Set(old?.els), els = connect(p.els.map((e) => (before.has(e) ? e : fit(e, measure))));
  return els.every((e, i) => e === p.els[i]) ? p : { ...p, els };
}
export const editPage = (f: (p: Page) => Page, key?: string, at = state.page) => edit((d) => {
  const old = d.pages[at], n = f(old);
  return n === old ? d : { ...d, pages: d.pages.map((p, i) => (i === at ? settle(old, n) : p)) };
}, key);
export const patchEls = (ids: string[], f: (e: El) => El, key?: string) => editPage((p) => ({ ...p, els: p.els.map((e) => (ids.includes(e.id) ? f(e) : e)) }), key);
export const settled = (d: Design): Design => ({ ...d, pages: d.pages.map((p) => settle(undefined, p)) });
// Measures taken before a font arrived are wrong: fix the heights without adding a step to undo.
onFonts(() => { const d = state.design; if (!d) return; const n = settled(d); if (n.pages.some((p, i) => p !== d.pages[i])) set({ design: n }); });

export const pageOf = (s: State = state) => s.design!.pages[s.page];
export const selected = (s: State = state): El[] => (s.design && s.sel.length ? s.design.pages[s.page].els.filter((e) => s.sel.includes(e.id)) : []);
export const select = (sel: string[], more: Partial<State> = {}) => set({ sel, caret: null, crop: null, cell: null, ...more });
export const goTo = (page: number) => { if (page !== state.page) set({ page, sel: [], caret: null, crop: null, cell: null, inside: undefined }); };

// ---------------------------------------------------------------- open, save, versions

let timer = 0, saving: Promise<unknown> = Promise.resolve(), thumbAt = 0, unlock: (() => void) | undefined, versionAt = 0;
function saveSoon() { clearTimeout(timer); timer = window.setTimeout(() => void save(), 700); }
/** Writes the design now. Resolves once it is on disk. */
export async function save() {
  clearTimeout(timer);
  const d = state.design;
  if (!d || state.saved) return saving;
  saving = saving.catch(() => {}).then(async () => {
    await db.put('designs', d);
    if (state.design === d) set({ saved: true }); else saveSoon(); // changed meanwhile, maybe by a font that arrived
    if (Date.now() - thumbAt > 4000) { thumbAt = Date.now(); void saveThumb(d); }
    if (Date.now() - versionAt > 10 * 60e3) { versionAt = Date.now(); await keepVersion(d); }
  });
  return saving;
}
export async function saveThumb(d: Design) {
  const k = Math.min(1, 480 / Math.max(d.w, d.h)), c = newCanvas(d.w * k, d.h * k);
  await picturesReady([d.pages[0]], d.w, d.h, k);
  c.scale(k, k); drawPage(c, d.pages[0], d.w, d.h, makeEnv(k));
  const blob = await new Promise<Blob | null>((ok) => c.canvas.toBlob(ok, 'image/webp', 0.85));
  if (blob) await db.put('thumbs', blob, d.id);
}
/** Automatic versions are thinned to the 30 newest; named ones stay. */
export async function keepVersion(d: Design, name?: string) {
  await db.put('versions', { design: d.id, at: Date.now(), name, data: d } satisfies Version);
  const auto = (await db.versions(d.id)).filter((v) => !v.name);
  for (const v of auto.slice(0, Math.max(0, auto.length - 30))) await db.del('versions', v.key!);
}

export async function openDesign(id: string) {
  await closeDesign();
  // Two windows saving the same design would erase each other's work.
  await new Promise<void>((ok, fail) => void navigator.locks.request(`design:${id}`, { ifAvailable: true }, (lock) => { if (!lock) { fail(new Error('This design is already open in another window.')); return; } return new Promise<void>((free) => { unlock = free; ok(); }); }).catch(fail));
  const d = await db.get<Design>('designs', id);
  if (!d) { unlock?.(); throw new Error('This design no longer exists.'); }
  past = []; future = []; lastKey = ''; held = 0; versionAt = Date.now();
  set({ design: settled(d), page: 0, sel: [], inside: undefined, caret: null, crop: null, cell: null, tool: 'select', time: null, playing: false, saved: true, ...counts() });
  void fontsReady(d);
}
export async function closeDesign() {
  const d = state.design;
  held = 0;
  if (d) { await save(); await saveThumb(d).catch(() => {}); }
  unlock?.(); unlock = undefined;
  past = []; future = [];
  set({ design: null, sel: [], caret: null, crop: null, playing: false, time: null });
}
window.addEventListener('beforeunload', (e) => { if (!state.saved) { void save(); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) void save(); });
