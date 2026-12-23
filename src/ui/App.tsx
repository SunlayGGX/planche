// Which screen shows, and what the desktop window brings in.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { setting } from '../lib/db.ts';
import { type Update, desktop, openLink } from '../lib/desktop.ts';
import { addFiles } from '../lib/actions.ts';
import { closeDesign, openDesign, save, use } from '../lib/store.ts';
import { Btn, Messages, oops } from './bits.tsx';
import { Editor } from './Editor.tsx';
import { Home, Logo } from './Home.tsx';
import { Audience } from './Present.tsx';

const onHash = (f: () => void) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); };
// One at a time: the next design opens once the last one is safely closed.
let queue: Promise<unknown> = Promise.resolve();
const next = (f: () => Promise<unknown>) => (queue = queue.then(f, f));

export function App() {
  const [, kind, id] = useSyncExternalStore(onHash, () => location.hash).split('/'), design = use((s) => s.design), [closed, setClosed] = useState(0);
  useEffect(() => {
    if (kind === 'show') return;
    if (kind === 'd') void next(() => openDesign(id)).catch((e) => { oops(e); location.hash = '#/'; });
    else void next(closeDesign).then(() => setClosed((n) => n + 1)).catch(oops);
  }, [kind, id]);
  if (kind === 'show') return <><Audience id={id} /><Messages /></>;
  return <>{kind === 'd' ? design?.id === id ? <Editor key={id} /> : <Splash /> : design ? <Splash /> : <Home key={closed} />}<Messages /><Updater /></>;
}
const Splash = () => <div className="splash"><Logo size={56} /></div>;

function Updater() {
  const [u, setU] = useState<Update | null>(null), [share, setShare] = useState<number | null>(null);
  useEffect(() => {
    if (!desktop) return;
    desktop.onClose(async () => { await save(); });
    desktop.onOpenFile((name, data) => void addFiles([new File([data as Uint8Array<ArrayBuffer>], name)]).catch(oops));
    const found = (e: Event) => setU((e as CustomEvent<Update>).detail);
    window.addEventListener('planche:update', found);
    if (setting('updates', true)) void desktop.checkUpdate().then(setU).catch(() => {}); // offline is fine
    return () => window.removeEventListener('planche:update', found);
  }, []);
  if (!u) return null;
  return <div className="update" role="status"><b>Planche {u.version} is out</b>{share === null ? <><Btn kind="main" onClick={() => { setShare(0); void save().then(() => desktop!.installUpdate(setShare)).catch((e) => { setShare(null); oops(e); }); }}>Install and restart</Btn><Btn onClick={() => openLink(u.url)}>What is new</Btn><Btn icon="x" label="Later" onClick={() => setU(null)} /></> : share < 1 ? <progress value={share} max={1} aria-label="Download" /> : <span>Starting the installer. Planche closes and comes back by itself.</span>}</div>;
}
