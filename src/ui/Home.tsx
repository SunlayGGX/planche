// All designs of this computer, templates, and the start of a new one.
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { type Design, newDesign, newPage } from '../core/model.ts';
import { addFiles } from '../lib/actions.ts';
import { db, saveSetting, setting } from '../lib/db.ts';
import { saveFile } from '../lib/desktop.ts';
import { packDesigns } from '../lib/files.ts';
import { sizeOf, sizePx } from '../lib/library.ts';
import { set, settled } from '../lib/store.ts';
import { TEMPLATES, type Template } from '../lib/templates.ts';
import { startBoard } from './Board.tsx';
import { Btn, Drop, Icon, Menu, Modal, PICTURES, Search, ask, oops, pickFiles, say } from './bits.tsx';
import { useSettings } from './color.tsx';
import { SettingsDialog, SizePicker, SizeShape, copyOf, open, openNew } from './Dialogs.tsx';
import { designOf, matchTemplates } from './Panels.tsx';
import { Thumb } from './Thumb.tsx';

export const Logo = ({ size = 28 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><rect x="7" y="11" width="50" height="46" rx="8" fill="#0e7c66" /><path d="M15 29h20v20H15z" fill="#f4f1e9" /><circle cx="46" cy="36" r="6" fill="#e2583e" /><path d="M41 46h9v3h-9z" fill="#f4f1e9" /><path d="m17 8 31-4 1.500 9-31 4.500z" fill="#f6c445" /></svg>;

const START = ['moodboard', 'square', 'story', 'slides', 'poster', 'video', 'a4', 'whiteboard', 'card', 'logo'];
type Where = 'home' | 'templates' | 'starred' | 'trash' | `f:${string}`;

export function Home() {
  const [all, setAll] = useState<Design[] | null>(null), [where, setWhere] = useState<Where>('home'), [q, setQ] = useState(''), [dialog, setDialog] = useState<'' | 'new' | 'settings'>('');
  useSettings();
  const folders = setting<string[]>('folders', []), load = () => db.all<Design>('designs').then((d) => setAll(d.sort((a, b) => b.modified - a.modified))).catch(oops);
  useEffect(() => { void load(); }, []);
  const begin = (kind: string) => { const s = sizeOf(kind), { w, h } = sizePx(s); set({ panel: 'templates' }); void openNew(newDesign(s.name, kind, w, h, s.unit)).catch(oops); };
  const fromTemplate = (t: Template) => { set({ panel: 'elements' }); void openNew(copyOf(designOf(t), t.name)).catch(oops); };
  const board = async (files?: File[]) => { const a = await addFiles(files ?? (await pickFiles(PICTURES))), pictures = a.filter((x) => x.kind === 'image').map((x) => x.id); if (!pictures.length) return; startBoard(pictures); set({ panel: 'board' }); const s = sizeOf('moodboard'); await openNew(newDesign('Moodboard', 'moodboard', s.w, s.h)); };
  const patch = async (d: Design, p: Partial<Design>) => { await db.put('designs', { ...d, ...p }); await load(); };
  const remove = async (list: Design[]) => { for (const d of list) { await db.del('designs', d.id); await db.del('thumbs', d.id); for (const v of await db.versions(d.id)) await db.del('versions', v.key!); } await load(); };
  const live = (all ?? []).filter((d) => !d.trashed), shown = (where === 'trash' ? (all ?? []).filter((d) => d.trashed) : where === 'starred' ? live.filter((d) => d.starred) : where.startsWith('f:') ? live.filter((d) => d.folder === where.slice(2)) : live).filter((d) => `${d.name} ${sizeOf(d.kind).name}`.toLowerCase().includes(q.toLowerCase()));
  const menu = (d: Design, close: () => void) => <Menu close={close} items={d.trashed ? [{ name: 'Put back', icon: 'arrow-back-up', run: () => void patch(d, { trashed: undefined }) }, { name: 'Delete for good', icon: 'trash', danger: true, run: () => void ask({ title: `Delete “${d.name}” for good?`, text: 'This cannot be undone.', ok: 'Delete', danger: true }).then((y) => { if (y) void remove([d]); }) }] : [
    { name: 'Rename', icon: 'pencil', run: () => void ask({ title: 'Name of the design', input: d.name, ok: 'Rename' }).then((name) => { if (name?.trim()) void patch(d, { name: name.trim() }); }) }, { name: 'Make a copy', icon: 'copy', run: () => void db.put('designs', copyOf(d)).then(load) }, { name: d.starred ? 'Remove the star' : 'Add a star', icon: 'star', run: () => void patch(d, { starred: !d.starred || undefined }) }, '-',
    ...folders.filter((f) => f !== d.folder).map((f) => ({ name: `Move to ${f}`, icon: 'folder', run: () => void patch(d, { folder: f }) })), ...(d.folder ? [{ name: `Take out of ${d.folder}`, icon: 'folder-off', run: () => void patch(d, { folder: undefined }) }] : []), { name: 'Move to a new folder', icon: 'folder-plus', run: () => void newFolder().then((f) => { if (f) void patch(d, { folder: f }); }) }, '-',
    { name: 'Save as a Planche file', icon: 'package-export', run: () => void packDesigns([d]).then((b) => saveFile(b, `${d.name}.planche`)).catch(oops) }, { name: 'Move to the trash', icon: 'trash', danger: true, run: () => void patch(d, { trashed: Date.now() }).then(() => say(`“${d.name}” is in the trash`)) }]} />;
  const newFolder = async () => { const f = (await ask({ title: 'New folder', input: 'New folder', ok: 'Create' }))?.trim(); if (f && !folders.includes(f)) await saveSetting('folders', [...folders, f].sort()); return f; };
  const place = (id: Where, icon: string, name: string, n?: number) => <button type="button" key={id} className={where === id ? 'on' : ''} aria-current={where === id} onClick={() => { setWhere(id); setQ(''); }}><Icon n={icon} /><span>{name}</span>{!!n && <small>{n}</small>}</button>;
  return (
    <div className="home" onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.some((x) => /\.planche$/i.test(x.name))) void addFiles(f).then(load).catch(oops); else if (f.length) void board(f).catch(oops); }}>
      <nav className="home-side" aria-label="Places">
        <div className="brand"><Logo /><b>Planche</b></div>
        <Btn kind="main" icon="plus" className="full" onClick={() => setDialog('new')}>New design</Btn>
        {place('home', 'home', 'Your designs', live.length)}{place('templates', 'layout-collage', 'Templates', TEMPLATES.length)}{place('starred', 'star', 'Starred')}
        <h3>Folders<Btn icon="folder-plus" size={16} label="New folder" onClick={() => void newFolder()} /></h3>
        {folders.map((f) => place(`f:${f}`, 'folder', f, live.filter((d) => d.folder === f).length))}
        <span className="grow" />{place('trash', 'trash', 'Trash')}
        <button type="button" onClick={() => void pickFiles('.planche').then((f) => addFiles(f)).then(load).catch(oops)}><Icon n="folder-open" /><span>Open a Planche file</span></button>
        <button type="button" onClick={() => setDialog('settings')}><Icon n="settings" /><span>Settings</span></button>
      </nav>
      <main>
        <div className="home-search"><Search value={q} onChange={setQ} placeholder={where === 'templates' ? 'Search templates: warm, wedding, slides…' : 'Search your designs'} /></div>
        {where === 'templates' ? <Gallery q={q} pick={fromTemplate} /> : <>
          {where === 'home' && !q && <>
            <section className="hero"><div><h1>What are you making?</h1><p>Drop pictures here to turn them into a moodboard, or pick a format.</p><div className="buttons left"><Btn kind="main" icon="layout-board" onClick={() => void board().catch(oops)}>Moodboard from pictures</Btn><Btn kind="soft" onClick={() => begin('moodboard')}>Empty moodboard</Btn></div></div><Fan pick={fromTemplate} /></section>
            <div className="starts">{START.map((k) => { const s = sizeOf(k); return <button type="button" key={k} onClick={() => begin(k)}><SizeShape s={s} box={54} /><b>{s.name.replace(/ \(.*/, '')}</b><small>{s.w} × {s.h} {s.unit}</small></button>; })}<button type="button" onClick={() => setDialog('new')}><Icon n="dots" size={30} /><b>More</b><small>All formats</small></button></div>
          </>}
          <header className="list-head"><h2>{where === 'home' ? (q ? 'Found' : 'Your designs') : where === 'starred' ? 'Starred' : where === 'trash' ? 'Trash' : where.slice(2)}</h2>
            {where === 'trash' && shown.length > 0 && <Btn kind="danger" onClick={() => void ask({ title: `Delete ${shown.length} designs for good?`, text: 'This cannot be undone.', ok: 'Empty the trash', danger: true }).then((y) => { if (y) void remove(shown); })}>Empty the trash</Btn>}
            {where.startsWith('f:') && <><Btn icon="pencil" label="Rename the folder" onClick={() => void ask({ title: 'Name of the folder', input: where.slice(2), ok: 'Rename' }).then(async (n) => { const old = where.slice(2), name = n?.trim(); if (!name || name === old) return; await saveSetting('folders', [...new Set([...folders.filter((f) => f !== old), name])].sort()); for (const d of (all ?? []).filter((x) => x.folder === old)) await db.put('designs', { ...d, folder: name }); setWhere(`f:${name}`); await load(); }).catch(oops)} /><Btn icon="trash" label="Delete the folder" onClick={() => void ask({ title: `Delete the folder “${where.slice(2)}”?`, text: 'Its designs stay in your designs.', ok: 'Delete', danger: true }).then(async (y) => { if (!y) return; const old = where.slice(2); await saveSetting('folders', folders.filter((f) => f !== old)); for (const d of (all ?? []).filter((x) => x.folder === old)) await db.put('designs', { ...d, folder: undefined }); setWhere('home'); await load(); }).catch(oops)} /></>}</header>
          <div className="designs">{shown.map((d) => <article key={d.id}><button type="button" className="open" disabled={!!d.trashed} aria-label={`Open ${d.name}`} onClick={() => open(d.id)}><SavedThumb d={d} /></button><footer><span><b title={d.name}>{d.starred && <Icon n="star" size={13} />}{d.name}</b><small>{sizeOf(d.kind).id === d.kind ? sizeOf(d.kind).name : 'Own size'}, {ago(d.modified)}</small></span><Drop button={(o) => <Btn icon="dots" label={`More about ${d.name}`} onClick={o} />}>{(close) => menu(d, close)}</Drop></footer></article>)}</div>
          {all && !shown.length && <p className="empty">{q ? 'No design has this name.' : where === 'trash' ? 'The trash is empty.' : where === 'home' ? 'Nothing yet. Pick a format above, or start from a template.' : 'Nothing here yet.'}</p>}
        </>}
      </main>
      {dialog === 'new' && <Modal title="New design" wide onClose={() => setDialog('')}><SizePicker onPick={(s) => { set({ panel: 'templates' }); void openNew(newDesign(s.name, s.kind, s.w, s.h, s.unit)).catch(oops); }} /></Modal>}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog('')} />}
    </div>
  );
}
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export const ago = (t: number) => { const m = Math.round((t - Date.now()) / 60e3); return m > -1 ? 'just now' : m > -60 ? relative.format(m, 'minute') : m > -1440 ? relative.format(Math.round(m / 60), 'hour') : m > -43200 ? relative.format(Math.round(m / 1440), 'day') : new Date(t).toLocaleDateString(); };

