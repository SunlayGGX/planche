// The panels on the left: everything that can be added to a page.
import { type ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CHARTS, CHART_COLORS, SAMPLE } from '../core/charts.ts';
import { type El, type Page, clonePage, make, plain } from '../core/model.ts';
import { TEXT_EFFECTS } from '../core/paint.ts';
import { applyFonts, applyPalette, colorsOf, fitPage, replaceColor } from '../core/restyle.ts';
import { FRAMES, SHAPES } from '../core/shapes.ts';
import { addEls, addFiles, bodyOf, fromBackground, moveLayer, nameOf, pictureEl, placeAsset, roomFor, setPicture, sized } from '../lib/actions.ts';
import { type Asset, allAssets, assetOf, onAssets, removeAsset } from '../lib/assets.ts';
import { addBrand, brand, brands, patchBrand, removeBrand } from '../lib/brand.ts';
import { COMBOS, LINES, MARKS, NOTES, type Piece, TABLES } from '../lib/combos.ts';
import { saveSetting } from '../lib/db.ts';
import { openLink } from '../lib/desktop.ts';
import { iconSet } from '../lib/graphics.ts';
import { GRIDS, PAIRS, PALETTES, sizeOf } from '../lib/library.ts';
import { type Photo, searchPhotos, takePhoto } from '../lib/photos.ts';
import { settled, edit, editPage, get, patchEls, select, selected, set, use } from '../lib/store.ts';
import { TEMPLATES, type Template } from '../lib/templates.ts';
import { TEXTURES, textureSrc } from '../lib/textures.ts';
import { ANY_MEDIA, Btn, Check, Drop, Icon, PICTURES, Pick, Search, Section, Slider, ask, oops, pickFiles, say } from './bits.tsx';
import { FillPanel, FontList, Swatches, useSettings } from './color.tsx';
import { Board } from './Board.tsx';
import { type Dragged, drag } from './dnd.ts';
import { Thumb, type Tile, TileView, assetTile, textureTile, tileOf } from './Thumb.tsx';

export const PANELS: { id: string; name: string; icon: string }[] = [
  { id: 'templates', name: 'Templates', icon: 'layout-collage' }, { id: 'elements', name: 'Elements', icon: 'shape' }, { id: 'text', name: 'Text', icon: 'typography' }, { id: 'photos', name: 'Photos', icon: 'photo' },
  { id: 'uploads', name: 'Your files', icon: 'folder-up' }, { id: 'board', name: 'Moodboard', icon: 'layout-board' }, { id: 'draw', name: 'Draw', icon: 'pencil' }, { id: 'styles', name: 'Styles', icon: 'palette' }, { id: 'background', name: 'Backdrop', icon: 'background' }, { id: 'brand', name: 'Brand', icon: 'rosette' }, { id: 'layers', name: 'Layers', icon: 'stack-2' },
];
export function Panel() {
  const id = use((s) => s.panel), p = PANELS.find((x) => x.id === id);
  if (!p) return null;
  const Body = { templates: Templates, elements: Elements, text: Texts, photos: Photos, uploads: Uploads, board: Board, draw: Draw, styles: Styles, background: Backdrop, brand: Brands, layers: Layers }[p.id]!;
  return <aside className="panel" aria-label={p.name}><header><h2>{p.name}</h2><Btn icon="layout-sidebar-left-collapse" label="Close the panel" onClick={() => set({ panel: '' })} /></header><Body /></aside>;
}

// ---------------------------------------------------------------- tiles

function Tiles({ children, cols = 3 }: { children: ReactNode; cols?: number }) { return <div className="tiles" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>{children}</div>; }
function TileButton({ name, tile, size = 74, tall, add, item, dark }: { name: string; tile: Tile; size?: number; tall?: number; add: () => void; item: Dragged; dark?: boolean }) {
  return <button type="button" className={`tile ${dark ? 'dark' : ''}`} title={name} aria-label={name} onClick={add} {...drag(item)}><TileView tile={tile} size={size} tall={tall} /></button>;
}
interface Thing extends Piece { share: number; tile?: Tile }
const thing = (name: string, tags: string, share: number, els: () => El[]): Thing => ({ name, tags: `${name} ${tags}`.toLowerCase(), share, els });
const tileFor = (t: Thing) => (t.tile ??= tileOf(t.els(), 6));
const ThingTile = ({ t, size, tall }: { t: Thing; size?: number; tall?: number }) => <TileButton name={t.name} tile={tileFor(t)} size={size} tall={tall} add={() => addEls(sized(t.els(), t.share))} item={{ els: () => sized(t.els(), t.share) }} />;
const asThing = (share: number) => (p: Piece): Thing => ({ ...p, tags: `${p.name} ${p.tags}`.toLowerCase(), share });

