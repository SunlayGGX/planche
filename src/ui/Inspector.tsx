// The panel on the right: everything about what is selected, or about the page.
import { useEffect, useMemo, useState } from 'react';
import { ENTRANCES, LOOPS, TRANSITIONS, animatePage } from '../core/animate.ts';
import { CHARTS } from '../core/charts.ts';
import { bounds, rescale, turn } from '../core/geometry.ts';
import { type Adjust, type Anim, type AnimStep, type ChartEl, type DrawEl, type El, type GridEl, type ImageEl, type LineEl, PX_PER, type ShapeEl, type Stroke, type TableEl, type TextEl, type VideoEl, FULL, make, newPage, plain } from '../core/model.ts';
import { TEXT_EFFECTS } from '../core/paint.ts';
import { ADJUST_KEYS, LOOKS, ONE_WAY, scaleLook } from '../core/pictures.ts';
import { parseCsv } from '../core/restyle.ts';
import { FRAMES, SHAPES } from '../core/shapes.ts';
import { clamp, round } from '../core/util.ts';
import { align, cropOf, isPicture, order, patchBody, putCrop, reframe, restyleText, setPicture, spread, textLook, tidy, toBackground, toggleStyle, zoomCrop } from '../lib/actions.ts';
import { aspectOf, assetOf, paletteOf, svgOf } from '../lib/assets.ts';
import { openLink, safeUrl } from '../lib/desktop.ts';
import { FAMILIES } from '../lib/fonts.ts';
import { svgColors } from '../lib/graphics.ts';
import { GRIDS } from '../lib/library.ts';
import { pageStart, togglePlay } from '../lib/player.ts';
import { edit, editPage, get, patchEls, selected, set, use } from '../lib/store.ts';
import { Btn, Check, Choice, Drop, Icon, Num, Pick, Section, Slider, oops, say } from './bits.tsx';
import { ColorButton, FontButton, Swatches } from './color.tsx';
import { Cutout } from './Cutout.tsx';
import { addPalette, replacePicture } from './Quick.tsx';
import { Thumb, TileView, tileOf } from './Thumb.tsx';

type Of<T extends El['type']> = Extract<El, { type: T }>;
/** Changes every selected element of some kinds. */
const put = <T extends El['type']>(types: T[], f: (e: Of<T>) => El, key?: string) => patchEls(get().sel, (e) => (types.includes(e.type as T) && !e.locked ? f(e as Of<T>) : e), key);
const every = (f: (e: El) => El, key?: string) => patchEls(get().sel, f, key);

export function Inspector() {
  const design = use((s) => s.design)!, sel = use((s) => s.sel), page = use((s) => s.page), caret = use((s) => s.caret), cell = use((s) => s.cell), crop = use((s) => s.crop), [tab, setTab] = useState<'look' | 'move' | 'place'>('look');
  const els = useMemo(() => selected(), [design, sel, page]);
  void caret; void cell; // the text section shows the letters or the cell that are selected
  if (!els.length) return <aside className="inspector" aria-label="Page"><PagePart /></aside>;
  if (crop) return <aside className="inspector" aria-label="Crop"><CropPart els={els} cell={crop.cell} /></aside>;
  return (
    <aside className="inspector" aria-label="Selection">
      <Choice label="Part" value={tab} onChange={setTab} options={[{ v: 'look', name: 'Look' }, { v: 'move', name: 'Motion' }, { v: 'place', name: 'Place' }]} />
      {tab === 'look' ? <Look els={els} cell={cell} /> : tab === 'move' ? <Motion els={els} dur={design.pages[page].dur} /> : <Place els={els} />}
    </aside>
  );
}

function Look({ els, cell }: { els: El[]; cell: number[] | null }) {
  const [e] = els, one = els.length === 1, all = (...t: El['type'][]) => els.every((x) => t.includes(x.type));
  return <>
    {all('text', 'shape', 'table', 'chart') && textLook() && <TextPart />}
    {all('text') && <EffectPart e={e as TextEl} />}
    {all('shape') && <ShapePart els={els as ShapeEl[]} />}
    {one && e.type === 'image' && <PicturePart key={e.id} e={e} />}
    {one && e.type === 'video' && <VideoPart e={e} />}
    {all('image', 'video') && <EdgePart els={els as ImageEl[]} />}
    {all('line') && <LinePart els={els as LineEl[]} />}
    {all('draw') && <DrawPart e={e as DrawEl} />}
    {one && e.type === 'graphic' && <GraphicPart key={e.id} e={e} />}
    {one && e.type === 'grid' && <GridPart e={e} cell={cell?.[0]} />}
    {one && e.type === 'table' && <TablePart e={e} cell={cell} />}
    {one && e.type === 'chart' && <ChartPart e={e} />}
    <Section title="Opacity and shadow">
      <Slider label="Opacity" value={round(e.opacity * 100)} unit="%" rest={100} onChange={(v) => every((x) => ({ ...x, opacity: v / 100 }), 'opacity')} />
      <Shade e={e} />
      <div className="row"><span className="row-label">Blend</span><Pick label="Blend with what is behind" value={e.blend ?? 'normal'} options={BLENDS} onChange={(b) => every((x) => ({ ...x, blend: b === 'normal' ? undefined : b }))} /></div>
    </Section>
  </>;
}
const BLENDS = [['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten'], ['soft-light', 'Soft light'], ['hard-light', 'Hard light'], ['color-burn', 'Color burn'], ['color-dodge', 'Color dodge'], ['difference', 'Difference'], ['luminosity', 'Luminosity']] as const;
function Shade({ e }: { e: El }) {
  const s = e.shadow, unit = Math.sqrt(e.w * Math.max(e.h, 1)) / 100, far = s ? Math.hypot(s.x, s.y) : 0, angle = s && far ? (Math.atan2(s.y, s.x) * 180) / Math.PI : 90;
  const turnTo = (d: number, a: number) => every((x) => (x.shadow ? { ...x, shadow: { ...x.shadow, x: Math.cos((a * Math.PI) / 180) * d, y: Math.sin((a * Math.PI) / 180) * d } } : x), 'shadow');
  return <>
    <Check value={!!s} onChange={(on) => every((x) => ({ ...x, shadow: on ? { x: 0, y: unit * 3, blur: unit * 9, color: '#00000059' } : undefined }))}>Shadow</Check>
    {s && <><Slider label="Distance" value={round(far, 1)} max={Math.max(20, round(unit * 30))} onChange={(v) => turnTo(v, angle)} /><Slider label="Angle" value={round((angle + 360) % 360)} max={360} unit="°" onChange={(v) => turnTo(Math.max(far, 0.01), v)} /><Slider label="Softness" value={round(s.blur, 1)} max={Math.max(20, round(unit * 50))} onChange={(blur) => every((x) => (x.shadow ? { ...x, shadow: { ...x.shadow, blur } } : x), 'shadow')} /><div className="row"><span className="row-label">Color</span><ColorButton label="Color of the shadow" value={s.color} onChange={(c) => typeof c === 'string' && every((x) => (x.shadow ? { ...x, shadow: { ...x.shadow, color: c } } : x), 'shadow')} /></div></>}
  </>;
}

