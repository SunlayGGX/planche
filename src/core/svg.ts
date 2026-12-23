// A 2D context that writes SVG instead of pixels: the painter draws into it as if it were a canvas.
// Only what the painter uses is here. Used for SVG, PDF and web page exports, and for tests.
import { parseColor, toHex } from './util.ts';

type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const f = (v: number) => String(Math.round(v * 1000) / 1000);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

class Paint { stops: [number, string][] = []; attrs: string; tag: string; constructor(tag: string, attrs: string) { this.tag = tag; this.attrs = attrs; } addColorStop(at: number, color: string) { this.stops.push([at, color]); } }

/** Where a picture's bytes are: a data URL, or SVG source to inline. Filled by the export before drawing. */
export const hrefs = new WeakMap<object, string>();

interface State { m: M; fillStyle: string | Paint; strokeStyle: string | Paint; lineWidth: number; lineCap: string; lineJoin: string; miterLimit: number; globalAlpha: number; globalCompositeOperation: string; font: string; letterSpacing: string; textAlign: string; textBaseline: string; shadowColor: string; shadowBlur: number; shadowOffsetX: number; shadowOffsetY: number; dash: number[]; filter: string; opened: number }

export class SvgContext implements State {
  m: M = [1, 0, 0, 1, 0, 0];
  fillStyle: string | Paint = '#000000'; strokeStyle: string | Paint = '#000000';
  lineWidth = 1; lineCap = 'butt'; lineJoin = 'miter'; miterLimit = 10; globalAlpha = 1; globalCompositeOperation = 'source-over';
  font = '10px sans-serif'; letterSpacing = '0px'; textAlign = 'left'; textBaseline = 'alphabetic';
  shadowColor = '#00000000'; shadowBlur = 0; shadowOffsetX = 0; shadowOffsetY = 0; dash: number[] = []; filter = 'none'; opened = 0;
  out: string[] = []; defs: string[] = []; path = '';
  private stack: State[] = []; private ids = 0; private known = new Map<string, string>(); private prefix: string; private ruler: { font: string; letterSpacing: string; measureText(t: string): TextMetrics };

  constructor(ruler: SvgContext['ruler'], prefix = 'p') { this.ruler = ruler; this.prefix = prefix; }

