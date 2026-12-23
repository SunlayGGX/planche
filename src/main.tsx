import { createRoot } from 'react-dom/client';
import { loadAssets } from './lib/assets.ts';
import { loadSettings } from './lib/db.ts';
import { installFonts } from './lib/fonts.ts';
import './styles.css';
import { App } from './ui/App.tsx';
import { applyTheme } from './ui/Dialogs.tsx';

installFonts();
const root = createRoot(document.getElementById('root')!);
loadSettings().then(async () => { applyTheme(); await loadAssets(); root.render(<App />); }).catch((e: unknown) => {
  console.error(e);
  root.render(<p className="splash">Planche cannot open its storage on this device. In a private window, or with storage turned off, designs cannot be kept.</p>);
});
void navigator.storage?.persist?.(); // keeps the browser from clearing designs when the disk fills up