// ---------------------------------------------------------------- text

const WEIGHTS: Record<number, string> = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };
function TextPart() {
  const { style: s, body: b } = textLook()!, [e] = selected(), weights = [...new Set([...(FAMILIES.find((f) => f.family === s.font)?.weights ?? [400, 700]), ...(s.weight ? [s.weight] : [])])].sort((x, y) => x - y), free = e.type === 'text' || e.type === 'shape';
  return (
    <Section title="Text">
      <FontButton value={s.font} onChange={(font) => { const w = FAMILIES.find((f) => f.family === font)?.weights ?? [400, 700], now = s.weight ?? 400; restyleText({ font, weight: w.includes(now) ? now : w.reduce((x, y) => (Math.abs(y - now) < Math.abs(x - now) ? y : x)) }); }} />
      <div className="row"><Num label="Size" value={s.size ?? 0} mixed={s.size === undefined} min={1} max={4000} onChange={(size) => restyleText({ size }, 'size')} /><Pick label="Weight" value={s.weight === undefined ? undefined : String(s.weight)} options={weights.map((w) => [String(w), WEIGHTS[w] ?? String(w)] as const)} onChange={(w) => restyleText({ weight: Number(w) })} /></div>
      <div className="row tight">
        <Btn icon="bold" label="Bold" keys="Ctrl+B" on={(s.weight ?? 400) >= 600} onClick={() => toggleStyle('b')} /><Btn icon="italic" label="Italic" keys="Ctrl+I" on={!!s.italic} onClick={() => toggleStyle('i')} /><Btn icon="underline" label="Underline" keys="Ctrl+U" on={!!s.underline} onClick={() => toggleStyle('u')} /><Btn icon="strikethrough" label="Strike through" on={!!s.strike} onClick={() => restyleText({ strike: !s.strike })} />
        {free && <Btn icon="letter-case-upper" label="Capitals" on={!!b.upper} onClick={() => patchBody({ upper: !b.upper || undefined })} />}<ColorButton label="Color of the text" value={s.color} onChange={(c) => typeof c === 'string' && restyleText({ color: c }, 'color')} />
      </div>
      {e.type !== 'chart' && <div className="row tight"><Choice label="Alignment" value={b.align} options={[{ v: 'left', icon: 'align-left', name: 'Left' }, { v: 'center', icon: 'align-center', name: 'Center' }, { v: 'right', icon: 'align-right', name: 'Right' }, ...(free ? [{ v: 'justify' as const, icon: 'align-justified', name: 'Justified' }] : [])]} onChange={(a) => patchBody({ align: a })} />
        {free && <><Btn icon="list" label="Bullets" on={b.list === 'bullet'} onClick={() => patchBody({ list: b.list === 'bullet' ? undefined : 'bullet' })} /><Btn icon="list-numbers" label="Numbers" on={b.list === 'number'} onClick={() => patchBody({ list: b.list === 'number' ? undefined : 'number' })} /></>}</div>}
      {free && <><Slider label="Line height" value={b.lineHeight} min={0.6} max={3} step={0.05} rest={1.25} onChange={(lineHeight) => patchBody({ lineHeight }, 'lh')} /><Slider label="Letter spacing" value={b.spacing} min={-100} max={600} rest={0} onChange={(spacing) => patchBody({ spacing }, 'ls')} /></>}
    </Section>
  );
}
const EFFECT_TILES = TEXT_EFFECTS.map((x): [string, string, ReturnType<typeof tileOf>] => [x.id, x.name, tileOf([{ ...make.text('Ag', 0, 0, 120, { font: 'Bricolage Grotesque', weight: 800, size: 64 }, { align: 'center' }), h: 80, effect: x.preset }], 8)]);
const LABELS: Record<string, string> = { size: 'Strength', distance: 'Distance', angle: 'Angle', blur: 'Softness', opacity: 'Opacity', radius: 'Round corners' };
function EffectPart({ e }: { e: TextEl }) {
  const fx = e.effect, def = TEXT_EFFECTS.find((x) => x.id === fx?.type), patch = (p: object) => put(['text'], (x) => ({ ...x, effect: x.effect && { ...x.effect, ...p } }), 'effect');
  return (
    <Section title="Effects" shut={!fx && !e.curve}>
      <div className="effects"><button type="button" className={fx ? '' : 'on'} onClick={() => put(['text'], (x) => ({ ...x, effect: undefined }))}>None</button>{EFFECT_TILES.map(([id, name, tile]) => <button type="button" key={id} className={fx?.type === id ? 'on' : ''} title={name} aria-label={name} onClick={() => put(['text'], (x) => ({ ...x, effect: TEXT_EFFECTS.find((t) => t.id === id)!.preset }))}><TileView tile={tile} size={44} /></button>)}</div>
      {fx && def?.uses.filter((u) => u in LABELS).map((u) => <Slider key={u} label={LABELS[u]} value={(fx[u] as number) ?? 0} max={u === 'angle' ? 360 : 100} unit={u === 'angle' ? '°' : ''} onChange={(v) => patch({ [u]: v })} />)}
      {fx && def?.uses.includes('color') && <div className="row"><span className="row-label">Color</span><ColorButton label="Color of the effect" value={fx.color} onChange={(color) => typeof color === 'string' && patch({ color })} />{def.uses.includes('color2') && <ColorButton label="Second color" value={fx.color2} onChange={(color2) => typeof color2 === 'string' && patch({ color2 })} />}</div>}
      <Slider label="Curve" value={e.curve ?? 0} min={-100} rest={0} onChange={(v) => put(['text'], (x) => (Math.abs(v) < 3 ? (x.curve ? { ...x, curve: undefined, w: Math.max(x.w, x.body.style.size * 4) } : x) : { ...x, curve: v }), 'curve')} />
    </Section>
  );
}

