// The screen where a design is made: bars around the desk, and the keyboard.
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { designDuration, make } from '../core/model.ts';
import { addEls, addFiles, addPage, copyLook, copySel, cropOf, deletePage, deleteSel, duplicatePage, duplicateSel, groupSel, isGrouped, isPicture, movePage, nudge, order, pasteEvent, pasteLook, roomFor, bodyOf, startTyping, stopTyping, toggleLock, toggleStyle, ungroupSel } from '../lib/actions.ts';
import { saveSetting, setting } from '../lib/db.ts';
import type { Format } from '../lib/export.ts';
import { pageStart, seek, togglePlay } from '../lib/player.ts';
import { edit, get, goTo, pageOf, redo, save, select, selected, set, undo, use } from '../lib/store.ts';
import { Btn, Drop, Icon, Menu, Pop, oops, pickFiles, say } from './bits.tsx';
import { FillDialog, FindDialog, KeysDialog, ResizeDialog, SettingsDialog, VersionsDialog, copyOf, openNew } from './Dialogs.tsx';
import { ExportDialog } from './Export.tsx';
import { Inspector } from './Inspector.tsx';
import { PANELS, Panel } from './Panels.tsx';
import { Present, Presenter } from './Present.tsx';
import { Stage, view } from './Stage.tsx';
import { Thumb } from './Thumb.tsx';
import { Timeline, clock } from './Timeline.tsx';

type Dialog = '' | 'export' | 'resize' | 'versions' | 'find' | 'fill' | 'keys' | 'settings' | 'grid';
type Show = { how: 'full' | 'auto' | 'two'; at: number } | null;

export function Editor() {
  const d = use((s) => s.design)!, [dialog, setDialog] = useState<Dialog>(''), [start, setStart] = useState<Format | undefined>(), [foot, setFoot] = useState<'pages' | 'time'>(['video', 'vertical'].includes(d.kind) ? 'time' : 'pages'), [show, setShow] = useState<Show>(null), close = () => setDialog('');
  const panel = use((s) => s.panel), side = use((s) => s.tool);
  const present = async (how: 'full' | 'auto' | 'two') => { stopTyping(); seek(null); await save(); setShow({ how, at: get().page }); };
  useKeys(setDialog, () => void present('full'), !!dialog || !!show);
  useEffect(() => { document.title = `${d.name}, Planche`; return () => { document.title = 'Planche'; }; }, [d.name]);
  if (show) { const end = (page: number) => { setShow(null); goTo(page); }; return show.how === 'two' ? <Presenter design={d} first={show.at} onClose={end} /> : <Present design={d} first={show.at} auto={show.how === 'auto'} onClose={end} />; }
  return (
    <div className={`editor ${panel ? '' : 'no-panel'}`}>
      <TopBar open={setDialog} present={(h) => void present(h).catch(oops)} />
      <nav className="rail" aria-label="Add to the design">{PANELS.map((p) => <button type="button" key={p.id} className={p.id === panel ? 'on' : ''} aria-pressed={p.id === panel} onClick={() => set({ panel: p.id === panel ? '' : p.id })}><Icon n={p.icon} size={21} /><span>{p.name}</span></button>)}</nav>
      <Panel />
      <main className="desk"><Stage />{side !== 'select' && <div className="mode">{{ draw: 'Drawing', erase: 'Erasing', line: 'Drag from one side of a shape to another', comment: 'Click where the comment goes', hand: 'Moving the view' }[side as 'draw']}<Btn onClick={() => set({ tool: 'select' })}>Done</Btn></div>}</main>
      <Inspector />
      <BottomBar foot={foot} setFoot={setFoot} grid={() => setDialog('grid')} />
      {dialog === 'export' && <ExportDialog start={start} onClose={() => { close(); setStart(undefined); }} />}{dialog === 'resize' && <ResizeDialog onClose={close} />}{dialog === 'versions' && <VersionsDialog onClose={close} />}{dialog === 'find' && <FindDialog onClose={close} />}{dialog === 'fill' && <FillDialog onClose={close} />}{dialog === 'keys' && <KeysDialog onClose={close} />}{dialog === 'settings' && <SettingsDialog onClose={close} />}
      {dialog === 'grid' && <PageGrid onClose={close} />}
    </div>
  );
}

