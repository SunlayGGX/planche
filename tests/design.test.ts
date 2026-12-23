// Whole designs: templates, restyling, data merge, SVG output. Needs the bundled fonts (npm run prepare:files).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bounds, touches } from '../src/core/geometry.ts';
import { type El, body, make, newDesign, newPage, plain } from '../src/core/model.ts';
import { type Ctx, drawPage } from '../src/core/paint.ts';
import { applyFonts, applyPalette, colorsOf, fieldsOf, mergeData, parseCsv, replaceColor, replaceText, resizeDesign } from '../src/core/restyle.ts';
import { SvgContext } from '../src/core/svg.ts';
import { fit, layoutText } from '../src/core/text.ts';
import { contrast } from '../src/core/util.ts';
import { COMBOS } from '../src/lib/combos.ts';
import { iconSvg, qrSvg, recolor, svgColors } from '../src/lib/graphics.ts';
import { GRIDS, PAIRS, SIZES, sizeOf } from '../src/lib/library.ts';
import { BOARD_LAYOUTS, makeBoard } from '../src/lib/moodboard.ts';
import { TEMPLATES } from '../src/lib/templates.ts';
import { TEXTURES, parseTexture } from '../src/lib/textures.ts';
import { env, loadFonts } from './node-env.ts';

loadFonts();
const { measure } = env();
const words = (e: El) => (e.type === 'text' ? e.body : undefined);

