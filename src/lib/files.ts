// .planche files: a zip with one or more designs and every picture, sound and font they use.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { type Design, type El, type Page, assetsOf, newDesign } from '../core/model.ts';
import { type Asset, addAsset, allAssets, assetOf } from './assets.ts';
import { db } from './db.ts';
import { FAMILIES, stylesOf } from './fonts.ts';

type Meta = Pick<Asset, 'id' | 'name' | 'type' | 'credit' | 'made'>;

export async function packDesigns(designs: Design[]): Promise<Blob> {
  const fonts = new Set(designs.flatMap((d) => stylesOf(d.pages.flatMap((p) => p.els)).map((s) => s.font))), own = new Set(FAMILIES.filter((f) => fonts.has(f.family)).flatMap((f) => f.files.filter((x) => x.data).map((x) => x.f)));
  const used = [...new Set(designs.flatMap(assetsOf))].map(assetOf).concat(allAssets().filter((a) => a.kind === 'font' && own.has(a.name))).filter((a): a is Asset => !!a);
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = { 'design.json': [strToU8(JSON.stringify({ app: 'planche', format: 1, designs })), { level: 6 }], 'assets.json': [strToU8(JSON.stringify(used.map(({ id, name, type, credit, made }): Meta => ({ id, name, type, credit, made })))), { level: 6 }] };
  for (const a of used) files[`assets/${a.id.slice(2)}`] = [new Uint8Array(await a.blob.arrayBuffer()), { level: 0 }]; // already compressed
  return new Blob([zipSync(files) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

/** Points every picture, video and sound of a design to another source. */
export function mapSources(d: Design, f: (src: string) => string): Design {
  const el = (e: El): El => (e.type === 'grid' ? { ...e, cells: e.cells.map((c) => ({ ...c, src: f(c.src) })) } : 'src' in e ? { ...e, src: f(e.src) } : e);
  return { ...d, audio: d.audio.map((a) => ({ ...a, src: f(a.src) })), pages: d.pages.map((p): Page => ({ ...p, bgImage: p.bgImage && { ...p.bgImage, src: f(p.bgImage.src) }, els: p.els.map(el) })) };
}

const TYPES = new Set(['text', 'shape', 'image', 'video', 'line', 'draw', 'graphic', 'grid', 'table', 'chart']);
const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : or);
/** Files come from anywhere: keep only what has the shape of a design. */
export function checkDesign(raw: unknown): Design {
  const d = raw as Design;
  if (!d || typeof d !== 'object' || !Array.isArray(d.pages) || !d.pages.length) throw new Error('This file does not hold a Planche design.');
  const base = newDesign(String(d.name ?? 'Design').slice(0, 200), String(d.kind ?? 'custom'), num(d.w, 8, 20000, 1080), num(d.h, 8, 20000, 1080), ['px', 'mm', 'cm', 'in'].includes(d.unit) ? d.unit : 'px');
  const pages = d.pages.filter((p) => p && Array.isArray(p.els)).map((p, i) => ({ ...p, id: String(p.id ?? i), dur: num(p.dur, 0.1, 3600, 5), els: p.els.filter((e) => e && TYPES.has(e.type) && typeof e.id === 'string' && [e.x, e.y, e.w, e.h].every(Number.isFinite)).map((e) => ({ ...e, rot: num(e.rot, -1e6, 1e6, 0), opacity: num(e.opacity, 0, 1, 1) })) }));
  if (!pages.length) throw new Error('This file does not hold a Planche design.');
  return { ...base, pages, audio: Array.isArray(d.audio) ? d.audio : [], guides: { x: [...(d.guides?.x ?? [])].filter(Number.isFinite), y: [...(d.guides?.y ?? [])].filter(Number.isFinite) }, comments: Array.isArray(d.comments) ? d.comments : [], template: d.template };
}

/** Adds the designs of a file as new ones; nothing that exists is replaced. */
export async function importDesigns(data: Blob): Promise<Design[]> {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(new Uint8Array(await data.arrayBuffer())); } catch { throw new Error('This file is damaged, or is not a Planche file.'); }
  if (!files['design.json']) throw new Error('This file does not hold a Planche design.');
  const head = JSON.parse(strFromU8(files['design.json'])) as { format: number; designs: unknown[] }, metas = JSON.parse(strFromU8(files['assets.json'] ?? strToU8('[]'))) as Meta[], ids = new Map<string, string>();
  if (head.format > 1) throw new Error('This file was made with a newer version of Planche. Update the app to open it.');
  for (const m of metas) {
    const bytes = files[`assets/${m.id.slice(2)}`];
    if (bytes) ids.set(m.id, (await addAsset(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: m.type }), m.name, { credit: m.credit, made: m.made })).id);
  }
  const out = head.designs.map(checkDesign).map((d) => mapSources(d, (s) => ids.get(s) ?? s));
  for (const d of out) await db.put('designs', d);
  return out;
}