const box = (aspect: number, side = 120): [number, number] => (aspect >= 1 ? [side, side / aspect] : [side * aspect, side]);
const GROUPS = [...new Set(Object.values(SHAPES).map((s) => s.group))];
const shapesIn = (g: string) => Object.entries(SHAPES).filter(([, s]) => s.group === g).map(([id, s]) => { const [w, h] = box(s.aspect ?? 1); return thing(s.name, `shape ${g}`, 0.26, () => [make.shape(id, 0, 0, w, h, '#54616b')]); });
const SHAPE_THINGS = GROUPS.map((g): [string, Thing[]] => [g, shapesIn(g)]);
const MASKS = ['ellipse', 'arch', 'window', 'round', 'squircle', 'heart', 'flower5', 'flower8', 'blob1', 'blob3', 'blob6', 'diamond', 'poly6', 'star5', 'burst', 'scallop', 'leaf', 'drop', 'half', 'quarter', 'cloud', 'torn1', 'torn2', 'moon'];
const FRAME_THINGS = [
  ...Object.entries(FRAMES).map(([id, f]) => { const [w, h] = box(f.aspect); return thing(f.name, 'frame mockup photo', 0.42, () => [make.image('', 0, 0, w, h, { frame: id })]); }),
  ...MASKS.filter((id) => SHAPES[id]).map((id) => { const [w, h] = box(SHAPES[id].aspect ?? 1); return thing(`${SHAPES[id].name} frame`, 'frame photo mask', 0.36, () => [make.image('', 0, 0, w, h, { mask: id })]); }),
];
const GRID_THINGS = GRIDS.map((g) => thing(g.name, 'grid collage photo layout', 0.62, () => [make.grid(g.cells, 0, 0, 120, 90, 3)]));
const CHART_THINGS = CHARTS.map(([id, name]) => thing(name, 'chart graph data', 0.5, () => [make.chart(id, id === 'gauge' ? [['', 'Share'], ['Done', '68']] : id === 'pie' || id === 'donut' || id === 'funnel' ? SAMPLE.map((r) => r.slice(0, 2)) : SAMPLE, 0, 0, 480, 340, CHART_COLORS)]));
const LINE_THINGS = LINES.map(asThing(0.2)), NOTE_THINGS = NOTES.map(asThing(0.22)), TABLE_THINGS = TABLES.map(asThing(0.5)), MARK_THINGS = MARKS.map(asThing(0.24)), COMBO_THINGS = COMBOS.map(asThing(0.42));

/** A long list, a screenful at a time. */
function useMore(n: number, key: unknown) {
  const [count, setCount] = useState(n), end = useRef<HTMLDivElement>(null);
  useEffect(() => setCount(n), [key]);
  useEffect(() => { const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setCount((c) => c + n); }, { rootMargin: '400px' }); o.observe(end.current!); return () => o.disconnect(); }, [count]);
  return [count, <div ref={end} key="end" className="end" />] as const;
}
const graphicEl = (src: string) => { const { w, h } = roomFor(1, 0.16); return make.graphic(src, 0, 0, w, h); };

function IconGrid({ kind, q }: { kind: 'icon' | 'emoji'; q: string }) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => { void iconSet(kind).then((s) => setNames(Object.keys(s.icons).filter((n) => kind === 'icon' || !/-(light|medium-light|medium|medium-dark|dark)$/.test(n)))).catch(oops); }, [kind]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), found = useMemo(() => names.filter((n) => words.every((w) => n.includes(w))), [names, q]), [count, end] = useMore(60, q);
  return <><Tiles cols={5}>{found.slice(0, count).map((n) => { const src = `${kind}:${n}`; return <TileButton key={n} name={n.replace(/-/g, ' ')} size={36} tile={graphicTile(src)} add={() => addEls([graphicEl(src)])} item={{ els: () => [graphicEl(src)] }} />; })}</Tiles>{names.length > 0 && !found.length && <p className="empty">Nothing with this name.</p>}{end}</>;
}
const graphics = new Map<string, Tile>();
const graphicTile = (src: string) => { let t = graphics.get(src); if (!t) graphics.set(src, (t = tileOf([make.graphic(src, 0, 0, 40, 40)]))); return t; };

