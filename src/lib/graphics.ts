// Icons and stickers. Sources: "icon:<name>" (Tabler, MIT), "emoji:<name>" (Fluent Emoji, MIT), "qr:<text>".
// The two sets are loaded on first use; they are the largest files of the app.
import qrcode from 'qrcode-generator';

interface IconSet { prefix: string; width?: number; height?: number; icons: Record<string, { body: string; width?: number; height?: number }> }
const loaders: Record<string, () => Promise<IconSet>> = {
  icon: async () => (await import('@iconify-json/tabler/icons.json', { with: { type: 'json' } })).default as unknown as IconSet,
  emoji: async () => (await import('@iconify-json/fluent-emoji-flat/icons.json', { with: { type: 'json' } })).default as unknown as IconSet,
};
const sets = new Map<string, Promise<IconSet>>();
export const iconSet = (kind: string) => { if (!sets.has(kind)) sets.set(kind, loaders[kind]()); return sets.get(kind)!; };

export function qrSvg(text: string): string {
  const q = qrcode(0, 'M');
  q.addData(unescape(encodeURIComponent(text || ' '))); // bytes, so accents survive
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) { let w = 1; while (x + w < n && q.isDark(y, x + w)) w++; d += `M${x + 4} ${y + 4}h${w}v1h${-w}z`; x += w; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" width="${n + 8}" height="${n + 8}" shape-rendering="crispEdges"><path fill="#ffffff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#1d1f1e" d="${d}"/></svg>`;
}

/** SVG source of an icon, a sticker or a QR code; undefined for anything else. */
export async function iconSvg(src: string): Promise<string | undefined> {
  const at = src.indexOf(':'), kind = src.slice(0, at), name = src.slice(at + 1);
  if (kind === 'qr') return qrSvg(name);
  if (!loaders[kind]) return undefined;
  const set = await iconSet(kind), icon = set.icons[name];
  if (!icon) return undefined;
  const w = icon.width ?? set.width ?? 24, h = icon.height ?? set.height ?? 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${icon.body.replaceAll('currentColor', '#1d1f1e')}</svg>`;
}

const COLOR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;
const long = (c: string) => (c.length <= 5 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c).toLowerCase();
/** Colors used by an SVG, most used first. */
export function svgColors(svg: string): string[] {
  const n = new Map<string, number>();
  for (const m of svg.match(COLOR) ?? []) n.set(long(m), (n.get(long(m)) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
export const recolor = (svg: string, map?: Record<string, string>) => (map && Object.keys(map).length ? svg.replace(COLOR, (c) => map[long(c)] ?? c) : svg);

/** Removes scripts, event handlers and outside references from an imported SVG: designs are shared as files. */
export function cleanSvg(text: string): string {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement;
  if (root.nodeName !== 'svg' || doc.querySelector('parsererror')) throw new Error('This file is not a valid SVG.');
  for (const e of [...root.querySelectorAll('script,foreignObject,iframe,object,embed,animate[attributeName="href"],set[attributeName="href"]')]) e.remove();
  for (const e of [root, ...root.querySelectorAll('*')]) for (const a of [...e.attributes]) {
    const link = a.name === 'href' || a.name === 'xlink:href';
    if (/^on/i.test(a.name) || (link && !/^(#|data:image\/)/i.test(a.value.trim())) || (!link && /url\(\s*['"]?(?!#|['"]?#)/i.test(a.value))) e.removeAttribute(a.name);
  }
  for (const s of root.querySelectorAll('style')) s.textContent = (s.textContent ?? '').replace(/@import[^;]+;?/gi, '').replace(/url\(\s*['"]?(?!['"]?(?:#|data:))[^)]*\)/gi, 'none');
  const vb = root.getAttribute('viewBox')?.split(/[\s,]+/).map(Number), w = parseFloat(root.getAttribute('width') ?? '') || vb?.[2] || 100, h = parseFloat(root.getAttribute('height') ?? '') || vb?.[3] || 100;
  if (!vb) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  root.setAttribute('width', String(vb?.[2] || w)); root.setAttribute('height', String(vb?.[3] || h));
  return new XMLSerializer().serializeToString(root);
}