test('templates: no title breaks inside a word, no text on text, everything they name exists', async () => {
  const bad: string[] = [], families = new Set(JSON.parse((await import('node:fs')).readFileSync('src/lib/fonts.gen.json', 'utf8')).map((f: { family: string }) => f.family));
  for (const t of TEMPLATES) {
    const d = t.make();
    for (const [i, p] of d.pages.entries()) {
      const texts = p.els.filter((e) => e.type === 'text').map((e) => fit(e, measure));
      for (const e of p.els) {
        const b = words(e) ?? (e.type === 'shape' ? e.text : undefined);
        if (b && !families.has(b.style.font)) bad.push(`${t.name}: font ${b.style.font}`);
        if ('src' in e && e.src.startsWith('gen:') && !TEXTURES[parseTexture(e.src).id]) bad.push(`${t.name}: picture ${e.src}`);
        if (e.type === 'graphic' && !(await iconSvg(e.src))) bad.push(`${t.name}: sticker ${e.src}`);
      }
      for (const e of texts) {
        const s = plain(e.body), l = layoutText(measure, e.body, e.w);
        for (const line of l.lines) if (line.from > 0 && /\S/.test(s[line.from - 1]) && /\S/.test(s[line.from] ?? '')) bad.push(`${t.name} ${i + 1}: "${s}" breaks inside a word`);
        if (e.y + e.h > d.h + 2 || e.x < -2 || e.x + e.w > d.w + 2) bad.push(`${t.name} ${i + 1}: "${s}" leaves the page`);
      }
      const ink = texts.flatMap((e) => (e.curve || e.rot ? [] : layoutText(measure, e.body, e.w).lines.filter((n) => n.w > 1).map((n) => ({ id: e.id, t: plain(e.body), x: e.x + n.x, y: e.y + n.y + n.h * 0.2, w: n.w, h: n.h * 0.6 }))));
      ink.forEach((a, k) => ink.slice(k + 1).forEach((b) => { if (a.id !== b.id && touches(a, b)) bad.push(`${t.name} ${i + 1}: "${a.t}" on "${b.t}"`); }));
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(TEMPLATES.length >= 30 && TEMPLATES.filter((t) => t.kind.startsWith('moodboard')).length >= 6);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
});

test('text pieces: every line fits its box', () => {
  for (const p of COMBOS) for (const e of p.els()) if (e.type === 'text') assert.equal(layoutText(measure, e.body, e.w).lines.length, plain(e.body).split('\n').length, `${p.name}: ${plain(e.body)}`);
});

test('library: sizes are unique and picture grids fill their box', () => {
  assert.equal(new Set(SIZES.map((s) => s.id)).size, SIZES.length);
  for (const g of GRIDS) assert.ok(Math.abs(g.cells.reduce((s, c) => s + c.w * c.h, 0) - 1) < 1e-6, g.name);
});

test('palette: page stays the page, text stays readable, one color can be swapped', () => {
  const d = TEMPLATES.find((t) => t.name === 'Field report')!.make(), pal = ['#101820', '#f2aa4c', '#e94f37', '#f6f7eb'];
  const p = applyPalette(d, pal).pages[1], t = p.els.find((e) => e.type === 'text')!;
  assert.ok(pal.includes(p.bg as string)); assert.ok(contrast(words(t)!.style.color, p.bg as string) >= 3);
  assert.ok(colorsOf(replaceColor(d, '#2f7d78', '#ff0000').pages).includes('#ff0000'));
});

test('fonts: titles and small text take different fonts', () => {
  const d = applyFonts(TEMPLATES.find((t) => t.name === 'Field report')!.make(), PAIRS[1]), all = d.pages[0].els.flatMap((e) => (e.type === 'text' ? [e.body.style] : []));
  const big = all.reduce((a, b) => (b.size > a.size ? b : a)), small = all.reduce((a, b) => (b.size < a.size ? b : a));
  assert.deepEqual([big.font, small.font], [PAIRS[1].head.font, PAIRS[1].body.font]);
});

test('resizing keeps full-bleed pictures full-bleed and everything else inside', () => {
  const d = newDesign('x', 'square', 100, 100, 'px', [newPage('#ffffff', [make.image('gen:sea:1', 0, 0, 100, 100), make.text('Hi', 10, 10, 50, { size: 10 })])]), r = resizeDesign(d, 100, 300), [a, b] = r.pages[0].els;
  assert.deepEqual([a.x, a.y, a.w, a.h], [0, 0, 100, 300]); assert.ok(b.y > 100 && b.y < 200);
});

test('bulk create fills {{fields}} and keeps their style', () => {
  const t = make.text('', 0, 0, 100); t.body = { ...t.body, runs: [{ t: 'Hello ' }, { t: '{{Name}}', s: { weight: 700 } }, { t: '!' }] };
  const d = newDesign('x', 'square', 100, 100, 'px', [newPage('#ffffff', [t])]);
  assert.deepEqual(fieldsOf(d), ['Name']);
  const pages = mergeData(d, parseCsv('name;city\r\n"Zoé; the first";Lyon\r\n\r\nMax;Oslo\r\n'));
  assert.deepEqual(pages.map((p) => plain(words(p.els[0])!)), ['Hello Zoé; the first!', 'Hello Max!']);
  assert.equal(words(pages[1].els[0])!.runs[1].s!.weight, 700);
  const r = replaceText(d, 'HELLO', 'Bye', false); assert.equal(r.count, 1); assert.equal(plain(words(r.design.pages[0].els[0])!), 'Bye {{Name}}!');
});

test('pasted tables: tabs, quotes and uneven rows', () => {
  assert.deepEqual(parseCsv('a\tb\n1\t"2 ""x"""\n3'), [['a', 'b'], ['1', '2 "x"'], ['3', '']]);
});

test('SVG output: text stays text, tags balance, nothing undefined', () => {
  for (const t of TEMPLATES) for (const p of t.make().pages) {
    const c = new SvgContext(measure), d = t.make();
    drawPage(c as unknown as Ctx, p, d.w, d.h, { ...env(), picture: () => null });
    const svg = c.toString(d.w, d.h);
    for (const tag of ['g', 'clipPath', 'filter', 'linearGradient', 'text']) assert.equal((svg.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length, (svg.match(new RegExp(`</${tag}>`, 'g')) ?? []).length, `${t.name}: ${tag}`);
    assert.ok(!/NaN|undefined|Infinity/.test(svg), t.name);
  }
});

test('stickers recolor, QR codes are drawn', async () => {
  const svg = (await iconSvg('icon:anchor'))!;
  assert.ok(recolor(svg, { '#1d1f1e': '#ff0000' }).includes('#ff0000')); assert.deepEqual(svgColors('<a fill="#FFF" stroke="#ffffff"/>'), ['#ffffff']);
  assert.ok(qrSvg('https://example.com/é').length > 500); assert.equal(await iconSvg('icon:no-such-icon'), undefined);
});

test('sizes: every template kind is a known format', () => { for (const t of TEMPLATES) assert.equal(sizeOf(t.kind).id, t.kind); assert.ok(bounds([make.shape('rect', 0, 0, 5, 5)]).w === 5 && body('x').runs.length === 1); });

test('moodboard maker: every layout keeps all pictures on the page, and shows every color', () => {
  for (const [layout] of BOARD_LAYOUTS) for (const n of [1, 2, 3, 5, 8, 13]) for (const [w, h] of [[1920, 1280], [1080, 1920]]) {
    const colors = ['#112233', '#c8553d', '#f3e6d8'], p = makeBoard({ w, h, layout, pictures: Array.from({ length: n }, (_, i) => ({ src: `gen:sea:${i}`, aspect: [1.5, 0.7, 1, 2.2][i % 4] })), gap: 10, radius: 0, title: 'A board', note: 'Calm', colors, swatches: 'strip', bg: '#ffffff', fonts: PAIRS[0], seed: 4 });
    const shown = p.els.flatMap((e) => (e.type === 'image' ? [e.src] : e.type === 'grid' ? e.cells.map((c) => c.src) : []));
    assert.equal(new Set(shown).size, n, layout);
    for (const e of p.els) if (e.type !== 'text') { const b = bounds([{ ...e, rot: 0 }]); assert.ok(b.x > -w * 0.03 && b.y > -h * 0.03 && b.x + b.w < w * 1.03 && b.y + b.h < h * 1.03, `${layout} ${n}: ${e.type}`); }
    assert.deepEqual(p.els.filter((e) => e.type === 'shape' && e.shape === 'rect').map((e) => (e as { fill: string }).fill), colors);
  }
});