function Shelf({ title, things, size = 74, all, open }: { title: string; things: Thing[]; size?: number; all?: () => void; open?: boolean }) {
  if (open) return <><h3>{title}</h3><Tiles>{things.map((t, i) => <ThingTile key={t.name + i} t={t} size={size} />)}</Tiles></>;
  return <section className="shelf"><header><h3>{title}</h3>{all && <button type="button" onClick={all}>All</button>}</header><div className="shelf-row">{things.slice(0, 14).map((t, i) => <ThingTile key={t.name + i} t={t} size={size} />)}</div></section>;
}
const PREVIEW = { icon: ['heart', 'map-pin', 'sun', 'leaf', 'coffee', 'camera', 'music', 'star'], emoji: ['sparkles', 'sunflower', 'hot-beverage', 'party-popper', 'potted-plant', 'cat-face', 'rainbow', 'strawberry'] };
function Elements() {
  const [text, setText] = useState(''), q = useDeferredValue(text.trim().toLowerCase()), [open, setOpen] = useState(''), [qr, setQr] = useState('');
  const shelves: [string, Thing[]][] = [['Lines and connectors', LINE_THINGS], ['Shapes', SHAPE_THINGS.flatMap(([, t]) => t)], ['Frames', FRAME_THINGS], ['Picture grids', GRID_THINGS], ['Sticky notes', NOTE_THINGS], ['Charts', CHART_THINGS], ['Tables', TABLE_THINGS], ['Hand-drawn marks', MARK_THINGS]];
  if (q) {
    const found = shelves.flatMap(([, t]) => t).filter((t) => q.split(/\s+/).every((w) => t.tags.includes(w)));
    return <div className="panel-body"><Search value={text} onChange={setText} placeholder="Search shapes, icons, stickers" />{found.length > 0 && <Tiles>{found.slice(0, 30).map((t, i) => <ThingTile key={t.name + i} t={t} />)}</Tiles>}<h3>Stickers</h3><div className="part"><IconGrid kind="emoji" q={q} /></div><h3>Icons</h3><IconGrid kind="icon" q={q} /></div>;
  }
  const back = <button type="button" className="back" onClick={() => setOpen('')}><Icon n="arrow-left" size={16} />{open}</button>;
  if (open === 'Icons' || open === 'Stickers') return <div className="panel-body">{back}<IconGrid key={open} kind={open === 'Icons' ? 'icon' : 'emoji'} q="" /></div>;
  if (open === 'Shapes') return <div className="panel-body">{back}{SHAPE_THINGS.map(([g, t]) => <Shelf key={g} title={g} things={t} open />)}</div>;
  const one = shelves.find(([n]) => n === open);
  if (one) return <div className="panel-body">{back}<Tiles cols={one[0] === 'Charts' || one[0] === 'Tables' ? 2 : 3}>{one[1].map((t, i) => <ThingTile key={t.name + i} t={t} size={one[0] === 'Charts' || one[0] === 'Tables' ? 120 : 74} />)}</Tiles></div>;
  const shelf = (kind: 'icon' | 'emoji', title: string) => <section className="shelf"><header><h3>{title}</h3><button type="button" onClick={() => setOpen(title)}>All</button></header><div className="shelf-row">{PREVIEW[kind].map((n) => { const src = `${kind}:${n}`; return <TileButton key={n} name={n.replace(/-/g, ' ')} size={44} tile={graphicTile(src)} add={() => addEls([graphicEl(src)])} item={{ els: () => [graphicEl(src)] }} />; })}</div></section>;
  return (
    <div className="panel-body">
      <Search value={text} onChange={setText} placeholder="Search shapes, icons, stickers" />
      {shelves.slice(0, 4).map(([n, t]) => <Shelf key={n} title={n} things={t} all={() => setOpen(n)} />)}
      {shelf('emoji', 'Stickers')}{shelf('icon', 'Icons')}
      {shelves.slice(4).map(([n, t]) => <Shelf key={n} title={n} things={t} size={n === 'Charts' || n === 'Tables' ? 100 : 74} all={() => setOpen(n)} />)}
      <h3>QR code</h3>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); if (qr.trim()) addEls([graphicEl(`qr:${qr.trim()}`)]); }}><input className="text" value={qr} onChange={(e) => setQr(e.target.value)} placeholder="Web address or text" aria-label="Text of the QR code" /><Btn type="submit" kind="soft" icon="qrcode" disabled={!qr.trim()}>Add</Btn></form>
    </div>
  );
}

// ---------------------------------------------------------------- templates

