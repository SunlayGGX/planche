// Size, versions, find and replace, filling from a sheet, shortcuts, settings.
import { useEffect, useMemo, useState } from 'react';
import { type Design, PX_PER, type Unit } from '../core/model.ts';
import { fieldsOf, mergeData, parseCsv, replaceText, resizeDesign } from '../core/restyle.ts';
import { round } from '../core/util.ts';
import { type Version, db, saveSetting, setting } from '../lib/db.ts';
import { type Update, desktop, openLink, saveFile } from '../lib/desktop.ts';
import { packDesigns } from '../lib/files.ts';
import { SIZES, type Size, sizePx } from '../lib/library.ts';
import { edit, get, keepVersion, set, settled, use } from '../lib/store.ts';
import { Btn, Check, Choice, Modal, Num, Pick, Search, ask, oops, pickFiles, say } from './bits.tsx';
import { useSettings } from './color.tsx';
import { Thumb } from './Thumb.tsx';
import { version } from '../../package.json';

export const open = (id: string) => { location.hash = `#/d/${id}`; };
/** Keeps a new design and opens it. */
export async function openNew(d: Design) { await db.put('designs', d); open(d.id); }
export const copyOf = (d: Design, name = `${d.name} copy`): Design => { const now = Date.now(); return { ...structuredClone(d), id: crypto.randomUUID(), name, created: now, modified: now, template: undefined, starred: undefined, trashed: undefined }; };

const UNITS: [Unit, string][] = [['px', 'px'], ['mm', 'mm'], ['cm', 'cm'], ['in', 'in']];
/** Formats by group, and a size of your own. */
export function SizePicker({ onPick, first }: { onPick: (s: { w: number; h: number; unit: Unit; kind: string; name: string }) => void; first?: { w: number; h: number; unit: Unit } }) {
  const [q, setQ] = useState(''), [unit, setUnit] = useState<Unit>(first?.unit ?? 'px'), [w, setW] = useState(first ? first.w / PX_PER[first.unit] : 1080), [h, setH] = useState(first ? first.h / PX_PER[first.unit] : 1080);
  const list = SIZES.filter((s) => `${s.name} ${s.group}`.toLowerCase().includes(q.toLowerCase())), groups = [...new Set(list.map((s) => s.group))], ok = [w, h].every((v) => v * PX_PER[unit] >= 16 && v * PX_PER[unit] <= 12000);
  return (
    <div className="size-picker">
      <Search value={q} onChange={setQ} placeholder="Search formats" />
      <form className="own-size" onSubmit={(e) => { e.preventDefault(); if (ok) onPick({ w: w * PX_PER[unit], h: h * PX_PER[unit], unit, kind: 'custom', name: 'Design' }); }}><Num label="W" value={w} digits={2} min={0.1} max={12000} onChange={setW} /><Num label="H" value={h} digits={2} min={0.1} max={12000} onChange={setH} /><Pick label="Unit" value={unit} options={UNITS} onChange={(u) => { const k = PX_PER[unit] / PX_PER[u]; setW(round(w * k, 2)); setH(round(h * k, 2)); setUnit(u); }} /><Btn type="submit" kind="soft" disabled={!ok}>Use this size</Btn></form>
      {!ok && <p className="hint warn">Choose between 16 and 12,000 pixels on each side.</p>}
      {groups.map((g) => <section key={g}><h3>{g}</h3><div className="sizes">{list.filter((s) => s.group === g).map((s) => <button type="button" key={s.id} onClick={() => onPick({ ...sizePx(s), unit: s.unit, kind: s.id, name: s.name })}><SizeShape s={s} /><span><b>{s.name}</b><small>{s.w} × {s.h} {s.unit}</small></span></button>)}</div></section>)}
    </div>
  );
}
export function SizeShape({ s, box = 38 }: { s: Pick<Size, 'w' | 'h'>; box?: number }) { const k = box / Math.max(s.w, s.h); return <i className="size-shape" style={{ width: box, height: box }}><i style={{ width: Math.max(6, s.w * k), height: Math.max(6, s.h * k) }} /></i>; }

export function ResizeDialog({ onClose }: { onClose: () => void }) {
  const d = get().design!, [copy, setCopy] = useState(true);
  return <Modal title="Change the size" wide onClose={onClose}><Check value={copy} onChange={setCopy}>Keep this design, and make a resized copy</Check><SizePicker first={d} onPick={(s) => { const n = { ...settled(resizeDesign(d, s.w, s.h)), unit: s.unit, kind: s.kind }; onClose(); if (copy) void openNew(copyOf(n, `${d.name} (${s.kind === 'custom' ? `${round(s.w / PX_PER[s.unit], 1)} × ${round(s.h / PX_PER[s.unit], 1)}` : s.name})`)).catch(oops); else { edit(() => n); set({ sel: [] }); } }} /></Modal>;
}