// ---------------------------------------------------------------- shapes, lines, drawings

const DASHES = [{ v: 'solid' as const, icon: 'minus', name: 'Solid' }, { v: 'dash' as const, icon: 'line-dashed', name: 'Dashed' }, { v: 'dot' as const, icon: 'line-dotted', name: 'Dotted' }];
function StrokePart({ value, onChange, max = 40 }: { value: Stroke | undefined; onChange: (s: Stroke | undefined) => void; max?: number }) {
  return <>
    <div className="row"><span className="row-label">Outline</span><ColorButton none label="Color of the outline" value={value?.color ?? ''} onChange={(c) => typeof c === 'string' && onChange(c ? { width: Math.max(1, round(max / 14)), ...value, color: c } : undefined)} />{value && <Choice label="Dashes" value={value.dash ?? 'solid'} options={DASHES} onChange={(dash) => onChange({ ...value, dash: dash === 'solid' ? undefined : dash })} />}</div>
    {value && <Slider label="Outline width" value={round(value.width, 1)} min={0.5} step={0.5} max={max} onChange={(width) => onChange({ ...value, width })} />}
  </>;
}
const widest = (e: El) => Math.max(8, Math.round(Math.min(e.w || e.h, e.h || e.w) / 4));
function ShapePart({ els }: { els: ShapeEl[] }) {
  const [e] = els;
  return (
    <Section title="Shape">
      <div className="row"><span className="row-label">Fill</span><ColorButton gradient none label="Fill" value={els.every((x) => x.fill === e.fill) ? e.fill : undefined} onChange={(fill) => put(['shape'], (x) => ({ ...x, fill }), 'fill')} /><Drop className="wide" button={(open) => <Btn kind="soft" onClick={open}>Other shape</Btn>}>{(close) => <ShapeGrid onPick={(shape) => { put(['shape'], (x) => ({ ...x, shape })); close(); }} />}</Drop></div>
      <StrokePart value={e.stroke} max={widest(e)} onChange={(stroke) => put(['shape'], (x) => ({ ...x, stroke }), 'stroke')} />
      {SHAPES[e.shape]?.radius && <Slider label="Round corners" value={e.radius ?? 0} max={Math.round(Math.min(e.w, e.h) / 2)} rest={0} onChange={(radius) => put(['shape'], (x) => ({ ...x, radius: radius || undefined }), 'radius')} />}
    </Section>
  );
}
const SHAPE_TILES = Object.entries(SHAPES).map(([id, s]): [string, string, ReturnType<typeof tileOf>] => { const a = s.aspect ?? 1; return [id, s.name, tileOf([make.shape(id, 0, 0, a >= 1 ? 40 : 40 * a, a >= 1 ? 40 / a : 40, '#54616b')], 2)]; });
export function ShapeGrid({ onPick, none }: { onPick: (id: string) => void; none?: boolean }) {
  return <div className="shape-grid">{none && <button type="button" title="Whole picture" aria-label="Whole picture" onClick={() => onPick('')}><Icon n="ban" /></button>}{SHAPE_TILES.map(([id, name, tile]) => <button type="button" key={id} title={name} aria-label={name} onClick={() => onPick(id)}><TileView tile={tile} size={34} /></button>)}</div>;
}
const CAPS = [['none', 'Plain'], ['arrow', 'Arrow'], ['open', 'Open arrow'], ['dot', 'Dot'], ['square', 'Square'], ['diamond', 'Diamond'], ['bar', 'Bar']] as const;
function LinePart({ els }: { els: LineEl[] }) {
  const [e] = els, patch = (p: Partial<LineEl>, key?: string) => put(['line'], (x) => ({ ...x, ...p }), key), d = get().design!;
  return (
    <Section title="Line">
      <div className="row"><span className="row-label">Color</span><ColorButton label="Color of the line" value={e.stroke.color} onChange={(color) => typeof color === 'string' && put(['line'], (x) => ({ ...x, stroke: { ...x.stroke, color } }), 'stroke')} /><Choice label="Dashes" value={e.stroke.dash ?? 'solid'} options={DASHES} onChange={(dash) => put(['line'], (x) => ({ ...x, stroke: { ...x.stroke, dash: dash === 'solid' ? undefined : dash } }))} /></div>
      <Slider label="Width" value={round(e.stroke.width, 1)} min={0.5} step={0.5} max={Math.max(12, Math.round(Math.min(d.w, d.h) / 24))} onChange={(width) => put(['line'], (x) => ({ ...x, stroke: { ...x.stroke, width } }), 'stroke')} />
      <Choice label="Path" value={e.route} options={[{ v: 'straight', name: 'Straight' }, { v: 'elbow', name: 'Elbow' }, { v: 'curve', name: 'Curve' }]} onChange={(route) => patch({ route })} />
      <div className="row"><Pick label="Start" value={e.capStart as 'none'} options={CAPS} onChange={(capStart) => patch({ capStart })} /><Btn icon="arrows-left-right" label="Turn around" onClick={() => put(['line'], (x) => ({ ...x, capStart: x.capEnd, capEnd: x.capStart }))} /><Pick label="End" value={e.capEnd as 'none'} options={CAPS} onChange={(capEnd) => patch({ capEnd })} /></div>
      {(e.from || e.to) && <Btn icon="unlink" onClick={() => patch({ from: undefined, to: undefined, fromPort: undefined, toPort: undefined, pin: undefined })}>Detach the ends</Btn>}
    </Section>
  );
}
function DrawPart({ e }: { e: DrawEl }) {
  return <Section title="Drawing"><div className="row"><span className="row-label">Color</span><ColorButton label="Color of the stroke" value={e.color} onChange={(color) => typeof color === 'string' && put(['draw'], (x) => ({ ...x, color }), 'color')} /><Pick label="Pen" value={e.brush} options={[['pen', 'Pen'], ['marker', 'Marker'], ['highlighter', 'Highlighter']] as const} onChange={(brush) => put(['draw'], (x) => ({ ...x, brush }))} /></div><Slider label="Size" value={round(e.size, 1)} min={1} max={Math.max(40, Math.round(e.size * 2))} onChange={(size) => put(['draw'], (x) => ({ ...x, size }), 'size')} /></Section>;
}
function GraphicPart({ e }: { e: Of<'graphic'> }) {
  const [colors, setColors] = useState<string[]>([]), qr = e.src.startsWith('qr:') ? e.src.slice(3) : null, [text, setText] = useState(qr ?? '');
  useEffect(() => { let on = true; void svgOf(e.src).then((s) => { if (on && s) setColors(svgColors(s)); }); return () => { on = false; }; }, [e.src]);
  return (
    <Section title={qr === null ? 'Drawing' : 'QR code'}>
      {qr !== null && <input className="text" aria-label="Text of the QR code" value={text} onChange={(ev) => { setText(ev.target.value); if (ev.target.value.trim()) put(['graphic'], (x) => ({ ...x, src: `qr:${ev.target.value.trim()}` }), 'qr'); }} />}
      {colors.length > 0 && colors.length <= 24 && <><span className="row-label">Colors</span><div className="color-list">{colors.map((c) => <ColorButton key={c} label={`Color ${c}`} value={e.colors?.[c] ?? c} onChange={(to) => typeof to === 'string' && put(['graphic'], (x) => ({ ...x, colors: { ...x.colors, [c]: to } }), `g${c}`)} />)}</div></>}
      {e.colors && <Btn icon="refresh" onClick={() => put(['graphic'], (x) => ({ ...x, colors: undefined }))}>Original colors</Btn>}
    </Section>
  );
}

