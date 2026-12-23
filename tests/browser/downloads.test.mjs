// Every download format, from the dialog to the bytes.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { openApp } from './open.mjs';

let app, page;
before(async () => { app = await openApp(); page = app.page; await app.template('Field report'); });
after(async () => { await app.close(); });
const step = (name, f) => test(name, async () => { try { await f(); assert.deepEqual(app.errors, []); } catch (e) { await app.shot(`failed ${name.replace(/[^\w ]/g, '')}`); app.errors.length = 0; await page.keyboard.press('Escape'); throw e; } });
const png = (b) => { assert.equal(b.toString('latin1', 1, 4), 'PNG'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const one = async (p) => { await p.click('dialog .choice button:has-text("This one")'); };
/** Average difference between two pictures, 0..255 a channel, both drawn 480 wide by the browser. */
const difference = (a, b) => page.evaluate(async ([x, y]) => {
  const px = async ([type, data]) => { const i = new Image(); i.src = `data:${type};base64,${data}`; await i.decode(); const c = document.createElement('canvas'); c.width = 480; c.height = 270; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 270); g.drawImage(i, 0, 0, 480, 270); return g.getImageData(0, 0, 480, 270).data; };
  const [p, q] = [await px(x), await px(y)]; let s = 0; for (let i = 0; i < p.length; i++) s += Math.abs(p[i] - q[i]); return s / p.length;
}, [a, b]);

let still;
step('PNG: one page at twice the size, all pages in a zip', async () => {
  const f = await app.download('PNG', one); assert.equal(f.name, 'Field report.png'); assert.deepEqual(png(f.data), [3840, 2160]); still = ['image/png', f.data.toString('base64')];
  const z = await app.download('PNG'), names = Object.keys(unzipSync(z.data)); assert.match(z.name, /\.zip$/); assert.equal(names.length, (await app.stored()).pages.length); assert.ok(names.every((n) => /^Field report \d+\.png$/.test(n)), names.join());
});
step('JPG and WebP look like the PNG', async () => {
  for (const [name, type] of [['JPG', 'image/jpeg'], ['WebP', 'image/webp']]) { const f = await app.download(name, one), d = await difference(still, [type, f.data.toString('base64')]); assert.ok(d < 3, `${name} ${d}`); assert.ok(f.data.length < Buffer.from(still[1], 'base64').length); }
});
step('SVG looks like the PNG, keeps its texts and carries its fonts', async () => {
  const f = await app.download('SVG', one), svg = f.data.toString(); assert.match(svg, /<text/); assert.match(svg, /@font-face/); assert.doesNotMatch(svg, /blob:|https?:\/\/(?!www\.w3\.org)/);
  const d = await difference(still, ['image/svg+xml', f.data.toString('base64')]); assert.ok(d < 4, `SVG ${d}`);
});
step('PDF: a page for each page, at the right size', async () => {
  const f = await app.download('PDF'), t = f.data.toString('latin1'), n = (await app.stored()).pages.length;
  assert.match(t, /^%PDF-1\./); assert.match(t.slice(-30), /%%EOF/); assert.equal((t.match(/\/Type ?\/Page\b(?!s)/g) ?? []).length, n); assert.match(t, /\/MediaBox ?\[0 0 1440 810\]/);
  const at = Number(/startxref\s+(\d+)/.exec(t)[1]); assert.equal(t.slice(at, at + 4), 'xref'); for (const m of [...t.slice(at).matchAll(/(\d{10}) 00000 n/g)].map((m, i) => [Number(m[1]), i + 1])) assert.ok(t.slice(m[0]).startsWith(`${m[1]} 0 obj`), `object ${m[1]}`);
});
const film = async (data) => { const i = new Input({ formats: ALL_FORMATS, source: new BufferSource(data) }), v = await i.getPrimaryVideoTrack(), a = await i.getPrimaryAudioTrack(); return { w: v.displayWidth, h: v.displayHeight, codec: v.codec, seconds: await i.computeDuration(), sound: a?.codec }; };
step('MP4 and WebM: size and length', async () => {
  const d = await app.stored(), seconds = d.pages[0].dur;
  for (const name of ['MP4', 'WebM']) { const f = await app.download(name, async (p) => { await one(p); await p.click('dialog button:text-is("1280")'); }), m = await film(f.data); assert.deepEqual([m.w, m.h], [1280, 720]); assert.ok(Math.abs(m.seconds - seconds) < 0.2, `${name} ${m.seconds} for ${seconds}`); }
});
step('GIF: size, frames, loop', async () => {
  const f = await app.download('GIF', async (p) => { await one(p); await p.click('dialog button:text-is("480")'); await p.click('dialog button:text-is("10 fps")'); }), b = f.data;
  assert.equal(b.toString('latin1', 0, 6), 'GIF89a'); assert.deepEqual([b.readUInt16LE(6), b.readUInt16LE(8)], [480, 270]); assert.ok(b.includes('NETSCAPE2.0'));
  const frames = b.toString('latin1').split('\x21\xf9\x04').length - 1; assert.ok(frames >= 5, `${frames} frames`);
});
step('PowerPoint: slides with real texts', async () => {
  const f = await app.download('PowerPoint'), z = unzipSync(f.data), slides = Object.keys(z).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)); assert.equal(slides.length, (await app.stored()).pages.length);
  assert.match(strFromU8(z['ppt/slides/slide1.xml']), /<a:t>[^<]*\w/);
});
step('web page: one file, nothing from outside', async () => {
  const f = await app.download('Web page'), t = f.data.toString(); assert.match(t, /^<!doctype html>/); assert.equal((t.match(/<svg /g) ?? []).length, (await app.stored()).pages.length); assert.doesNotMatch(t, /src="https?:|url\(https?:|blob:/);
});
step('Planche file opens again, equal', async () => {
  const d = await app.stored(), f = await app.download('Planche file');
  await page.click('.top .btn[aria-label="All your designs"]'); await page.waitForSelector('.home');
  const [files] = await Promise.all([page.waitForEvent('filechooser'), page.click('.home-side >> text=Open a Planche file')]); await files.setFiles([{ name: f.name, mimeType: 'application/octet-stream', buffer: f.data }]);
  await page.waitForSelector('.editor'); await page.waitForTimeout(500); const e = await app.stored(); assert.notEqual(e.id, d.id); assert.deepEqual(e.pages.map((p) => p.els.length), d.pages.map((p) => p.els.length)); assert.equal(e.pages[0].bg, d.pages[0].bg);
});
