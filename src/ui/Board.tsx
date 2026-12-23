// Moodboard maker: choose pictures, get a finished board.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { newPage } from '../core/model.ts';
import { luminance, mix } from '../core/util.ts';
import { addFiles } from '../lib/actions.ts';
import { allAssets, aspectOf, assetOf, onAssets, paletteOf } from '../lib/assets.ts';
import { PAIRS } from '../lib/library.ts';
import { BOARD_LAYOUTS, type BoardLayout, boardColors, makeBoard } from '../lib/moodboard.ts';
import { edit, get, set, settled, use } from '../lib/store.ts';
import { textureSrc } from '../lib/textures.ts';
import { Btn, Choice, PICTURES, Pick, Section, Slider, oops, pickFiles } from './bits.tsx';
import { ColorButton } from './color.tsx';
import { Thumb, TileView, assetTile, textureTile } from './Thumb.tsx';

interface Draft { pictures: string[]; layout: BoardLayout; gap: number; radius: number; title: string; note: string; swatches: 'strip' | 'dots' | 'none'; bg: string; pair: string; seed: number }
// Kept while the app runs, so closing the panel loses nothing.
let draft: Draft = { pictures: [], layout: 'rows', gap: 10, radius: 0, title: 'My moodboard', note: '', swatches: 'strip', bg: '#ffffff', pair: PAIRS[0].name, seed: 1 };
/** Starts a board from pictures chosen elsewhere. */
export const startBoard = (pictures: string[]) => { draft = { ...draft, pictures }; };

const MATERIALS = ['still', 'arcade', 'foliage', 'sea', 'plaster', 'wood', 'linen', 'terrazzo', 'marble', 'drape', 'tiles', 'cutouts'].map((id) => textureSrc(id, 3));

