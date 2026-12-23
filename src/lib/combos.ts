// Small ready-made pieces for the panels: text pairs, lines, sticky notes, tables. Written for Planche.
import { type CharStyle, type El, type TextBody, type TextEl, make } from '../core/model.ts';
import { rng, uid } from '../core/util.ts';

export interface Piece { name: string; tags: string; els: () => El[] }

const T = (t: string, x: number, y: number, w: number, size: number, font: string, color: string, weight = 400, more: Partial<TextBody> = {}, el: Partial<TextEl> = {}, style: Partial<CharStyle> = {}): TextEl => {
  const lh = more.lineHeight ?? 1.1;
  return { ...make.text(t, x, y, w, { font, size, color, weight, ...style }, { align: 'center', lineHeight: lh, ...more }), h: size * lh * t.split('\n').length, ...el };
};
/** The parts of a piece stay together. */
const together = (f: () => El[]) => () => { const g = uid(); return f().map((e) => ({ ...e, groups: [g] })); };
const text = (name: string, f: () => El[]): Piece => ({ name, tags: 'text title', els: together(f) });
const ink = '#1d1f1e';

export const COMBOS: Piece[] = [
  text('Open house', () => [T('OPEN', 0, 0, 420, 34, 'Jost', ink, 500, { spacing: 520 }), T('House', 0, 36, 420, 134, 'Fraunces', '#8c3f27', 600, { spacing: -20 }), T('Saturday, from ten to six', 0, 192, 420, 24, 'DM Sans', ink)]),
  text('Late summer', () => [T('late', 0, 0, 300, 90, 'Caveat', '#c4502b', 700), T('SUMMER', 0, 62, 420, 104, 'Bebas Neue', ink, 400, { spacing: 30 })]),
  text('Field notes', () => [T('Field notes', 0, 0, 440, 72, 'Young Serif', '#2f5d43', 400, { align: 'left' }), make.line(0, 98, 440, 98, { color: '#2f5d43', width: 3 }), T('Vol. 3', 0, 110, 200, 22, 'Space Mono', '#2f5d43', 400, { align: 'left' }), T('Spring walks', 220, 110, 220, 22, 'Space Mono', '#2f5d43', 400, { align: 'right' })]),
  text('Thank you card', () => [T('thank you', 0, 0, 420, 112, 'Sacramento', '#6b2f4f', 400), T('FOR COMING ALL THIS WAY', 0, 152, 420, 19, 'Josefin Sans', '#6b2f4f', 500, { spacing: 260 })]),
  text('Big number', () => [T('24', 0, 0, 250, 210, 'Anton', '#e2583e', 400, { align: 'left', lineHeight: 1 }), T('hours\nto go', 232, 58, 220, 58, 'Archivo', ink, 700, { align: 'left', lineHeight: 1 })]),
  text('Night shift', () => [T('Night shift', 0, 0, 460, 66, 'Monoton', '#6a5d92', 400), T('Coffee until four in the morning', 0, 88, 460, 22, 'Space Grotesk', ink, 500)]),
  text('Marked words', () => [T('Read this', 0, 0, 380, 70, 'Bricolage Grotesque', ink, 800, {}, { effect: { type: 'highlight', size: 46, radius: 16, opacity: 100, color: '#f6c445' } }), T('before you paint the wall', 0, 104, 380, 26, 'Instrument Sans', ink)]),
  text('Around the corner', () => [{ ...T('AROUND THE CORNER', 0, 0, 360, 28, 'Outfit', '#2d5d5b', 600, { spacing: 90 }), curve: 45, h: 130 }, make.graphic('icon:map-pin', 135, 96, 90, 90, { '#1d1f1e': '#e2583e' })]),
  text('Layered', () => [T('PRINT', 0, 0, 440, 114, 'Alfa Slab One', '#c8553d', 400, {}, { effect: { type: 'misprint', size: 24, distance: 40, angle: 40, color: '#f2b63d' } }), T('is a slow thing', 60, 118, 360, 58, 'Shadows Into Light', ink)]),
  text('Quote', () => [T('“', 0, 0, 90, 150, 'DM Serif Display', '#0e7c66', 400, { align: 'left', lineHeight: 1 }), T('Leave some of the\nwall empty.', 78, 24, 380, 46, 'DM Serif Display', ink, 400, { align: 'left', lineHeight: 1.15 }), T('Note to self', 80, 142, 300, 20, 'DM Sans', '#6a6f69', 500, { align: 'left' })]),
  text('Double', () => [T('Double', 0, 0, 420, 94, 'Unbounded', '#1c8fb3', 800, { spacing: -40 }, { effect: { type: 'echo', distance: 46, angle: 60, color: '#1c8fb3' } }), T('or nothing', 0, 120, 420, 34, 'Unbounded', ink, 400)]),
  text('Recipe', () => [T('Plum & thyme', 0, 0, 440, 62, 'Playfair Display', '#6b2f4f', 700, {}, {}, { italic: true }), T('a tart for eight', 0, 80, 440, 28, 'EB Garamond', ink)]),
  text('Sign', () => [make.shape('pill', 0, 0, 420, 110, '#1d1f1e'), T('Back in five', 20, 22, 380, 56, 'Pacifico', '#f6c445', 400)]),
  text('Agenda line', () => [T('09:30', 0, 6, 120, 34, 'DM Mono', '#e2583e', 400, { align: 'left' }), T('Welcome and coffee', 140, 0, 340, 32, 'Work Sans', ink, 600, { align: 'left' }), T('Main hall, ground floor', 140, 42, 340, 22, 'Work Sans', '#6a6f69', 400, { align: 'left' })]),
];