export function VersionsDialog({ onClose }: { onClose: () => void }) {
  const d = use((s) => s.design)!, [list, setList] = useState<Version[]>([]), load = () => db.versions(d.id).then((v) => setList(v.reverse())).catch(oops);
  useEffect(() => { void load(); }, []);
  return (
    <Modal title="Versions" wide onClose={onClose} foot={<Btn kind="main" icon="bookmark" onClick={() => void ask({ title: 'Name of this version', input: new Date().toLocaleDateString(), ok: 'Keep' }).then(async (name) => { if (name) { await keepVersion(d, name); await load(); } }).catch(oops)}>Keep a version now</Btn>}>
      <p className="hint">A version is kept by itself every ten minutes of work, up to 30. The ones you name stay for good.</p>
      <div className="versions">{list.map((v) => <div key={v.key}><Thumb page={v.data.pages[0]} w={v.data.w} h={v.data.h} width={Math.min(150, (100 * v.data.w) / v.data.h)} /><b>{v.name ?? 'Automatic'}</b><small>{new Date(v.at).toLocaleString()}, {v.data.pages.length} {v.data.pages.length === 1 ? 'page' : 'pages'}</small>
        <div className="buttons left"><Btn kind="soft" onClick={() => { edit((x) => ({ ...v.data, id: x.id, name: x.name, folder: x.folder, starred: x.starred })); set({ page: 0, sel: [], cell: null, crop: null, caret: null }); onClose(); say('Version restored. Undo brings the other one back.'); }}>Go back to it</Btn><Btn icon="copy" label="Open as a copy" onClick={() => { onClose(); void openNew(copyOf(v.data, `${d.name} (${new Date(v.at).toLocaleDateString()})`)).catch(oops); }} /><Btn icon="trash" label="Delete" onClick={() => void db.del('versions', v.key!).then(load)} /></div></div>)}</div>
      {!list.length && <p className="empty">No version yet.</p>}
    </Modal>
  );
}

export function FindDialog({ onClose }: { onClose: () => void }) {
  const d = use((s) => s.design)!, [find, setFind] = useState(''), [to, setTo] = useState(''), [exact, setExact] = useState(false), n = useMemo(() => replaceText(d, find, find, exact).count, [d, find, exact]);
  return <Modal title="Find and replace" onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); if (!n) return; edit((x) => settled(replaceText(x, find, to, exact).design)); say(`${n} ${n === 1 ? 'place' : 'places'} changed`); }}><input className="text" autoFocus aria-label="Find" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} /><input className="text" aria-label="Replace with" placeholder="Replace with" value={to} onChange={(e) => setTo(e.target.value)} /><Check value={exact} onChange={setExact}>Same capitals</Check><div className="buttons"><span className="hint">{find ? `${n} found on all pages` : ''}</span><Btn type="submit" kind="main" disabled={!n}>Replace all</Btn></div></form></Modal>;
}

export function FillDialog({ onClose }: { onClose: () => void }) {
  const d = get().design!, fields = useMemo(() => fieldsOf(d), [d]), [text, setText] = useState(() => (fields.length ? `${fields.join('\t')}\n` : '')), sheet = useMemo(() => parseCsv(text), [text]), head = (sheet[0] ?? []).map((x) => x.trim().toLowerCase()), missing = fields.filter((f) => !head.includes(f.toLowerCase())), rows = Math.max(0, sheet.filter((r) => r.some((c) => c.trim())).length - 1);
  const run = async () => { const pages = mergeData(d, sheet); onClose(); await openNew({ ...copyOf(d, `${d.name} (filled)`), pages, comments: [] }); say(`${pages.length} pages made`); };
  return (
    <Modal title="Fill from a sheet" wide onClose={onClose} foot={<Btn kind="main" disabled={!fields.length || !rows || missing.length === fields.length} onClick={() => void run().catch(oops)}>{rows ? `Make ${rows * d.pages.length} pages` : 'Make the pages'}</Btn>}>
      <p>Write a name between double braces in any text, like <code>{'{{name}}'}</code>. Then paste rows here: one copy of the design is made for each row.</p>
      {fields.length ? <p>Found in this design: {fields.map((f) => <code key={f} className={missing.includes(f) ? 'bad' : ''}>{f}</code>)}</p> : <p className="hint warn">This design has no name between double braces yet.</p>}
      <textarea className="text mono" rows={9} aria-label="Rows" placeholder={'name\tcity\nAda\tLyon\nNoor\tOslo'} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="buttons left"><Btn icon="table-import" onClick={() => void pickFiles('.csv,.tsv,.txt', false).then(async ([f]) => { if (f) setText(await f.text()); }).catch(oops)}>Open a CSV file</Btn>{missing.length > 0 && rows > 0 && <span className="hint warn">No column for {missing.join(', ')}</span>}</div>
    </Modal>
  );
}

