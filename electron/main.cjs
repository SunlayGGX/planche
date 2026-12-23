// Desktop shell: serves the built app from its own app:// origin, prints PDF files, opens .planche files, installs updates.
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, screen, session, shell } = require('electron');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { download, installerArgs, newer } = require('./update.cjs');

const ORIGIN = 'app://planche', root = path.join(__dirname, '..', 'dist'), printing = new Map();
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win, waiting = filesIn(process.argv), listening = false, leaving = false, offer = null;

/** Design files named on a command line. */
function filesIn(argv) { return argv.slice(1).filter((a) => /\.planche$/i.test(a)).map((a) => path.resolve(a)); }
function openFiles(list) {
  waiting.push(...list);
  if (!listening) return;
  for (const f of waiting.splice(0)) fs.promises.readFile(f).then((data) => win.webContents.send('open-file', path.basename(f), data)).catch((e) => dialog.showErrorBox('This file could not be opened', `${f}\n\n${e.message}`));
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);
app.on('second-instance', (_e, argv, cwd) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); openFiles(argv.slice(1).filter((a) => /\.planche$/i.test(a)).map((a) => path.resolve(cwd, a))); });
app.on('window-all-closed', () => app.quit());

// Whatever a page tries, windows show this app only; web and mail links go to the programs of the user.
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(({ url }) => {
    if (url === `${ORIGIN}/licenses.txt` || (url.startsWith(`${ORIGIN}/`) && url.includes('#/show/'))) return { action: 'allow', overrideBrowserWindowOptions: { title: 'Planche', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.ico') } };
    if (/^(https?|mailto|tel):/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
  wc.on('will-attach-webview', (e) => e.preventDefault());
});

const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function lastWindow() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')), a = screen.getDisplayMatching(s.bounds).workArea, seen = s.bounds.x < a.x + a.width - 80 && s.bounds.x + s.bounds.width > a.x + 80 && s.bounds.y >= a.y - 10 && s.bounds.y < a.y + a.height - 80;
    return seen ? s : { max: s.max };
  } catch { return { max: true }; }
}

function start() {
  Menu.setApplicationMenu(null); // the app has its own menus
  protocol.handle('app', (req) => {
    const url = new URL(req.url);
    if (url.host === 'print') { const html = printing.get(url.pathname.slice(1)); return html === undefined ? new Response('', { status: 404 }) : new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'" } }); }
    const rel = decodeURIComponent(url.pathname), file = path.normalize(path.join(root, rel === '/' ? 'index.html' : rel));
    if (url.host !== 'planche' || !file.startsWith(root + path.sep)) return new Response('Not found', { status: 404 }); // never outside dist/
    return net.fetch(pathToFileURL(file).toString());
  });
  const s = session.defaultSession, ours = (o) => typeof o === 'string' && o.startsWith(ORIGIN), allowed = ['media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'window-management', 'screen-wake-lock', 'persistent-storage', 'local-fonts'];
  s.setPermissionRequestHandler((_wc, p, answer, more) => answer(ours(more.requestingUrl) && allowed.includes(p)));
  s.setPermissionCheckHandler((_wc, p, origin) => ours(origin) && allowed.includes(p));
  let folder = app.getPath('downloads');
  s.on('will-download', (_e, item) => {
    const name = item.getFilename(), ext = path.extname(name).slice(1);
    item.setSaveDialogOptions({ title: 'Save', defaultPath: path.join(folder, name), filters: [...(ext ? [{ name: `${ext.toUpperCase()} file`, extensions: [ext] }] : []), { name: 'All files', extensions: ['*'] }] });
    item.once('done', (_x, how) => { if (how === 'completed') folder = path.dirname(item.getSavePath()); });
  });

  const last = lastWindow();
  win = new BrowserWindow({
    width: 1440, height: 900, ...last.bounds, minWidth: 940, minHeight: 600, show: false, title: 'Planche', icon: path.join(__dirname, 'icon.ico'), backgroundColor: '#e6e8e1',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), additionalArguments: [`--planche-version=${app.getVersion()}`], contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  if (last.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.webContents.on('before-input-event', (_e, k) => { if (k.type === 'keyDown' && k.key === 'F11') win.setFullScreen(!win.isFullScreen()); });
  win.webContents.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit' || leaving) return; listening = false; dialog.showMessageBoxSync(win, { type: 'error', message: 'Planche stopped working', detail: 'Your design was saved a moment ago. Planche opens again now.' }); win.reload(); });
  // The page saves first, then says that the window may go. One that no longer answers does not keep it open.
  let patience;
  win.on('close', (e) => {
    try { fs.writeFileSync(stateFile(), JSON.stringify({ bounds: win.getNormalBounds(), max: win.isMaximized() })); } catch { /* only a window position */ }
    if (leaving || !listening) return;
    e.preventDefault(); win.webContents.send('closing');
    clearTimeout(patience); patience = setTimeout(() => win.destroy(), 15e3);
  });
  ipcMain.on('may-close', (_e, problem) => {
    clearTimeout(patience);
    if (problem && dialog.showMessageBoxSync(win, { type: 'warning', message: 'Your last changes could not be saved', detail: problem, buttons: ['Stay', 'Close anyway'], defaultId: 0, cancelId: 0 }) === 0) return;
    leaving = true; win.destroy();
  });
  win.on('closed', () => app.quit());
  void win.loadURL(`${ORIGIN}/index.html`);
}

ipcMain.on('listening', () => { listening = true; openFiles([]); });

ipcMain.handle('pdf', async (_e, html) => {
  const id = randomUUID(), w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  printing.set(id, String(html));
  try {
    await w.loadURL(`app://print/${id}`);
    await w.webContents.executeJavaScript('document.fonts.ready.then(() => Promise.all([...document.fonts].map((f) => f.load().catch(() => {})))).then(() => true)');
    return await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  } finally { printing.delete(id); w.destroy(); }
});

ipcMain.handle('check-update', async () => {
  const r = await net.fetch('https://api.github.com/repos/SunlayGGX/planche/releases/latest', { headers: { accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`The update check failed (${r.status}). Try again later.`);
  const x = await r.json(), version = String(x.tag_name).replace(/^v/, ''), a = x.assets.find((f) => f.name === 'Planche-setup.exe');
  offer = a && newer(version, app.getVersion()) ? { url: a.browser_download_url, digest: a.digest, size: a.size, version } : null;
  return offer && { version, notes: x.body ?? '', url: x.html_url };
});

// The installer asks this window to close, which saves first, and starts the new version. If it stops before that, Planche just stays open.
ipcMain.handle('install-update', async (e) => {
  if (!offer) throw new Error('There is no update to install.');
  const file = path.join(app.getPath('temp'), `Planche-${offer.version}-setup.exe`);
  await download((u) => net.fetch(u), offer, file, (share) => { if (!e.sender.isDestroyed()) e.sender.send('update-progress', share); });
  await new Promise((_ok, fail) => {
    const p = spawn(file, installerArgs, { detached: true, stdio: 'ignore' });
    p.on('error', (x) => fail(new Error(`The installer did not start: ${x.message}`)));
    p.on('exit', () => fail(new Error('The update was not installed. Nothing changed.')));
    p.unref();
  });
});
