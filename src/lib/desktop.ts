// What the desktop app adds to the web page (electron/preload.cjs). Undefined in the browser version.
export interface Update { version: string; notes: string; url: string }
export interface Desktop {
  version: string;
  /** Prints a page to PDF with real text and shapes. */
  pdf(html: string): Promise<Uint8Array>;
  checkUpdate(): Promise<Update | null>;
  /** Downloads and starts the installer; the app closes. `on` gets 0..1. */
  installUpdate(on: (share: number) => void): Promise<void>;
  /** Files opened from Windows Explorer. */
  onOpenFile(f: (name: string, data: Uint8Array) => void): void;
  /** Called when the window is about to close; the promise lets it finish saving. */
  onClose(f: () => Promise<void>): void;
}
export const desktop = (window as { desktop?: Desktop }).desktop;

/** Opens a link typed by a user or found in a design file: web and mail addresses only. */
export const safeUrl = (u: string) => { const s = u.trim(), t = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : s && `https://${s}`; try { const x = new URL(t); return ['http:', 'https:', 'mailto:', 'tel:'].includes(x.protocol) ? x.href : ''; } catch { return ''; } };
export const openLink = (u: string) => { const s = safeUrl(u); if (s) window.open(s, '_blank', 'noopener'); };

export function saveFile(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'design';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
