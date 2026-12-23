// Small pieces every screen uses.
import { type CSSProperties, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { clamp, round } from '../core/util.ts';
import { hold, release } from '../lib/store.ts';
import icons from './icons.gen.json';

export const Icon = ({ n, size = 18 }: { n: string; size?: number }) => <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: (icons as Record<string, string>)[n] ?? '' }} />;

interface BtnProps { icon?: string; children?: ReactNode; label?: string; onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void; on?: boolean; kind?: 'plain' | 'main' | 'soft' | 'danger'; disabled?: boolean; keys?: string; className?: string; style?: CSSProperties; size?: number; type?: 'button' | 'submit' }
export function Btn({ icon, children, label, onClick, on, kind = 'plain', disabled, keys, className = '', style, size, type = 'button' }: BtnProps) {
  const tip = label && keys ? `${label} (${keys})` : label;
  return <button type={type} className={`btn ${kind} ${on ? 'on' : ''} ${children ? '' : 'square'} ${className}`} style={style} title={tip} aria-label={children ? undefined : label} aria-pressed={on} disabled={disabled} onClick={onClick}>{icon && <Icon n={icon} size={size} />}{children}</button>;
}

export const Row = ({ label, children }: { label?: string; children: ReactNode }) => <div className="row">{label && <span className="row-label">{label}</span>}{children}</div>;
export function Section({ title, children, end, shut }: { title: string; children: ReactNode; end?: ReactNode; shut?: boolean }) {
  return <details className="section" open={!shut}><summary><span>{title}</span><Icon n="chevron-down" size={14} />{end && <span className="section-end" onClick={(e) => e.preventDefault()}>{end}</span>}</summary><div className="section-body">{children}</div></details>;
}

/** A number typed by hand; applied with Enter or on leaving the field. Arrow keys step it. */
export function Num({ value, onChange, label, min = -1e6, max = 1e6, step = 1, unit, digits = 1, mixed }: { value: number; onChange: (v: number) => void; label: string; min?: number; max?: number; step?: number; unit?: string; digits?: number; mixed?: boolean }) {
  const [text, setText] = useState<string | null>(null), shown = mixed ? '' : String(round(value, digits));
  const apply = (t: string) => { const v = parseFloat(t.replace(',', '.')); setText(null); if (Number.isFinite(v)) onChange(clamp(v, min, max)); };
  return (
    <label className="num" title={label}>
      <span>{label}</span>
      <input inputMode="decimal" aria-label={label} placeholder={mixed ? 'Mixed' : undefined} value={text ?? shown} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => text !== null && apply(text)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { apply(text ?? shown); e.currentTarget.select(); }
          if (e.key === 'Escape') { setText(null); e.currentTarget.blur(); }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); apply(String((parseFloat(text ?? shown) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))); }
        }} />
      {unit && <i>{unit}</i>}
    </label>
  );
}
export function Slider({ label, value, onChange, min = 0, max = 100, step = 1, unit = '', rest }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string; /** value a double click goes back to */ rest?: number }) {
  const id = useId(), pct = ((clamp(value, min, max) - min) / (max - min)) * 100, zero = min < 0 && max > 0 ? (-min / (max - min)) * 100 : 0;
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={clamp(value, min, max)} style={{ '--a': `${Math.min(pct, zero)}%`, '--b': `${Math.max(pct, zero)}%` } as CSSProperties} onPointerDown={hold} onPointerUp={release} onPointerCancel={release} onChange={(e) => onChange(Number(e.target.value))} onDoubleClick={() => rest !== undefined && onChange(rest)} />
      <input className="slider-num" aria-label={`${label}, value`} value={`${round(value, step < 1 ? 2 : 0)}${unit}`} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) onChange(clamp(v, min, max)); }} onFocus={(e) => e.target.select()} />
    </div>
  );
}
export function Pick<T extends string>({ value, onChange, options, label }: { value: T | undefined; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string }) {
  return <select className="pick" aria-label={label} title={label} value={value ?? ''} onChange={(e) => onChange(e.target.value as T)}>{value === undefined && <option value="">Mixed</option>}{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>;
}
/** One choice out of a few, as icons or words. */
export function Choice<T extends string>({ value, onChange, options, label }: { value: T | undefined; onChange: (v: T) => void; options: readonly { v: T; icon?: string; name: string }[]; label: string }) {
  return <div className="choice" role="group" aria-label={label}>{options.map((o) => <button type="button" key={o.v} className={o.v === value ? 'on' : ''} aria-pressed={o.v === value} title={o.name} aria-label={o.name} onClick={() => onChange(o.v)}>{o.icon ? <Icon n={o.icon} /> : o.name}</button>)}</div>;
}
export const Check = ({ value, onChange, children }: { value: boolean; onChange: (v: boolean) => void; children: ReactNode }) => <label className="check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>;
export function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <label className="search"><Icon n="search" size={16} /><input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} /></label>;
}

// ---------------------------------------------------------------- floating things

