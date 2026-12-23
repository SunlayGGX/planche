// Ready-made designs. Every layout, text and picture here was made for Planche; pictures come from lib/textures.ts.
import { animatePage } from '../core/animate.ts';
import { type Box, cols, coverCrop, rows } from '../core/geometry.ts';
import { type Design, type El, type Fill, type GridEl, type ImageEl, type LineEl, type Page, type ShapeEl, type TextEl, type TextEffect, make, newDesign, newPage } from '../core/model.ts';
import { FRAMES } from '../core/shapes.ts';
import { sizeOf, sizePx } from './library.ts';
import { textureSrc as tx } from './textures.ts';

interface TextOpts { wt?: number; a?: 'left' | 'center' | 'right' | 'justify'; lh?: number; ls?: number; up?: boolean; i?: boolean; u?: boolean; fx?: TextEffect; rot?: number; curve?: number; op?: number; list?: 'bullet' | 'number' }
const T = (t: string, x: number, y: number, w: number, size: number, font: string, color: string, o: TextOpts = {}): TextEl => ({
  ...make.text(t, x, y, w, { font, size, color, weight: o.wt ?? 400, italic: !!o.i, underline: !!o.u }, { align: o.a ?? 'left', lineHeight: o.lh ?? 1.2, spacing: o.ls ?? 0, upper: o.up, list: o.list }),
  h: size * (o.lh ?? 1.2) * t.split('\n').length, rot: o.rot ?? 0, opacity: o.op ?? 1, effect: o.fx, curve: o.curve,
});
const S = (id: string, x: number, y: number, w: number, h: number, fill: Fill, o: Partial<ShapeEl> = {}) => make.shape(id, x, y, w, h, fill, o);
const R = (x: number, y: number, w: number, h: number, fill: Fill, o: Partial<ShapeEl> = {}) => S('rect', x, y, w, h, fill, o);
const P = (src: string, x: number, y: number, w: number, h: number, o: Partial<ImageEl> = {}): ImageEl => { const f = o.frame ? FRAMES[o.frame].hole(w, h) : { w, h }; return make.image(src, x, y, w, h, { crop: coverCrop(1, f.w, f.h), ...o }); };
const G = (cells: Box[], x: number, y: number, w: number, h: number, gap: number, srcs: string[], radius = 0): GridEl => { const g = make.grid(cells, x, y, w, h, gap); g.radius = radius; g.cells = g.cells.map((c, i) => (srcs[i] ? { ...c, src: srcs[i], crop: coverCrop(1, c.w * w, c.h * h) } : c)); return g; };
const L = (x1: number, y1: number, x2: number, y2: number, color: string, width = 2, o: Partial<LineEl> = {}) => make.line(x1, y1, x2, y2, { color, width }, o);
const I = (name: string, x: number, y: number, s: number, color?: string) => make.graphic(`icon:${name}`, x, y, s, s, color ? { '#1d1f1e': color } : undefined);
const E = (name: string, x: number, y: number, s: number) => make.graphic(`emoji:${name}`, x, y, s, s);
/** Shape with its own text. */
const N = (id: string, x: number, y: number, w: number, h: number, fill: Fill, t: string, size: number, font: string, color: string, o: TextOpts = {}, more: Partial<ShapeEl> = {}) => S(id, x, y, w, h, fill, { text: T(t, 0, 0, 1, size, font, color, { a: 'center', ...o }).body, rot: o.rot ?? 0, ...more });
const page = (bg: Fill, els: El[], more: Partial<Page> = {}): Page => ({ ...newPage(bg, els), ...more });
const back = (src: string, w: number, h: number, opacity = 1) => ({ src, crop: coverCrop(1, w, h), opacity });
const soft = { x: 0, y: 8, blur: 26, color: '#00000038' }, hard = { x: 3, y: 5, blur: 9, color: '#0000004d' };
const range = <X>(n: number, f: (i: number) => X) => Array.from({ length: n }, (_, i) => f(i));

