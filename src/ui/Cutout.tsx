// Background removal: found automatically, corrected with a brush.
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { addAsset, assetOf, bitmapOf, newCanvas, pixelJob } from '../lib/assets.ts';
import { toBlob } from '../lib/export.ts';
import { Btn, Choice, Modal, Slider, oops } from './bits.tsx';

const WORK = 560; // pixels of the longer side the cut is computed on

export function Cutout({ src, onClose, onDone }: { src: string; onClose: () => void; onDone: (src: string) => void }) {
  const view = useRef<HTMLCanvasElement>(null), [mode, setMode] = useState<'keep' | 'erase'>('keep'), [size, setSize] = useState(34), [soft, setSoft] = useState(1), [busy, setBusy] = useState(true), [touched, setTouched] = useState(false);
  // picture at working size, coverage 0..255 per pixel, and what the brush said (128 = nothing)
  const work = useRef<{ image: ImageBitmap; mask: Uint8Array; hint: Uint8Array; w: number; h: number } | null>(null), last = useRef<[number, number] | null>(null);

  const paint = () => {
    const k = work.current, c = view.current?.getContext('2d');
    if (!k || !c) return;
    c.canvas.width = k.w; c.canvas.height = k.h;
    c.drawImage(maskOf(k.mask, k.w, k.h, k.w, k.h, soft), 0, 0);
    c.globalCompositeOperation = 'source-in'; c.drawImage(k.image, 0, 0);
    c.globalCompositeOperation = 'destination-over'; c.globalAlpha = 0.22; c.drawImage(k.image, 0, 0); // what goes away stays faintly visible, to paint it back
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  };
  const cut = async (hint?: Uint8Array) => {
    const k = work.current!;
    setBusy(true);
    try { k.mask = await pixelJob<Uint8Array>({ op: 'cut', image: await createImageBitmap(k.image), hint }); paint(); } catch (e) { oops(e); } finally { setBusy(false); }
  };
  useEffect(() => {
    let on = true;
    void (async () => {
      const a = assetOf(src), w0 = a?.w ?? 2048, h0 = a?.h ?? 2048, k = Math.min(1, WORK / Math.max(w0, h0)), image = await bitmapOf(src, Math.round(w0 * k));
      if (!on) { image.close(); return; }
      work.current = { image, w: image.width, h: image.height, mask: new Uint8Array(image.width * image.height).fill(255), hint: new Uint8Array(image.width * image.height).fill(128) };
      await cut();
    })().catch((e) => { oops(e); onClose(); });
    return () => { on = false; };
  }, [src]);
  useEffect(paint, [soft]);

  const brush = (e: PointerEvent<HTMLCanvasElement>) => {
    const k = work.current;
    if (!k || busy) return;
    const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * k.w, y = ((e.clientY - r.top) / r.height) * k.h, rad = ((size / 2) * k.w) / r.width, v = mode === 'keep' ? 255 : 0, [px, py] = last.current ?? [x, y], steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (rad / 2)));
    for (let s = 0; s <= steps; s++) { const cx = px + ((x - px) * s) / steps, cy = py + ((y - py) * s) / steps; for (let j = Math.max(0, Math.floor(cy - rad)); j < Math.min(k.h, cy + rad); j++) for (let i = Math.max(0, Math.floor(cx - rad)); i < Math.min(k.w, cx + rad); i++) if (Math.hypot(i - cx, j - cy) <= rad) { k.mask[j * k.w + i] = v; k.hint[j * k.w + i] = v; } }
    last.current = [x, y]; setTouched(true); paint();
  };
  const keep = async () => {
    const k = work.current!, a = assetOf(src);
    setBusy(true);
    try {
      const full = await bitmapOf(src, 4096), c = newCanvas(full.width, full.height);
      c.imageSmoothingQuality = 'high'; c.drawImage(maskOf(k.mask, k.w, k.h, full.width, full.height, soft), 0, 0);
      c.globalCompositeOperation = 'source-in'; c.drawImage(full, 0, 0); full.close();
      onDone((await addAsset(await toBlob(c), `${(a?.name ?? 'Picture').replace(/\.\w+$/, '')} cut-out.png`, { made: true, credit: a?.credit })).id);
    } catch (e) { oops(e); setBusy(false); }
  };
  return (
    <Modal title="Remove the background" wide onClose={onClose} foot={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="main" icon="check" disabled={busy} onClick={() => void keep()}>Keep the cut-out</Btn></>}>
      <div className="cutout">
        <div className={`cutout-view ${busy ? 'busy' : ''}`}><canvas ref={view} aria-label="Picture without its background" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = null; brush(e); }} onPointerMove={(e) => { if (e.buttons) brush(e); }} onPointerUp={() => { last.current = null; }} /></div>
        <div className="cutout-side">
          <p className="hint">The subject is found from the colors of the picture. Paint what is wrong.</p>
          <Choice label="Brush" value={mode} onChange={setMode} options={[{ v: 'keep', name: 'Bring back' }, { v: 'erase', name: 'Take away' }]} />
          <Slider label="Brush size" value={size} min={6} max={160} onChange={setSize} /><Slider label="Soft edge" value={soft} max={6} step={0.5} onChange={setSoft} />
          <Btn kind="soft" className="full" icon="wand" disabled={busy || !touched} onClick={() => void cut(work.current!.hint)}>Find the edge again</Btn>
          <Btn className="full" icon="refresh" disabled={busy} onClick={() => { work.current!.hint.fill(128); setTouched(false); void cut(); }}>Start over</Btn>
        </div>
      </div>
    </Modal>
  );
}
/** Coverage as an image, enlarged and softened to another size. */
function maskOf(mask: Uint8Array, w: number, h: number, W: number, H: number, soft: number) {
  const s = newCanvas(w, h), p = s.createImageData(w, h), c = newCanvas(W, H);
  for (let i = 0; i < mask.length; i++) p.data[i * 4 + 3] = mask[i];
  s.putImageData(p, 0, 0);
  if (soft) c.filter = `blur(${(soft * W) / w / 2}px)`;
  c.imageSmoothingQuality = 'high'; c.drawImage(s.canvas, 0, 0, W, H);
  return c.canvas;
}