const made = new Map<string, ReturnType<Template['make']>>();
/** The design of a template, built once. Copy it before using it. */
export const designOf = (t: Template) => { let d = made.get(t.id); if (!d) made.set(t.id, (d = settled(t.make()))); return d; };
export const matchTemplates = (q: string, kind = '') => { const words = q.toLowerCase().split(/\s+/).filter(Boolean); return TEMPLATES.filter((t) => (!kind || t.kind === kind) && words.every((w) => `${t.name} ${t.kind} ${t.tags} ${sizeOf(t.kind).name}`.toLowerCase().includes(w))); };
function Templates() {
  const kind = use((s) => s.design!.kind), own = TEMPLATES.some((t) => t.kind === kind), [q, setQ] = useState(''), [all, setAll] = useState(!own), empty = use((s) => !s.design!.pages[s.page].els.length), [replace, setReplace] = useState(true), swap = empty || replace;
  const list = matchTemplates(q, all ? '' : kind);
  const apply = (t: Template) => {
    const from = designOf(t);
    edit((d) => {
      const s = Math.min(d.w / from.w, d.h / from.h), at = get().page, pages = from.pages.map((p) => { const c = clonePage(p); return from.w === d.w && from.h === d.h ? c : fitPage(c, from, d, s); });
      return settled({ ...d, pages: [...d.pages.slice(0, swap ? at : at + 1), ...pages, ...d.pages.slice(at + 1)] });
    });
    set({ page: get().page + (swap ? 0 : 1), sel: [], cell: null, caret: null, crop: null });
  };
  return (
    <div className="panel-body">
      <Search value={q} onChange={setQ} placeholder="Search templates" />
      <div className="chips">{own && <button type="button" className={all ? '' : 'on'} onClick={() => setAll(false)}>{sizeOf(kind).name}</button>}<button type="button" className={all ? 'on' : ''} onClick={() => setAll(true)}>All kinds</button></div>
      {!empty && <Check value={replace} onChange={setReplace}>Replace the current page</Check>}
      <div className="columns">{list.map((t) => { const d = designOf(t); return <button type="button" key={t.id} className="card" onClick={() => apply(t)} title={t.name}><Thumb page={d.pages[0]} w={d.w} h={d.h} width={130} /><span>{t.name}{d.pages.length > 1 && ` (${d.pages.length} pages)`}</span></button>; })}</div>
      {!list.length && <p className="empty">No template matches. Try another word.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- text

function Texts() {
  const own = brand().pair;
  useSettings();
  const pair = own ?? PAIRS[2], add = (t: string, k: number, head: boolean) => { const d = get().design!, size = Math.sqrt(d.w * d.h) * k; addEls([make.text(t, 0, 0, d.w * (head ? 0.7 : 0.5), { ...(head ? pair.head : pair.body), size }, { align: head ? 'center' : 'left', lineHeight: head ? 1.1 : 1.35 })]); };
  const effect = (id: string) => { const fx = TEXT_EFFECTS.find((x) => x.id === id)!, els = selected().filter((e) => e.type === 'text'); if (els.length) patchEls(els.map((e) => e.id), (e) => (e.type === 'text' ? { ...e, effect: fx.preset } : e)); else { const d = get().design!; addEls([{ ...make.text(fx.name, 0, 0, d.w * 0.6, { font: 'Bricolage Grotesque', weight: 800, size: Math.sqrt(d.w * d.h) * 0.09 }, { align: 'center' }), effect: fx.preset }]); } };
  return (
    <div className="panel-body">
      <div className="text-adds">
        <button type="button" style={{ font: `${pair.head.weight} 24px "${pair.head.font}"` }} onClick={() => add('A title', 0.085, true)}>Add a title</button>
        <button type="button" style={{ font: `${pair.head.weight} 17px "${pair.head.font}"` }} onClick={() => add('A subtitle', 0.045, true)}>Add a subtitle</button>
        <button type="button" style={{ font: `${pair.body.weight} 13px "${pair.body.font}"` }} onClick={() => add('A few lines of text. Double-click to write your own.', 0.022, false)}>Add body text</button>
      </div>
      <h3>Pieces</h3><Tiles cols={2}>{COMBO_THINGS.map((t) => <ThingTile key={t.name} t={t} size={118} tall={82} />)}</Tiles>
      <h3>Effects</h3><Tiles cols={2}>{EFFECTS.map(([id, name, tile]) => <button type="button" key={id} className="tile" title={name} aria-label={`${name} effect`} onClick={() => effect(id)}><TileView tile={tile} size={118} tall={48} /></button>)}</Tiles>
    </div>
  );
}
const EFFECTS = TEXT_EFFECTS.map((x): [string, string, Tile] => [x.id, x.name, tileOf([{ ...make.text(x.name, 0, 0, 420, { font: 'Bricolage Grotesque', weight: 800, size: 64 }, { align: 'center' }), h: 80, effect: x.preset }], 14)]);

// ---------------------------------------------------------------- pictures

const IDEAS = ['interior', 'linen texture', 'wild flowers', 'concrete', 'ceramics', 'old map', 'mountain lake', 'street market', 'fabric pattern', 'food table', 'botanical illustration', 'night city'];
export function Photos() {
  const [text, setText] = useState(''), [q, setQ] = useState(''), [photos, setPhotos] = useState<Photo[]>([]), [next, setNext] = useState<number | undefined>(), [busy, setBusy] = useState(false), [taking, setTaking] = useState(0), [seed, setSeed] = useState(1), run = useRef(0);
  const more = async (words: string, from: number) => { const mine = ++run.current; setBusy(true); try { const r = await searchPhotos(words, from); if (mine !== run.current) return; setPhotos((p) => (from ? [...p, ...r.photos.filter((x) => !p.some((y) => y.page === x.page))] : r.photos)); setNext(r.next); } catch (e) { oops(e); } finally { if (mine === run.current) setBusy(false); } };
  const go = (words: string) => { setText(words); setQ(words); setPhotos([]); setNext(undefined); if (words.trim()) void more(words.trim(), 0); else { run.current++; setBusy(false); } };
  const take = async (p: Photo) => { setTaking(p.page); try { placeAsset(await takePhoto(p)); } catch (e) { oops(e); } finally { setTaking(0); } };
  const cols: Photo[][] = [[], []], tall = [0, 0];
  for (const p of photos) { const i = tall[0] <= tall[1] ? 0 : 1; cols[i].push(p); tall[i] += p.h / p.w; }
  return (
    <div className="panel-body">
      <form onSubmit={(e) => { e.preventDefault(); go(text); }}><Search value={text} onChange={(v) => { setText(v); if (!v) go(''); }} placeholder="Search free photos, then Enter" /></form>
      {!q && <><div className="chips">{IDEAS.map((i) => <button type="button" key={i} onClick={() => go(i)}>{i}</button>)}</div><p className="hint">Photos come from Wikimedia Commons, with their author and license kept. Only your search words are sent.</p></>}
      {q && <><div className="photo-cols">{cols.map((c, i) => <div key={i}>{c.map((p) => <figure key={p.page} className={taking === p.page ? 'busy' : ''}><button type="button" title={p.title} aria-label={p.title} onClick={() => void take(p)} {...drag({ fetch: async () => (await takePhoto(p)).id })}><img src={p.thumb} alt="" loading="lazy" style={{ aspectRatio: `${p.w} / ${p.h}` }} /></button><figcaption><button type="button" onClick={() => openLink(p.credit.url)} title={`${p.credit.by}, ${p.credit.license}. Open the source.`}>{p.credit.by}</button></figcaption></figure>)}</div>)}</div>
        {busy && <p className="hint">Searching…</p>}{!busy && !photos.length && <p className="empty">No photo found. Try simpler or English words.</p>}{!busy && next !== undefined && photos.length > 0 && <Btn kind="soft" onClick={() => void more(q, next)}>More photos</Btn>}</>}
      {!q && (['Scenes', 'Materials', 'Patterns', 'Gradients'] as const).map((g, i) => <section key={g}><h3>{g}{!i && <Btn icon="arrows-shuffle" size={16} label="Other versions" onClick={() => setSeed((s) => s + 1)} />}</h3><Tiles>{Object.entries(TEXTURES).filter(([, t]) => t.group === g).map(([id, t]) => { const src = textureSrc(id, seed); return <TileButton key={id} name={t.name} size={74} tile={textureTile(src)} add={() => putPicture(src)} item={{ src }} />; })}</Tiles></section>)}
    </div>
  );
}
/** In the empty frame that is selected, else on the page. */
function putPicture(src: string) {
  const [e, more] = selected(), cell = get().cell?.[0];
  if (!more && e?.type === 'image' && !e.src) setPicture(e.id, src);
  else if (!more && e?.type === 'grid') { const i = cell ?? e.cells.findIndex((c) => !c.src); if (i >= 0) setPicture(e.id, src, i); else addEls([pictureEl(src)]); } else addEls([pictureEl(src)]);
}

export const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let heard: HTMLAudioElement | undefined;
function listen(a: Asset) { const same = heard?.dataset.id === a.id && !heard.paused; heard?.pause(); if (same) return; heard = new Audio(URL.createObjectURL(a.blob)); heard.dataset.id = a.id; void heard.play().catch(oops); }

/** Records the microphone or the camera into a file. */
function Recorder() {
  const [on, setOn] = useState<{ rec: MediaRecorder; at: number; video: boolean } | null>(null), [, tick] = useState(0), view = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (!on) return; if (view.current) view.current.srcObject = on.rec.stream; const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, [on]);
  const start = async (video: boolean) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video }).catch(() => { throw new Error(video ? 'The camera or microphone is not available.' : 'The microphone is not available.'); });
    const rec = new MediaRecorder(stream), parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setOn(null); const type = rec.mimeType.split(';')[0]; void addFiles([new File(parts, `${video ? 'Camera' : 'Voice'} ${new Date().toLocaleString()}.webm`, { type })]).then(([a]) => placeAsset(a)).catch(oops); };
    rec.start(); setOn({ rec, at: Date.now(), video });
  };
  if (on) return <div className="recorder">{on.video && <video ref={view} muted autoPlay playsInline />}<span className="live">{time((Date.now() - on.at) / 1000)}</span><Btn kind="main" icon="player-stop" onClick={() => on.rec.stop()}>Stop and keep</Btn></div>;
  return <div className="buttons left"><Btn icon="microphone" onClick={() => void start(false).catch(oops)}>Record voice</Btn><Btn icon="video" onClick={() => void start(true).catch(oops)}>Record camera</Btn></div>;
}

