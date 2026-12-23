// Bundled fonts, fonts the user adds, and fonts of this computer.
import type { CharStyle, Design, El } from '../core/model.ts';
import { cssFont, fontsChanged } from '../core/text.ts';
import list from './fonts.gen.json';

interface File { f: string; s: string; w: string; r?: string; data?: Blob }
export interface Family { family: string; kind: string; weights: number[]; files: File[] }
export const FAMILIES: Family[] = list as Family[];
const ALL = [400, 700];

const subs = new Set<() => void>();
export const onFonts = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
const changed = () => { fontsChanged(); subs.forEach((f) => f()); };

export function installFonts() {
  for (const f of FAMILIES) for (const x of f.files) document.fonts.add(new FontFace(f.family, `url(fonts/${x.f})`, { style: x.s, weight: x.w, unicodeRange: x.r }));
  document.fonts.addEventListener('loadingdone', changed);
}
/** Registers a font file: "Brand-BoldItalic.ttf" is Brand, bold, italic. */
export async function addFont(name: string, data: Blob) {
  const base = name.replace(/\.\w+$/, ''), style = /italic|oblique/i.test(base) ? 'italic' : 'normal', variable = /variable|\[|wght/i.test(base);
  const w = variable ? '100 900' : /black|heavy/i.test(base) ? '900' : /extra.?bold/i.test(base) ? '800' : /semi.?bold|demi/i.test(base) ? '600' : /bold/i.test(base) ? '700' : /medium/i.test(base) ? '500' : /light/i.test(base) ? '300' : '400';
  const family = base.replace(/[\s_-]*(variable\w*|\[.*\]|(extra|semi|demi|ultra)?[\s_-]*(black|heavy|bold|light|medium|regular|italic|oblique|thin|book))+$/gi, '').replace(/[_-]+/g, ' ').trim() || base;
  const face = await new FontFace(family, await data.arrayBuffer(), { style, weight: w }).load();
  document.fonts.add(face);
  let f = FAMILIES.find((x) => x.family === family);
  if (!f) FAMILIES.unshift((f = { family, kind: 'Yours', weights: [], files: [] }));
  f.files.push({ f: name, s: style, w, data });
  f.weights = variable ? [300, 400, 500, 600, 700, 800] : [...new Set([...f.weights, Number(w)])].sort((a, b) => a - b);
  changed();
  return family;
}
/** Fonts installed on this computer (Chromium asks for permission). */
export async function addLocalFonts(): Promise<number> {
  const query = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts;
  if (!query) throw new Error('This browser cannot list the fonts of the computer.');
  const names = [...new Set((await query()).map((f) => f.family))].filter((n) => !FAMILIES.some((f) => f.family === n)).sort();
  FAMILIES.push(...names.map((family) => ({ family, kind: 'This computer', weights: ALL, files: [] })));
  changed();
  return names.length;
}

export function stylesOf(els: El[]): CharStyle[] {
  return els.flatMap((e) => {
    const b = e.type === 'text' ? e.body : e.type === 'shape' ? e.text : undefined;
    if (b) return b.runs.map((r) => ({ ...b.style, ...r.s }));
    return e.type === 'table' || e.type === 'chart' ? [e.style, { ...e.style, weight: 700 }, { ...e.style, weight: 600 }] : [];
  });
}
/** Waits until every font of a design can be drawn. */
export async function fontsReady(d: Pick<Design, 'pages'>) {
  const all = new Set(stylesOf(d.pages.flatMap((p) => p.els)).map((s) => cssFont({ ...s, size: 16 })));
  await Promise.all([...all].map((f) => document.fonts.load(f, 'Aa\u00e9\u0142').catch(() => [])));
}

const base64 = (b: Blob) => new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => fail(r.error); r.readAsDataURL(b); });
export const dataUrl = base64;
/** @font-face rules with the files inside, for exports that must look the same anywhere. */
export async function fontCss(els: El[]): Promise<string> {
  const used = new Map<string, Set<string>>();
  for (const s of stylesOf(els)) { if (!used.has(s.font)) used.set(s.font, new Set()); used.get(s.font)!.add(`${s.italic ? 'italic' : 'normal'} ${s.weight}`); }
  const rules: string[] = [];
  for (const [family, styles] of used) {
    const f = FAMILIES.find((x) => x.family === family);
    if (!f) continue;
    const italics = f.files.some((x) => x.s === 'italic');
    for (const x of f.files) {
      const [lo, hi = lo] = x.w.split(' ').map(Number), wanted = [...styles].some((s) => { const [st, w] = s.split(' '); return (x.s === st || !italics) && (hi > lo || nearest(f, Number(w)) === lo); });
      if (wanted) rules.push(`@font-face{font-family:'${family.replace(/'/g, '')}';font-style:${x.s};font-weight:${x.w};${x.r ? `unicode-range:${x.r};` : ''}src:url(${await base64(x.data ?? (await (await fetch(`fonts/${x.f}`)).blob()))})}`);
    }
  }
  return rules.join('');
}
const nearest = (f: Family, w: number) => f.weights.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), f.weights[0]);
