// Contact sheets without a browser, to check artwork by eye.
// Usage: node scripts/preview.ts textures|shapes|charts|effects|templates [out.png] [filter]
import { writeFileSync } from 'node:fs';
import { CHARTS, CHART_COLORS, SAMPLE } from '../src/core/charts.ts';
import { type El, make, newPage } from '../src/core/model.ts';
import { TEXT_EFFECTS } from '../src/core/paint.ts';
import { FRAMES, SHAPES } from '../src/core/shapes.ts';
import { TEXTURES, textureSrc } from '../src/lib/textures.ts';
import { render } from '../tests/node-env.ts';

const [what = 'textures', out = 'release/preview.png', filter = ''] = process.argv.slice(2);
const sheet = async (tiles: ((x: number, y: number) => El[])[], cell: [number, number], perRow: number, bg = '#ffffff') => {
  const W = perRow * cell[0], H = Math.ceil(tiles.length / perRow) * cell[1], els = tiles.flatMap((t, i) => t((i % perRow) * cell[0], Math.floor(i / perRow) * cell[1]));
  writeFileSync(out, await render({ w: W, h: H, pages: [newPage(bg, els)] }, 0, Math.min(1800, W)));
};
const label = (t: string, x: number, y: number, w: number) => make.text(t, x, y, w, { size: 13 }, { align: 'center' });
if (what === 'textures') await sheet(Object.entries(TEXTURES).map(([id, t]) => (x, y) => [make.image(textureSrc(id, 2), x + 5, y + 5, 230, 230), label(t.name, x, y + 238, 240)]), [240, 260], 7);
if (what === 'shapes') await sheet([
  ...Object.entries(SHAPES).map(([id, s]) => (x: number, y: number) => { const a = s.aspect ?? 1, w = Math.min(110, 110 * a), h = w / a; return [make.shape(id, x + 70 - w / 2, y + 65 - h / 2, w, h, '#0e7c66', { text: { ...make.text('Ab', 0, 0, 1, { size: 15, color: '#ffffff' }, { align: 'center' }).body } }), label(id, x, y + 126, 140)]; }),
  ...Object.entries(FRAMES).map(([id, f]) => (x: number, y: number) => { const w = Math.min(110, 110 * f.aspect); return [make.image(textureSrc('dunes', 4), x + 70 - w / 2, y + 65 - w / f.aspect / 2, w, w / f.aspect, { frame: id, shadow: { x: 0, y: 3, blur: 8, color: '#00000055' } }), label(id, x, y + 126, 140)]; }),
], [140, 150], 12, '#eceee9');
if (what === 'charts') await sheet(CHARTS.map(([id, name]) => (x, y) => [make.chart(id, id === 'gauge' ? [['', 'Done'], ['Budget used', '64']] : SAMPLE, x + 20, y + 20, 400, 260, CHART_COLORS, { size: 14 }), label(name, x, y + 290, 440)].map((e) => (e.type === 'chart' ? { ...e, labels: true } : e))), [440, 320], 4);
if (what === 'effects') await sheet([...TEXT_EFFECTS.map((f) => (x: number, y: number) => [{ ...make.text('Planche', x + 20, y + 30, 300, { size: 64, weight: 800, font: 'Bricolage Grotesque', color: f.id === 'outline' ? '#0e7c66' : '#1d1f1e' }), effect: f.preset }, label(f.name, x, y + 130, 340)]), ...[60, -60, 100].map((k) => (x: number, y: number) => [{ ...make.text('Around the corner', x + 60, y + 10, 200, { size: 26, weight: 700, font: 'Syne' }), curve: k }, label(`curve ${k}`, x, y + 130, 340)])], [340, 160], 4, '#e8eae4');
if (what === 'templates') {
  const { TEMPLATES } = await import('../src/lib/templates.ts');
  const { loadImage } = await import('@napi-rs/canvas'), { canvas } = await import('../tests/node-env.ts');
  const pages = TEMPLATES.filter((t) => !filter || `${t.kind} ${t.name}`.toLowerCase().includes(filter.toLowerCase())).flatMap((t) => { const d = t.make(); return d.pages.map((_, i) => ({ d, i, name: `${t.name}${i ? ` ${i + 1}` : ''}` })); });
  const per = Math.min(filter ? 4 : 7, pages.length), cw = Math.floor(1800 / per), c = canvas(1800, Math.ceil(pages.length / per) * cw);
  c.fillStyle = '#d9dcd5'; c.fillRect(0, 0, 1800, c.canvas.height);
  for (const [n, { d, i, name }] of pages.entries()) { const k = (cw - 24) / Math.max(d.w, d.h), img = await loadImage(await render(d, i, Math.max(40, Math.round(d.w * k)))), x = (n % per) * cw, y = Math.floor(n / per) * cw; c.drawImage(img as unknown as CanvasImageSource, x + (cw - d.w * k) / 2, y + (cw - 24 - d.h * k) / 2 + 4, d.w * k, d.h * k); c.fillStyle = '#333333'; c.font = '12px "Instrument Sans"'; c.fillText(name, x + 10, y + cw - 6); }
  writeFileSync(out, (c.canvas as unknown as { toBuffer(t: string): Buffer }).toBuffer('image/png'));
}
console.log(out);
