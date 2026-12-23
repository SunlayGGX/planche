// PowerPoint files. Text, simple shapes, tables and common charts stay editable; the rest becomes a picture that looks the same.
import Pptx from 'pptxgenjs';
import { parseData } from '../core/charts.ts';
import { bounds } from '../core/geometry.ts';
import { type Design, type El, type Fill, type Page, type TextBody, lineEnds } from '../core/model.ts';
import { drawPage, insetOf, tableEdges } from '../core/paint.ts';
import { parseColor, toHex } from '../core/util.ts';
import { makeEnv, newCanvas, picturesReady } from './assets.ts';
import { safeUrl } from './desktop.ts';
import { reach, renderEls } from './export.ts';
import { fontsReady } from './fonts.ts';

const SHAPE: Record<string, string> = { rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', corner: 'rtTriangle', diamond: 'diamond', parallelogram: 'parallelogram', trapezoid: 'trapezoid', poly5: 'pentagon', poly6: 'hexagon', poly8: 'octagon', plus: 'mathPlus', step: 'homePlate', chevron: 'chevron', arrow: 'rightArrow', arrow2: 'leftRightArrow', heart: 'heart', star5: 'star5' };
const CHART: Record<string, string> = { column: 'bar', stacked: 'bar', bar: 'bar', line: 'line', area: 'area', pie: 'pie', donut: 'doughnut', radar: 'radar' };
const hex = (c: string) => { const [r, g, b] = parseColor(c); return toHex(r, g, b).slice(1).toUpperCase(); };
const clear = (c: string, opacity = 1) => Math.round((1 - parseColor(c)[3] * opacity) * 100);

export async function exportPptx(d: Design, progress: (share: number) => void, signal: AbortSignal): Promise<Blob> {
  const deck = new Pptx(), k = (d.w >= d.h ? 13.333 / d.w : 7.5 / d.w), pt = k * 72; // inches and points per design pixel
  deck.defineLayout({ name: 'P', width: d.w * k, height: d.h * k }); deck.layout = 'P'; deck.title = d.name;
  await fontsReady(d);
  const runs = (b: TextBody, link?: string) => b.runs.flatMap((r) => {
    const s = { ...b.style, ...r.s }, lines = (b.upper ? r.t.toUpperCase() : r.t).split('\n');
    return lines.map((text, i) => ({ text, options: { fontFace: s.font, fontSize: Math.round(s.size * pt * 10) / 10, bold: s.weight >= 600, italic: s.italic, underline: s.underline ? { style: 'sng' as const } : undefined, strike: s.strike ? ('sngStrike' as const) : undefined, color: hex(s.color), transparency: clear(s.color), charSpacing: b.spacing ? (s.size * b.spacing * pt) / 1000 : undefined, breakLine: i < lines.length - 1, bullet: b.list ? (b.list === 'number' ? { type: 'number' as const } : true) : undefined, hyperlink: link ? { url: link } : undefined } }));
  });
  for (const [i, p] of d.pages.entries()) {
    signal.throwIfAborted();
    const slide = deck.addSlide(), solid = (f: Fill): f is string => typeof f === 'string';
    if (p.bgImage || !solid(p.bg)) slide.background = { data: await flat(d, { ...p, els: [] }) }; else if (p.bg) slide.background = { color: hex(p.bg) };
    if (p.notes) slide.addNotes(p.notes);
    for (const e of p.els) {
      if (e.hidden) continue;
      const at = { x: e.x * k, y: e.y * k, w: e.w * k, h: e.h * k }, rotate = Math.round(((e.rot % 360) + 360) % 360), link = e.link ? safeUrl(e.link) : '', plainLook = !e.blend && !e.flipX && !e.flipY;
      if (e.type === 'text' && !e.effect && !e.curve && e.opacity === 1) {
        slide.addText(runs(e.body, link), { ...at, w: at.w + 0.04, rotate, align: e.body.align, valign: 'top', margin: 0, lineSpacingMultiple: Math.round((e.body.lineHeight / 1.2) * 100) / 100, wrap: true, fit: 'none' });
      } else if (e.type === 'shape' && SHAPE[e.shape] && solid(e.fill) && plainLook && !e.shadow) {
        const kind = (e.shape === 'rect' && e.radius ? 'roundRect' : SHAPE[e.shape]) as Parameters<typeof slide.addShape>[0], line = e.stroke?.width ? { color: hex(e.stroke.color), width: e.stroke.width * pt, dashType: e.stroke.dash === 'dash' ? ('dash' as const) : e.stroke.dash === 'dot' ? ('sysDot' as const) : ('solid' as const) } : undefined;
        const fill = e.fill ? { color: hex(e.fill), transparency: clear(e.fill, e.opacity) } : undefined, rectRadius = kind === 'roundRect' ? Math.min(at.w, at.h) * (e.shape === 'round' && !e.radius ? 0.16 : Math.min(0.5, (e.radius ?? 0) / Math.min(e.w, e.h))) : undefined;
        if (e.text) slide.addText(runs(e.text, link), { ...at, shape: kind, fill, line, rotate, rectRadius, align: e.text.align, valign: 'middle', margin: insetOf(e).map((v) => v * pt) as [number, number, number, number], lineSpacingMultiple: Math.round((e.text.lineHeight / 1.2) * 100) / 100 });
        else slide.addShape(kind, { ...at, fill, line, rotate, rectRadius, hyperlink: link ? { url: link } : undefined });
      } else if (e.type === 'line' && e.route === 'straight' && e.opacity === 1 && ['none', 'arrow', 'open', 'dot', 'diamond'].includes(e.capStart) && ['none', 'arrow', 'open', 'dot', 'diamond'].includes(e.capEnd)) {
        const { a, b } = lineEnds(e), cap = (c: string) => ({ arrow: 'triangle', open: 'arrow', dot: 'oval', diamond: 'diamond' })[c] as 'triangle' | undefined ?? 'none';
        slide.addShape('line', { ...at, flipH: b[0] < a[0], flipV: b[1] < a[1], line: { color: hex(e.stroke.color), width: e.stroke.width * pt, beginArrowType: cap(e.capStart), endArrowType: cap(e.capEnd), dashType: e.stroke.dash === 'dash' ? 'dash' : e.stroke.dash === 'dot' ? 'sysDot' : 'solid' } });
      } else if (e.type === 'table' && !rotate && e.opacity === 1) {
        const { x, y } = tableEdges(e), border = e.border.width ? { type: 'solid' as const, pt: e.border.width * pt, color: hex(e.border.color) } : { type: 'none' as const };
        slide.addTable(e.cells.map((r, ri) => r.map((c) => { const head = e.header && ri === 0, fill = c.fill ?? (head ? e.headFill : e.band && (ri - (e.header ? 1 : 0)) % 2 ? e.band : ''); return { text: c.t, options: { align: c.align ?? 'left', valign: 'middle' as const, bold: head || c.bold, color: hex(c.color ?? (head ? e.headColor : e.style.color)), fill: fill ? { color: hex(fill) } : undefined, border } }; })), { x: at.x, y: at.y, w: at.w, colW: x.slice(1).map((v, j) => (v - x[j]) * k), rowH: y.slice(1).map((v, j) => (v - y[j]) * k), fontFace: e.style.font, fontSize: Math.round(e.style.size * pt * 10) / 10 });
      } else if (e.type === 'chart' && CHART[e.chart] && !rotate && e.opacity === 1) {
        const { names, labels, values } = parseData(e.data), round = e.chart === 'pie' || e.chart === 'donut', size = Math.max(6, Math.round(e.style.size * pt)), color = hex(e.style.color);
        slide.addChart(CHART[e.chart] as Parameters<typeof slide.addChart>[0], (round ? values.slice(0, 1) : values).map((v, j) => ({ name: names[j], labels, values: v })), { ...at, barDir: e.chart === 'bar' ? 'bar' : 'col', barGrouping: e.chart === 'stacked' ? 'stacked' : 'clustered', chartColors: (round ? labels : names).map((_, j) => hex(e.colors[j % e.colors.length])), showLegend: e.legend && (round || names.length > 1), legendPos: 't', legendFontFace: e.style.font, legendFontSize: size, legendColor: color, catAxisLabelFontFace: e.style.font, valAxisLabelFontFace: e.style.font, catAxisLabelFontSize: size, valAxisLabelFontSize: size, catAxisLabelColor: color, valAxisLabelColor: color, showValue: e.labels, showPercent: false, dataLabelFontSize: size, dataLabelColor: color, holeSize: 60, valGridLine: e.grid ? { color: 'D9DBD5', size: 0.5 } : { style: 'none' } });
      } else {
        const c = await renderEls(d, [{ ...e, link: undefined } as El], Math.min(3, 2400 / Math.max(e.w, e.h))), b = bounds([e]), grow = reach([e]);
        slide.addImage({ data: c.canvas.toDataURL('image/png'), x: (b.x - grow) * k, y: (b.y - grow) * k, w: (Math.max(b.w, 1) + grow * 2) * k, h: (Math.max(b.h, 1) + grow * 2) * k, altText: e.alt, hyperlink: link ? { url: link } : undefined });
      }
    }
    progress((i + 1) / d.pages.length);
  }
  return (await deck.write({ outputType: 'blob' })) as Blob;
}
async function flat(d: Design, p: Page): Promise<string> {
  const s = Math.min(2, 2400 / Math.max(d.w, d.h)), c = newCanvas(d.w * s, d.h * s);
  await picturesReady([p], d.w, d.h, s);
  c.scale(s, s); drawPage(c, p, d.w, d.h, makeEnv(s));
  return c.canvas.toDataURL('image/jpeg', 0.92);
}