function Uploads() {
  const all = useSyncExternalStore(onAssets, allAssets), [kind, setKind] = useState('all'), [q, setQ] = useState(''), kinds = [['all', 'All'], ['image', 'Pictures'], ['video', 'Videos'], ['audio', 'Sounds'], ['font', 'Fonts']];
  const list = all.filter((a) => (kind === 'all' || a.kind === kind || (kind === 'image' && a.kind === 'svg')) && a.name.toLowerCase().includes(q.toLowerCase())), [count, end] = useMore(40, kind + q), seen = list.filter((a) => ['image', 'svg', 'video'].includes(a.kind)), rows = list.filter((a) => a.kind === 'audio' || a.kind === 'font');
  const gone = async (a: Asset) => { if (await ask({ title: 'Delete this file?', text: `“${a.name}” also disappears from the designs that use it.`, ok: 'Delete', danger: true })) await removeAsset(a.id); };
  return (
    <div className="panel-body">
      <Btn kind="main" icon="upload" className="full" onClick={() => void pickFiles(ANY_MEDIA).then((f) => addFiles(f)).then((a) => { if (a.length === 1 && a[0].kind !== 'font') placeAsset(a[0]); else if (a.length) say(`${a.length} files added`); }).catch(oops)}>Add pictures, videos, sounds or fonts</Btn>
      <p className="hint">Or drop files anywhere on the desk. They stay on this computer.</p>
      <Recorder />
      {all.length > 8 && <Search value={q} onChange={setQ} placeholder="Search your files" />}
      <div className="chips">{kinds.map(([k, n]) => <button type="button" key={k} className={k === kind ? 'on' : ''} onClick={() => setKind(k)}>{n}</button>)}</div>
      {rows.map((a) => <div key={a.id} className="file-row"><Btn icon={a.kind === 'font' ? 'typography' : 'player-play'} label={a.kind === 'font' ? 'Font' : 'Listen'} onClick={() => a.kind === 'audio' && listen(a)} /><span title={a.name}>{a.name}{a.kind === 'audio' && <small>{time(a.dur)}</small>}</span>{a.kind === 'audio' && <Btn icon="plus" label="Add to the design" onClick={() => { placeAsset(a); say('Sound added to the timeline'); }} />}<Btn icon="trash" size={16} label="Delete" onClick={() => void gone(a)} /></div>)}
      <Tiles cols={3}>{seen.slice(0, count).map((a) => <div key={a.id} className="asset"><TileButton name={a.name} size={74} tile={assetTile(a)} add={() => placeAsset(a)} item={{ asset: a.id }} />{a.kind === 'video' && <i>{time(a.dur)}</i>}<Btn icon="trash" size={14} label={`Delete ${a.name}`} onClick={() => void gone(a)} /></div>)}</Tiles>
      {!list.length && <p className="empty">{all.length ? 'Nothing here with this name or kind.' : 'Your pictures will show here.'}</p>}{end}
    </div>
  );
}

