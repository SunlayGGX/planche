// Runs before `vite` (see package.json). Copies the bundled fonts (Latin and extended Latin) from the @fontsource packages
// into public/fonts, writes public/licenses.txt and src/lib/fonts.gen.json, and picks the icons the interface uses into
// src/ui/icons.gen.json: every quoted word in src/ui that is the name of a Tabler icon. Usage: node scripts/prepare.mjs
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const KIND = { 'sans-serif': 'Sans', serif: 'Serif', display: 'Display', handwriting: 'Script', monospace: 'Mono' };
// Families whose Google category hides what they look like.
const FIX = { 'DM Serif Display': 'Serif', 'Abril Fatface': 'Display', 'Bebas Neue': 'Display', Anton: 'Display', Oswald: 'Display', Syne: 'Display', Unbounded: 'Display', Gloock: 'Display', 'Instrument Serif': 'Serif', 'Young Serif': 'Serif' };

rmSync('public/fonts', { recursive: true, force: true });
mkdirSync('public/fonts', { recursive: true });
mkdirSync('src/lib', { recursive: true });
const out = [], licenses = [];
for (const scope of ['@fontsource-variable', '@fontsource']) {
  for (const name of readdirSync(`node_modules/${scope}`)) {
    const dir = `node_modules/${scope}/${name}`, meta = JSON.parse(readFileSync(`${dir}/metadata.json`, 'utf8')), ranges = JSON.parse(readFileSync(`${dir}/unicode.json`, 'utf8'));
    const files = [], variable = scope === '@fontsource-variable';
    for (const sub of ['latin', 'latin-ext']) for (const style of ['normal', 'italic']) for (const w of variable ? ['wght'] : [400, 700]) {
      const f = `${name}-${sub}-${w}-${style}.woff2`;
      if (!existsSync(`${dir}/files/${f}`)) continue;
      copyFileSync(`${dir}/files/${f}`, `public/fonts/${f}`);
      files.push({ f, s: style, w: variable ? `${Math.min(...meta.weights)} ${Math.max(...meta.weights)}` : String(w), r: ranges[sub] });
    }
    if (!files.length) throw new Error(`No usable file in ${dir}`);
    out.push({ family: meta.family, kind: FIX[meta.family] ?? KIND[meta.category] ?? 'Sans', weights: variable ? meta.weights : meta.weights.filter((w) => w === 400 || w === 700), files });
    licenses.push(`${meta.family} (${meta.license.type})\n${readFileSync(`${dir}/LICENSE`, 'utf8').trim()}`);
  }
}
out.sort((a, b) => a.family.localeCompare(b.family));
writeFileSync('src/lib/fonts.gen.json', JSON.stringify(out));
// Notices of everything that ships inside the app: runtime dependencies with their own, icon sets, fonts.
const mit = readFileSync('LICENSE', 'utf8').split('\n').slice(4).join('\n').trim(), notices = new Map(), json = (f) => JSON.parse(readFileSync(f, 'utf8'));
(function add(names) {
  for (const name of names) {
    const dir = `node_modules/${name}`;
    if (notices.has(name) || /^@(types|iconify)\//.test(name)) continue;
    const p = json(`${dir}/package.json`), file = readdirSync(dir).find((f) => /^licen[sc]e/i.test(f)), by = existsSync(`${dir}/info.json`) ? json(`${dir}/info.json`).author.name : p.author?.name ?? p.author;
    if (!file && !/^(MIT|ISC)$/.test(p.license)) throw new Error(`${name} (${p.license}) has no license file`);
    notices.set(name, `${name} ${p.version} (${p.license})\n${String(p.repository?.url ?? p.repository ?? '').replace(/^git\+/, '')}\n\n${file ? readFileSync(`${dir}/${file}`, 'utf8').trim() : `Copyright (c) ${by}\n\n${mit}`}`);
    add(Object.keys(p.dependencies ?? {}));
  }
})([...Object.keys(json('package.json').dependencies), '@iconify-json/tabler', '@iconify-json/fluent-emoji-flat']);
writeFileSync('public/licenses.txt', `\ufeffPlanche contains the work of other people. Thank you.\n\n${[...notices.values(), ...licenses].join(`\n\n${'='.repeat(80)}\n\n`)}\n`);
console.log(`${out.length} font families, ${out.reduce((n, f) => n + f.files.length, 0)} files`);

const set = JSON.parse(readFileSync('node_modules/@iconify-json/tabler/icons.json', 'utf8')).icons, used = {};
mkdirSync('src/ui', { recursive: true });
for (const f of readdirSync('src/ui')) if (/\.tsx?$/.test(f)) for (const m of readFileSync(`src/ui/${f}`, 'utf8').matchAll(/['"`]([a-z][a-z0-9-]+)['"`]/g)) if (set[m[1]]) used[m[1]] = set[m[1]].body;
const asked = readdirSync('src/ui').filter((f) => /\.tsx?$/.test(f)).flatMap((f) => [...readFileSync(`src/ui/${f}`, 'utf8').matchAll(/\b(?:icon="|icon: '|<Icon n=")([a-z0-9-]+)['"]/g)].map((m) => [f, m[1]]));
const wrong = asked.filter(([, n]) => !set[n]);
if (wrong.length) throw new Error(`Unknown icons: ${wrong.map((w) => w.join(' ')).join(', ')}`);
writeFileSync('src/ui/icons.gen.json', JSON.stringify(used));
console.log(`${Object.keys(used).length} interface icons`);