export function Board() {
  const w = use((s) => s.design!.w), h = use((s) => s.design!.h), files = useSyncExternalStore(onAssets, allAssets), [d, setD] = useState(draft), [found, setFound] = useState<Record<string, string[]>>({});
  const put = (p: Partial<Draft>) => setD((o) => (draft = { ...o, ...p })), toggle = (src: string) => put({ pictures: d.pictures.includes(src) ? d.pictures.filter((x) => x !== src) : [...d.pictures, src] });
  useEffect(() => { let on = true; for (const src of d.pictures) if (!found[src]) void paletteOf(src).then((c) => { if (on) setFound((f) => ({ ...f, [src]: c })); }).catch(() => {}); return () => { on = false; }; }, [d.pictures]);
  const colors = useMemo(() => boardColors(d.pictures.map((p) => found[p] ?? []), 6), [found, d.pictures]);
  const page = useMemo(() => (d.pictures.length ? makeBoard({ ...d, w, h, pictures: d.pictures.map((src) => ({ src, aspect: assetOf(src) ? aspectOf(src) : [1.4, 0.75, 1][src.length % 3] })), colors, fonts: PAIRS.find((p) => p.name === d.pair) ?? PAIRS[0] }) : newPage(d.bg)), [d, colors, w, h]);
  const use2 = (replace: boolean) => { edit((x) => { const at = get().page; return settled({ ...x, pages: [...x.pages.slice(0, replace ? at : at + 1), { ...page, els: page.els.map((e) => ({ ...e })) }, ...x.pages.slice(at + 1)] }); }); set({ page: get().page + (replace ? 0 : 1), sel: [], cell: null, crop: null, caret: null }); put({ seed: d.seed + 1 }); };
  const pictures = files.filter((a) => a.kind === 'image').slice(0, 60), empty = use((s) => !s.design!.pages[s.page].els.length);
  return (
    <div className="panel-body">
      {d.pictures.length > 0 && <div className="board-preview"><Thumb page={page} w={w} h={h} width={Math.min(255, (300 * w) / h)} /></div>}
      {d.pictures.length > 0 && <div className="buttons left"><Btn kind="main" icon="check" onClick={() => use2(empty)}>{empty ? 'Make this board' : 'Add as a page'}</Btn>{!empty && <Btn kind="soft" onClick={() => use2(true)}>Replace page</Btn>}<Btn icon="arrows-shuffle" label="Shuffle the pictures" onClick={() => { const p = [...d.pictures]; for (let i = p.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [p[i], p[k]] = [p[k], p[i]]; } put({ pictures: p, seed: d.seed + 1 }); }} /></div>}
      <Btn kind={d.pictures.length ? 'soft' : 'main'} className="full" icon="photo-plus" onClick={() => void pickFiles(PICTURES).then((f) => addFiles(f)).then((a) => put({ pictures: [...new Set([...d.pictures, ...a.filter((x) => x.kind === 'image').map((x) => x.id)])] })).catch(oops)}>Add your pictures</Btn>
      {!d.pictures.length && <p className="hint">Choose pictures below or add your own. Planche lays them out, and picks the colors that sum them up.</p>}
      {pictures.length > 0 && <Section title="Your pictures"><div className="picks">{pictures.map((a) => <button type="button" key={a.id} className={d.pictures.includes(a.id) ? 'on' : ''} aria-pressed={d.pictures.includes(a.id)} aria-label={a.name} title={a.name} onClick={() => toggle(a.id)}><TileView tile={assetTile(a)} size={62} />{d.pictures.includes(a.id) && <b>{d.pictures.indexOf(a.id) + 1}</b>}</button>)}</div></Section>}
      <Section title="Materials and scenes" shut={pictures.length > 0}><div className="picks">{MATERIALS.map((src) => <button type="button" key={src} className={d.pictures.includes(src) ? 'on' : ''} aria-pressed={d.pictures.includes(src)} aria-label={src.split(':')[1]} onClick={() => toggle(src)}><TileView tile={textureTile(src)} size={62} />{d.pictures.includes(src) && <b>{d.pictures.indexOf(src) + 1}</b>}</button>)}</div></Section>
      <Section title="Layout">
        <Choice label="Layout" value={d.layout} options={BOARD_LAYOUTS.map(([v, name]) => ({ v, name }))} onChange={(layout) => put({ layout, seed: d.seed + 1 })} />
        <Slider label="Space" value={d.gap} max={40} onChange={(gap) => put({ gap })} /><Slider label="Round corners" value={d.radius} max={40} onChange={(radius) => put({ radius })} />
        <div className="row"><span className="row-label">Paper</span><ColorButton label="Color of the paper" value={d.bg} onChange={(c) => typeof c === 'string' && put({ bg: c })} />{colors.length > 0 && [colors.at(-1)!, mix(colors.at(-1)!, '#ffffff', 0.7), colors[0]].map((c) => <button type="button" key={c} className="dot" style={{ background: c }} aria-label={`Paper ${c}`} onClick={() => put({ bg: c })} />)}</div>
      </Section>
      <Section title="Words">
        <input className="text" aria-label="Title of the board" placeholder="Title" value={d.title} onChange={(e) => put({ title: e.target.value })} /><input className="text" aria-label="Note" placeholder="A short note (optional)" value={d.note} onChange={(e) => put({ note: e.target.value })} />
        <Pick label="Fonts" value={d.pair} options={PAIRS.map((p) => [p.name, `${p.name}: ${p.head.font}`] as const)} onChange={(pair) => put({ pair })} />
      </Section>
      <Section title="Colors found in the pictures"><Choice label="Swatches" value={d.swatches} options={[{ v: 'strip', name: 'Strip' }, { v: 'dots', name: 'Dots' }, { v: 'none', name: 'Hidden' }]} onChange={(swatches) => put({ swatches })} />{colors.length > 0 && <div className="strip">{colors.map((c) => <i key={c} style={{ background: c, color: luminance(c) > 0.4 ? '#1d1f1e' : '#ffffff' }}>{c.slice(1)}</i>)}</div>}</Section>
    </div>
  );
}
