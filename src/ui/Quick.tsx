// The small bar at the selection, and the menu of the right button.
import { type El, make } from '../core/model.ts';
import { addEls, addFiles, addPage, copyLook, copySel, deletePage, deleteSel, duplicatePage, duplicateSel, groupSel, isGrouped, isPicture, order, pasteLook, pasteMenu, setPicture, sized, tidy, toBackground, toggleLock, ungroupSel } from '../lib/actions.ts';
import { paletteOf } from '../lib/assets.ts';
import { saveSetting, setting } from '../lib/db.ts';
import { saveFile } from '../lib/desktop.ts';
import { renderEls, toBlob } from '../lib/export.ts';
import { get, pageOf, select, selected, set } from '../lib/store.ts';
import { Btn, type Item, PICTURES, oops, pickFiles, rectOf } from './bits.tsx';

/** Asks for a file and puts it in a frame, a cell, or in place of a picture. */
export const replacePicture = (id: string, cell?: number) => pickFiles(PICTURES, false).then((f) => addFiles(f)).then(([a]) => { if (a) setPicture(id, a.id, cell); }).catch(oops);
export async function saveSelection() {
  const d = get().design!, els = selected();
  if (els.length) saveFile(await toBlob(await renderEls(d, els, Math.max(2, 2000 / Math.max(d.w, d.h)))), `${d.name} selection.png`);
}
/** Swatches with the main colors of a picture, ready to place. */
export async function addPalette(src: string) {
  const colors = await paletteOf(src);
  addEls(sized(colors.map((c, i) => make.shape('rect', i * 100, 0, 100, 100, c)), 0.2));
}

export function QuickBar({ els, more, edit }: { els: El[]; more: (x: number, y: number) => void; edit: () => void }) {
  const [e] = els, one = els.length === 1, cell = get().cell?.[0];
  if (!e) return null;
  if (els.every((x) => x.locked)) return <Btn icon="lock-open" onClick={toggleLock}>Unlock</Btn>;
  return <>
    {one && (e.type === 'text' || e.type === 'shape' || e.type === 'table') && <Btn icon="cursor-text" label="Edit the text" keys="Enter" onClick={edit} />}
    {one && isPicture(e) && e.src && <Btn icon="crop" label="Crop" keys="Enter" onClick={edit} />}
    {one && e.type === 'image' && <Btn icon="photo-up" label={e.src ? 'Replace the picture' : 'Choose a picture'} onClick={() => void replacePicture(e.id)} />}
    {one && e.type === 'grid' && cell !== undefined && <>{e.cells[cell]?.src && <Btn icon="crop" label="Crop" onClick={() => set({ crop: { id: e.id, cell } })} />}<Btn icon="photo-up" label="Choose a picture" onClick={() => void replacePicture(e.id, cell)} /></>}
    {!one && (isGrouped(els) ? <Btn icon="box-multiple" label="Ungroup" keys="Ctrl+Shift+G" onClick={ungroupSel} /> : <><Btn icon="box-align-top-left" label="Group" keys="Ctrl+G" onClick={groupSel} /><Btn icon="layout-dashboard" label="Tidy up" onClick={() => tidy()} /></>)}
    <Btn icon="copy-plus" label="Duplicate" keys="Ctrl+D" onClick={() => duplicateSel()} />
    <Btn icon="trash" label="Delete" keys="Del" onClick={deleteSel} />
    <Btn icon="dots" label="More" onClick={(ev) => { const r = rectOf(ev.currentTarget); more(r.x, r.y + r.h); }} />
  </>;
}

export function contextItems(): (Item | '-')[] {
  const els = selected(), [e] = els, one = els.length === 1, rulers = setting('rulers', false), paste: Item = { name: 'Paste', icon: 'clipboard', keys: 'Ctrl+V', run: () => void pasteMenu().catch(oops) };
  if (!e) return [
    paste, { name: 'Select all', icon: 'select-all', keys: 'Ctrl+A', run: () => select(pageOf().els.filter((x) => !x.locked && !x.hidden).map((x) => x.id)) }, '-',
    { name: 'Add a page', icon: 'plus', keys: 'Ctrl+Enter', run: () => addPage() }, { name: 'Duplicate this page', icon: 'copy-plus', run: () => duplicatePage() }, { name: 'Delete this page', icon: 'trash', danger: true, run: () => deletePage() }, '-',
    { name: rulers ? 'Hide rulers and guides' : 'Show rulers and guides', icon: 'ruler-2', keys: 'Shift+R', run: () => void saveSetting('rulers', !rulers) }, { name: 'Leave a comment', icon: 'message', keys: 'Shift+C', run: () => set({ tool: 'comment' }) },
  ];
  return [
    { name: 'Copy', icon: 'copy', keys: 'Ctrl+C', run: () => void copySel() }, paste, { name: 'Duplicate', icon: 'copy-plus', keys: 'Ctrl+D', run: () => duplicateSel() }, { name: 'Delete', icon: 'trash', keys: 'Del', danger: true, run: deleteSel }, '-',
    { name: 'Copy the style', icon: 'paint', keys: 'Ctrl+Alt+C', run: copyLook }, { name: 'Paste the style', icon: 'brush', keys: 'Ctrl+Alt+V', run: pasteLook }, '-',
    { name: 'To the front', icon: 'stack-front', keys: 'Ctrl+Shift+]', run: () => order('front') }, { name: 'Forward', icon: 'arrow-up', keys: 'Ctrl+]', run: () => order('forward') }, { name: 'Backward', icon: 'arrow-down', keys: 'Ctrl+[', run: () => order('backward') }, { name: 'To the back', icon: 'stack-back', keys: 'Ctrl+Shift+[', run: () => order('back') }, '-',
    ...(one ? [] : [isGrouped(els) ? { name: 'Ungroup', icon: 'box-multiple', keys: 'Ctrl+Shift+G', run: ungroupSel } : { name: 'Group', icon: 'box-align-top-left', keys: 'Ctrl+G', run: groupSel }]),
    { name: els.every((x) => x.locked) ? 'Unlock' : 'Lock', icon: 'lock', keys: 'Ctrl+L', run: toggleLock },
    ...(one && e.type === 'image' && e.src ? [{ name: 'Use as page background', icon: 'background', run: toBackground }, { name: 'Add its colors as swatches', icon: 'palette', run: () => void addPalette(e.src).catch(oops) }] : []),
    { name: 'Save the selection as PNG', icon: 'download', run: () => void saveSelection().catch(oops) },
  ];
}
