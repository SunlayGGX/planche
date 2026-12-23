import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pose } from '../src/core/animate.ts';
import { parseNumber, showNumber, ticks } from '../src/core/charts.ts';
import { alignShift, connect, corners, coverCrop, distribute, hit, justified, masonry, resize, rows, scatter, snapBox, turn } from '../src/core/geometry.ts';
import { type TextBody, assetsOf, body, cloneEls, lineEnds, make, newDesign, newPage, plain } from '../src/core/model.ts';
import { cutOut, minCut } from '../src/core/pictures.ts';
import { type Measurer, caretAt, commonStyle, indexAt, layoutText, replaceRange, styleRange } from '../src/core/text.ts';
import { extractPalette, luminance, mergePalettes, parseColor, toHex } from '../src/core/util.ts';

const near = (a: number, b: number, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
/** Every letter is half an em wide. */
const ruler: Measurer = { font: '', letterSpacing: '0px', measureText(t) { const size = Number(/([\d.]+)px/.exec(this.font)![1]); return { width: t.length * (size / 2 + parseFloat(this.letterSpacing)), fontBoundingBoxAscent: size * 0.8, fontBoundingBoxDescent: size * 0.2 } as TextMetrics; } };

test('resizing keeps the opposite corner in place, rotated or not', () => {
  for (const rot of [0, 30, 135]) {
    const e = { x: 10, y: 20, w: 100, h: 50, rot }, r = resize(e, [1, 1], 33, 12, false);
    near(corners(e)[0][0], corners(r)[0][0]); near(corners(e)[0][1], corners(r)[0][1]);
    const k = resize(e, [-1, -1], -20, -5, true);
    near(k.w / k.h, 2); near(corners(e)[2][0], corners(k)[2][0]); near(corners(e)[2][1], corners(k)[2][1]);
  }
  const c = resize({ x: 0, y: 0, w: 10, h: 10, rot: 0 }, [1, 0], 5, 0, false, true);
  near(c.w, 20); near(c.x + c.w / 2, 5);
});

test('snapping picks the nearest target within reach', () => {
  const s = snapBox({ x: 98, y: 300, w: 50, h: 50 }, { x: [100, 500], y: [0] }, 5);
  assert.deepEqual([s.dx, s.dy, s.guides.x, s.guides.y], [2, 0, [100], []]);
});

test('align and distribute', () => {
  assert.deepEqual(alignShift({ x: 5, y: 5, w: 10, h: 10 }, { x: 0, y: 0, w: 100, h: 100 }, 'center'), [40, 0]);
  const b = [{ x: 0, y: 0, w: 10, h: 1 }, { x: 80, y: 0, w: 20, h: 1 }, { x: 12, y: 0, w: 10, h: 1 }];
  assert.deepEqual(distribute(b, 'x'), [0, 0, 28]);
});

test('lines keep their ends when turned, and are hit near their stroke only', () => {
  const l = make.line(100, 0, 0, 0, { color: '#000000', width: 2 }), t = turn(l, 50, 0, 90), { a, b } = lineEnds(t);
  near(a[0], 50); near(a[1], 50); near(b[1], -50);
  assert.ok(hit(l, 50, 2)); assert.ok(!hit(l, 50, 20));
  const elbow = make.line(0, 0, 100, 60, { color: '#000000', width: 2 }, { route: 'elbow' });
  assert.ok(hit(elbow, 50, 30)); assert.ok(!hit(elbow, 25, 40));
});

test('tied lines follow their elements, on the facing sides or the pinned ones', () => {
  const a = make.shape('rect', 0, 0, 10, 10), b = make.shape('rect', 100, 0, 10, 10), l = make.line(0, 0, 1, 1, { color: '#000000', width: 1 }, { from: a.id, to: b.id });
  const ends = (els: ReturnType<typeof connect>) => { const x = els[2]; return x.type === 'line' ? [lineEnds(x).a, lineEnds(x).b] : []; };
  const once = connect([a, b, l]);
  assert.deepEqual(ends(once), [[10, 5], [100, 5]]); assert.equal(connect(once), once);
  assert.deepEqual(ends(connect([a, { ...b, x: 0, y: 100 }, once[2]])), [[5, 10], [5, 100]]);
  assert.deepEqual(ends(connect([a, { ...b, x: 0, y: 100 }, { ...once[2], pin: true } as typeof l])), [[10, 5], [0, 105]]);
  assert.deepEqual(ends(connect([a, make.shape('rect', 9, 9, 1, 1), once[2]])), [[10, 5], [100, 5]]);
});

test('picture layouts fill the box exactly, without overlap', () => {
  const aspects = [1.5, 0.7, 1, 1.8, 0.66, 1.2, 1];
  for (const cells of [justified(aspects, 1200, 900), masonry(aspects, 1200, 900, 3), rows([2, [1, 1]], [1, [1, 2, 1]])]) {
    near(cells.reduce((s, c) => s + c.w * c.h, 0), 1, 1e-6);
    for (const c of cells) assert.ok(c.x >= -1e-9 && c.y >= -1e-9 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9);
  }
  assert.equal(justified(aspects, 1200, 900).length, 7);
  for (const b of scatter(aspects, 1200, 900, 3)) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 1200.01 && b.y + b.h <= 900.01);
});

