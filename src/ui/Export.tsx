// The download dialog. Everything here is free, for every design.
import { useMemo, useRef, useState } from 'react';
import { designDuration, PX_PER } from '../core/model.ts';
import { round } from '../core/util.ts';
import { missingAssets } from '../lib/assets.ts';
import { desktop, saveFile } from '../lib/desktop.ts';
import { type ExportOptions, type Format, creditsOf, exportDesign, maxScale, renderPage, toBlob } from '../lib/export.ts';
import { get, save } from '../lib/store.ts';
import { Btn, Check, Choice, Icon, Modal, Num, Slider, oops, say } from './bits.tsx';
import { clock } from './Timeline.tsx';

const FORMATS: { v: Format; name: string; what: string; icon: string }[] = [
  { v: 'png', name: 'PNG', what: 'Sharp picture, best for boards and posts', icon: 'png' }, { v: 'jpg', name: 'JPG', what: 'Small picture for mail and web', icon: 'jpg' }, { v: 'pdf', name: 'PDF', what: 'Documents, sharing and print', icon: 'file-type-pdf' }, { v: 'svg', name: 'SVG', what: 'Vectors for other design tools', icon: 'svg' },
  { v: 'mp4', name: 'MP4', what: 'Video with motion and sound', icon: 'movie' }, { v: 'gif', name: 'GIF', what: 'Short loop, no sound', icon: 'gif' }, { v: 'pptx', name: 'PowerPoint', what: 'Slides with texts you can edit', icon: 'presentation' }, { v: 'html', name: 'Web page', what: 'One file that opens in any browser', icon: 'world' },
  { v: 'webp', name: 'WebP', what: 'Smallest picture for web sites', icon: 'photo' }, { v: 'webm', name: 'WebM', what: 'Video for web sites', icon: 'video' }, { v: 'planche', name: 'Planche file', what: 'Everything, to open again in Planche', icon: 'package' },
];
const PICTURE = ['png', 'jpg', 'webp'], MOVIE = ['mp4', 'webm', 'gif'];

/** "1-3, 5" as page indexes. */
export function parsePages(t: string, n: number): number[] {
  const out = new Set<number>();
  for (const part of t.split(/[,;]/)) { const [a, b = a] = part.split('-').map((x) => parseInt(x, 10)); if (a) for (let i = a; i <= Math.min(b || a, n); i++) if (i >= 1) out.add(i - 1); }
  return [...out].sort((a, b) => a - b);
}