/** A panel next to what opened it, kept inside the window. Closes on Escape or a click elsewhere. */
export function Pop({ at, onClose, children, className = '' }: { at: { x: number; y: number; w?: number; h?: number }; onClose: () => void; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null), [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => { const b = box.current!.getBoundingClientRect(), below = at.y + (at.h ?? 0) + 6, top = below + b.height > innerHeight - 8 ? Math.max(8, at.y - 6 - b.height > 8 ? at.y - 6 - b.height : innerHeight - 8 - b.height) : below; setPos({ left: clamp(at.x, 8, Math.max(8, innerWidth - b.width - 8)), top }); };
    place();
    const o = new ResizeObserver(place); o.observe(box.current!);
    return () => o.disconnect();
  }, [at.x, at.y, at.w, at.h]);
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as Element).closest?.('.pop')) onClose(); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  });
  return createPortal(<div ref={box} className={`pop ${className}`} style={pos ?? { visibility: 'hidden' }}>{children}</div>, document.querySelector('dialog[open]') ?? document.body); // above an open dialog too
}
export const rectOf = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
/** A button that opens a panel. */
export function Drop({ button, children, className }: { button: (open: () => void, isOpen: boolean) => ReactNode; children: (close: () => void) => ReactNode; className?: string }) {
  const spot = useRef<HTMLSpanElement>(null), [at, setAt] = useState<ReturnType<typeof rectOf> | null>(null);
  return <span ref={spot} className="drop">{button(() => setAt(at ? null : rectOf(spot.current!)), !!at)}{at && <Pop at={at} className={className} onClose={() => setAt(null)}>{children(() => setAt(null))}</Pop>}</span>;
}

export interface Item { name: string; icon?: string; keys?: string; run: () => void; off?: boolean; danger?: boolean }
export function Menu({ items, close }: { items: (Item | '-')[]; close: () => void }) {
  return <div className="menu" role="menu">{items.map((i, k) => (i === '-' ? <hr key={k} /> : <button type="button" role="menuitem" key={i.name} disabled={i.off} className={i.danger ? 'danger' : ''} onClick={() => { close(); i.run(); }}><Icon n={i.icon ?? ''} size={16} /><span>{i.name}</span>{i.keys && <kbd>{i.keys}</kbd>}</button>))}</div>;
}

export function Modal({ title, onClose, children, wide, foot }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; foot?: ReactNode }) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => { d.current!.showModal(); }, []);
  return createPortal(
    <dialog ref={d} className={wide ? 'wide' : ''} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => { if (e.target === d.current) onClose(); }} onKeyDown={(e) => e.stopPropagation()}>
      <div className="modal"><header><h2>{title}</h2><Btn icon="x" label="Close" onClick={onClose} /></header><div className="modal-body">{children}</div>{foot && <footer>{foot}</footer>}</div>
    </dialog>, document.body);
}

// ---------------------------------------------------------------- messages and questions, from anywhere

type Say = { id: number; text: string; bad?: boolean };
interface Question { title: string; text?: string; input?: string; ok: string; danger?: boolean; done: (v: string | null) => void }
let says: Say[] = [], question: Question | null = null, count = 0;
const subs = new Set<() => void>(), ping = () => subs.forEach((f) => f()), sub = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export function say(text: string, bad = false) { if (says.some((s) => s.text === text)) return; const id = ++count; says = [...says.slice(-3), { id, text, bad }]; ping(); setTimeout(() => { says = says.filter((s) => s.id !== id); ping(); }, bad ? 8000 : 3500); }
export const oops = (e: unknown) => { if ((e as Error)?.name !== 'AbortError') { console.error(e); say(e instanceof Error ? e.message : String(e), true); } };
/** Asks for a yes, or for a text when `input` is given. Null means no. */
export const ask = (q: Omit<Question, 'done'>) => new Promise<string | null>((done) => { question = { ...q, done }; ping(); });
export function Messages() {
  const list = useSyncExternalStore(sub, () => says), q = useSyncExternalStore(sub, () => question), field = useRef<HTMLInputElement>(null);
  const end = (v: string | null) => { q?.done(v); question = null; ping(); };
  return <>
    {createPortal(<div className="says" role="status" aria-live="polite">{list.map((s) => <div key={s.id} className={s.bad ? 'bad' : ''}>{s.text}</div>)}</div>, document.body)}
    {q && <Modal title={q.title} onClose={() => end(null)}><form onSubmit={(e) => { e.preventDefault(); end(field.current ? field.current.value : 'yes'); }}>
      {q.text && <p>{q.text}</p>}{q.input !== undefined && <input ref={field} className="text" autoFocus defaultValue={q.input} aria-label={q.title} onFocus={(e) => e.target.select()} />}
      <div className="buttons"><Btn onClick={() => end(null)}>Cancel</Btn><Btn type="submit" kind={q.danger ? 'danger' : 'main'}>{q.ok}</Btn></div>
    </form></Modal>}
  </>;
}

/** Asks for files. */
export const pickFiles = (accept: string, many = true) => new Promise<File[]>((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = many; i.onchange = () => ok([...(i.files ?? [])]); i.oncancel = () => ok([]); i.click(); });
export const PICTURES = 'image/*,.svg', ANY_MEDIA = 'image/*,video/*,audio/*,.svg,.ttf,.otf,.woff,.woff2,.planche';
/** True once the element has been near the screen. */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null), [seen, setSeen] = useState(false);
  useEffect(() => { if (seen || !ref.current) return; const o = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true), { rootMargin: '300px' }); o.observe(ref.current); return () => o.disconnect(); }, [seen]);
  return [ref, seen] as const;
}