test('cover crop fills the box and keeps the zoom', () => {
  assert.deepEqual(coverCrop(2, 100, 100), { x: 0.25, y: 0, w: 0.5, h: 1 });
  const z = coverCrop(2, 100, 100, { x: 0, y: 0, w: 0.25, h: 0.5 });
  near(z.w, 0.25); near(z.x, 0);
});

test('text wraps at words, breaks long words, and keeps every character reachable', () => {
  const b = body('one two three', { size: 20 }), l = layoutText(ruler, b, 75);
  assert.deepEqual(l.lines.map((n) => plain(b).slice(n.from, n.to)), ['one two ', 'three']);
  assert.deepEqual(layoutText(ruler, body('abcdefghij', { size: 20 }), 45).lines.map((n) => n.segs[0].text), ['abcd', 'efgh', 'ij']);
  assert.equal(layoutText(ruler, body('a\n\nb'), 500).lines.length, 3);
  for (let i = 0; i <= 13; i++) { const c = caretAt(ruler, b, l, i); if (i !== 8 && i !== 7) assert.equal(indexAt(ruler, b, l, c.x + 0.1, c.y + 1), i); }
  near(caretAt(ruler, b, l, 13).x, 50);
});

test('right, center and justify use the visible width', () => {
  const l = (align: TextBody['align']) => layoutText(ruler, body('aa bb cc', { size: 20 }, { align }), 60).lines;
  near(l('right')[0].x, 10); near(l('center')[0].x, 5);
  const j = l('justify')[0]; near(j.segs.at(-1)!.x + j.segs.at(-1)!.w, 60); near(l('justify')[1].x, 0);
});

test('styles on part of a text survive edits around them', () => {
  let b = styleRange(body('hello world'), 6, 11, { weight: 700 });
  assert.equal(commonStyle(b).weight, undefined); assert.equal(commonStyle(b, 6, 11).weight, 700);
  b = replaceRange(b, 11, 11, '!'); assert.equal(plain(b), 'hello world!'); assert.equal(commonStyle(b, 6, 12).weight, 700);
  b = replaceRange(b, 0, 6, ''); assert.equal(plain(b), 'world!');
  b = styleRange(b, 0, 6, { weight: 400 }); assert.deepEqual(b.runs, [{ t: 'world!' }]);
  b = replaceRange(b, 0, 6, ''); assert.equal(plain(replaceRange(b, 0, 0, 'x')), 'x');
});

