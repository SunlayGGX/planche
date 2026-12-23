// What the page may ask of the desktop. The types are in src/lib/desktop.ts.
const { contextBridge, ipcRenderer } = require('electron');

// Errors cross over as "Error invoking remote method 'x': Error: text": keep the text.
const call = (name, ...a) => ipcRenderer.invoke(name, ...a).catch((e) => { throw new Error(String(e.message).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')); });
let progress = () => {};
ipcRenderer.on('update-progress', (_e, share) => progress(share));

contextBridge.exposeInMainWorld('desktop', {
  version: (process.argv.find((a) => a.startsWith('--planche-version=')) ?? '=').split('=')[1],
  pdf: (html) => call('pdf', html),
  checkUpdate: () => call('check-update'),
  installUpdate: (on) => { progress = on; return call('install-update'); },
  onOpenFile: (f) => { ipcRenderer.on('open-file', (_e, name, data) => f(name, data)); ipcRenderer.send('listening'); },
  onClose: (f) => { ipcRenderer.on('closing', () => f().then(() => ipcRenderer.send('may-close', ''), (e) => ipcRenderer.send('may-close', String(e?.message ?? e)))); },
});