// ---------------------------------------------------------------- drawing

const INKS = ['#1d1f1e', '#e2583e', '#f6c445', '#0e7c66', '#1c8fb3', '#6a5d92', '#ffffff'];
function Draw() {
  const tool = use((s) => s.tool), ink = use((s) => s.ink), side = use((s) => Math.min(s.design!.w, s.design!.h));
  useEffect(() => { set({ tool: 'draw', sel: [] }); return () => set({ tool: 'select' }); }, []);
  const brush = (b: typeof ink.brush, k: number) => set({ tool: 'draw', ink: { ...ink, brush: b, size: Math.max(1, Math.round((side * k) / 1000)) } });
  const kinds = [['pen', 'Pen', 'ballpen', 9], ['marker', 'Marker', 'pencil', 22], ['highlighter', 'Highlighter', 'highlight', 46]] as const;
  return (
    <div className="panel-body">
      <div className="tools">{kinds.map(([b, n, i, k]) => <button type="button" key={b} className={tool === 'draw' && ink.brush === b ? 'on' : ''} onClick={() => brush(b, k)}><Icon n={i} size={26} />{n}</button>)}
        <button type="button" className={tool === 'erase' ? 'on' : ''} onClick={() => set({ tool: 'erase' })}><Icon n="eraser" size={26} />Eraser</button>
        <button type="button" className={tool === 'line' ? 'on' : ''} onClick={() => set({ tool: 'line' })}><Icon n="route" size={26} />Connector</button>
        <button type="button" className={tool === 'select' ? 'on' : ''} onClick={() => set({ tool: 'select' })}><Icon n="pointer" size={26} />Select</button></div>
      <Slider label="Size" value={ink.size} min={1} max={Math.max(40, Math.round(side / 8))} onChange={(size) => set({ ink: { ...ink, size } })} />
      <Swatches colors={INKS} value={ink.color} onPick={(color) => set({ ink: { ...ink, color } })} />
      <Section title="Any color" shut><FillPanel value={ink.color} onChange={(c) => typeof c === 'string' && set({ ink: { ...ink, color: c } })} /></Section>
      <p className="hint">Hold Shift for a straight stroke. The connector sticks to the sides of shapes and pictures, and follows them when they move.</p>
    </div>
  );
}

// ---------------------------------------------------------------- colors and fonts of the whole design

function Styles() {
  const design = use((s) => s.design)!, [only, setOnly] = useState(false), [shift, setShift] = useState(0), page = use((s) => s.page), used = useMemo(() => colorsOf(only ? [design.pages[page]] : design.pages), [design, only, page]);
  const change = (f: (d: typeof design) => typeof design) => edit((d) => settled(only ? { ...d, pages: d.pages.map((p, i) => (i === get().page ? f({ ...d, pages: [p] }).pages[0] : p)) } : f(d)));
  const [last, setLast] = useState<string[] | null>(null), paint = (colors: string[], by: number) => { setLast(colors); setShift(by); change((d) => applyPalette(d, colors, by)); };
  useSettings();
  const own = brand();
  return (
    <div className="panel-body">
      {design.pages.length > 1 && <Check value={only} onChange={setOnly}>Only this page</Check>}
      <Btn kind="soft" className="full" icon="arrows-shuffle" onClick={() => { const colors = last && Math.random() < 0.4 ? last : PALETTES[Math.floor(Math.random() * PALETTES.length)].colors; paint(colors, shift + 1); const pair = PAIRS[Math.floor(Math.random() * PAIRS.length)]; change((d) => applyFonts(d, pair)); }}>Surprise me</Btn>
      <Section title="Colors in the design"><div className="swatches big"><div>{used.slice(0, 24).map((c, i) => <Drop key={i} className="wide" button={(open) => <button type="button" style={{ '--c': c } as React.CSSProperties} title={`Change ${c} everywhere`} aria-label={`Change ${c} everywhere`} onClick={open} />}>{() => <Swap from={c} change={change} />}</Drop>)}</div></div></Section>
      <Section title="Palettes">
        {last && <Btn icon="refresh" onClick={() => paint(last, shift + 1)}>Same colors, other places</Btn>}
        <div className="palettes">{[...(own.colors.length > 1 ? [{ name: own.name, colors: own.colors }] : []), ...PALETTES].map((p) => <button type="button" key={p.name} title={p.name} onClick={() => paint(p.colors, 0)}><span>{p.colors.map((c) => <i key={c} style={{ background: c }} />)}</span><small>{p.name}</small></button>)}</div>
      </Section>
      <Section title="Font pairs"><div className="pairs">{[...(own.pair ? [{ ...own.pair, name: own.name }] : []), ...PAIRS].map((p) => <button type="button" key={p.name} onClick={() => change((d) => applyFonts(d, p))}><b style={{ font: `${p.head.weight} 21px "${p.head.font}"` }}>{p.name}</b><span style={{ font: `${p.body.weight} 12px "${p.body.font}"` }}>{p.head.font} and {p.body.font}</span></button>)}</div></Section>
    </div>
  );
}
/** One color of the design, changed wherever it shows. */
function Swap({ from, change }: { from: string; change: (f: (d: NonNullable<ReturnType<typeof get>['design']>) => NonNullable<ReturnType<typeof get>['design']>) => void }) {
  const [c, setC] = useState(from);
  return <FillPanel value={c} onChange={(to) => { if (typeof to !== 'string' || !to) return; change((d) => replaceColor(d, c, to)); setC(to.slice(0, 7)); }} />;
}