// ---------------------------------------------------------------- pictures and videos

const ADJUST_NAMES: Record<string, string> = { brightness: 'Brightness', contrast: 'Contrast', highlights: 'Highlights', shadows: 'Shadows', whites: 'Whites', blacks: 'Blacks', saturation: 'Saturation', vibrance: 'Vibrance', warmth: 'Warmth', tint: 'Tint', fade: 'Fade', sharpen: 'Sharpness', blur: 'Blur', vignette: 'Vignette', grain: 'Grain' };
/** Looks and corrections of one picture, wherever it sits. */
function AdjustPart({ src, value, onChange }: { src: string; value: Adjust | undefined; onChange: (a: Adjust | undefined, key?: string) => void }) {
  const [look, setLook] = useState<{ id: string; k: number } | null>(null), a = value ?? {}, clean = (n: Adjust) => { const e = Object.entries(n).filter(([, v]) => v); return e.length ? (Object.fromEntries(e) as Adjust) : undefined; };
  const tiles = useMemo(() => LOOKS.map((l) => ({ ...l, page: newPage('', [make.image(src, 0, 0, 60, 60, { adjust: l.adjust, crop: square(aspectOf(src)) })]) })), [src]);
  return <>
    <Section title="Looks" shut><div className="looks">{tiles.map((l) => <button type="button" key={l.id} className={look?.id === l.id ? 'on' : ''} onClick={() => { setLook({ id: l.id, k: 100 }); onChange(clean(l.adjust)); }}><Thumb page={l.page} w={60} h={60} width={72} /><span>{l.name}</span></button>)}</div>{look && look.id !== 'none' && <Slider label="Strength" value={look.k} unit="%" onChange={(k) => { setLook({ ...look, k }); onChange(clean(scaleLook(LOOKS.find((l) => l.id === look.id)!.adjust, k / 100)), 'look'); }} />}</Section>
    <Section title="Light and color" shut end={value && <Btn icon="refresh" size={15} label="Original" onClick={() => { setLook(null); onChange(undefined); }} />}>
      {ADJUST_KEYS.map((k) => <Slider key={k} label={ADJUST_NAMES[k]} value={a[k] ?? 0} min={ONE_WAY.has(k) ? 0 : -100} rest={0} onChange={(v) => onChange(clean({ ...a, [k]: v }), `adjust-${k}`)} />)}
      <Check value={!!a.duotone} onChange={(on) => onChange(clean({ ...a, duotone: on ? ['#17233b', '#f7eed8'] : undefined }))}>Two colors only</Check>
      {a.duotone && <div className="row"><span className="row-label">Dark and light</span><ColorButton label="Dark color" value={a.duotone[0]} onChange={(c) => typeof c === 'string' && onChange({ ...a, duotone: [c, a.duotone![1]] }, 'duo')} /><ColorButton label="Light color" value={a.duotone[1]} onChange={(c) => typeof c === 'string' && onChange({ ...a, duotone: [a.duotone![0], c] }, 'duo')} /></div>}
    </Section>
  </>;
}
const square = (r: number) => (r > 1 ? { x: (1 - 1 / r) / 2, y: 0, w: 1 / r, h: 1 } : { x: 0, y: (1 - r) / 2, w: 1, h: r });
function Credit({ src }: { src: string }) {
  const c = assetOf(src)?.credit;
  return c ? <p className="hint">Photo: {c.by}, {c.license}. <button type="button" className="link" onClick={() => openLink(c.url)}>Source</button></p> : null;
}
function PicturePart({ e }: { e: ImageEl }) {
  const [cut, setCut] = useState(false), [colors, setColors] = useState<string[]>([]);
  if (!e.src) return <Section title="Empty frame"><Btn kind="main" className="full" icon="photo-up" onClick={() => void replacePicture(e.id)}>Choose a picture</Btn><p className="hint">Or drag a photo onto it.</p></Section>;
  return <>
    <Section title="Picture">
      <div className="buttons left"><Btn icon="crop" kind="soft" onClick={() => set({ crop: { id: e.id } })}>Crop</Btn><Btn icon="photo-up" kind="soft" onClick={() => void replacePicture(e.id)}>Replace</Btn><Btn icon="background" kind="soft" onClick={toBackground}>Backdrop</Btn></div>
      <Btn icon="scissors" kind="main" className="full" onClick={() => setCut(true)}>Remove the background</Btn>
      {colors.length ? <Swatches name="Its colors" colors={colors} onPick={(c) => { void navigator.clipboard.writeText(c).then(() => say(`${c} copied`)); }} /> : null}
      <div className="buttons left"><Btn icon="palette" onClick={() => void paletteOf(e.src).then(setColors).catch(oops)}>Find its colors</Btn>{colors.length > 0 && <Btn icon="plus" onClick={() => void addPalette(e.src).catch(oops)}>Add as swatches</Btn>}</div>
      <Credit src={e.src} />
    </Section>
    <AdjustPart src={e.src} value={e.adjust} onChange={(adjust, key) => put(['image'], (x) => ({ ...x, adjust }), key)} />
    {cut && <Cutout src={e.src} onClose={() => setCut(false)} onDone={(src) => { setCut(false); put(['image'], (x) => ({ ...x, src })); }} />}
  </>;
}
function EdgePart({ els }: { els: ImageEl[] }) {
  const [e] = els, both = <T extends El>(f: (x: T) => El, key?: string) => put(['image', 'video'], f as unknown as (x: ImageEl | VideoEl) => El, key);
  return (
    <Section title="Shape and edge">
      <div className="row"><Drop className="wide" button={(open) => <Btn kind="soft" icon="mask" onClick={open}>{e.mask ? SHAPES[e.mask]?.name ?? 'Shape' : 'Cut to a shape'}</Btn>}>{(close) => <ShapeGrid none onPick={(id) => { both<ImageEl>((x) => reframe({ ...x, mask: id || undefined, frame: undefined }, x)); close(); }} />}</Drop>
        {els.every((x) => x.type === 'image') && <Pick label="Frame" value={e.frame ?? 'none'} options={[['none', 'No frame'], ...Object.entries(FRAMES).map(([id, f]) => [id, f.name] as [string, string])]} onChange={(id) => put(['image'], (x) => reframe({ ...x, frame: id === 'none' ? undefined : id, mask: undefined }, x))} />}</div>
      {!e.mask && !e.frame && <Slider label="Round corners" value={e.radius ?? 0} max={Math.round(Math.min(e.w, e.h) / 2)} rest={0} onChange={(radius) => both<ImageEl>((x) => ({ ...x, radius: radius || undefined }), 'radius')} />}
      {!e.frame && <StrokePart value={e.stroke} max={widest(e)} onChange={(stroke) => both<ImageEl>((x) => ({ ...x, stroke }), 'stroke')} />}
    </Section>
  );
}
function VideoPart({ e }: { e: VideoEl }) {
  const dur = assetOf(e.src)?.dur ?? e.to, patch = (p: Partial<VideoEl>, key?: string) => put(['video'], (x) => ({ ...x, ...p }), key), len = (e.to - e.from) / e.speed, page = get().design!.pages[get().page].dur;
  return (
    <Section title="Video">
      <Slider label="Starts at" value={e.from} max={dur} step={0.1} unit=" s" onChange={(from) => patch({ from: Math.min(from, e.to - 0.2) }, 'trim')} /><Slider label="Ends at" value={e.to} max={dur} step={0.1} unit=" s" onChange={(to) => patch({ to: Math.max(to, e.from + 0.2) }, 'trim')} />
      <Slider label="Volume" value={round(e.volume * 100)} unit="%" onChange={(v) => patch({ volume: v / 100 }, 'volume')} /><Slider label="Speed" value={e.speed} min={0.25} max={4} step={0.05} unit="×" rest={1} onChange={(speed) => patch({ speed }, 'speed')} />
      <Check value={e.loop} onChange={(loop) => patch({ loop })}>Start again at the end</Check>
      <div className="buttons left"><Btn kind="soft" icon="crop" onClick={() => set({ crop: { id: e.id } })}>Crop</Btn>{Math.abs(len - page) > 0.1 && <Btn kind="soft" icon="clock" onClick={() => editPage((p) => ({ ...p, dur: round(len, 2) }))}>Page as long as the video</Btn>}</div>
    </Section>
  );
}
const RATIOS: [string, number][] = [['Square', 1], ['4:5', 0.8], ['3:2', 1.5], ['16:9', 16 / 9], ['9:16', 9 / 16]];
function CropPart({ els: [e], cell }: { els: El[]; cell?: number }) {
  const k = cropOf(e, cell);
  if (!k) return null;
  const natural = aspectOf(k.src), whole = Math.max(k.crop.w, k.crop.h) > 0.995;
  return (
    <Section title="Crop">
      <p className="hint">Drag the picture to move it, use the wheel to zoom, drag the handles to cut.</p>
      <div className="buttons left"><Btn icon="zoom-in" label="Closer" onClick={() => patchEls([e.id], (x) => putCrop(x, zoomCrop(k.crop, 0.85), cell))} /><Btn icon="zoom-out" label="Further" disabled={whole} onClick={() => patchEls([e.id], (x) => putCrop(x, zoomCrop(k.crop, 1 / 0.85), cell))} /><Btn icon="flip-vertical" label="Mirror" onClick={() => patchEls([e.id], (x) => ({ ...x, flipX: !x.flipX || undefined }))} /><Btn icon="flip-horizontal" label="Upside down" onClick={() => patchEls([e.id], (x) => ({ ...x, flipY: !x.flipY || undefined }))} /></div>
      {isPicture(e) && !('frame' in e && e.frame) && <div className="chips">{[...RATIOS, ['Original', natural] as [string, number]].map(([n, r]) => <button type="button" key={n} onClick={() => patchEls([e.id], (x) => { const area = x.w * x.h, w = Math.sqrt(area * r), h = w / r; return reframe({ ...x, crop: FULL } as El, { x: x.x + (x.w - w) / 2, y: x.y + (x.h - h) / 2, w, h }); })}>{n}</button>)}</div>}
      <div className="buttons left"><Btn icon="refresh" onClick={() => setPicture(e.id, k.src, cell)}>Center again</Btn><Btn kind="main" icon="check" onClick={() => set({ crop: null })}>Done</Btn></div>
    </Section>
  );
}
function GridPart({ e, cell }: { e: GridEl; cell?: number }) {
  const c = cell === undefined ? undefined : e.cells[cell], patch = (p: object, key?: string) => put(['grid'], (x) => ({ ...x, cells: x.cells.map((y, i) => (i === cell ? { ...y, ...p } : y)) }), key);
  const relay = (cells: { x: number; y: number; w: number; h: number }[]) => put(['grid'], (x) => reframe({ ...x, cells: cells.map((n, i) => ({ ...(x.cells[i] ?? { src: '', crop: FULL }), ...n })) }, x));
  return <>
    <Section title="Picture grid">
      <Slider label="Space" value={round(e.gap, 1)} max={Math.max(40, Math.round(Math.min(e.w, e.h) / 8))} onChange={(gap) => put(['grid'], (x) => reframe({ ...x, gap }, x), 'gap')} /><Slider label="Round corners" value={round(e.radius, 1)} max={Math.max(40, Math.round(Math.min(e.w, e.h) / 6))} onChange={(radius) => put(['grid'], (x) => ({ ...x, radius }), 'radius')} />
      <Drop className="wide" button={(open) => <Btn kind="soft" icon="layout-grid" onClick={open}>Other layout</Btn>}>{(close) => <div className="grid-picks">{GRID_TILES.map(([name, tile, cells]) => <button type="button" key={name} title={name} aria-label={name} onClick={() => { relay(cells); close(); }}><TileView tile={tile} size={64} /></button>)}</div>}</Drop>
      {!c && <p className="hint">Click a cell to change its picture or color.</p>}
    </Section>
    {c && <Section title={`Cell ${cell! + 1}`}><div className="buttons left"><Btn kind="soft" icon="photo-up" onClick={() => void replacePicture(e.id, cell)}>{c.src ? 'Replace' : 'Choose a picture'}</Btn>{c.src && <Btn kind="soft" icon="crop" onClick={() => set({ crop: { id: e.id, cell } })}>Crop</Btn>}</div>{!c.src && <div className="row"><span className="row-label">Color</span><ColorButton gradient none label="Color of the cell" value={c.fill ?? ''} onChange={(fill) => patch({ fill: fill || undefined }, 'cell')} /></div>}{c.src && <Credit src={c.src} />}</Section>}
    {c?.src && <AdjustPart key={c.src} src={c.src} value={c.adjust} onChange={(adjust, key) => patch({ adjust }, key)} />}
  </>;
}
const GRID_TILES = GRIDS.map((g): [string, ReturnType<typeof tileOf>, typeof g.cells] => { const e = make.grid(g.cells, 0, 0, 80, 60, 3); return [g.name, tileOf([{ ...e, cells: e.cells.map((c) => ({ ...c, fill: '#a9b2a6' })) }]), g.cells]; });