const line = (name: string, tags: string, more: Partial<ReturnType<typeof make.line>>, dash?: 'dash' | 'dot', bent = 0): Piece => ({ name, tags: `line connector ${tags}`, els: () => [make.line(0, bent, 300, 0, { color: ink, width: 6, dash }, more)] });
export const LINES: Piece[] = [
  line('Line', 'rule divider', {}), line('Dashed line', 'dash', {}, 'dash'), line('Dotted line', 'dot', {}, 'dot'), line('Arrow', 'arrow', { capEnd: 'arrow' }), line('Double arrow', 'arrow', { capStart: 'arrow', capEnd: 'arrow' }),
  line('Line with dots', 'dot', { capStart: 'dot', capEnd: 'dot' }), line('Elbow arrow', 'arrow flow diagram', { route: 'elbow', capEnd: 'arrow' }, undefined, 130), line('Curved arrow', 'arrow flow diagram', { route: 'curve', capEnd: 'arrow' }, undefined, 130), line('Dashed curve', 'dash flow', { route: 'curve', capEnd: 'arrow' }, 'dash', 130),
];

const NOTE_COLORS = ['#f9dc7a', '#f6b8a2', '#bfdcc0', '#b9d7ea', '#d9c8ec', '#f4f1e9'];
export const NOTES: Piece[] = NOTE_COLORS.map((c, i) => ({ name: 'Sticky note', tags: 'sticky note memo brainstorm', els: () => [make.shape('note', 0, 0, 220, 220, c, { rot: [0, -2, 1.5, 0, 2, -1][i], shadow: { x: 0, y: 5, blur: 14, color: '#00000038' }, text: make.text('Your idea', 0, 0, 1, { font: 'Kalam', size: 26, color: ink }, { align: 'left' }).body })] }));

const SHEET = [['Item', 'Size', 'Price'], ['Oak shelf', '90 cm', '$48'], ['Paper lamp', '45 cm', '$36'], ['Wool rug', '2 × 3 m', '$210']];
export const TABLES: Piece[] = ([['Plain table', {}], ['Banded table', { band: '#eef1ea', headFill: '#2d5d5b', border: { color: '#ffffff', width: 2 } }], ['Light table', { headFill: '', headColor: ink, border: { color: '#d3d6cf', width: 1 } }], ['Warm table', { headFill: '#c8553d', band: '#fbeee6', border: { color: '#ecd3c5', width: 1 } }]] as const).map(([name, look]) => ({ name, tags: 'table grid rows columns price', els: () => [{ ...make.table(SHEET, 0, 0, 460, 200, { font: 'Instrument Sans', size: 20 }), ...look }] }));

/** Handwritten words and marks drawn with the pen. */
const stroke = (seed: number, pts: [number, number][]) => { const r = rng(seed); return pts.map(([x, y]): [number, number, number] => [x, y, 0.45 + r() * 0.3]); };
const mark = (name: string, tags: string, w: number, h: number, pts: [number, number][], color = '#e2583e', size = 9): Piece => ({ name, tags: `mark doodle ${tags}`, els: () => [{ id: uid(), type: 'draw', x: 0, y: 0, w, h, rot: 0, opacity: 1, brush: 'pen', color, size, pts: stroke(name.length, pts) }] });
const loop = (n: number, f: (t: number) => [number, number]) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
export const MARKS: Piece[] = [
  mark('Circle around', 'circle ring', 260, 150, loop(46, (t) => { const a = -2 + t * 7.1, k = 0.46 + t * 0.04; return [0.5 + Math.cos(a) * k, 0.5 + Math.sin(a) * k]; })),
  mark('Underline', 'underline swoosh', 280, 40, loop(40, (t) => (t < 0.5 ? [t * 2, 0.35 - Math.sin(t * 6.28) * 0.25] : [1 - (t - 0.5) * 1.7, 0.45 + (t - 0.5) * 1]))),
  mark('Zigzag', 'scribble', 240, 60, loop(12, (t) => [t, Math.round(t * 12) % 2 ? 0.9 : 0.1])),
  mark('Spiral', 'curl', 160, 160, loop(80, (t) => { const a = t * 19, k = 0.04 + t * 0.44; return [0.5 + Math.cos(a) * k, 0.5 + Math.sin(a) * k]; }), '#2d5d5b', 7),
  mark('Tick', 'check done', 140, 110, [[0.05, 0.5], [0.2, 0.7], [0.36, 0.94], [0.6, 0.5], [0.96, 0.04]], '#0e7c66', 13),
  mark('Wavy line', 'wave', 300, 40, loop(60, (t) => [t, 0.5 + Math.sin(t * 25) * 0.4]), '#1c8fb3', 7),
];
