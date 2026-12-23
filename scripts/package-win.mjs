// Builds the Windows app and its installer, release/Planche-setup.exe.
//   1. type-check and vite build
//   2. Electron packager: release/Planche-win32-x64
//   3. Inno Setup 6 (https://jrsoftware.org/isdl.php)
// Usage: npm run package:win
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { packager } from '@electron/packager';
import { makeArt } from './art.mjs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')), stage = 'release/stage';
const iscc = [`${process.env.LOCALAPPDATA}\\Programs\\Inno Setup 6\\ISCC.exe`, `${process.env['ProgramFiles(x86)']}\\Inno Setup 6\\ISCC.exe`].find((f) => existsSync(f));
if (!iscc) throw new Error('Inno Setup 6 is needed: https://jrsoftware.org/isdl.php');

execFileSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true });
await makeArt('release/art');
rmSync(stage, { recursive: true, force: true });
mkdirSync(`${stage}/electron`, { recursive: true });
cpSync('dist', `${stage}/dist`, { recursive: true });
for (const f of ['main.cjs', 'preload.cjs', 'update.cjs']) copyFileSync(`electron/${f}`, `${stage}/electron/${f}`);
copyFileSync('release/art/icon.ico', `${stage}/electron/icon.ico`);
writeFileSync(`${stage}/package.json`, JSON.stringify({ name: 'planche', productName: 'Planche', version: pkg.version, description: pkg.description, main: 'electron/main.cjs', license: 'MIT' }, null, 2));

const [dir] = await packager({
  dir: stage, out: 'release', name: 'Planche', executableName: 'Planche', platform: 'win32', arch: 'x64', overwrite: true, asar: true, prune: false,
  electronVersion: JSON.parse(readFileSync('node_modules/electron/package.json', 'utf8')).version, appVersion: pkg.version, buildVersion: pkg.version, icon: 'release/art/icon.ico', appCopyright: 'Copyright (c) 2026 SunlayGGX (MIT License)',
  win32metadata: { CompanyName: 'SunlayGGX', ProductName: 'Planche', FileDescription: 'Planche', OriginalFilename: 'Planche.exe' },
});
for (const f of readdirSync(`${dir}/locales`)) if (!/^(en-US|fr)\.pak$/.test(f)) rmSync(`${dir}/locales/${f}`); // the languages of Chromium's own dialogs
execFileSync(iscc, ['/Qp', `/DAppVersion=${pkg.version}`, 'installer\\planche.iss'], { stdio: 'inherit' });
console.log(`release/Planche-setup.exe ${Math.round(statSync('release/Planche-setup.exe').size / 1048576)} MB`);