// ---------------------------------------------------------------- tables and charts

const insert = <T,>(a: T[], i: number, v: T) => [...a.slice(0, i), v, ...a.slice(i)], drop = <T,>(a: T[], i: number) => a.filter((_, k) => k !== i);
function TablePart({ e, cell }: { e: TableEl; cell: number[] | null }) {
  const [r, c] = cell ?? [e.rows.length - 1, e.cols.length - 1], patch = (p: Partial<TableEl>, key?: string) => put(['table'], (x) => ({ ...x, ...p }), key), H = e.rows.reduce((s, v) => s + v, 0), W = e.cols.reduce((s, v) => s + v, 0), avgR = H / e.rows.length, avgC = W / e.cols.length;
  const addRow = () => put(['table'], (x) => ({ ...x, h: x.h * ((H + avgR) / H), rows: insert(x.rows, r + 1, avgR), cells: insert(x.cells, r + 1, x.cols.map(() => ({ t: '' }))) })), addCol = () => put(['table'], (x) => ({ ...x, cols: insert(x.cols, c + 1, avgC), cells: x.cells.map((q) => insert(q, c + 1, { t: '' })) }));
  const now = cell && e.cells[r]?.[c];
  return <>
    <Section title="Table">
      <div className="buttons left"><Btn icon="row-insert-bottom" label="Add a row" onClick={addRow} /><Btn icon="column-insert-right" label="Add a column" onClick={addCol} /><Btn icon="row-remove" label="Remove the row" disabled={e.rows.length < 2} onClick={() => { put(['table'], (x) => ({ ...x, h: x.h * ((H - x.rows[r]) / H), rows: drop(x.rows, r), cells: drop(x.cells, r) })); set({ cell: null }); }} /><Btn icon="column-remove" label="Remove the column" disabled={e.cols.length < 2} onClick={() => { put(['table'], (x) => ({ ...x, cols: drop(x.cols, c), cells: x.cells.map((q) => drop(q, c)) })); set({ cell: null }); }} /></div>
      {now && <div className="row"><span className="row-label">Cell color</span><ColorButton none label="Color of the cell" value={now.fill ?? ''} onChange={(fill) => typeof fill === 'string' && put(['table'], (x) => ({ ...x, cells: x.cells.map((q, i) => (i === r ? q.map((y, j) => (j === c ? { ...y, fill: fill || undefined } : y)) : q)) }), 'cell')} /></div>}
      <Check value={e.header} onChange={(header) => patch({ header })}>First row is a header</Check>
      {e.header && <div className="row"><span className="row-label">Header</span><ColorButton none label="Color of the header" value={e.headFill} onChange={(headFill) => typeof headFill === 'string' && patch({ headFill }, 'head')} /><ColorButton label="Text of the header" value={e.headColor} onChange={(headColor) => typeof headColor === 'string' && patch({ headColor }, 'headc')} /></div>}
      <div className="row"><span className="row-label">Every other row</span><ColorButton none label="Color of every other row" value={e.band} onChange={(band) => typeof band === 'string' && patch({ band }, 'band')} /></div>
      <StrokePart value={e.border.width && e.border.color ? e.border : undefined} max={12} onChange={(b) => patch({ border: b ?? { color: '', width: 0 } }, 'border')} />
    </Section>
    <Section title="Data" shut><Sheet data={e.cells.map((q) => q.map((y) => y.t))} onChange={(t) => put(['table'], (x) => ({ ...x, cols: t[0].map((_, j) => x.cols[j] ?? avgC), rows: t.map((_, i) => x.rows[i] ?? avgR), h: x.h * (t.length / x.rows.length), cells: t.map((q, i) => q.map((v, j) => ({ ...x.cells[i]?.[j], t: v }))) }), 'sheet')} /></Section>
  </>;
}
/** A small spreadsheet. Pasting several cells fills them all, growing the sheet. */
function Sheet({ data, onChange }: { data: string[][]; onChange: (d: string[][]) => void }) {
  const cols = data[0]?.length ?? 1, change = (r: number, c: number, v: string) => onChange(data.map((q, i) => (i === r ? q.map((x, j) => (j === c ? v : x)) : q)));
  const paste = (ev: React.ClipboardEvent, r: number, c: number) => { const t = ev.clipboardData.getData('text/plain'); if (!/[\t\n]/.test(t.trim())) return; ev.preventDefault(); const p = parseCsv(t), rows = Math.min(60, Math.max(data.length, r + p.length)), n = Math.min(12, Math.max(cols, c + p[0].length)); onChange(Array.from({ length: rows }, (_, i) => Array.from({ length: n }, (_, j) => p[i - r]?.[j - c] ?? data[i]?.[j] ?? ''))); };
  return <div className="sheet"><div className="sheet-scroll"><table><tbody>{data.map((q, i) => <tr key={i}>{q.map((v, j) => <td key={j}><input value={v} aria-label={`Row ${i + 1}, column ${j + 1}`} onPaste={(ev) => paste(ev, i, j)} onChange={(ev) => change(i, j, ev.target.value)} /></td>)}</tr>)}</tbody></table></div>
    <div className="buttons left"><Btn icon="row-insert-bottom" label="Add a row" onClick={() => onChange([...data, Array(cols).fill('')])} /><Btn icon="row-remove" label="Remove the last row" disabled={data.length < 3} onClick={() => onChange(data.slice(0, -1))} /><Btn icon="column-insert-right" label="Add a column" onClick={() => onChange(data.map((q) => [...q, '']))} /><Btn icon="column-remove" label="Remove the last column" disabled={cols < 3} onClick={() => onChange(data.map((q) => q.slice(0, -1)))} /></div><p className="hint">Paste cells from a spreadsheet anywhere here.</p></div>;
}
function ChartPart({ e }: { e: ChartEl }) {
  const patch = (p: Partial<ChartEl>, key?: string) => put(['chart'], (x) => ({ ...x, ...p }), key), slices = ['pie', 'donut', 'funnel'].includes(e.chart), n = clamp(slices ? e.data.length - 1 : (e.data[0]?.length ?? 1) - 1, 1, e.colors.length);
  return (
    <Section title="Chart">
      <Pick label="Kind of chart" value={e.chart} options={CHARTS} onChange={(chart) => patch({ chart })} />
      <Sheet data={e.data} onChange={(data) => patch({ data }, 'data')} />
      <div className="color-list">{e.colors.slice(0, n).map((c, i) => <ColorButton key={i} label={`Color ${i + 1}`} value={c} onChange={(to) => typeof to === 'string' && patch({ colors: e.colors.map((x, k) => (k === i ? to : x)) }, `c${i}`)} />)}</div>
      <Check value={e.legend} onChange={(legend) => patch({ legend })}>Legend</Check><Check value={e.grid} onChange={(grid) => patch({ grid })}>Grid lines</Check><Check value={e.labels} onChange={(labels) => patch({ labels })}>Values</Check>
    </Section>
  );
}

