// Colors, gradients and fonts.
import { type PointerEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Fill, Gradient } from '../core/model.ts';
import { colorsOf } from '../core/restyle.ts';
import { clamp, parseColor, toHex, withAlpha } from '../core/util.ts';
import { brand } from '../lib/brand.ts';
import { onSettings, saveSetting, setting, settingsStamp } from '../lib/db.ts';
import { FAMILIES, addLocalFonts, onFonts } from '../lib/fonts.ts';
import { PALETTES } from '../lib/library.ts';
import { get, hold, release } from '../lib/store.ts';
import { Btn, Choice, Drop, Icon, Search, Slider, oops, say } from './bits.tsx';

type HSV = [number, number, number];
const toHsv = (c: string): HSV => { const [r, g, b] = parseColor(c).map((v, i) => (i < 3 ? v / 255 : v)), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b); return [d ? (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0, hi ? d / hi : 0, hi]; };
const fromHsv = ([h, s, v]: HSV) => { const f = (n: number) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); }; return toHex(f(5), f(3), f(1)); };
export const cssFill = (f: Fill) => (typeof f === 'string' ? f || 'transparent' : f.kind === 'radial' ? `radial-gradient(circle, ${f.stops.map(([a, c]) => `${c} ${a * 100}%`).join(', ')})` : `linear-gradient(${f.angle}deg, ${f.stops.map(([a, c]) => `${c} ${a * 100}%`).join(', ')})`);

/** Colors used last, most recent first. */
const remember = (c: string) => { const old = setting<string[]>('recent', []); if (old[0] !== c) void saveSetting('recent', [c, ...old.filter((x) => x !== c)].slice(0, 9)); };