test('copies get new ids, and groups and connectors stay together', () => {
  const a = { ...make.shape('rect', 0, 0, 10, 10), groups: ['g'] }, b = { ...make.shape('rect', 20, 0, 10, 10), groups: ['g'] }, l = make.line(10, 5, 20, 5, { color: '#000000', width: 1 }, { from: a.id, to: b.id });
  const [a2, b2, l2] = cloneEls([a, b, l], 5, 5);
  assert.ok(a2.id !== a.id && a2.groups![0] === b2.groups![0] && a2.groups![0] !== 'g' && a2.x === 5);
  assert.ok(l2.type === 'line' && l2.from === a2.id && l2.to === b2.id);
});

test('assets of a design are listed once', () => {
  const g = make.grid(rows([1, [1, 1]]), 0, 0, 100, 100); g.cells[0].src = 'a:1';
  assert.deepEqual(assetsOf(newDesign('x', 'custom', 100, 100, 'px', [newPage('', [g, make.image('a:1', 0, 0, 1, 1), make.image('', 0, 0, 1, 1)])])), ['a:1']);
});

test('colors: parsing, contrast and palettes from pictures', () => {
  assert.deepEqual(parseColor('#fff'), [255, 255, 255, 1]); assert.equal(toHex(1, 2, 3, 0.5), '#01020380'); near(luminance('#ffffff'), 1);
  const px = new Uint8ClampedArray(4 * 1000).map((_, i) => { const p = i >> 2, c = p < 700 ? [250, 250, 250, 255] : p < 950 ? [20, 60, 90, 255] : [230, 60, 40, 255]; return c[i & 3]; });
  const pal = extractPalette(px, 3).map(parseColor);
  near(pal[0][0], 250, 3); near(pal[1][2], 90, 3); near(pal[2][0], 230, 3);
  assert.deepEqual(mergePalettes([['#ffffff', '#fefefe', '#ff0000'], ['#000000', '#010101']], 3), ['#000000', '#ff0000', '#ffffff']);
});

test('min cut separates two seeds at the weakest edge', () => {
  const s = new Float32Array([9, 0, 0, 0]), t = new Float32Array([0, 0, 0, 9]);
  assert.deepEqual([...minCut(4, 1, s, t, new Float32Array([5, 1, 5, 0]), new Float32Array(4))], [1, 1, 0, 0]);
});

test('background removal keeps a disc on a noisy background', () => {
  const w = 90, h = 80, data = new Uint8ClampedArray(w * h * 4), inside = (x: number, y: number) => Math.hypot(x - 45, y - 40) < 24;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const n = ((x * 7 + y * 13) % 17) - 8; data.set(inside(x, y) ? [200 + n, 70 + n, 40, 255] : [180 + n, 200 + n, 210 + n, 255], i); }
  const m = cutOut({ data, width: w, height: h });
  let wrong = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if ((m[i] === 255) !== inside(x, y)) wrong++;
  assert.ok(wrong < w * h * 0.01, `${wrong} pixels wrong`);
});

test('charts: numbers and axis steps', () => {
  assert.deepEqual(['1,200', '3,5', '12%', '$4.5', 'x'].map(parseNumber), [1200, 3.5, 12, 4.5, 0]);
  assert.deepEqual(ticks(0, 66), [0, 20, 40, 60, 80]); assert.ok(ticks(-3, 9).includes(0) && ticks(-3, 9)[0] <= -3 && ticks(-3, 9).at(-1)! >= 9);
  assert.deepEqual([showNumber(1284), showNumber(12900), showNumber(4.25)], ['1,284', '12.9K', '4.25']);
});

test('animations start hidden, end in place, and leave', () => {
  const e = { ...make.shape('rect', 0, 0, 10, 10), anim: { in: { type: 'fade', dur: 1, delay: 0.5 }, out: { type: 'fade', dur: 1, delay: 0 } } }, p = { dur: 5 };
  assert.equal(pose(e, p, 0.2), null); near(pose(e, p, 2)!.alpha, 1); near(pose(e, p, 1)!.alpha, 0.5); near(pose(e, p, 4.99)!.alpha, 0, 0.05);
  assert.equal(pose({ ...e, start: 2, end: 3 }, p, 3.5), null);
});