// ---------------------------------------------------------------- motion

function Motion({ els, dur }: { els: El[]; dur: number }) {
  const [e] = els, a = e.anim ?? {}, patch = (f: (x: Anim) => Anim, key?: string) => every((x) => ({ ...x, anim: f(x.anim ?? {}) }), key);
  const step = (side: 'in' | 'out', title: string) => { const s = a[side], change = (p: Partial<AnimStep>, key?: string) => patch((x) => ({ ...x, [side]: { type: 'fade', dur: 0.7, delay: 0, ...x[side], ...p } }), key); return (
    <Section title={title}><Pick label={title} value={s?.type ?? 'none'} options={[['none', 'None'], ...ENTRANCES]} onChange={(t) => (t === 'none' ? patch((x) => ({ ...x, [side]: undefined })) : change({ type: t }))} />{s && <><Slider label="Lasts" value={s.dur} min={0.1} max={4} step={0.1} unit=" s" onChange={(v) => change({ dur: v }, 'dur')} /><Slider label={side === 'in' ? 'Waits' : 'Ends early'} value={s.delay} max={Math.max(3, dur)} step={0.1} unit=" s" onChange={(v) => change({ delay: v }, 'delay')} /></>}</Section>); };
  return <>
    <Btn kind="soft" className="full" icon="player-play" onClick={() => { set({ time: pageStart(get().design!, get().page) }); togglePlay(); }}>Play this page</Btn>
    {step('in', 'Enters')}{step('out', 'Leaves')}
    <Section title="Keeps moving"><Pick label="Movement" value={a.loop?.type ?? 'none'} options={[['none', 'None'], ...LOOPS]} onChange={(t) => patch((x) => ({ ...x, loop: t === 'none' ? undefined : { speed: 1, ...x.loop, type: t } }))} />{a.loop && <Slider label="Speed" value={a.loop.speed} min={0.1} max={4} step={0.1} unit="×" rest={1} onChange={(speed) => patch((x) => ({ ...x, loop: x.loop && { ...x.loop, speed } }), 'speed')} />}</Section>
    <Section title="Shows"><Slider label="From" value={e.start ?? 0} max={dur} step={0.1} unit=" s" onChange={(v) => every((x) => ({ ...x, start: v || undefined }), 'time')} /><Slider label="Until" value={e.end ?? dur} max={dur} step={0.1} unit=" s" onChange={(v) => every((x) => ({ ...x, end: v >= dur - 0.05 ? undefined : Math.max(v, (x.start ?? 0) + 0.1) }), 'time')} /></Section>
  </>;
}