export function ExportDialog({ onClose, start }: { onClose: () => void; start?: Format }) {
  const d = get().design!, here = get().page, movie = designDuration(d) > 0 && (d.audio.length > 0 || d.pages.some((p) => p.els.some((e) => e.type === 'video')) || ['video', 'vertical'].includes(d.kind)), print = d.unit !== 'px';
  const [format, setFormat] = useState<Format>(start ?? (movie ? 'mp4' : ['slides', 'slides43'].includes(d.kind) || (print && d.pages.length > 1) ? 'pdf' : 'png')), [which, setWhich] = useState<'all' | 'one' | 'some'>('all'), [range, setRange] = useState('1');
  const top = maxScale(d), [scale, setScale] = useState(Math.min(top, print ? 3.125 : 2)), [quality, setQuality] = useState(90), [clear, setClear] = useState(false), [bleed, setBleed] = useState(0), [marks, setMarks] = useState(false), [fps, setFps] = useState(30), [side, setSide] = useState(1920), [sound, setSound] = useState(true);
  const [share, setShare] = useState<number | null>(null), stop = useRef<AbortController | null>(null), credits = useMemo(() => creditsOf(d), [d]), lost = useMemo(() => missingAssets(d.pages).length, [d]);
  const isMovie = MOVIE.includes(format), pages = which === 'one' ? [here] : which === 'some' ? parsePages(range, d.pages.length) : d.pages.map((_, i) => i).filter((i) => !isMovie || !d.pages[i].hidden), wide = Math.max(d.w, d.h), film = Math.min(side, format === 'gif' ? 1080 : 3840) / wide;
  const options: ExportOptions = { format, pages, scale: isMovie ? film : scale, quality: quality / 100, transparent: clear, bleed, marks, fps: format === 'gif' ? Math.min(fps, 20) : fps, sound };
  const run = async () => {
    const c = (stop.current = new AbortController());
    setShare(0);
    try { await save(); const { blob, name } = await exportDesign(get().design!, options, setShare, c.signal); saveFile(blob, name); say(`${name} is ready`); onClose(); }
    catch (e) { if (!c.signal.aborted) oops(e); } finally { setShare(null); }
  };
  const copy = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob(await renderPage(d, d.pages[here], Math.min(top, 2), clear)) })]); say('Copied. Paste it in a mail or a chat.'); } catch (e) { oops(e); } };
  const px = (k: number) => `${Math.round(d.w * k)} × ${Math.round(d.h * k)} px`, seconds = pages.reduce((s, i) => s + d.pages[i].dur, 0);
  return (
    <Modal title="Download" wide onClose={() => { stop.current?.abort(); onClose(); }} foot={share === null ? <>{PICTURE.includes(format) && <Btn icon="copy" onClick={() => void copy()}>Copy this page</Btn>}<Btn kind="main" icon="download" disabled={!pages.length} onClick={() => void run()}>Download</Btn></> : <><progress value={share} max={1} aria-label="Progress" /><span>{Math.round(share * 100)}%</span><Btn onClick={() => stop.current?.abort()}>Stop</Btn></>}>
      <div className="export">
        <div className="formats" role="radiogroup" aria-label="Format">{FORMATS.map((f) => <button type="button" role="radio" aria-checked={f.v === format} key={f.v} className={f.v === format ? 'on' : ''} disabled={share !== null} onClick={() => { setFormat(f.v); if (f.v === 'gif') setSide(720); else if (MOVIE.includes(f.v)) setSide(1920); }}><Icon n={f.icon} size={22} /><span><b>{f.name}</b><small>{f.what}</small></span></button>)}</div>
        <fieldset className="export-options" disabled={share !== null}>
          {d.pages.length > 1 && format !== 'planche' && <><h3>Pages</h3><Choice label="Pages" value={which} onChange={setWhich} options={[{ v: 'all', name: `All ${d.pages.length}` }, { v: 'one', name: `This one (${here + 1})` }, { v: 'some', name: 'Some' }]} />{which === 'some' && <input className="text" aria-label="Pages to download" value={range} placeholder="1-3, 5" onChange={(e) => setRange(e.target.value)} />}</>}
          {(PICTURE.includes(format) || format === 'pdf') && <><h3>Size</h3>
            {print ? <Choice label="Resolution" value={String(round(scale * 96)) as '96'} options={[['96', 'Screen'], ['150', 'Good, 150 dpi'], ['300', 'Print, 300 dpi']].filter(([v]) => Number(v) / 96 <= top * 1.01).map(([v, name]) => ({ v: v as '96', name }))} onChange={(v) => setScale(Math.min(top, Number(v) / 96))} /> : <Slider label="Scale" value={round(scale, 2)} min={0.25} max={Math.min(8, round(top, 2))} step={0.25} unit="×" rest={1} onChange={setScale} />}
            <p className="hint">{format === 'pdf' ? `${round(d.w / PX_PER[d.unit], 1)} × ${round(d.h / PX_PER[d.unit], 1)} ${d.unit}, ${desktop ? 'texts and shapes stay sharp at any zoom' : `pictures at ${Math.round(scale * 96)} dpi. The Windows app keeps texts and shapes as vectors`}` : px(Math.min(scale, top))}</p></>}
          {(format === 'jpg' || format === 'webp') && <Slider label="Quality" value={quality} min={30} unit="%" onChange={setQuality} />}
          {['png', 'webp', 'svg'].includes(format) && <Check value={clear} onChange={setClear}>Clear background</Check>}
          {format === 'pdf' && <><h3>For a print shop</h3><Num label="Bleed" unit="mm" min={0} max={20} value={bleed} onChange={setBleed} /><Check value={marks} onChange={setMarks}>Cut marks</Check></>}
          {isMovie && <><h3>Size</h3><Choice label="Size" value={String(side) as '1280'} options={(format === 'gif' ? [480, 720, 1080] : [1280, 1920, 2560, 3840]).map((v) => ({ v: String(v) as '1280', name: String(v) }))} onChange={(v) => setSide(Number(v))} /><p className="hint">{px(film)}, {clock(seconds)}</p>
            <Choice label="Frames per second" value={String(options.fps) as '30'} options={(format === 'gif' ? [10, 15, 20] : [24, 30, 60]).map((v) => ({ v: String(v) as '30', name: `${v} fps` }))} onChange={(v) => setFps(Number(v))} />{format !== 'gif' && <Check value={sound} onChange={setSound}>With sound</Check>}{format === 'gif' && seconds > 12 && <p className="hint warn">Long GIF files get heavy. MP4 is far smaller.</p>}</>}
          {format === 'pptx' && <p className="hint">Texts, simple shapes, tables and most charts stay editable. The rest is placed as pictures.</p>}
          {format === 'html' && <p className="hint">The page carries its fonts and pictures, so one file is enough to publish it.</p>}
          {format === 'planche' && <p className="hint">Holds the design with its pictures, sounds and own fonts. Open it on another computer to go on working.</p>}
          {lost > 0 && <p className="hint warn">{lost} {lost === 1 ? 'picture is' : 'pictures are'} missing and will be left out.</p>}
          {credits.length > 0 && <details className="credits"><summary>{credits.length} {credits.length === 1 ? 'photo asks' : 'photos ask'} for a credit</summary><p>{credits.map((c) => <span key={c}>{c}</span>)}</p><Btn icon="copy" onClick={() => void navigator.clipboard.writeText(credits.join('\n')).then(() => say('Credits copied'))}>Copy the credits</Btn></details>}
        </fieldset>
      </div>
    </Modal>
  );
}