export interface Template { id: string; name: string; kind: string; tags: string; make: () => Design }
export const TEMPLATES: Template[] = [];
function add(kind: string, name: string, tags: string, pages: (w: number, h: number) => Page[]) {
  const size = sizeOf(kind), { w, h } = sizePx(size);
  TEMPLATES.push({ id: `${kind}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, kind, tags, make: () => newDesign(name, kind, w, h, size.unit, pages(w, h)) });
}

// ================================================================ moodboards

add('moodboard', 'Terracotta house', 'interior warm home minimal', () => [page('#efe6da', [
  T('Terracotta\nhouse', 70, 70, 580, 104, 'Fraunces', '#3a2119', { wt: 600, lh: 1, ls: -20 }),
  T('Living room, warm and quiet', 74, 312, 540, 28, 'DM Sans', '#7d5a48'),
  P(tx('arcade', 2), 70, 410, 560, 800), P(tx('still', 5), 660, 70, 600, 740), P(tx('plaster', 3, ['#c98a68', '#a9663f', '#e3b494']), 660, 840, 285, 370), P(tx('wood', 4), 975, 840, 285, 370),
  P(tx('shadows', 3), 1290, 70, 560, 430), P(tx('linen', 1), 1290, 530, 265, 280), P(tx('terrazzo', 2, ['#efe3d4', '#b5573a', '#7d5a48', '#d9a36f', '#a59c8c', '#3a2119']), 1585, 530, 265, 280),
  ...['#3a2119', '#a34a2c', '#d08a5c', '#e6c3a0', '#f7efe3'].map((c, i) => R(1290 + i * 112, 840, 112, 190, c)),
  T('Clay, oak and undyed linen.\nRounded edges, no gloss.\nLight from one side only.', 1290, 1062, 560, 30, 'DM Sans', '#3a2119', { lh: 1.5 }),
])]);

add('moodboard', 'Pinned by the sea', 'summer travel polaroid scrapbook', (w, h) => [page('#e9e2d3', [
  P(tx('sea', 3), 110, 90, 430, 512, { frame: 'polaroid', rot: -5, shadow: hard }), P(tx('dunes', 6), 560, 60, 470, 588, { frame: 'taped', rot: 2, shadow: hard }), P(tx('waves', 1, ['#24576b', '#efe3cd']), 1090, 110, 300, 300, { rot: 6, shadow: hard }),
  P(tx('sky', 4), 1330, 70, 480, 571, { frame: 'polaroid', rot: 4, shadow: hard }), P(tx('pebbles', 2), 90, 690, 360, 480, { frame: 'print', rot: 4, shadow: hard }), P(tx('sea', 9, ['#cfe4e4', '#9fc9cc', '#fffbe8', '#2f7d8c', '#0e4453']), 1010, 690, 520, 347, { frame: 'film', rot: -3, shadow: hard }),
  P(tx('linen', 5, ['#dfe6e3', '#7fa3a6']), 1480, 730, 330, 420, { rot: 5, shadow: hard }),
  S('tape', 180, 640, 170, 46, '#e9c46ac0', { rot: -8 }), S('tape', 1560, 706, 170, 46, '#8fc1b5c0', { rot: 9 }), S('tape', 1165, 86, 150, 42, '#e58f6ac0', { rot: -4 }),
  S('torn1', 480, 730, 520, 300, '#fffdf6', { rot: -2, shadow: hard }), T('Two weeks\nby the water', 510, 760, 460, 96, 'Caveat', '#1d4652', { wt: 700, a: 'center', lh: 0.95, rot: -2 }), T('salt, rope, faded blue', 520, 956, 440, 40, 'Caveat', '#4f7a80', { a: 'center', rot: -2 }),
  ...['#0e4453', '#2f7d8c', '#8fc1b5', '#f3dcc0', '#e58f6a'].map((c, i) => S('ellipse', 540 + i * 92, 1086, 108, 108, c, { stroke: { color: '#fffdf6', width: 7 }, shadow: hard })),
], { bgImage: back(tx('paper', 3, ['#e9e2d3', '#a89c83']), w, h) })]);

add('moodboard', 'Material study', 'architecture samples texture', () => [page('#d5d1c8', [
  P(tx('linen', 2), 110, 100, 760, 800, { shadow: soft }), P(tx('marble', 5), 640, 400, 620, 760, { shadow: soft }), P(tx('wood', 7, ['#8a5a38', '#4b2c1a', '#b98656']), 1080, 90, 460, 620, { shadow: soft }),
  P(tx('drape', 3, ['#5f6f64', '#26302b', '#9aab9d']), 1400, 470, 410, 640, { shadow: soft }), P(tx('tiles', 2, ['#c8623c', '#e39a6c', '#7c321c', '#e9dccb']), 330, 770, 400, 400, { shadow: soft }), P(tx('pebbles', 5), 1160, 860, 300, 300, { mask: 'ellipse', shadow: soft }),
  ...([['01  Linen, washed', 140, 130], ['02  Marble, honed', 900, 430], ['03  Smoked oak', 1110, 120], ['04  Wool drape', 1430, 1040], ['05  Hand-cut tile', 360, 1100]] as const).map(([t, x, y]) => N('rect', x, y, 270, 44, '#fbfaf6', t, 20, 'Space Mono', '#23241f')),
  T('Material\nstudy', 1580, 110, 300, 43, 'Syne', '#23241f', { wt: 800, lh: 1 }), T('Lobby and stair', 1580, 214, 300, 24, 'Space Mono', '#5a5b52'),
])]);

add('moodboard', 'Brand direction', 'brand identity logo', () => [page('#ffffff', [
  R(40, 40, 600, 580, '#1f4a31', { radius: 24 }), T('fennel', 40, 218, 600, 168, 'Young Serif', '#e3ecc4', { a: 'center', ls: -20 }), T('kitchen garden', 40, 420, 600, 30, 'Work Sans', '#9dc08b', { a: 'center', ls: 60 }),
  P(tx('foliage', 4), 664, 40, 592, 400, { radius: 24 }), P(tx('citrus', 1, ['#f7eec2', '#e8b32a', '#f6d873', '#fffbe6']), 1280, 40, 600, 580, { radius: 24 }),
  R(664, 464, 592, 776, '#f3f1e4', { radius: 24 }), T('Aa', 704, 470, 500, 330, 'Young Serif', '#1f4a31', { ls: -30, lh: 1.15 }), T('Young Serif for names', 712, 880, 500, 34, 'Young Serif', '#1f4a31'), T('Work Sans for everything a person needs to read twice.', 712, 938, 500, 28, 'Work Sans', '#3b4a3f', { lh: 1.45 }), L(712, 1060, 1208, 1060, '#1f4a31', 2), T('ABCDEFGHIJKLMNOPQRSTUVWXYZ\n0123456789', 712, 1090, 510, 27, 'Work Sans', '#1f4a31', { lh: 1.5, wt: 500 }),
  ...['#1f4a31', '#5d8f52', '#b9cf8d', '#e8b32a', '#f3f1e4'].map((c, i) => R(40, 644 + i * 119.2, 600, 120, c)),
  R(1280, 644, 600, 596, '#e8b32a', { radius: 24 }), T('Fresh,\nnot loud.', 1330, 700, 500, 112, 'Young Serif', '#1f4a31', { lh: 1.05 }), P(tx('still', 8, ['#eef0dc', '#cfd6ad', '#5d8f52', '#1f4a31', '#fffdf2']), 1330, 980, 500, 210, { radius: 105 }),
])]);

add('moodboard', 'Late summer wedding', 'wedding romantic soft event', () => [page('#fbf5ee', [
  S('ellipse', -180, 800, 760, 760, '#f3dfd3'), S('ellipse', 1430, -260, 760, 760, '#e9e4d2'),
  P(tx('mesh', 4, ['#f4cdbb', '#e7a899', '#f9e6c8', '#d9b8a8']), 640, 330, 300, 620, { mask: 'arch' }), P(tx('still', 11, ['#f6e9dd', '#e5cdb9', '#d98f84', '#7a8b63', '#fffaf3']), 970, 190, 380, 800, { mask: 'arch' }), P(tx('drape', 6, ['#ecd3c6', '#c39a88', '#fbeee5']), 1380, 390, 300, 560, { mask: 'arch' }),
  T('Inès & Théo', 90, 214, 560, 116, 'Great Vibes', '#7b4a40'), T('Late summer wedding', 96, 400, 480, 28, 'EB Garamond', '#7b4a40', { ls: 120, up: true }), L(96, 462, 300, 462, '#c9927f', 2),
  T('Garden table for sixty, candles instead of string lights, flowers that look picked on the way.', 96, 496, 470, 34, 'EB Garamond', '#5d423b', { lh: 1.4 }),
  P(tx('foliage', 9, ['#59694a', '#7a8b63', '#a6b48b', '#d5dcb8']), 130, 840, 330, 330, { mask: 'ellipse' }), P(tx('marble', 8), 500, 1010, 200, 200, { mask: 'ellipse' }),
  ...['#7b4a40', '#d98f84', '#f4cdbb', '#a6b48b', '#f9e6c8'].map((c, i) => S('petal', 800 + i * 130, 1046, 96, 160, c)),
  T('Paper: cotton, torn edge\nInk: warm brown', 1470, 1070, 380, 28, 'EB Garamond', '#5d423b', { lh: 1.4, i: true }),
])]);

add('moodboard', 'Stage light', 'show concert scenography dark night', () => [page('#0d0f16', [
  P(tx('aurora', 3), 50, 50, 1130, 640), P(tx('orb', 1, ['#14121f', '#ff7a45', '#e5335f']), 1210, 50, 660, 640), P(tx('night', 4), 50, 720, 420, 510), P(tx('mesh', 6, ['#171430', '#5b2bd6', '#e5335f', '#0d0f16']), 500, 720, 680, 510), P(tx('drape', 8, ['#41304f', '#120c1b', '#8b62a8']), 1210, 720, 315, 510),
  T('Stage\nlight', 96, 330, 1000, 172, 'Unbounded', '#ffffff', { wt: 700, lh: 0.98, ls: -30 }), T('Act one: arrival', 104, 92, 600, 28, 'Space Mono', '#c9fff0'),
  ...['#0d0f16', '#5b2bd6', '#1fbf9a', '#ff7a45', '#e5335f'].map((c, i) => R(1555, 720 + i * 62, 315, 62, c, c === '#0d0f16' ? { stroke: { color: '#3a3d4d', width: 2 } } : {})),
  T('Low haze, one color at a time.\nNo white until the finale.', 1555, 1062, 330, 25, 'Space Mono', '#d7d9e6', { lh: 1.5 }), T('Tempo rises with the light', 536, 1150, 600, 26, 'Space Mono', '#ffffff'),
])]);

add('moodboard', 'Clothes rail', 'fashion editorial collection', () => [page('#f4f3ef', [
  T('Rail 07', 56, 24, 1000, 230, 'Anton', '#191a17', { lh: 1.05 }), T('Work clothes, softened.\nTwelve pieces, four fabrics.', 1330, 92, 530, 32, 'Archivo', '#191a17', { lh: 1.4 }),
  P(tx('drape', 2, ['#7f8a94', '#2c343b', '#c3ccd3']), 60, 300, 340, 760), P(tx('arcade', 5, ['#e7e0d4', '#a8a296', '#4d4a44', '#c9d3d6', '#f6f3ec']), 425, 300, 340, 520), P(tx('drape', 11, ['#b56a43', '#5e2b18', '#e2a67d']), 790, 300, 340, 660), P(tx('ridge', 3, ['#eceae4', '#cbc7bd', '#7f7a70', '#2a2824']), 1155, 300, 340, 440), P(tx('drape', 14, ['#d8d0bf', '#978c74', '#f3eee2']), 1520, 300, 340, 760),
  P(tx('linen', 3, ['#8d9aa3', '#2c343b']), 425, 845, 160, 215), P(tx('linen', 4, ['#c98a68', '#5e2b18']), 605, 845, 160, 215), P(tx('stripes', 1, ['#f4f3ef', '#2c343b']), 1155, 765, 340, 295),
  ...['#191a17', '#2c343b', '#7f8a94', '#b56a43', '#d8d0bf'].map((c, i) => S('ellipse', 60 + i * 104, 1110, 88, 88, c)), N('rect', 790, 985, 340, 75, '#191a17', 'Chore jacket, rust', 26, 'Archivo', '#f4f3ef', { wt: 500 }),
  T('Shoot: north light, plain wall, no props', 1155, 1130, 706, 28, 'Archivo', '#191a17', { a: 'right' }),
])]);

add('moodboard', 'Nine frames', 'blank simple grid empty', () => [page('#ffffff', [
  T('Name of the project', 60, 48, 1200, 64, 'Instrument Sans', '#1d1f1e', { wt: 600 }), T('Mood, materials, light', 62, 132, 1200, 28, 'Instrument Sans', '#6c706a'),
  G(rows([1, [1, 1, 1]], [1, [1, 1, 1]], [1, [1, 1, 1]]), 60, 210, 1440, 1010, 20, []),
  ...['#1d1f1e', '#5d6163', '#9da1a2', '#d5d7d6', '#f0f0ec'].map((c, i) => R(1520, 210 + i * 206, 340, 186, c)),
])]);

add('moodboard-a3', 'Printed board', 'interior print presentation', (w, h) => [page('#f7f5f0', [
  G(cols([3, [2, 1]], [2, [1, 2]], [2, [1, 1, 1]]), 48, 48, w - 96, h - 250, 14, [tx('ridge', 6), tx('linen', 6), tx('foliage', 5), tx('shadows', 6), tx('wood', 3), tx('marble', 2), tx('plaster', 5)]),
  T('Cabin above the fog', 48, h - 172, 800, 72, 'Newsreader', '#1d2b29', { wt: 500 }), T('Two rooms, one stove. Everything local, nothing shiny.', 50, h - 82, 800, 22, 'Newsreader', '#4c5b58'),
  ...['#16302f', '#5d7f7c', '#c4d2cf', '#c99c6c', '#e6ddcf'].map((c, i) => S('ellipse', w - 48 - 5 * 92 + i * 92, h - 160, 80, 80, c)),
])]);

// ================================================================ social

add('portrait', 'Open studio', 'event invitation bold art', () => [page('#f6c445', [
  T('Open\nstudio', 60, 40, 1000, 300, 'Bricolage Grotesque', '#1d1f1e', { wt: 800, lh: 0.86, ls: -50 }),
  P(tx('cutouts', 7, ['#f7efe2', '#e2583e', '#2f6f62', '#1d1f1e', '#27344c', '#f0a9a0']), 60, 610, 640, 640), T('Come see\nwhat is drying,\ncracking and\nalmost done.', 736, 604, 300, 42, 'Bricolage Grotesque', '#1d1f1e', { lh: 1.2, wt: 500 }), T('Sat 14 March\n10 to 17 h', 736, 1130, 300, 42, 'Bricolage Grotesque', '#1d1f1e', { wt: 800, lh: 1.2 }),
])]);

add('square', 'Slow things', 'quote calm words', (w, h) => [page('#d9c4b1', [
  S('arch', 210, 130, 660, 950, '#f6ebdd'), T('Make room\nfor the\nslow things', 210, 350, 660, 116, 'Instrument Serif', '#4a2b1c', { a: 'center', lh: 1.02, ls: -10 }), S('star4', 505, 232, 70, 70, '#b5573a'), T('@yourname', 210, 960, 660, 28, 'Instrument Sans', '#8a5a40', { a: 'center' }),
], { bgImage: back(tx('plaster', 9), w, h) })]);

add('portrait', 'Fresh batch', 'product shop launch pottery', () => [page('#e7ded2', [
  P(tx('still', 14, ['#e7ded2', '#cbb59e', '#2f6f62', '#24433b', '#f7efe5']), 0, 0, 1080, 960), N('burst', 780, 60, 240, 240, '#e2583e', 'Out of\nthe kiln', 38, 'Young Serif', '#fff6ea', { rot: 10, lh: 1.05 }),
  T('Fresh batch', 60, 990, 960, 128, 'Young Serif', '#24433b', { ls: -20 }), T('Forty vases, no two alike.', 66, 1156, 900, 38, 'Work Sans', '#24433b'), N('pill', 60, 1236, 330, 74, '#24433b', 'See the shelf', 32, 'Work Sans', '#f7efe5', { wt: 600 }),
])]);

add('portrait', 'Desk habits', 'carousel tips education', () => {
  const tip = (n: string, bg: string, title: string, text: string, icon: string) => page(bg, [T(n, 60, 30, 500, 420, 'Rubik', '#ffffff', { wt: 800, op: 0.25, lh: 1.1 }), I(icon, 760, 100, 240, '#ffffff'), T(title, 60, 640, 960, 116, 'Rubik', '#ffffff', { wt: 800, lh: 1, ls: -20 }), T(text, 64, 930, 900, 46, 'Rubik', '#ffffff', { lh: 1.35 })]);
  return [page('#27344c', [T('Three\nhabits for\na calmer\ndesk', 60, 90, 960, 190, 'Rubik', '#fff3df', { wt: 800, lh: 0.95, ls: -30 }), S('blob3', 640, 800, 520, 520, '#f2b63d'), I('armchair', 750, 900, 300, '#27344c'), N('step', 60, 1190, 300, 84, '#e2583e', 'Swipe', 38, 'Rubik', '#ffffff', { wt: 700 })]),
    tip('1', '#e2583e', 'Clear it\nat six', 'Two minutes, every day. Tomorrow starts on an empty table.', 'clock'), tip('2', '#2f6f62', 'One list,\non paper', 'If it is not on the page, it can wait until it is.', 'list-check'), tip('3', '#4b5a9e', 'A plant\nyou water', 'It makes you stand up, look away and come back.', 'plant-2')];
});

add('square', 'Weekend sale', 'discount shop retail', (w, h) => [page('#fdf6e8', [
  S('scallop', 130, 200, 820, 680, '#fdf6e8'), T('Weekend sale', 190, 296, 700, 64, 'Righteous', '#2d5d5b', { a: 'center' }), T('−30%', 150, 370, 780, 270, 'Righteous', '#e2583e', { a: 'center', lh: 1.05 }), T('On every chair with four legs', 190, 690, 700, 38, 'Outfit', '#2d5d5b', { a: 'center', wt: 500 }),
], { bgImage: back(tx('stripes', 1), w, h) })]);

add('square', 'Looking for a baker', 'hiring job team', () => [page('#f7eed8', [
  P(tx('gingham', 1, ['#f7eed8', '#d99c3c']), 0, 0, 1080, 300), T('We need\na baker', 60, 350, 960, 200, 'Gloock', '#352313', { lh: 0.98, ls: -10 }), T('Early mornings, warm kitchen, good radio.\nFour days a week, bread included.', 64, 780, 900, 38, 'Karla', '#352313', { lh: 1.4 }), N('pill', 60, 930, 440, 84, '#9c5a1c', 'jobs@example.com', 34, 'Karla', '#fff7e8', { wt: 600 }), E('baguette-bread', 780, 700, 240),
])]);

add('story', 'Good light today', 'photo calm morning', (w, h) => [page('#f6d9c4', [
  T('Good light\ntoday', 80, 200, 920, 190, 'Instrument Serif', '#4a2b2b', { lh: 0.95, ls: -20 }), T('6:42', 80, 1640, 500, 60, 'Instrument Sans', '#fff1dd', { wt: 600 }), T('Pier, low tide', 80, 1716, 700, 44, 'Instrument Sans', '#fff1dd'),
], { bgImage: back(tx('sea', 5), w, h) })]);

add('story', 'This or that', 'game poll fun', () => {
  const pairs = [['Tea', 'Coffee'], ['Train', 'Plane'], ['Window', 'Aisle'], ['Sweet', 'Salty'], ['Early', 'Late']];
  return [page('#6a5d92', [T('This\nor that', 80, 130, 920, 210, 'Shrikhand', '#fbe26b', { lh: 0.98 }), ...pairs.flatMap(([a, b], i) => { const y = 660 + i * 210; return [N('pill', 80, y, 440, 160, '#f8f6fb', a, 58, 'Quicksand', '#28233d', { wt: 700 }), N('pill', 560, y, 440, 160, '#a89cc8', b, 58, 'Quicksand', '#28233d', { wt: 700 })]; }), T('Circle yours, pass it on', 80, 1730, 920, 44, 'Quicksand', '#f8f6fb', { a: 'center', wt: 600 })])];
});

add('story', 'Three days left', 'countdown launch event', () => [page('#0d0f1a', [
  P(tx('orb', 3, ['#0d0f1a', '#ffb238', '#ff3d7f']), -120, 260, 1320, 1320), T('3', 80, 420, 920, 900, 'Archivo', '#ffffff', { wt: 800, a: 'center', lh: 1.1 }), T('days left', 80, 1330, 920, 96, 'Archivo', '#ffffff', { a: 'center', wt: 600 }), T('Doors open Friday at 20 h', 80, 1660, 920, 46, 'Archivo', '#f4f4ff', { a: 'center' }),
])]);

add('pin', 'Plants that forgive', 'garden list tips', () => [page('#f1ecdc', [
  P(tx('foliage', 12), 0, 0, 1000, 720), S('torn2', 60, 520, 880, 420, '#f1ecdc', { flipY: true }), T('Five plants\nthat forgive you', 60, 610, 880, 112, 'Young Serif', '#1f4a3a', { a: 'center', lh: 1 }),
  T('Snake plant\nPothos\nZZ plant\nCast iron plant\nSpider plant', 150, 910, 700, 52, 'Work Sans', '#0e1b16', { list: 'number', lh: 1.5 }), T('Water when you remember', 60, 1390, 880, 34, 'Work Sans', '#5c8d73', { a: 'center', wt: 600 }),
])]);

add('thumbnail', 'One day build', 'video youtube maker', () => [page('#ef5b3c', [
  P(tx('wood', 2), 700, 0, 580, 720), S('triangle', 600, 0, 200, 720, '#ef5b3c', { flipY: true }), T('ONE DAY\nBUILD', 44, 130, 760, 200, 'Anton', '#fff8ea', { lh: 1.02, fx: { type: 'block', distance: 30, angle: 45, color: '#20201e' } }), N('rect', 48, 580, 430, 84, '#20201e', 'A desk from one board', 34, 'Archivo', '#f7c948', { wt: 700 }), E('carpentry-saw', 880, 220, 300),
])]);

add('cover', 'Slow mornings', 'cafe page header', () => [page('#2a1c17', [
  P(tx('shadows', 7, ['#b08968', '#e4d0ba', '#2a1c17']), 820, 0, 820, 624), T('Slow mornings', 70, 170, 760, 124, 'Cormorant Garamond', '#fbf6f0', { wt: 600, ls: -10 }), T('Coffee, bread and the good chair by the window', 76, 336, 660, 36, 'Josefin Sans', '#e4d0ba', { lh: 1.35 }),
])]);

add('email', 'Monthly letter', 'newsletter header', () => [page('#fff7e8', [
  P(tx('cutouts', 3), 800, 0, 400, 400), T('Monthly letter', 50, 96, 740, 92, 'Bricolage Grotesque', '#27344c', { wt: 800, ls: -20 }), T('What we made, what broke, what is next', 54, 226, 700, 30, 'Instrument Sans', '#27344c'),
])]);

// ================================================================ slides and video

add('slides', 'Field report', 'presentation deck business research', () => {
  const ink = '#1f2a2c', green = '#2f7d78', paper = '#f5f2ea', F = 'Fraunces', D = 'DM Sans';
  const foot = (n: number) => [T('Field report', 90, 1010, 500, 22, D, '#7a8280'), T(String(n), 1730, 1010, 100, 22, D, '#7a8280', { a: 'right' })];
  return [
    page(paper, [P(tx('ridge', 2), 960, 0, 960, 1080), T('What the\nriver told us', 90, 330, 840, 128, F, ink, { wt: 600, lh: 1.02, ls: -20 }), T('A season of measurements, in plain words', 96, 624, 760, 34, D, '#4d5a5b'), L(96, 730, 260, 730, green, 6), T('Your name, 12 May', 96, 770, 700, 28, D, ink)], { notes: 'Start with why we went there. Keep it under a minute.' }),
    page(green, [T('Today', 90, 90, 800, 96, F, paper, { wt: 600 }), ...[['Where we measured', 'Twelve stations over 40 km'], ['What changed', 'Two seasons side by side'], ['What we suggest', 'Three steps, one budget']].flatMap(([a, b], i) => [L(90, 300 + i * 220, 1830, 300 + i * 220, '#ffffff66', 2), T(String(i + 1), 90, 330 + i * 220, 160, 110, F, '#bfe3df', { wt: 400 }), T(a, 320, 332 + i * 220, 1300, 60, F, paper, { wt: 500 }), T(b, 322, 414 + i * 220, 1300, 32, D, '#d9efec')])], { trans: { type: 'push', dur: 0.6 } }),
    page(paper, [P(tx('pebbles', 3), 90, 90, 800, 860), T('The bed is moving', 980, 90, 850, 82, F, ink, { wt: 600, lh: 1.05 }), T('Stones travel further after each flood\nBanks lose a hand of soil a year\nTrout moved upstream, where it is colder', 980, 300, 830, 42, D, ink, { list: 'bullet', lh: 1.7 }), ...foot(3)]),
    page(paper, [T('Warmer every month', 90, 80, 1400, 82, F, ink, { wt: 600 }), T('Average water temperature, °C', 94, 190, 1200, 30, D, '#4d5a5b'), { ...make.chart('column', [['', '2025', '2026'], ['Apr', '8.1', '9.4'], ['May', '10.6', '12.2'], ['Jun', '13.9', '15.8'], ['Jul', '16.2', '18.9'], ['Aug', '16.8', '19.3']], 90, 280, 1740, 680, ['#9cc4bf', '#2f7d78'], { font: D, size: 28, color: ink }), labels: true }, ...foot(4)]),
    page(ink, [T('Three numbers to keep', 90, 90, 1500, 82, F, paper, { wt: 600 }), ...[['+2.1°', 'warmer than last summer'], ['14 cm', 'of bank lost at station 6'], ['3 of 12', 'stations below oxygen limit']].flatMap(([a, b], i) => [T(a, 90 + i * 600, 380, 560, 150, F, '#bfe3df', { wt: 500, ls: -30 }), L(94 + i * 600, 600, 300 + i * 600, 600, green, 5), T(b, 94 + i * 600, 640, 440, 40, D, paper, { lh: 1.35 })])]),
    page(paper, [T('Plant the banks first', 90, 360, 1600, 150, F, green, { wt: 600, ls: -20 }), T('Shade costs less than concrete, and starts working in two summers.', 96, 580, 1200, 44, D, ink, { lh: 1.4 }), T('river@example.com', 96, 800, 800, 34, D, '#4d5a5b')]),
  ];
});

add('slides', 'Night pitch', 'startup deck dark product', (w, h) => {
  const U = 'Unbounded', O = 'Outfit', bg = '#0f1020', lime = '#d5ff5c', dim = '#a7a9c4';
  return [
    page(bg, [T('Lumen', 100, 100, 800, 44, U, lime, { wt: 600 }), T('Light that\nfollows\nthe work', 100, 330, 1500, 180, U, '#ffffff', { wt: 700, lh: 1.02, ls: -40 }), T('Seed round, 2027', 106, 940, 800, 34, O, '#ffffff')], { bgImage: back(tx('mesh', 9, ['#0f1020', '#3c2fd6', '#0f1020', '#c02fa8']), w, h) }),
    page(bg, [T('Offices light empty rooms', 100, 100, 1700, 84, U, '#ffffff', { wt: 600, ls: -20 }), R(100, 340, 840, 600, '#1a1c33', { radius: 36 }), R(980, 340, 840, 600, lime, { radius: 36 }), T('Today', 160, 400, 600, 34, O, dim, { wt: 600 }), T('62%', 160, 470, 700, 210, U, '#ffffff', { wt: 700, ls: -40 }), T('of lighting hours have nobody in the room', 160, 760, 660, 42, O, dim, { lh: 1.3 }), T('With Lumen', 1040, 400, 600, 34, O, bg, { wt: 600 }), T('9%', 1040, 470, 700, 210, U, bg, { wt: 700, ls: -40 }), T('and nobody reaches for a switch again', 1040, 760, 660, 42, O, bg, { lh: 1.3 })]),
    page(bg, [T('Sites switched on', 100, 100, 1700, 84, U, '#ffffff', { wt: 600, ls: -20 }), { ...make.chart('area', [['', 'Sites'], ['Q1', '4'], ['Q2', '11'], ['Q3', '19'], ['Q4', '38'], ['Q1', '61'], ['Q2', '97']], 100, 300, 1720, 660, [lime], { font: O, size: 30, color: '#e6e7f5' }), labels: true }]),
    page(bg, [T('Next twelve months', 100, 100, 1700, 84, U, '#ffffff', { wt: 600, ls: -20 }), L(140, 560, 1780, 560, '#3c3f63', 6), ...[['Jan', 'Sensor v2', 'Half the price'], ['Apr', 'Schools', 'Ten pilots signed'], ['Aug', 'Open API', 'Partners build on it'], ['Dec', '400 sites', 'Break even']].flatMap(([m, a, b], i) => [S('ellipse', 140 + i * 440 - 20, 540, 40, 40, lime), T(m, 120 + i * 440, 440, 380, 40, O, lime, { wt: 600 }), T(a, 120 + i * 440, 630, 400, 50, U, '#ffffff', { wt: 600 }), T(b, 120 + i * 440, 712, 380, 34, O, dim)])]),
    page(lime, [T('We are raising\n1.2 M', 100, 280, 1700, 190, U, bg, { wt: 700, lh: 1.05, ls: -40 }), T('For two engineers, one factory line and patience.', 106, 740, 1300, 46, O, bg), T('hello@example.com', 106, 920, 800, 38, O, bg, { wt: 600 })]),
  ];
});

add('slides', 'Rain goes around', 'school lesson kids education', () => {
  const Q = 'Nunito', H = 'Rubik';
  return [
    page('#8fd4dc', [S('ellipse', 1440, 90, 300, 300, '#ffd35c'), S('cloud', 150, 110, 520, 320, '#ffffff'), S('wave', 0, 780, 1920, 300, '#1c8fb3'), T('Rain goes around', 160, 480, 1600, 160, H, '#0c3c5a', { wt: 800, a: 'center', ls: -20 }), T('A lesson about water', 160, 680, 1600, 54, Q, '#0c3c5a', { a: 'center', wt: 600 })]),
    page('#fff9f1', [T('Four steps', 100, 70, 1700, 110, H, '#0c3c5a', { wt: 800 }), ...([['Up', 'The sun warms the sea', 'sun', '#ffd35c'], ['Cloud', 'Vapor cools and gathers', 'cloud', '#8fd4dc'], ['Down', 'Drops get heavy and fall', 'cloud-rain', '#7db8e8'], ['Back', 'Rivers bring it home', 'ripple', '#9fd8b0']] as const).flatMap(([a, b, ic, c], i) => [R(100 + i * 440, 270, 400, 640, c, { radius: 40 }), I(ic, 200 + i * 440, 330, 200, '#0c3c5a'), T(a, 120 + i * 440, 580, 360, 70, H, '#0c3c5a', { wt: 800, a: 'center' }), T(b, 130 + i * 440, 690, 340, 40, Q, '#0c3c5a', { a: 'center', lh: 1.3, wt: 600 })])]),
    page('#ffd35c', [T('Your turn', 100, 90, 1700, 130, H, '#0c3c5a', { wt: 800 }), S('speech', 100, 300, 1100, 560, '#ffffff', { radius: 40 }), T('Where was the water in your glass a hundred years ago?', 170, 380, 960, 74, Q, '#0c3c5a', { wt: 700, lh: 1.25 }), E('glass-of-milk', 1360, 380, 420)]),
  ];
});

add('vertical', 'New drop', 'video reel product animated', (w, h) => {
  const A = 'Archivo';
  return [
    animatePage(page('#e2583e', [T('New\ndrop', 70, 560, 940, 400, A, '#fff6ea', { wt: 800, lh: 0.88, ls: -50 }), T('Made this week', 80, 1330, 900, 64, A, '#fff6ea', { wt: 500 })], { dur: 2.5 }), 'rise'),
    animatePage(page('#e7ded2', [N('pill', 70, 1640, 560, 120, '#2f3e36', 'Clay, twice fired', 54, A, '#f6efe5', { wt: 600 })], { dur: 3, bgImage: back(tx('still', 5), w, h), trans: { type: 'wipe', dur: 0.6 } }), 'fromLeft'),
    animatePage(page('#2f3e36', [P(tx('still', 14, ['#e7ded2', '#cbb59e', '#2f6f62', '#24433b', '#f7efe5']), 140, 260, 800, 900, { mask: 'arch' }), T('Friday, 10 h', 70, 1260, 940, 130, A, '#f6efe5', { wt: 800, a: 'center', ls: -20 }), T('example.com', 70, 1440, 940, 60, A, '#f6c445', { a: 'center', wt: 600 })], { dur: 3, trans: { type: 'pushUp', dur: 0.7 } }), 'grow'),
  ];
});

add('video', 'Opening titles', 'film intro animated', (w, h) => [
  animatePage(page('#0b1026', [T('A quiet hour', 160, 430, 1600, 170, 'Cormorant Garamond', '#fdf3d0', { a: 'center', wt: 500, ls: 20 }), T('a film by your name', 160, 660, 1600, 40, 'Josefin Sans', '#c7b8e8', { a: 'center', ls: 200 })], { dur: 4, bgImage: back(tx('night', 2), w, h) }), 'focus'),
  animatePage(page('#16302f', [T('One valley,\none winter', 160, 380, 1600, 150, 'Cormorant Garamond', '#ffffff', { a: 'center', wt: 500 })], { dur: 4, bgImage: back(tx('ridge', 8), w, h), trans: { type: 'dissolve', dur: 1.2 } }), 'fade'),
]);

// ================================================================ print

add('poster', 'Clear night', 'concert music event', (w, h) => [page('#f4ede2', [
  P(tx('orb', 2, ['#f4ede2', '#ef7b45', '#c7304a']), -60, 180, w + 120, w + 120), T('CLEAR\nNIGHT', 50, 40, w - 100, 330, 'Anton', '#1b1a2b', { lh: 1, ls: -10 }), L(56, h - 340, w - 56, h - 340, '#1b1a2b', 4),
  T('Strings, tape loops\nand one brass section', 56, h - 310, 560, 40, 'Archivo', '#1b1a2b', { lh: 1.25, wt: 500 }), T('Old water tower\n21 June, 22 h\nFree, bring a blanket', 640, h - 310, 430, 40, 'Archivo', '#1b1a2b', { lh: 1.25, a: 'right', wt: 500 }),
])]);

add('poster', 'Sunday market', 'food community pattern', (w, h) => [page('#f7efe2', [
  P(tx('cutouts', 12), 0, 0, w, w), T('Sunday market', 50, w + 34, w - 100, 132, 'Bricolage Grotesque', '#27344c', { wt: 800, ls: -40 }), T('Vegetables with soil on them, 8 to 13 h', 56, w + 234, 700, 38, 'Instrument Sans', '#27344c'), T('Square of the old mill', 56, w + 296, 700, 38, 'Instrument Sans', '#27344c', { wt: 700 }),
])]);

add('poster', 'Lines of height', 'exhibition map minimal museum', (w, h) => [page('#f2efe6', [
  R(60, h - 560, w - 120, 500, '#f2efe6'), T('Lines\nof height', 90, h - 540, 900, 170, 'Instrument Serif', '#35594f', { lh: 0.95, ls: -20 }), T('Maps drawn on foot, 1890 to now', 98, h - 190, 520, 32, 'Instrument Sans', '#35594f'), T('Until 30 September\nTown gallery, room 2', 640, h - 206, 390, 30, 'Instrument Sans', '#35594f', { a: 'right', lh: 1.35 }),
], { bgImage: back(tx('contour', 6), w, h) })]);

add('flyer', 'Plant swap', 'community garden event', (w, h) => [page('#1f4a31', [
  S('sun', w / 2 - 230, 60, 460, 460, '#e8b32a'), I('plant-2', w / 2 - 115, 170, 230, '#1f4a31'), T('Plant swap', 20, 526, w - 40, 84, 'Shrikhand', '#f3f1e4', { a: 'center' }), T('Bring a cutting, leave with another', 40, 648, w - 80, 22, 'Work Sans', '#b9cf8d', { a: 'center', wt: 500 }), T('Saturday 9 May, 14 h, library courtyard', 40, 700, w - 80, 22, 'Work Sans', '#f3f1e4', { a: 'center', wt: 600 }),
])]);

add('card', 'Studio Marron', 'business card elegant', (w, h) => [
  page('#4a2b1c', [S('arch', w / 2 - 19, 42, 38, 54, '#d9a36f'), T('Studio Marron', 0, 112, w, 23, 'Fraunces', '#f7efe3', { a: 'center', wt: 500 })]),
  page('#f7efe3', [T('Camille Roy', 24, 30, 220, 20, 'Fraunces', '#4a2b1c', { wt: 600 }), T('Interior architect', 24, 58, 220, 10.5, 'DM Sans', '#8a5a40'), T('+00 000 000 000\ncamille@example.com\nexample.com', 24, 116, 220, 10, 'DM Sans', '#4a2b1c', { lh: 1.55 }), S('arch', w - 62, 30, 38, 54, '#d9a36f')]),
]);

add('card', 'Big dot', 'business card bold simple', (w, h) => [
  page('#3d5afe', [S('ellipse', w - 190, -30, 252, 252, '#f6c445'), T('dot', 22, h - 74, 200, 56, 'Syne', '#ffffff', { wt: 800, lh: 1 })]),
  page('#ffffff', [S('ellipse', 24, 26, 22, 22, '#3d5afe'), T('Sam Okafor', 24, 70, 260, 21, 'Syne', '#14162b', { wt: 700 }), T('Maps and other useful drawings', 24, 98, 280, 10.5, 'Manrope', '#14162b'), T('sam@example.com   example.com', 24, h - 36, 290, 10, 'Manrope', '#3d5afe', { wt: 600 })]),
]);

add('invitation', 'Garden dinner', 'party birthday dinner', (w, h) => [page('#f6f5ea', [
  P(tx('foliage', 7, ['#2f5d43', '#4d7a55', '#7ea172', '#d5dcb8']), 0, 0, w, h), S('window', 56, 60, w - 112, h - 100, '#f6f5ea'), T('Garden dinner', 70, 232, w - 140, 50, 'Cormorant Garamond', '#2f5d43', { a: 'center', wt: 600, lh: 1 }), S('leaf', w / 2 - 10, 306, 20, 20, '#7ea172'), T('for Louise, who turns forty\nand would rather not\nmake a speech', 80, 346, w - 160, 21, 'Cormorant Garamond', '#14261c', { a: 'center', lh: 1.3, i: true }), T('Friday 12 June, 19 h', 80, 462, w - 160, 17, 'Josefin Sans', '#14261c', { a: 'center', wt: 600 }), T('3 Orchard Lane\nTell us by 1 June', 80, 496, w - 160, 16, 'Josefin Sans', '#14261c', { a: 'center', lh: 1.4 }),
])]);

add('postcard', 'From the hills', 'travel greeting card', (w, h) => [page('#16302f', [P(tx('ridge', 12, ['#fbe3c2', '#f0b27a', '#b5573a', '#3a1f2b']), 0, 0, w, h), T('From the hills', 24, 24, w - 48, 74, 'Pacifico', '#5a2a2a', { a: 'center' })]), page('#fbf6ec', [L(w / 2, 40, w / 2, h - 40, '#c9bfa9', 1), R(w - 90, 24, 64, 78, '', { stroke: { color: '#c9bfa9', width: 1 } }), ...range(4, (i) => L(w / 2 + 24, 190 + i * 40, w - 28, 190 + i * 40, '#c9bfa9', 1)), T('Slept badly, walked far, ate well. The fog leaves at ten and takes the worries with it.', 26, 40, w / 2 - 50, 24, 'Caveat', '#3a1f2b', { lh: 1.3 })])]);

add('menu', 'Chez Lune', 'restaurant food card', (w, h) => {
  const dish = (y: number, n: string, d: string, p: string) => [T(n, 80, y, 480, 21, 'Fraunces', '#241c2b', { wt: 600 }), T(p, w - 180, y, 100, 21, 'Fraunces', '#241c2b', { a: 'right' }), T(d, 80, y + 29, 500, 14, 'DM Sans', '#6d6275')];
  const head = (y: number, t: string) => [T(t, 80, y, 300, 15, 'DM Sans', '#b5573a', { wt: 700, ls: 40 }), L(80, y + 28, w - 80, y + 28, '#d9cfe0', 1)];
  return [page('#fbf7f2', [S('moon', w / 2 - 22, 50, 44, 55, '#b5573a'), T('Chez Lune', 60, 114, w - 120, 78, 'Fraunces', '#241c2b', { a: 'center', wt: 600, ls: -20 }),
    ...head(240, 'To begin'), ...dish(288, 'Leeks in vinegar', 'soft egg, hazelnuts, chervil', '9'), ...dish(356, 'Smoked trout', 'rye, sour cream, pickled cucumber', '12'), ...dish(424, 'Bread and good butter', 'baked at six this morning', '4'),
    ...head(516, 'To stay'), ...dish(564, 'Slow lamb shoulder', 'white beans, lemon, a lot of parsley', '24'), ...dish(632, 'Squash, twice roasted', 'brown butter, sage, aged cheese', '18'), ...dish(700, 'Fish of the day', 'ask, it changes with the boat', '23'),
    ...head(792, 'To finish'), ...dish(840, 'Burnt cream', 'thyme honey', '8'), ...dish(908, 'Pear and dark chocolate', 'warm, with cold cream', '9'), T('Tell us what you cannot eat, we like a puzzle.', 60, h - 86, w - 120, 14, 'DM Sans', '#6d6275', { a: 'center' })])];
});

// ================================================================ documents

add('resume', 'Plain facts', 'cv job simple', (w) => {
  const F = 'Inter', ink = '#17191c', dim = '#5c636b', job = (y: number, t: string, p: string, d: string, s: string) => [T(d, 60, y, 150, 13, F, dim), T(t, 230, y - 1, 500, 15.5, F, ink, { wt: 600 }), T(p, 230, y + 20, 500, 13.5, F, dim), T(s, 230, y + 46, w - 290, 13.5, F, ink, { list: 'bullet', lh: 1.5 })];
  const head = (y: number, t: string) => [L(60, y, w - 60, y, '#d6dadd', 1), T(t, 60, y + 16, 160, 13, F, ink, { wt: 700 })];
  return [page('#ffffff', [T('Noa Lindqvist', 58, 54, 600, 46, F, ink, { wt: 700, ls: -25 }), T('Structural engineer who draws', 60, 116, 600, 18, F, dim), T('noa@example.com\n+00 000 000 000\nexample.com', w - 260, 62, 200, 13, F, ink, { a: 'right', lh: 1.55 }),
    ...head(176, 'Work'), ...job(214, 'Senior engineer', 'Brook & Stone', '2022 to now', 'Led the timber roof of a 900-seat hall\nCut steel use by a fifth on four bridges\nTrained six juniors, all still here'), ...job(354, 'Engineer', 'Atelier Tilia', '2018 to 2022', 'Calculated footbridges, stairs and one lighthouse\nWrote the office guide on wood joints'), ...job(474, 'Site assistant', 'Harbor works', '2016 to 2018', 'Measured, checked, reported, repeated'),
    ...head(590, 'Studies'), T('2014 to 2016', 60, 628, 150, 13, F, dim), T('Master in structural engineering', 230, 627, 500, 15.5, F, ink, { wt: 600 }), T('Thesis on shells made of short planks', 230, 649, 500, 13.5, F, dim), ...head(706, 'Skills'), T('Timber, steel, masonry, hand sketching, finite elements, Python, clear reports', 230, 722, w - 290, 13.5, F, ink, { lh: 1.5 }), ...head(796, 'Languages'), T('Swedish, English, French', 230, 812, 500, 13.5, F, ink), ...head(866, 'Also'), T('Repairs bicycles. Sings in a choir that needs tenors.', 230, 882, 500, 13.5, F, ink)])];
});

add('resume', 'Side column', 'cv creative color photo', (w, h) => {
  const F = 'Outfit', c = '#f3e9dc', g = '#2f4a46';
  return [page('#fffdf8', [R(0, 0, 270, h, g), P(tx('mesh', 12, ['#d9a36f', '#b5573a', '#f3dcc0', '#7d5a48']), 50, 54, 170, 170, { mask: 'ellipse' }), T('Contact', 40, 262, 200, 16, F, '#e8b98f', { wt: 600 }), T('ida@example.com\n+00 000 000 000\nLisbon', 40, 290, 210, 14, F, c, { lh: 1.6 }), T('Tools', 40, 392, 200, 16, F, '#e8b98f', { wt: 600 }), ...['Illustration', 'Lettering', 'Motion', 'Print'].flatMap((t, i) => [T(t, 40, 424 + i * 44, 200, 14, F, c), R(40, 447 + i * 44, 190, 5, '#ffffff2e', { radius: 3 }), R(40, 447 + i * 44, 175 - i * 30, 5, '#e8b98f', { radius: 3 })]), T('Languages', 40, 626, 200, 16, F, '#e8b98f', { wt: 600 }), T('Portuguese\nEnglish\nItalian', 40, 654, 200, 14, F, c, { lh: 1.6 }),
    T('Ida Moreau', 310, 50, 460, 60, 'Young Serif', g, { ls: -10 }), T('Illustrator of quiet things', 314, 128, 440, 19, F, '#b5573a', { wt: 500 }), T('I draw covers, menus, maps and the occasional tattoo. I like briefs with one sentence and deadlines with one date.', 314, 172, 420, 15, F, '#2b3533', { lh: 1.5 }), T('Experience', 314, 286, 400, 22, 'Young Serif', g),
    ...[['Freelance illustrator', '2021 to now', 'Forty books, two museums, one very large mural'], ['In-house, Paper Boat', '2018 to 2021', 'Children’s picture books, from sketch to press check'], ['Print assistant, Casa Azul', '2016 to 2018', 'Screen printing, color mixing, sweeping']].flatMap(([a, b, d], i) => [S('ellipse', 314, 338 + i * 112, 11, 11, '#b5573a'), T(a, 340, 331 + i * 112, 400, 17, F, '#2b3533', { wt: 600 }), T(b, 340, 355 + i * 112, 400, 13.5, F, '#7c8683'), T(d, 340, 378 + i * 112, 400, 14.5, F, '#2b3533')]),
    T('Studies', 314, 690, 400, 22, 'Young Serif', g), T('Fine arts, Porto, 2012 to 2016', 314, 730, 400, 15, F, '#2b3533'), P(tx('cutouts', 5, ['#fffdf8', '#b5573a', '#2f4a46', '#e8b98f', '#d9a36f', '#f3dcc0']), 314, 800, 420, 262, { radius: 12 })])];
});

add('invoice', 'Invoice', 'bill business table', (w, h) => {
  const F = 'Work Sans', ink = '#1f2a2c', table = make.table([['Work', 'Days', 'Rate', 'Amount'], ['Site visit and survey', '1', '480', '480'], ['Plans and drawings', '4', '480', '1,920'], ['Material samples', '1', '240', '240'], ['', '', 'Total', '2,640']], 60, 420, w - 120, 250, { font: F, size: 15, color: ink });
  table.cols = [3, 1, 1, 1.2]; table.headFill = '#2f7d78'; table.border = { color: '#dfe5e3', width: 1 }; table.cells = table.cells.map((r, i) => r.map((c, j) => ({ ...c, align: j ? 'right' as const : 'left' as const, bold: i === 4, ...(i === 4 && { fill: '#eef4f2' }) })));
  return [page('#ffffff', [R(0, 0, w, 14, '#2f7d78'), T('Invoice', 58, 60, 400, 54, F, ink, { wt: 700, ls: -20 }), T('No. {{number}}\n{{date}}', w - 300, 72, 240, 16, F, ink, { a: 'right', lh: 1.5 }), T('From', 60, 190, 200, 13, F, '#7a8280', { wt: 600 }), T('Your studio\n1 Example Street\nhello@example.com', 60, 214, 300, 16, F, ink, { lh: 1.5 }), T('To', 420, 190, 200, 13, F, '#7a8280', { wt: 600 }), T('{{client}}\n{{address}}', 420, 214, 320, 16, F, ink, { lh: 1.5 }), table, T('Please pay within 30 days. Thank you, it was a pleasure.', 60, 720, 520, 15, F, ink, { lh: 1.5 }), T('IBAN 00 0000 0000 0000 0000', 60, h - 90, 500, 14, F, '#7a8280')])];
});

add('certificate', 'Good work', 'award diploma course', (w, h) => [page('#fbf7ec', [
  R(28, 28, w - 56, h - 56, '', { stroke: { color: '#1c2c5b', width: 3 } }), R(40, 40, w - 80, h - 80, '', { stroke: { color: '#c9a13b', width: 1 } }), ...([[28, 28], [w - 92, 28], [28, h - 92], [w - 92, h - 92]] as const).map(([x, y]) => S('flower8', x + 4, y + 4, 56, 56, '#c9a13b')),
  T('Certificate of good work', 100, 120, w - 200, 58, 'Playfair Display', '#1c2c5b', { a: 'center', wt: 700 }), T('given to', 100, 226, w - 200, 20, 'EB Garamond', '#1c2c5b', { a: 'center', i: true }), T('{{name}}', 100, 262, w - 200, 88, 'Parisienne', '#9a7420', { a: 'center' }), L(w / 2 - 240, 388, w / 2 + 240, 388, '#1c2c5b', 1),
  T('for finishing the bookbinding course with patience, clean corners and only one pricked finger', w / 2 - 300, 412, 600, 23, 'EB Garamond', '#1c2c5b', { a: 'center', lh: 1.35 }), L(190, h - 150, 430, h - 150, '#1c2c5b', 1), T('Date', 190, h - 140, 240, 16, 'EB Garamond', '#1c2c5b', { a: 'center' }), L(w - 430, h - 150, w - 190, h - 150, '#1c2c5b', 1), T('Signature', w - 430, h - 140, 240, 16, 'EB Garamond', '#1c2c5b', { a: 'center' }), S('burst', w / 2 - 46, h - 208, 92, 92, '#c9a13b'), I('award', w / 2 - 24, h - 186, 48, '#fbf7ec'),
])]);

add('planner', 'Week on one page', 'calendar schedule organiser', (w, h) => {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], tint = ['#f7d9c8', '#f8e6b8', '#dfe8c4', '#c9e4de', '#cfdcf0', '#e0d6ee', '#f3d3dd'], cw = (w - 100 - 24) / 4, ch = (h - 160 - 12) / 2;
  return [page('#fffdf9', [T('This week', 48, 36, 500, 52, 'Bricolage Grotesque', '#22282e', { wt: 800, ls: -20 }), T('from            to', w - 330, 58, 280, 18, 'Instrument Sans', '#22282e'), ...days.flatMap((d, i) => { const x = 50 + (i % 4) * (cw + 8), y = 116 + Math.floor(i / 4) * (ch + 12); return [R(x, y, cw, ch, '#ffffff', { radius: 10, stroke: { color: tint[i], width: 2 } }), S('rect', x, y, cw, 36, tint[i], { radius: 10 }), T(d, x + 14, y + 7, cw - 28, 17, 'Instrument Sans', '#22282e', { wt: 600 }), ...range(6, (k) => L(x + 14, y + 80 + k * 38, x + cw - 14, y + 80 + k * 38, '#e3e3dc', 1))]; }),
    R(50 + 3 * (cw + 8), 116 + ch + 12, cw, ch, '#22282e', { radius: 10 }), T('Not this week', 64 + 3 * (cw + 8), 116 + ch + 20, cw - 28, 17, 'Instrument Sans', '#fffdf9', { wt: 600 })])];
});

add('infographic', 'A year of rain', 'data chart facts water', (w) => {
  const O = 'Outfit', deep = '#0f2b33', mid = '#2c6470';
  return [page('#e9f0ee', [R(0, 0, w, 470, deep), S('drop', w - 260, 60, 190, 254, '#7fb0ae'), T('A year\nof rain', 50, 60, 560, 132, 'Fraunces', '#f8f5ee', { wt: 600, lh: 0.98, ls: -20 }), T('What fell on one small town, and where it went', 54, 350, 480, 27, O, '#c9dedb', { lh: 1.35 }),
    T('Month by month', 50, 520, 600, 40, 'Fraunces', deep, { wt: 600 }), T('millimetres', 52, 574, 400, 20, O, mid), make.chart('column', [['', 'Rain'], ...['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'].map((m, i) => [m, String([88, 71, 64, 52, 47, 39, 28, 33, 58, 92, 104, 97][i])])], 50, 620, 700, 330, [mid], { font: O, size: 18, color: deep }),
    R(50, 1000, 340, 300, '#ffffff', { radius: 20 }), T('773 mm', 80, 1036, 290, 68, 'Fraunces', mid, { wt: 600 }), T('in total, enough to fill every bathtub in town 41 times', 80, 1134, 280, 23, O, deep, { lh: 1.35 }), R(410, 1000, 340, 300, mid, { radius: 20 }), T('128 days', 440, 1036, 290, 68, 'Fraunces', '#ffffff', { wt: 600 }), T('with at least one drop. The longest dry spell: 19 days', 440, 1134, 280, 23, O, '#ffffff', { lh: 1.35 }),
    T('Where it went', 50, 1360, 600, 40, 'Fraunces', deep, { wt: 600 }), { ...make.chart('donut', [['', 'Share'], ['River', '46'], ['Ground', '31'], ['Air', '18'], ['Pipes', '5']], 50, 1430, 700, 420, ['#0f2b33', '#2c6470', '#7fb0ae', '#d9a520'], { font: O, size: 21, color: deep }), labels: true }, T('Measured by hand, every morning at seven', 50, 1910, 700, 20, O, mid, { a: 'center' })])];
});

add('a4', 'Short report', 'document text letter', (w, h) => {
  const N1 = 'Newsreader', ink = '#1c1e21';
  return [page('#ffffff', [T('How we repair\nthe old greenhouse', 80, 90, 640, 58, N1, ink, { wt: 600, lh: 1.05, ls: -15 }), T('Report for the garden committee, March', 82, 226, 600, 18, N1, '#666c72', { i: true }), P(tx('foliage', 15), 80, 280, w - 160, 280), T('The frame is sound. The glass is not. Of 214 panes, 61 are cracked and 18 are missing, most of them on the north side where the ladder never went.', 80, 596, w - 160, 18, N1, ink, { lh: 1.55 }), T('What we found', 80, 706, 500, 26, N1, ink, { wt: 600 }), T('Rust is on the surface only and can be brushed off\nThe door hinges must be replaced\nRain gets in at the ridge, along four metres', 80, 752, w - 160, 18, N1, ink, { list: 'bullet', lh: 1.6 }), T('1', 80, h - 70, w - 160, 14, N1, '#666c72', { a: 'center' })]),
    page('#ffffff', [T('What it costs', 80, 90, 500, 26, N1, ink, { wt: 600 }), (() => { const t = make.table([['Item', 'Quantity', 'Cost'], ['Glass panes', '79', '1,580'], ['Hinges', '6', '90'], ['Ridge flashing', '4 m', '210'], ['Paint and brushes', '1', '120']], 80, 144, w - 160, 220, { font: N1, size: 17, color: ink }); t.cols = [3, 1, 1]; t.headFill = '#2f5d43'; t.band = '#f3f6f1'; t.border = { color: '#dfe5dc', width: 1 }; return t; })(), T('What we ask', 80, 410, 500, 26, N1, ink, { wt: 600 }), T('Two thousand, eight volunteers and one dry weekend in April. If the committee agrees before the end of the month, tomatoes can go in as usual.', 80, 456, w - 160, 18, N1, ink, { lh: 1.55 }), T('2', 80, h - 70, w - 160, 14, N1, '#666c72', { a: 'center' })])];
});

// ================================================================ whiteboards

const sticky = (x: number, y: number, c: string, t: string, rot = 0, s = 230) => N('note', x, y, s, s, c, t, 28, 'Kalam', '#26282b', { lh: 1.25, rot }, { shadow: hard });
add('whiteboard', 'Brainstorm', 'ideas sticky notes team', () => [page('#f5f6f3', [
  T('What if the library stayed open at night?', 120, 80, 2400, 84, 'Bricolage Grotesque', '#22282e', { wt: 700, ls: -20 }), N('ellipse', 1320, 820, 560, 380, '#22282e', 'Night\nlibrary', 76, 'Bricolage Grotesque', '#ffffff', { wt: 700, lh: 1.05 }),
  ...([['Who comes?', 260, 340, '#f8d66d', ['Students in exam weeks', 'Parents, after bedtime', 'People on night shifts']], ['What do we need?', 2100, 340, '#a5dcc6', ['Warm lamps, not tubes', 'Tea that costs nothing', 'One quiet floor']], ['What could go wrong?', 260, 1320, '#f5b0a1', ['Noise for the neighbours', 'Not enough staff', 'Falling asleep (allowed?)']], ['First small test', 2100, 1320, '#b9cdf2', ['Four Thursdays in May', 'Volunteers from the choir', 'Count who shows up']]] as const).flatMap(([t, x, y, c, notes]) => [T(t, x, y, 840, 46, 'Bricolage Grotesque', '#22282e', { wt: 700 }), ...notes.map((n, i) => sticky(x + i * 280, y + 90 + (i % 2) * 22, c, n, [-2, 1.5, -1][i]))]),
  ...([[1100, 640, 1360, 880], [2100, 640, 1840, 880], [1100, 1420, 1380, 1160], [2100, 1420, 1820, 1160]] as const).map(([a, b, c, d]) => L(a, b, c, d, '#8b918c', 4, { route: 'curve', capStart: 'dot' })),
])]);
add('whiteboard', 'Work in progress', 'kanban plan tasks project', () => [page('#eef0ec', [
  T('Work in progress', 120, 80, 1600, 84, 'Bricolage Grotesque', '#22282e', { wt: 700, ls: -20 }),
  ...([['Later', '#dfe3e0', ['Photo permission', 'Print the banner', 'Ask for the ramp', 'Rain plan']], ['Now', '#f8e3a1', ['Lighting test', 'Guest list']], ['Checking', '#cfe0f5', ['Budget, version 3']], ['Done', '#cfe9d5', ['Book the hall', 'Pick the date', 'Tell the neighbours']]] as const).flatMap(([t, c, items], i) => [R(120 + i * 750, 240, 710, 1640, c, { radius: 28 }), T(t, 160 + i * 750, 274, 500, 52, 'Bricolage Grotesque', '#22282e', { wt: 700 }), ...items.map((n, k) => N('round', 160 + i * 750, 380 + k * 200, 630, 170, '#ffffff', n, 38, 'Instrument Sans', '#22282e', { a: 'left', wt: 500 }, { radius: 18, shadow: { x: 0, y: 3, blur: 10, color: '#0000001f' } }))]),
])]);
add('whiteboard', 'Decision flow', 'diagram flowchart process', () => {
  const F = 'Instrument Sans', ink = '#1d3550', box = (id: string, x: number, y: number, w: number, h: number, c: string, t: string) => N(id, x, y, w, h, c, t, 40, F, ink, { wt: 600, lh: 1.2 }, { stroke: { color: ink, width: 3 } });
  const a = box('pill', 1350, 160, 500, 150, '#cfe9d5', 'A request comes in'), b = box('diamond', 1300, 460, 600, 380, '#fdf0c4', 'Is it urgent?'), c = box('round', 2200, 565, 560, 170, '#f7c9bd', 'Call the person on duty'), d = box('diamond', 1300, 1000, 600, 380, '#fdf0c4', 'Do we know how?'), e = box('round', 2200, 1105, 560, 170, '#dbe7f8', 'Ask, then write it down'), f = box('round', 1320, 1560, 560, 170, '#dbe7f8', 'Do it this week'), g = box('pill', 420, 1570, 480, 150, '#cfe9d5', 'Tell them it is done');
  const go = (p: ShapeEl, q: ShapeEl, x1: number, y1: number, x2: number, y2: number) => L(x1, y1, x2, y2, ink, 5, { capEnd: 'arrow', from: p.id, to: q.id });
  return [page('#fbfbf8', [T('When someone asks for help', 160, 150, 900, 76, F, ink, { wt: 700, lh: 1.1 }), go(a, b, 1600, 310, 1600, 460), go(b, c, 1900, 650, 2200, 650), go(b, d, 1600, 840, 1600, 1000), go(d, e, 1900, 1190, 2200, 1190), go(d, f, 1600, 1380, 1600, 1560), go(f, g, 1320, 1645, 900, 1645), L(2480, 1275, 1880, 1645, ink, 5, { route: 'elbow', capEnd: 'arrow', from: e.id, to: f.id, fromPort: 2, toPort: 1, pin: true }), a, b, c, d, e, f, g, ...([['Yes', 1990, 590], ['No', 1630, 890], ['No', 1990, 1130], ['Yes', 1630, 1440]] as const).map(([t, x, y]) => T(t, x, y, 120, 34, F, '#5a6f86', { wt: 600 }))])];
});

// ================================================================ brand

add('logo', 'Fennel', 'plant food round', () => [page('#f3f1e4', [S('ellipse', 100, 100, 600, 600, '#1f4a31'), I('plant-2', 270, 200, 260, '#e3ecc4'), T('fennel', 150, 470, 500, 96, 'Young Serif', '#f3f1e4', { a: 'center' })])]);
add('logo', 'Harbor nine', 'sea badge vintage', () => [page('#ffffff', [S('burst', 90, 90, 620, 620, '#17233b'), S('ellipse', 160, 160, 480, 480, '', { stroke: { color: '#ffffff', width: 4 } }), { ...T('HARBOR NINE', 215, 212, 370, 58, 'Bebas Neue', '#ffffff', { a: 'center', ls: 80 }), curve: 38, y: 205 }, I('anchor', 300, 300, 200, '#ffffff'), T('since this morning', 240, 520, 320, 32, 'Josefin Sans', '#ffffff', { a: 'center' })])]);
add('logo', 'Mono', 'letter minimal tech', () => [page('#ffffff', [R(150, 150, 240, 240, '#111111'), S('ellipse', 410, 150, 240, 240, '#ff5b3a'), S('quarter', 150, 410, 240, 240, '#ff5b3a', { flipY: true }), S('triangle', 410, 410, 240, 240, '#111111')])]);
add('wallpaper', 'Long dunes', 'desktop background calm', (w, h) => [page('#f3dcc0', [T('One thing at a time', 160, h - 260, 1600, 90, 'Instrument Serif', '#fff3dc')], { bgImage: back(tx('dunes', 11), w, h) })]);
add('phone', 'Warm orb', 'phone background gradient', (w, h) => [page('#f4ede2', [], { bgImage: back(tx('orb', 4), w, h) })]);