// ---------------------------------------------------------------- place

function Place({ els }: { els: El[] }) {
  const [e] = els, one = els.length === 1, d = get().design!, u = PX_PER[d.unit], b = one ? e : bounds(els), unit = d.unit, digits = unit === 'px' ? 0 : 1, line = one && e.type === 'line';
  const shift = (dx: number, dy: number) => every((x) => ({ ...x, x: x.x + dx, y: x.y + dy })), size = (w: number, h: number) => every((x) => (one ? (x.type === 'text' || x.type === 'draw' ? rescale(x, { x: x.x, y: x.y, w: x.w, h: x.h }, { x: x.x, y: x.y, w, h }) : reframe(x, { x: x.x, y: x.y, w, h })) : rescale(x, b, { x: b.x, y: b.y, w, h }))), k = b.h / (b.w || 1), keep = !one || ['text', 'graphic', 'draw', 'video'].includes(e.type);
  return <>
    <Section title="Position and size">
      <div className="nums"><Num label="X" unit={unit} digits={digits} value={b.x / u} onChange={(v) => shift(v * u - b.x, 0)} /><Num label="Y" unit={unit} digits={digits} value={b.y / u} onChange={(v) => shift(0, v * u - b.y)} />{!line && <><Num label="W" unit={unit} digits={digits} min={0.1} value={b.w / u} onChange={(v) => size(v * u, keep ? v * u * k : b.h)} /><Num label="H" unit={unit} digits={digits} min={0.1} value={b.h / u} onChange={(v) => size(keep ? (v * u) / k : b.w, v * u)} /><Num label="Turn" unit="°" value={one ? e.rot : 0} onChange={(v) => every((x) => turn(x, b.x + b.w / 2, b.y + b.h / 2, v - (one ? e.rot : 0)))} /></>}</div>
      <div className="buttons left"><Btn icon="flip-vertical" label="Mirror" on={!!e.flipX} onClick={() => every((x) => (x.type === 'line' ? x : { ...x, flipX: !x.flipX || undefined }))} /><Btn icon="flip-horizontal" label="Upside down" on={!!e.flipY} onClick={() => every((x) => (x.type === 'line' ? x : { ...x, flipY: !x.flipY || undefined }))} /></div>
    </Section>
    <Section title={one ? 'Align on the page' : 'Align together'}>
      <div className="buttons left"><Btn icon="layout-align-left" label="Left" onClick={() => align('left')} /><Btn icon="layout-align-center" label="Center" onClick={() => align('center')} /><Btn icon="layout-align-right" label="Right" onClick={() => align('right')} /><Btn icon="layout-align-top" label="Top" onClick={() => align('top')} /><Btn icon="layout-align-middle" label="Middle" onClick={() => align('middle')} /><Btn icon="layout-align-bottom" label="Bottom" onClick={() => align('bottom')} /></div>
      {els.length > 1 && <div className="buttons left"><Btn icon="layout-distribute-vertical" label="Same space across" disabled={els.length < 3} onClick={() => spread('x')} /><Btn icon="layout-distribute-horizontal" label="Same space down" disabled={els.length < 3} onClick={() => spread('y')} /><Btn icon="layout-dashboard" kind="soft" onClick={() => tidy()}>Tidy up</Btn></div>}
    </Section>
    <Section title="Order"><div className="buttons left"><Btn icon="stack-front" label="To the front" onClick={() => order('front')} /><Btn icon="arrow-up" label="Forward" onClick={() => order('forward')} /><Btn icon="arrow-down" label="Backward" onClick={() => order('backward')} /><Btn icon="stack-back" label="To the back" onClick={() => order('back')} /></div></Section>
    {one && <Section title="Link and description"><LinkField key={e.id} e={e} /><textarea className="text" rows={2} aria-label="Description for screen readers" placeholder="Describe it for screen readers" value={e.alt ?? ''} onChange={(ev) => { const alt = ev.target.value; every((x) => ({ ...x, alt: alt || undefined }), 'alt'); }} /></Section>}
  </>;
}
function LinkField({ e }: { e: El }) {
  const [t, setT] = useState(e.link ?? ''), bad = !!t && !safeUrl(t);
  return <div className="inline"><input className="text" type="url" aria-label="Link" aria-invalid={bad} placeholder="Link, works in PDF, web page and slides" value={t} onChange={(ev) => { setT(ev.target.value); const link = safeUrl(ev.target.value); if (link || !ev.target.value) every((x) => ({ ...x, link: link || undefined }), 'link'); }} />{e.link && <Btn icon="external-link" label="Open" onClick={() => openLink(e.link!)} />}</div>;
}

