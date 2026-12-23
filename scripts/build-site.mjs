// Builds the web site into release/site: site/index.html with its numbers filled in, boards drawn by Planche itself, and the browser version in app/.
// Usage: npm run site   (after npm run package:win, so that the size of the installer is known)
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { SIZES } from '../src/lib/library.ts';
import { TEMPLATES } from '../src/lib/templates.ts';
import { render } from '../tests/node-env.ts';
import { makeArt } from './art.mjs';

const out = 'release/site', setup = 'release/Planche-setup.exe', { version } = JSON.parse(readFileSync('package.json', 'utf8'));
if (!existsSync(setup) || !existsSync('dist/index.html')) throw new Error('Run "npm run package:win" first.');
rmSync(out, { recursive: true, force: true }); mkdirSync(`${out}/img`, { recursive: true });
cpSync('dist', `${out}/app`, { recursive: true }); cpSync('site/img', `${out}/img`, { recursive: true });
await makeArt('release/art'); cpSync('release/art/icon.png', `${out}/icon.png`); writeFileSync(`${out}/.nojekyll`, '');

const boards = await Promise.all(['Terracotta house', 'Material study', 'Pinned by the sea'].map(async (name, i) => {
  const d = TEMPLATES.find((t) => t.name === name).make(), im = await loadImage(await render(d, 0, 1000)), c = createCanvas(im.width, im.height);
  c.getContext('2d').drawImage(im, 0, 0); writeFileSync(`${out}/img/pile-${i + 1}.webp`, c.toBuffer('image/webp', 88));
  return `<figure class="sheet"><img src="img/pile-${i + 1}.webp" width="${im.width}" height="${im.height}" alt="Moodboard: ${name}"></figure>`;
}));
const fonts = JSON.parse(readFileSync('src/lib/fonts.gen.json', 'utf8')), count = (set) => Object.keys(JSON.parse(readFileSync(`node_modules/@iconify-json/${set}/icons.json`, 'utf8')).icons).length;
const file = (family) => { const f = `fonts/${fonts.find((x) => x.family === family).files.find((x) => !/latin-ext|italic/.test(x.f)).f}`; if (!existsSync(`${out}/app/${f}`)) throw new Error(`${f} is missing`); return f; };
const values = { VERSION: version, SIZE: `${Math.round(statSync(setup).size / 1048576)} MB`, BOARDS: boards.join(''), SIZES: SIZES.length, TEMPLATES: TEMPLATES.length, FONTS: fonts.length, ICONS: (Math.floor((count('tabler') + count('fluent-emoji-flat')) / 1000) * 1000).toLocaleString('en'), TITLE_FONT: file('Bricolage Grotesque'), TEXT_FONT: file('Instrument Sans') };
writeFileSync(`${out}/index.html`, readFileSync('site/index.html', 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in values)) throw new Error(`No value for ${k}`); return values[k]; }));
console.log(`${out} ready, ${readdirSync(out).length} entries`);