  private def(make: (id: string) => string): string {
    const key = make('');
    let id = this.known.get(key);
    if (!id) { id = `${this.prefix}${++this.ids}`; this.known.set(key, id); this.defs.push(make(id)); }
    return id;
  }
  save() { const { out: _o, defs: _d, path: _p, ...s } = this as unknown as State & { out: unknown; defs: unknown; path: unknown }; this.stack.push({ ...s, dash: [...this.dash] }); this.opened = 0; }
  restore() {
    for (; this.opened > 0; this.opened--) this.out.push('</g>');
    const s = this.stack.pop();
    if (s) for (const k of ['m', 'fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'globalAlpha', 'globalCompositeOperation', 'font', 'letterSpacing', 'textAlign', 'textBaseline', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'dash', 'filter', 'opened'] as const) (this as Record<string, unknown>)[k] = s[k];
  }
  transform(a: number, b: number, c: number, d: number, e: number, g: number) { this.m = mul(this.m, [a, b, c, d, e, g]); }
  translate(x: number, y: number) { this.transform(1, 0, 0, 1, x, y); }
  scale(x: number, y: number) { this.transform(x, 0, 0, y, 0, 0); }
  rotate(a: number) { this.transform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0); }

  beginPath() { this.path = ''; }
  moveTo(x: number, y: number) { this.path += `M${f(x)} ${f(y)}`; }
  lineTo(x: number, y: number) { this.path += `${this.path ? 'L' : 'M'}${f(x)} ${f(y)}`; }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) { this.path += `C${f(a)} ${f(b)} ${f(c)} ${f(d)} ${f(x)} ${f(y)}`; }
  quadraticCurveTo(a: number, b: number, x: number, y: number) { this.path += `Q${f(a)} ${f(b)} ${f(x)} ${f(y)}`; }
  closePath() { this.path += 'Z'; }
  rect(x: number, y: number, w: number, h: number) { this.path += `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`; }
  arc(x: number, y: number, r: number, a: number, b: number, ccw = false) { this.ellipse(x, y, r, r, 0, a, b, ccw); }
  ellipse(x: number, y: number, rx: number, ry: number, _rot: number, a: number, b: number, ccw = false) {
    let sweep = ccw ? a - b : b - a;
    const full = Math.abs(sweep) >= Math.PI * 2 - 1e-9;
    sweep = full ? Math.PI * 2 : ((sweep % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const at = (t: number) => `${f(x + Math.cos(t) * rx)} ${f(y + Math.sin(t) * ry)}`, dir = ccw ? -1 : 1, n = sweep > Math.PI * 0.99 ? 2 : 1;
    this.path += `${this.path && !this.path.endsWith('Z') ? 'L' : 'M'}${at(a)}`;
    for (let i = 1; i <= n; i++) this.path += `A${f(rx)} ${f(ry)} 0 0 ${ccw ? 0 : 1} ${at(a + (dir * sweep * i) / n)}`;
  }

  private paint(name: 'fill' | 'stroke', p: string | Paint): string {
    if (p instanceof Paint) {
      const id = this.def((i) => `<${p.tag} id="${i}" gradientUnits="userSpaceOnUse" ${p.attrs}>${p.stops.map(([o, c]) => { const [r, g, b, a] = parseColor(c); return `<stop offset="${f(o)}" stop-color="${toHex(r, g, b)}"${a < 1 ? ` stop-opacity="${f(a)}"` : ''}/>`; }).join('')}</${p.tag}>`);
      return `${name}="url(#${id})"`;
    }
    const [r, g, b, a] = parseColor(p);
    return `${name}="${toHex(r, g, b)}"${a < 1 ? ` ${name}-opacity="${f(a)}"` : ''}`;
  }
  /** Shadow, opacity and blending go on a group outside the transform, as canvas does. */
  private emit(tag: string) {
    const attrs: string[] = [], style: string[] = [];
    if (this.globalAlpha < 1) attrs.push(`opacity="${f(this.globalAlpha)}"`);
    const [r, g, b, a] = parseColor(this.shadowColor);
    if (a > 0 && (this.shadowBlur || this.shadowOffsetX || this.shadowOffsetY)) attrs.push(`filter="url(#${this.def((i) => `<filter id="${i}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${f(this.shadowOffsetX)}" dy="${f(this.shadowOffsetY)}" stdDeviation="${f(this.shadowBlur / 2)}" flood-color="${toHex(r, g, b)}" flood-opacity="${f(a)}"/></filter>`)})"`);
    if (this.globalCompositeOperation !== 'source-over') style.push(`mix-blend-mode:${this.globalCompositeOperation}`);
    if (style.length) attrs.push(`style="${style.join(';')}"`);
    this.out.push(attrs.length ? `<g ${attrs.join(' ')}>${tag}</g>` : tag);
  }
  private get at() { return this.m.every((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 1e-9) ? '' : ` transform="matrix(${this.m.map((v, i) => (i < 4 ? String(Math.round(v * 1e6) / 1e6) : f(v))).join(' ')})"`; }
  private get line() { return `${this.paint('stroke', this.strokeStyle)} stroke-width="${f(this.lineWidth)}"${this.lineCap !== 'butt' ? ` stroke-linecap="${this.lineCap}"` : ''}${this.lineJoin !== 'miter' ? ` stroke-linejoin="${this.lineJoin}"` : ''}${this.dash.length ? ` stroke-dasharray="${this.dash.map(f).join(' ')}"` : ''}`; }

  fill(rule?: string) { if (this.path) this.emit(`<path d="${this.path}" ${this.paint('fill', this.fillStyle)}${rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}${this.at}/>`); }
  stroke() { if (this.path) this.emit(`<path d="${this.path}" fill="none" ${this.line}${this.at}/>`); }
  clip(rule?: string) {
    const d = this.path, at = this.at, id = this.def((i) => `<clipPath id="${i}"><path d="${d}"${rule === 'evenodd' ? ' clip-rule="evenodd"' : ''}${at}/></clipPath>`);
    this.out.push(`<g clip-path="url(#${id})">`); this.opened++;
  }
  /** Draws into one group with its own opacity, so overlapping parts do not show through each other. */
  group(alpha: number, blend: string, draw: () => void) {
    this.save();
    this.out.push(`<g${alpha < 1 ? ` opacity="${f(alpha)}"` : ''}${blend && blend !== 'source-over' ? ` style="mix-blend-mode:${blend}"` : ''}>`); this.opened++;
    this.globalAlpha = 1; this.globalCompositeOperation = 'source-over';
    draw();
    this.restore();
  }
  /** Draws `line` except where `holes` would paint. */
  knockout(line: () => void, holes: () => void) {
    const keep = this.out;
    this.out = []; holes();
    const cut = this.out.join(''), all = 'x="-99999" y="-99999" width="199999" height="199999"';
    this.out = keep;
    const id = this.def((i) => `<mask id="${i}" maskUnits="userSpaceOnUse" ${all}><rect ${all} fill="#ffffff"/>${cut}</mask>`);
    this.out.push(`<g mask="url(#${id})">`); line(); this.out.push('</g>');
  }
  fillRect(x: number, y: number, w: number, h: number) { const p = this.path; this.path = ''; this.rect(x, y, w, h); this.fill(); this.path = p; }
  strokeRect(x: number, y: number, w: number, h: number) { const p = this.path; this.path = ''; this.rect(x, y, w, h); this.stroke(); this.path = p; }
  clearRect() { /* an SVG page starts empty */ }
  setLineDash(d: number[]) { this.dash = d; }

  private text(t: string, x: number, y: number, look: string) {
    const [, italic, weight, size, family] = /^(italic )?(\d+) ([\d.]+)px (.+)$/.exec(this.font) ?? [, '', '400', '16', 'sans-serif'];
    const gap = parseFloat(this.letterSpacing), anchor = { center: 'middle', right: 'end', end: 'end' }[this.textAlign];
    this.emit(`<text x="${f(x)}" y="${f(y)}" font-family="${esc(family!.replace(/"/g, "'"))}" font-size="${size}"${weight !== '400' ? ` font-weight="${weight}"` : ''}${italic ? ' font-style="italic"' : ''}${gap ? ` letter-spacing="${f(gap)}"` : ''}${anchor ? ` text-anchor="${anchor}"` : ''}${this.textBaseline === 'middle' ? ' dominant-baseline="central"' : ''} xml:space="preserve" ${look}${this.at}>${esc(t)}</text>`);
  }
  fillText(t: string, x: number, y: number) { this.text(t, x, y, this.paint('fill', this.fillStyle)); }
  strokeText(t: string, x: number, y: number) { this.text(t, x, y, `fill="none" ${this.line}`); }
  measureText(t: string) { this.ruler.font = this.font; this.ruler.letterSpacing = this.letterSpacing; return this.ruler.measureText(t); }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number) { return new Paint('linearGradient', `x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"`); }
  createRadialGradient(_x: number, _y: number, _r: number, x: number, y: number, r: number) { return new Paint('radialGradient', `cx="${f(x)}" cy="${f(y)}" r="${f(r)}"`); }

  drawImage(img: { width: number; height: number; toDataURL?: (t?: string) => string }, ...a: number[]) {
    const href = hrefs.get(img) ?? img.toDataURL?.('image/png');
    if (!href) return;
    const [sx, sy, sw, sh, x, y, w, h] = a.length === 8 ? a : [0, 0, img.width, img.height, a[0], a[1], a[2] ?? img.width, a[3] ?? img.height];
    if (!(sw > 0 && sh > 0)) return;
    const kx = w / sw, ky = h / sh, whole = sx <= 0.01 && sy <= 0.01 && Math.abs(sw - img.width) < 0.5 && Math.abs(sh - img.height) < 0.5;
    const box = `x="${f(x - sx * kx)}" y="${f(y - sy * ky)}" width="${f(img.width * kx)}" height="${f(img.height * ky)}"`;
    const tag = href.startsWith('<svg') ? href.replace(/^<svg([^>]*)>/, (_, at: string) => `<svg ${box} preserveAspectRatio="none"${at.replace(/\s(?:x|y|width|height|preserveAspectRatio)="[^"]*"/g, '')}>`) : `<image ${box} preserveAspectRatio="none" href="${href}"/>`;
    if (whole) { this.emit(`<g${this.at}>${tag}</g>`); return; }
    const id = this.def((i) => `<clipPath id="${i}"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/></clipPath>`);
    this.emit(`<g${this.at}><g clip-path="url(#${id})">${tag}</g></g>`);
  }

  /** The finished document. `css` carries embedded fonts. */
  toString(w: number, h: number, css = '', extra = '') {
    for (; this.opened > 0; this.opened--) this.out.push('</g>');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}" height="${f(h)}" viewBox="0 0 ${f(w)} ${f(h)}">${css || this.defs.length ? `<defs>${css ? `<style>${css}</style>` : ''}${this.defs.join('')}</defs>` : ''}${this.out.join('')}${extra}</svg>`;
  }
}