// ---------------------------------------------------------------- the page itself

function PagePart() {
  const d = use((s) => s.design)!, i = use((s) => s.page), p = d.pages[i], many = d.pages.length > 1, words = p.els.reduce((n, e) => n + (e.type === 'text' ? plain(e.body).split(/\s+/).filter(Boolean).length : 0), 0), show = (v: number) => round(v / PX_PER[d.unit], d.unit === 'px' ? 0 : 1);
  const toAll = (f: (x: typeof p) => typeof p) => edit((x) => ({ ...x, pages: x.pages.map(f) }));
  return <>
    <Section title={`Page ${i + 1}`}>
      <div className="row"><span className="row-label">Background</span><ColorButton gradient none label="Color of the page" value={p.bg} onChange={(bg) => editPage((x) => ({ ...x, bg }), 'bg')} /><Btn onClick={() => set({ panel: 'background' })}>Textures</Btn></div>
      <p className="hint">{show(d.w)} × {show(d.h)} {d.unit}, {p.els.length} {p.els.length === 1 ? 'element' : 'elements'}{words > 0 && `, ${words} words`}</p>
    </Section>
    <Section title="Time and motion">
      <Slider label="On screen" value={p.dur} min={0.5} max={60} step={0.5} unit=" s" onChange={(dur) => editPage((x) => ({ ...x, dur }), 'dur')} />
      <div className="row"><span className="row-label">Everything enters</span><Pick label="Entrance of the page" value={p.els.length && p.els.every((e) => e.anim?.in?.type === p.els[0].anim?.in?.type) ? p.els[0].anim?.in?.type ?? 'none' : 'none'} options={[['none', 'None'], ...ENTRANCES]} onChange={(t) => editPage((x) => animatePage(x, t))} /></div>
      {i > 0 && <><div className="row"><span className="row-label">Transition</span><Pick label="Transition to this page" value={p.trans?.type ?? 'none'} options={TRANSITIONS} onChange={(type) => editPage((x) => ({ ...x, trans: type === 'none' ? undefined : { dur: 0.8, ...x.trans, type } }))} /></div>{p.trans && <Slider label="Lasts" value={p.trans.dur} min={0.2} max={3} step={0.1} unit=" s" onChange={(dur) => editPage((x) => ({ ...x, trans: x.trans && { ...x.trans, dur } }), 'trans')} />}</>}
      {many && <Btn icon="copy" onClick={() => { toAll((x) => ({ ...animatePage(x, p.els[0]?.anim?.in?.type ?? 'none'), dur: p.dur, trans: p.trans })); say('Same timing and motion on every page'); }}>Same on every page</Btn>}
      {many && <Check value={!!p.hidden} onChange={(hidden) => { if (hidden && d.pages.filter((x) => !x.hidden).length < 2) { say('One page has to stay visible', true); return; } editPage((x) => ({ ...x, hidden: hidden || undefined })); }}>Skip this page when playing</Check>}
    </Section>
    <Section title="Notes"><textarea className="text" rows={6} aria-label="Notes for the speaker" placeholder="What you want to say. Only you see it while presenting." value={p.notes ?? ''} onChange={(ev) => { const notes = ev.target.value; editPage((x) => ({ ...x, notes: notes || undefined }), 'notes'); }} /></Section>
  </>;
}