function SavedThumb({ d }: { d: Design }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let u = ''; void db.get<Blob>('thumbs', d.id).then((b) => { if (b) setUrl((u = URL.createObjectURL(b))); }).catch(() => {}); return () => { if (u) URL.revokeObjectURL(u); }; }, [d.id, d.modified]);
  return url ? <img src={url} alt="" /> : <Live d={d} width={Math.min(210, (150 * d.w) / d.h)} />;
}
function Live({ d, width }: { d: Design; width: number }) { const page = useMemo(() => settled(d).pages[0] ?? newPage(), [d]); return <Thumb page={page} w={d.w} h={d.h} width={width} />; }
function Fan({ pick }: { pick: (t: Template) => void }) { return <div className="fan">{TEMPLATES.filter((t) => t.kind === 'moodboard').slice(0, 3).map((t) => { const d = designOf(t); return <button type="button" key={t.id} title={t.name} aria-label={`Start from ${t.name}`} onClick={() => pick(t)}><Thumb page={d.pages[0]} w={d.w} h={d.h} width={260} /></button>; })}</div>; }
function Gallery({ q, pick }: { q: string; pick: (t: Template) => void }) {
  const [kind, setKind] = useState(''), kinds = [...new Set(TEMPLATES.map((t) => t.kind))], list = matchTemplates(q, kind);
  const wall = (children: ReactNode) => <div className="wall">{children}</div>;
  return <><header className="list-head"><h2>Templates</h2></header><div className="chips">{['', ...kinds].map((k) => <button type="button" key={k} className={k === kind ? 'on' : ''} onClick={() => setKind(k)}>{k ? sizeOf(k).name : 'All'}</button>)}</div>{wall(list.map((t) => { const d = designOf(t); return <button type="button" className="card" key={t.id} onClick={() => pick(t)}><Thumb page={d.pages[0]} w={d.w} h={d.h} width={230} /><span><b>{t.name}</b><small>{sizeOf(t.kind).name}{d.pages.length > 1 && `, ${d.pages.length} pages`}</small></span></button>; }))}{!list.length && <p className="empty">No template matches. Try another word.</p>}</>;
}