export function ColorArea({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const box = useRef<HTMLDivElement>(null), alpha = parseColor(value)[3], [hsv, setHsv] = useState<HSV>(() => toHsv(value)), [text, setText] = useState<string | null>(null);
  // Keep the hue while the color is grey or black: the text of the color cannot carry it.
  useEffect(() => { if (fromHsv(hsv) !== toHex(...(parseColor(value).slice(0, 3) as [number, number, number]))) setHsv(toHsv(value)); }, [value]);
  const put = (n: HSV, a = alpha) => { setHsv(n); onChange(withAlpha(fromHsv(n), a)); };
  const drag = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); put([hsv[0], clamp((e.clientX - r.left) / r.width, 0, 1), 1 - clamp((e.clientY - r.top) / r.height, 0, 1)]); };
  const eye = (window as unknown as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
  return (
    <div className="color-area">
      <div ref={box} className="sv" style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${hsv[0]} 100% 50%)` }} onPointerDown={(e) => { hold(); e.currentTarget.setPointerCapture(e.pointerId); drag(e); }} onPointerMove={(e) => e.buttons && drag(e)} onPointerUp={() => { release(); remember(value); }} onPointerCancel={release}><i style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: fromHsv(hsv) }} /></div>
      <input type="range" className="hue" aria-label="Hue" min={0} max={359} value={hsv[0]} onPointerDown={hold} onPointerUp={release} onChange={(e) => put([Number(e.target.value), hsv[1], hsv[2]])} />
      <input type="range" className="alpha" aria-label="Opacity of the color" min={0} max={100} value={alpha * 100} style={{ '--c': fromHsv(hsv) } as React.CSSProperties} onPointerDown={hold} onPointerUp={release} onChange={(e) => put(hsv, Number(e.target.value) / 100)} />
      <div className="hexline">
        <input className="text" aria-label="Color code" spellCheck={false} value={text ?? value} onChange={(e) => setText(e.target.value)} onBlur={() => setText(null)} onKeyDown={(e) => { if (e.key === 'Enter' && text) { const t = text.trim().replace(/^#?/, '#'); if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t)) { const [r, g, b, a] = parseColor(t); onChange(toHex(r, g, b, a)); remember(toHex(r, g, b, a)); } setText(null); } }} />
        {eye && <Btn icon="color-picker" label="Pick a color on the screen" onClick={() => void new eye().open().then((r) => { onChange(r.sRGBHex); remember(r.sRGBHex); }).catch(() => {})} />}
      </div>
    </div>
  );
}
export const Swatches = ({ colors, value, onPick, name }: { colors: string[]; value?: string; onPick: (c: string) => void; name?: string }) => <div className="swatches">{name && <span>{name}</span>}<div>{colors.map((c, i) => <button type="button" key={c + i} className={c === value ? 'on' : ''} style={{ '--c': c } as React.CSSProperties} title={c} aria-label={`Color ${c}`} onClick={() => onPick(c)} />)}</div></div>;

const START: Gradient = { kind: 'linear', angle: 135, stops: [[0, '#f0954d'], [1, '#6b2f4f']] };
export function FillPanel({ value, onChange, gradient, none }: { value: Fill; onChange: (f: Fill) => void; gradient?: boolean; none?: boolean }) {
  const [stop, setStop] = useState(0), g = typeof value === 'string' ? null : value, color = g ? g.stops[Math.min(stop, g.stops.length - 1)][1] : (value as string), used = get().design ? colorsOf(get().design!.pages).slice(0, 16) : [], own = brand().colors;
  const put = (c: string) => onChange(g ? { ...g, stops: g.stops.map((s, i) => (i === Math.min(stop, g.stops.length - 1) ? [s[0], c] : s)) } : c), pick = (c: string) => { put(c); remember(c); };
  const recent = setting<string[]>('recent', []);
  return (
    <div className="fill-panel">
      {gradient && <Choice label="Kind of fill" value={g ? g.kind : 'solid'} options={[{ v: 'solid', name: 'Color' }, { v: 'linear', name: 'Linear' }, { v: 'radial', name: 'Radial' }]} onChange={(k) => onChange(k === 'solid' ? color || '#0e7c66' : { ...(g ?? { ...START, stops: value ? [[0, value as string], [1, '#f6c445']] : START.stops }), kind: k })} />}
      {g && <>
        <div className="stops" style={{ background: cssFill({ ...g, kind: 'linear', angle: 90 }) }} onDoubleClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), at = clamp((e.clientX - r.left) / r.width, 0, 1), stops = [...g.stops, [at, color] as [number, string]].sort((a, b) => a[0] - b[0]); onChange({ ...g, stops }); setStop(stops.findIndex((s) => s[0] === at)); }}>
          {g.stops.map(([at, c], i) => <i key={i} className={i === stop ? 'on' : ''} style={{ left: `${at * 100}%`, background: c }} onPointerDown={(e) => { setStop(i); hold(); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={release} onPointerMove={(e) => { if (!e.buttons) return; const r = e.currentTarget.parentElement!.getBoundingClientRect(), v = clamp((e.clientX - r.left) / r.width, 0, 1); onChange({ ...g, stops: g.stops.map((s, k) => (k === i ? [v, s[1]] : s)) }); }} />)}
        </div>
        <div className="hexline">{g.kind === 'linear' && <Slider label="Angle" value={g.angle} max={360} unit="°" onChange={(angle) => onChange({ ...g, angle })} />}<Btn icon="switch-horizontal" label="Reverse" onClick={() => onChange({ ...g, stops: g.stops.map(([a, c]): [number, string] => [1 - a, c]).reverse() })} /><Btn icon="trash" label="Remove this color" disabled={g.stops.length < 3} onClick={() => { onChange({ ...g, stops: g.stops.filter((_, i) => i !== stop) }); setStop(0); }} /></div>
      </>}
      <ColorArea value={color || '#ffffff'} onChange={put} />
      {none && <Btn icon="ban" onClick={() => onChange('')}>No color</Btn>}
      {used.length > 0 && <Swatches name="In this design" colors={used} value={color} onPick={pick} />}
      {own.length > 0 && <Swatches name="Brand" colors={own} value={color} onPick={pick} />}
      {recent.length > 0 && <Swatches name="Recent" colors={recent} value={color} onPick={pick} />}
      <Swatches name="Palettes" colors={PALETTES.slice(0, 8).flatMap((p) => p.colors)} value={color} onPick={pick} />
    </div>
  );
}
export function ColorButton({ value, onChange, label, gradient, none }: { value: Fill | undefined; onChange: (f: Fill) => void; label: string; gradient?: boolean; none?: boolean }) {
  return <Drop className="wide" button={(open) => <button type="button" className={`color-button ${value === undefined ? 'mixed' : value ? '' : 'none'}`} title={label} aria-label={label} onClick={open}><i style={{ background: cssFill(value ?? '') }} /></button>}>{() => <FillPanel value={value ?? '#1d1f1e'} onChange={onChange} gradient={gradient} none={none} />}</Drop>;
}

// ---------------------------------------------------------------- fonts

const KINDS = ['All', 'Yours', 'Sans', 'Serif', 'Display', 'Script', 'Mono', 'This computer'];
export function FontList({ value, onPick }: { value?: string; onPick: (f: string) => void }) {
  const [q, setQ] = useState(''), [kind, setKind] = useState('All');
  useSyncExternalStore(onFonts, () => FAMILIES.length);
  const own = brand().fonts, list = FAMILIES.filter((f) => (kind === 'All' || f.kind === kind) && f.family.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(own.includes(b.family)) - Number(own.includes(a.family)));
  return (
    <div className="font-list">
      <Search value={q} onChange={setQ} placeholder="Search fonts" />
      <div className="chips">{KINDS.filter((k) => k === 'All' || FAMILIES.some((f) => f.kind === k)).map((k) => <button type="button" key={k} className={k === kind ? 'on' : ''} onClick={() => setKind(k)}>{k}</button>)}</div>
      <div className="scroll">{list.map((f) => <button type="button" key={f.family} className={f.family === value ? 'on' : ''} style={{ fontFamily: `"${f.family}"`, fontWeight: f.weights.includes(400) ? 400 : f.weights[0] }} onClick={() => onPick(f.family)}>{f.family}{own.includes(f.family) && <Icon n="star" size={12} />}</button>)}{!list.length && <p className="empty">No font has this name. Add your own in Your files.</p>}</div>
      {!FAMILIES.some((f) => f.kind === 'This computer') && <Btn icon="device-desktop" onClick={() => void addLocalFonts().then((n) => say(n ? `${n} fonts of this computer added` : 'No other font found')).catch(oops)}>Show the fonts of this computer</Btn>}
    </div>
  );
}
export function FontButton({ value, onChange }: { value: string | undefined; onChange: (f: string) => void }) {
  return <Drop className="wide" button={(open) => <button type="button" className="font-button" title="Font" onClick={open}><span style={{ fontFamily: `"${value}"` }}>{value ?? 'Several fonts'}</span><Icon n="chevron-down" size={14} /></button>}>{(close) => <FontList value={value} onPick={(f) => { onChange(f); close(); }} />}</Drop>;
}
/** Renders again when a brand kit or a preference changes. */
export const useSettings = () => useSyncExternalStore(onSettings, settingsStamp);