const KEYS: [string, [string, string][]][] = [
  ['Add', [['T', 'Text'], ['R', 'Rectangle'], ['O', 'Circle'], ['L', 'Line or connector'], ['D', 'Draw'], ['Shift+C', 'Comment'], ['Ctrl+Enter', 'New page'], ['Ctrl+V', 'Paste text, pictures or tables']]],
  ['Change', [['Enter', 'Edit text, or crop'], ['Ctrl+D', 'Duplicate'], ['Alt+drag', 'Drag a copy'], ['Arrows', 'Move, 10 times with Shift'], ['Ctrl+G', 'Group'], ['Ctrl+Shift+G', 'Ungroup'], ['Ctrl+L', 'Lock'], ['Ctrl+] and [', 'Forward and backward'], ['Ctrl+Alt+C and V', 'Copy and paste the style'], ['Del', 'Delete'], ['Ctrl+Z and Y', 'Undo and redo']]],
  ['Text', [['Ctrl+B, I, U', 'Bold, italic, underline'], ['Ctrl+F', 'Find and replace'], ['Esc', 'Stop typing']]],
  ['View', [['Ctrl+wheel', 'Zoom'], ['Space+drag', 'Move the view'], ['Ctrl+0', 'Fit the page'], ['Ctrl+1', 'Real size'], ['Shift+R', 'Rulers and guides'], ['Page Up, Page Down', 'Other page'], ['P', 'Play'], ['F5', 'Present'], ['Ctrl+E', 'Download'], ['?', 'This list']]],
  ['Presenting', [['Space, arrows, click', 'Next page'], ['B, W', 'Black or white screen'], ['C', 'Confetti'], ['P', 'Play by itself'], ['Esc', 'End']]],
];
export const KeysDialog = ({ onClose }: { onClose: () => void }) => <Modal title="Keyboard shortcuts" wide onClose={onClose}><div className="keys">{KEYS.map(([g, list]) => <section key={g}><h3>{g}</h3><dl>{list.map(([k, what]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{what}</dd></div>)}</dl></section>)}</div></Modal>;

export const applyTheme = () => { const t = setting('theme', 'auto'); if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; };
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  useSettings();
  const [used, setUsed] = useState(''), [busy, setBusy] = useState(false), [found, setFound] = useState<Update | null | undefined>();
  useEffect(() => { void navigator.storage?.estimate().then((e) => setUsed(`${round((e.usage ?? 0) / 1e6, 1)} MB used on this device`)); }, []);
  const backup = async () => { setBusy(true); try { const all = (await db.all<Design>('designs')).filter((d) => !d.trashed); if (!all.length) { say('There is nothing to back up yet'); return; } saveFile(await packDesigns(all), `Planche backup ${new Date().toISOString().slice(0, 10)}.planche`); say(`${all.length} designs packed`); } catch (e) { oops(e); } finally { setBusy(false); } };
  return (
    <Modal title="Settings" onClose={onClose}>
      <h3>Look</h3><Choice label="Theme" value={setting('theme', 'auto') as 'auto'} options={[{ v: 'auto', name: 'Like the system' }, { v: 'light' as 'auto', name: 'Light' }, { v: 'dark' as 'auto', name: 'Dark' }]} onChange={(t) => { void saveSetting('theme', t); applyTheme(); }} />
      <h3>Your work</h3><p className="hint">Designs live on this computer only. {used}. A backup is one file that opens in Planche on any computer.</p><Btn kind="soft" icon="package-export" disabled={busy} onClick={() => void backup()}>{busy ? 'Packing…' : 'Back up everything'}</Btn>
      {desktop && <><h3>Updates</h3><Check value={setting('updates', true)} onChange={(v) => void saveSetting('updates', v)}>Look for a new version when Planche starts</Check><div className="buttons left"><Btn kind="soft" icon="refresh" onClick={() => void desktop!.checkUpdate().then((u) => { setFound(u); if (u) window.dispatchEvent(new CustomEvent('planche:update', { detail: u })); }).catch(oops)}>Look now</Btn>{found === null && <span className="hint">This is the latest version.</span>}{found && <span className="hint">Version {found.version} is out.</span>}</div></>}
      <h3>About</h3><p className="hint">Planche {version}, free and open source (MIT). Fonts under the Open Font License and Apache License, icons from Tabler and stickers from Fluent Emoji (MIT), photos from Wikimedia Commons. <a href="licenses.txt" target="_blank">All licenses</a></p>
      <div className="buttons left"><Btn icon="external-link" onClick={() => openLink('https://github.com/SunlayGGX/planche')}>Source code</Btn><Btn icon="external-link" onClick={() => openLink('https://github.com/SunlayGGX/planche/issues')}>Report a problem</Btn></div>
    </Modal>
  );
}