function Backdrop() {
  const page = use((s) => s.design!.pages[s.page]), [seed, setSeed] = useState(1), many = use((s) => s.design!.pages.length > 1), put = (p: Partial<Page>, key?: string) => editPage((x) => ({ ...x, ...p }), key);
  return (
    <div className="panel-body">
      {page.bgImage && <Section title="Picture"><Slider label="Opacity" value={page.bgImage.opacity * 100} unit="%" onChange={(v) => put({ bgImage: { ...page.bgImage!, opacity: v / 100 } }, 'bg-opacity')} /><div className="buttons left"><Btn icon="crop" onClick={fromBackground}>Take it out to edit</Btn><Btn icon="trash" onClick={() => put({ bgImage: undefined })}>Remove</Btn></div></Section>}
      <Section title="Color"><FillPanel value={page.bg} gradient none onChange={(bg) => put({ bg }, 'bg')} /></Section>
      <Section title="Textures" end={<Btn icon="arrows-shuffle" size={16} label="Other versions" onClick={() => setSeed((s) => s + 1)} />}><Tiles>{Object.entries(TEXTURES).filter(([, t]) => t.group !== 'Scenes').map(([id, t]) => { const src = textureSrc(id, seed); return <TileButton key={id} name={t.name} size={74} tile={textureTile(src)} item={{ src }} add={() => put({ bgImage: { src, crop: cropFor(src), opacity: 1 } })} />; })}</Tiles></Section>
      <Btn kind="soft" icon="photo-up" className="full" onClick={() => void pickFiles(PICTURES, false).then((f) => addFiles(f)).then(([a]) => { if (a) put({ bgImage: { src: a.id, crop: cropFor(a.id), opacity: 1 } }); }).catch(oops)}>Use your own picture</Btn>
      {many && <Btn icon="copy" className="full" onClick={() => { edit((d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, bg: page.bg, bgImage: page.bgImage })) })); say('Same backdrop on every page'); }}>Same on every page</Btn>}
    </div>
  );
}
const cropFor = (src: string) => { const d = get().design!, a = assetOf(src), r = a ? a.w / a.h : 1, k = d.w / d.h, w = Math.min(1, k / r), h = Math.min(1, r / k); return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }; };

// ---------------------------------------------------------------- brand kits