function TopBar({ open, present }: { open: (d: Dialog) => void; present: (how: 'full' | 'auto' | 'two') => void }) {
  const d = use((s) => s.design)!, saved = use((s) => s.saved), undos = use((s) => s.undo), redos = use((s) => s.redo);
  return (
    <header className="top">
      <Btn icon="home" label="All your designs" onClick={() => { location.hash = '#/'; }} />
      <Drop button={(o, on) => <Btn on={on} onClick={o}>File</Btn>}>{(close) => <Menu close={close} items={[
        { name: 'Make a copy', icon: 'copy', run: () => void openNew(copyOf(get().design!)).catch(oops) }, { name: 'Change the size', icon: 'resize', run: () => open('resize') }, { name: 'Versions', icon: 'history', run: () => open('versions') }, '-',
        { name: 'Find and replace', icon: 'search', keys: 'Ctrl+F', run: () => open('find') }, { name: 'Fill from a sheet', icon: 'table-import', run: () => open('fill') }, { name: 'Open a Planche file', icon: 'folder-open', run: () => void pickFiles('.planche').then((f) => addFiles(f)).catch(oops) }, '-',
        { name: setting('rulers', false) ? 'Hide rulers and guides' : 'Show rulers and guides', icon: 'ruler-2', keys: 'Shift+R', run: () => void saveSetting('rulers', !setting('rulers', false)) }, { name: 'Leave a comment', icon: 'message', keys: 'Shift+C', run: () => set({ tool: 'comment' }) }, '-',
        { name: 'Keyboard shortcuts', icon: 'keyboard', keys: '?', run: () => open('keys') }, { name: 'Settings', icon: 'settings', run: () => open('settings') }]} />}</Drop>
      <Btn icon="arrow-back-up" label="Undo" keys="Ctrl+Z" disabled={!undos} onClick={undo} /><Btn icon="arrow-forward-up" label="Redo" keys="Ctrl+Y" disabled={!redos} onClick={redo} />
      <input className="title" aria-label="Name of the design" value={d.name} maxLength={200} onChange={(e) => { const name = e.target.value; edit((x) => ({ ...x, name }), 'name'); }} onBlur={() => { if (!d.name.trim()) edit((x) => ({ ...x, name: 'Untitled' })); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <span className="saved" role="status">{saved ? 'Saved' : 'Saving…'}</span><span className="grow" />
      <Drop button={(o, on) => <Btn icon="presentation" on={on} onClick={o}>Present</Btn>}>{(close) => <Menu close={close} items={[{ name: 'Full screen', icon: 'maximize', keys: 'F5', run: () => present('full') }, { name: 'Play by itself', icon: 'player-play', run: () => present('auto') }, { name: 'Two screens, with my notes', icon: 'device-desktop', run: () => present('two') }]} />}</Drop>
      <Btn kind="main" icon="download" onClick={() => open('export')}>Download</Btn>
    </header>
  );
}

function PageThumb({ i, tall }: { i: number; tall: number }) { const d = use((s) => s.design)!, p = useDeferredValue(d.pages[i]); return p ? <Thumb page={p} w={d.w} h={d.h} width={(tall * d.w) / d.h} /> : null; }
function BottomBar({ foot, setFoot, grid }: { foot: 'pages' | 'time'; setFoot: (f: 'pages' | 'time') => void; grid: () => void }) {
  const d = use((s) => s.design)!, page = use((s) => s.page), zoom = use((s) => s.zoom), playing = use((s) => s.playing), time = use((s) => s.time), from = useRef(-1), [over, setOver] = useState(-1), [menu, setMenu] = useState<{ x: number; y: number; i: number } | null>(null), strip = useRef<HTMLDivElement>(null);
  useEffect(() => { strip.current?.children[page]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [page]);
  return (
    <footer className="bottom">
      {foot === 'time' ? <Timeline /> : d.pages.length > 1 && (
        <div className="strip" ref={strip}>{d.pages.map((p, i) => <button type="button" key={p.id} draggable className={`${i === page ? 'on' : ''} ${p.hidden ? 'off' : ''} ${over === i ? 'over' : ''}`} aria-label={`Page ${i + 1}${p.name ? `, ${p.name}` : ''}`} aria-current={i === page} onClick={() => { goTo(i); view.reveal(i); }} onContextMenu={(e) => { e.preventDefault(); goTo(i); setMenu({ x: e.clientX, y: e.clientY, i }); }}
          onDragStart={(e) => { from.current = i; e.dataTransfer.effectAllowed = 'move'; }} onDragOver={(e) => { if (from.current < 0) return; e.preventDefault(); setOver(i); }} onDragEnd={() => { from.current = -1; setOver(-1); }} onDrop={(e) => { e.preventDefault(); if (from.current >= 0) movePage(from.current, i); from.current = -1; setOver(-1); }}><PageThumb i={i} tall={54} /><small>{i + 1}</small></button>)}<Btn icon="plus" label="Add a page" keys="Ctrl+Enter" onClick={() => addPage()} /></div>)}
      <div className="bottom-bar">
        <Btn icon={playing ? 'player-pause' : 'player-play'} label={playing ? 'Pause' : 'Play'} keys="P" onClick={togglePlay} /><span className="time">{clock(time ?? pageStart(d, page))} / {clock(designDuration(d))}</span>{time !== null && !playing && <Btn icon="pencil" onClick={() => seek(null)}>Back to editing</Btn>}
        <Btn icon="layout-list" on={foot === 'pages'} onClick={() => setFoot('pages')}>Pages</Btn><Btn icon="timeline" on={foot === 'time'} onClick={() => setFoot('time')}>Timeline</Btn>
        <span className="grow" /><Btn icon="layout-grid" label="All pages at once" onClick={grid} /><span className="count">Page {page + 1} of {d.pages.length}</span>
        <Btn icon="minus" size={16} label="Smaller" onClick={() => view.zoomTo(zoom / 1.25)} /><input type="range" aria-label="Zoom" min={-300} max={250} value={Math.round(Math.log(zoom) * 100)} onChange={(e) => view.zoomTo(Math.exp(Number(e.target.value) / 100))} /><Btn icon="plus" size={16} label="Larger" onClick={() => view.zoomTo(zoom * 1.25)} />
        <Btn className="zoom" label="Fit the page" keys="Ctrl+0" onClick={() => view.fit()}>{Math.round(zoom * 100)}%</Btn>
      </div>
      {menu && <Pop at={menu} onClose={() => setMenu(null)}><Menu close={() => setMenu(null)} items={[{ name: 'Duplicate', icon: 'copy-plus', run: () => duplicatePage(menu.i) }, { name: 'Add a page after', icon: 'plus', run: () => addPage(undefined, menu.i + 1) }, { name: 'Delete', icon: 'trash', danger: true, run: () => deletePage(menu.i) }]} /></Pop>}
    </footer>
  );
}

function PageGrid({ onClose }: { onClose: () => void }) {
  const d = use((s) => s.design)!, page = use((s) => s.page), from = useRef(-1), [over, setOver] = useState(-1), wide = Math.min(230, (180 * d.w) / d.h);
  return <div className="page-grid" role="dialog" aria-label="All pages"><header><h2>{d.name}</h2><Btn kind="main" onClick={onClose}>Done</Btn></header><div>{d.pages.map((p, i) => <figure key={p.id} draggable className={`${i === page ? 'on' : ''} ${over === i ? 'over' : ''} ${p.hidden ? 'off' : ''}`} onClick={() => goTo(i)} onDoubleClick={onClose} onDragStart={() => { from.current = i; }} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragEnd={() => setOver(-1)} onDrop={(e) => { e.preventDefault(); movePage(from.current, i); setOver(-1); }}><Thumb page={p} w={d.w} h={d.h} width={wide} /><figcaption>{i + 1}{p.name && `. ${p.name}`}<span><Btn icon="copy-plus" size={15} label="Duplicate" onClick={() => duplicatePage(i)} /><Btn icon="trash" size={15} label="Delete" onClick={() => deletePage(i)} /></span></figcaption></figure>)}</div></div>;
}

// ---------------------------------------------------------------- keyboard

const side = () => { const d = get().design!; return Math.sqrt(d.w * d.h); };
function useKeys(open: (d: Dialog) => void, present: () => void, busy: boolean) {
  useEffect(() => {
    if (busy) return;
    const typing = (e: Event) => !!(e.target as Element | null)?.closest?.('input,textarea,select,[contenteditable],dialog');
    const down = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), s = get();
      if (mod && !e.altKey && !e.shiftKey && 'sefp'.includes(k) && k.length === 1) { e.preventDefault(); if (k === 's') void save().then(() => say('Saved. Planche saves by itself as you work.')).catch(oops); else open(k === 'f' ? 'find' : 'export'); return; }
      if (e.key === 'F5') { e.preventDefault(); present(); return; }
      if (typing(e) || !s.design) return;
      const els = selected(s), one = els.length === 1 ? els[0] : null, arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
      const run = ((): (() => void) | undefined => {
        if (mod && e.altKey) return k === 'c' ? copyLook : k === 'v' ? pasteLook : undefined;
        if (mod) switch (e.code) {
          case 'KeyZ': return e.shiftKey ? redo : undo; case 'KeyY': return redo; case 'KeyD': return () => duplicateSel(); case 'KeyL': return toggleLock;
          case 'KeyA': return () => select(pageOf().els.filter((x) => !x.locked && !x.hidden).map((x) => x.id)); case 'KeyG': return e.shiftKey || (isGrouped(els) && !s.inside) ? ungroupSel : groupSel;
          case 'KeyB': case 'KeyI': case 'KeyU': return () => toggleStyle(k); case 'BracketRight': return () => order(e.shiftKey ? 'front' : 'forward'); case 'BracketLeft': return () => order(e.shiftKey ? 'back' : 'backward');
          case 'Enter': return () => addPage(); case 'Digit0': case 'Numpad0': return () => view.fit(); case 'Digit1': return () => view.zoomTo(1); case 'Equal': case 'NumpadAdd': return () => view.zoomTo(s.zoom * 1.25); case 'Minus': case 'NumpadSubtract': return () => view.zoomTo(s.zoom / 1.25);
          default: return undefined;
        }
        if (arrow && els.length) return () => nudge(arrow[0] * (e.shiftKey ? 10 : 1), arrow[1] * (e.shiftKey ? 10 : 1));
        switch (k) {
          case 'delete': case 'backspace': return deleteSel;
          case 'escape': return () => { if (s.time !== null) seek(null); else if (s.crop) set({ crop: null }); else if (s.tool !== 'select') set({ tool: 'select' }); else if (s.cell) set({ cell: null }); else if (s.inside) { const g = s.inside; set({ inside: undefined }); select(pageOf().els.filter((x) => x.groups?.includes(g)).map((x) => x.id)); } else select([]); };
          case 'enter': return () => { if (s.crop) set({ crop: null }); else if (one && isPicture(one) && cropOf(one)) set({ crop: { id: one.id } }); else if (one) startTyping(one.id, one.type === 'table' ? ((s.cell as [number, number]) ?? [0, 0]) : undefined, true); };
          case 'pagedown': case 'pageup': return () => { const i = s.page + (k === 'pagedown' ? 1 : -1); if (s.design!.pages[i]) goTo(i); };
          case '?': return () => open('keys');
          case 'c': return e.shiftKey ? () => set({ tool: 'comment', sel: [] }) : undefined;
          case 'r': return e.shiftKey ? () => void saveSetting('rulers', !setting('rulers', false)) : () => { const r = roomFor(1, 0.2); addEls([make.shape('rect', 0, 0, r.w, r.h, '#54616b')], view.middle()); };
          case 'o': return () => { const r = roomFor(1, 0.2); addEls([make.shape('ellipse', 0, 0, r.w, r.h, '#54616b')], view.middle()); };
          case 't': return () => { addEls([make.text('Text', 0, 0, side() * 0.5, { size: side() * 0.04 })], view.middle()); startTyping(get().sel[0], undefined, true); };
          case 'l': return () => set({ tool: 'line', sel: [] }); case 'd': return () => set({ panel: 'draw' }); case 'v': return () => set({ tool: 'select' }); case 'h': return () => set({ tool: 'hand' }); case 'p': return togglePlay;
          default: return undefined;
        }
      })();
      if (run) { e.preventDefault(); run(); return; }
      // Typing over a selected shape or text starts writing in it.
      if (one && !mod && !e.altKey && e.key.length === 1 && e.key !== ' ' && (one.type === 'text' || one.type === 'shape') && bodyOf(one)) startTyping(one.id, undefined, true);
    };
    const copy = (e: ClipboardEvent) => { if (!typing(e)) copySel(e); }, cut = (e: ClipboardEvent) => { if (!typing(e) && copySel(e)) deleteSel(); }, paste = (e: ClipboardEvent) => { if (!typing(e)) void pasteEvent(e).catch(oops); };
    window.addEventListener('keydown', down); document.addEventListener('copy', copy); document.addEventListener('cut', cut); document.addEventListener('paste', paste);
    return () => { window.removeEventListener('keydown', down); document.removeEventListener('copy', copy); document.removeEventListener('cut', cut); document.removeEventListener('paste', paste); };
  }, [busy]);
}