function Brands() {
  useSettings();
  const b = brand(), all = brands(), files = useSyncExternalStore(onAssets, allAssets), [color, setColor] = useState('#0e7c66');
  const fonts = (part: 'head' | 'body') => (font: string) => { const pair = b.pair ?? { name: b.name, head: PAIRS[2].head, body: PAIRS[2].body }; void patchBrand({ pair: { ...pair, [part]: { font, weight: part === 'head' ? 700 : 400 } }, fonts: [...new Set([font, ...b.fonts])].slice(0, 12) }); };
  return (
    <div className="panel-body">
      <div className="inline"><Pick label="Brand kit" value={b.id} options={all.map((x) => [x.id, x.name] as const)} onChange={(id) => void saveSetting('brand', id)} /><Btn icon="pencil" label="Rename" onClick={() => void ask({ title: 'Name of the brand', input: b.name, ok: 'Rename' }).then((name) => { if (name) void patchBrand({ name }); })} /><Btn icon="plus" label="New brand kit" onClick={() => void ask({ title: 'New brand kit', input: 'New brand', ok: 'Create' }).then((name) => { if (name) void addBrand(name); })} />{all.length > 1 && <Btn icon="trash" label="Delete this brand kit" onClick={() => void ask({ title: `Delete “${b.name}”?`, text: 'Designs that use its colors and fonts do not change.', ok: 'Delete', danger: true }).then((y) => { if (y) void removeBrand(); })} />}</div>
      <Btn kind="main" className="full" icon="brush" disabled={b.colors.length < 2 && !b.pair} onClick={() => edit((d) => { let n = d; if (b.colors.length > 1) n = applyPalette(n, b.colors); if (b.pair) n = applyFonts(n, b.pair); return settled(n); })}>Dress this design in the brand</Btn>
      <Section title="Colors">
        <div className="swatches big"><div>{b.colors.map((c) => <button type="button" key={c} style={{ '--c': c } as React.CSSProperties} title={`Remove ${c}`} aria-label={`Remove ${c}`} onClick={() => void patchBrand({ colors: b.colors.filter((x) => x !== c) })} />)}</div></div>
        <div className="buttons left"><Drop className="wide" button={(open) => <Btn icon="plus" kind="soft" onClick={open}>Add a color</Btn>}>{(close) => <><FillPanel value={color} onChange={(c) => typeof c === 'string' && setColor(c)} /><Btn kind="main" className="full" onClick={() => { void patchBrand({ colors: [...new Set([...b.colors, color])] }); close(); }}>Keep this color</Btn></>}</Drop><Btn icon="color-swatch" onClick={() => void patchBrand({ colors: [...new Set([...b.colors, ...colorsOf(get().design!.pages).slice(0, 6)])] })}>From this design</Btn></div>
      </Section>
      <Section title="Fonts">{(['head', 'body'] as const).map((part) => <Drop key={part} className="wide" button={(open) => <button type="button" className="font-button" onClick={open}><small>{part === 'head' ? 'Titles' : 'Text'}</small><span style={{ fontFamily: `"${b.pair?.[part].font}"` }}>{b.pair?.[part].font ?? 'Choose'}</span><Icon n="chevron-down" size={14} /></button>}>{(close) => <FontList value={b.pair?.[part].font} onPick={(f) => { fonts(part)(f); close(); }} />}</Drop>)}</Section>
      <Section title="Logos">
        <Tiles>{b.logos.map((id) => files.find((a) => a.id === id)).filter((a): a is Asset => !!a).map((a) => <div key={a.id} className="asset"><TileButton name={a.name} tile={assetTile(a)} size={74} add={() => placeAsset(a)} item={{ asset: a.id }} /><Btn icon="x" size={14} label="Remove from the kit" onClick={() => void patchBrand({ logos: b.logos.filter((x) => x !== a.id) })} /></div>)}</Tiles>
        <Btn kind="soft" icon="upload" onClick={() => void pickFiles(PICTURES).then((f) => addFiles(f)).then((a) => { if (a.length) void patchBrand({ logos: [...new Set([...b.logos, ...a.map((x) => x.id)])] }); }).catch(oops)}>Add a logo</Btn>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- layers

const KIND_ICON: Record<El['type'], string> = { text: 'typography', shape: 'square', image: 'photo', video: 'video', line: 'line', draw: 'scribble', graphic: 'mood-smile', grid: 'layout-grid', table: 'table', chart: 'chart-bar' };
function Layers() {
  const els = use((s) => s.design!.pages[s.page].els), sel = use((s) => s.sel), [over, setOver] = useState<{ id: string; above: boolean } | null>(null), from = useRef('');
  return (
    <div className="panel-body layers">
      {!els.length && <p className="empty">This page is empty.</p>}
      {[...els].reverse().map((e) => (
        <div key={e.id} draggable className={`layer ${sel.includes(e.id) ? 'on' : ''} ${e.hidden ? 'off' : ''} ${e.groups?.length ? 'grouped' : ''} ${over?.id === e.id ? (over.above ? 'above' : 'below') : ''}`} style={{ paddingLeft: 6 + (e.groups?.length ?? 0) * 12 }}
          onDragStart={(ev) => { from.current = e.id; ev.dataTransfer.effectAllowed = 'move'; }} onDragOver={(ev) => { ev.preventDefault(); const r = ev.currentTarget.getBoundingClientRect(); setOver({ id: e.id, above: ev.clientY < r.top + r.height / 2 }); }} onDragEnd={() => setOver(null)}
          onDrop={(ev) => { ev.preventDefault(); if (over && from.current && from.current !== e.id) moveLayer(from.current, e.id, over.above); from.current = ''; setOver(null); }}
          onClick={(ev) => select(ev.shiftKey || ev.ctrlKey ? (sel.includes(e.id) ? sel.filter((x) => x !== e.id) : [...sel, e.id]) : [e.id])}
          onDoubleClick={() => void ask({ title: 'Name of the layer', input: nameOf(e), ok: 'Rename' }).then((name) => { if (name !== null) patchEls([e.id], (x) => ({ ...x, name: name.trim() || undefined })); })}>
          <Icon n={KIND_ICON[e.type]} size={16} /><span>{e.type === 'text' ? plain(bodyOf(e)!).slice(0, 60) || 'Text' : nameOf(e)}</span>
          <Btn icon={e.hidden ? 'eye-off' : 'eye'} size={15} label={e.hidden ? 'Show' : 'Hide'} onClick={(ev) => { ev.stopPropagation(); patchEls([e.id], (x) => ({ ...x, hidden: !x.hidden || undefined })); }} />
          <Btn icon={e.locked ? 'lock' : 'lock-open'} size={15} label={e.locked ? 'Unlock' : 'Lock'} onClick={(ev) => { ev.stopPropagation(); patchEls([e.id], (x) => ({ ...x, locked: !x.locked || undefined })); }} />
        </div>))}
    </div>
  );
}
