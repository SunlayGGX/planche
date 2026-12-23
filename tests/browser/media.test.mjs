// Sounds, clips and fonts of the user, from the file to the finished download.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { unzipSync } from 'fflate';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import qrcode from 'qrcode-generator';
import { openApp, pictures } from './open.mjs';

let app, page, clip;
before(async () => { app = await openApp(); page = app.page; await app.start('Video'); });
after(async () => { await app.close(); });
const step = (name, f) => test(name, async () => { try { await f(); assert.deepEqual(app.errors, []); } catch (e) { await app.shot(`failed ${name.replace(/[^\w ]/g, '')}`); app.errors.length = 0; await page.keyboard.press('Escape'); throw e; } });
const upload = async (...files) => { await app.panel('Your files'); const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click('.panel .btn:has-text("Add pictures, videos")')]); await pick.setFiles(files); await page.waitForTimeout(900); };
const small = async (p) => { await p.click('dialog button:text-is("1280")'); };

/** Two seconds of a 440 Hz tone. */
function tone() {
  const rate = 44100, n = rate * 2, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 880 * Math.PI) * 16000), 44 + i * 2);
  return b;
}
/** What the browser hears and sees in a film: loudness and pitch of the first second and of the end, and the color at some points one second in. */
const watch = (data, type, points) => page.evaluate(async ([b64, mime, pts]) => {
  const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), out = {};
  const a = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(raw.slice().buffer).catch(() => null);
  if (a) { const d = a.getChannelData(0), part = (from, to) => { let s = 0, x = 0; for (let i = from; i < to; i++) { s += d[i] * d[i]; if (i > from && d[i] >= 0 !== d[i - 1] >= 0) x++; } return { loud: Math.sqrt(s / (to - from)), pitch: x / 2 / ((to - from) / a.sampleRate) }; }, r = a.sampleRate; out.first = part(Math.round(r * 0.5), Math.round(r * 1.5)); out.end = part(d.length - Math.round(r * 0.8), d.length - Math.round(r * 0.3)); }
  const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(new Blob([raw], { type: mime })); await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('not playable')); setTimeout(() => no(new Error('the film does not load')), 10e3); }); v.currentTime = 1;
  // The picture arrives some time after the seek, so look until there is one.
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext('2d');
  for (let i = 0; i < 100 && !g.getImageData(0, 0, 1, 1).data[3]; i++) { await new Promise((ok) => setTimeout(ok, 50)); if (!v.seeking) g.drawImage(v, 0, 0); }
  out.colors = pts.map(([x, y]) => [...g.getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data].slice(0, 3)); return out;
}, [data.toString('base64'), type, points]);
/** The pixels of a downloaded picture: a function from a place in the design to a color. */
async function pixels(data, d) { const i = await loadImage(data), c = createCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return (x, y) => [...g.getImageData(Math.floor((x / d.w) * i.width), Math.floor((y / d.h) * i.height), 1, 1).data].slice(0, 3); }
const near = (a, b, d = 14) => a.every((v, i) => Math.abs(v - b[i]) <= d);

step('a sound plays in the film for as long as it lasts, at its own pitch', async () => {
  await upload(pictures(1)[0]); await upload({ name: 'tone.wav', mimeType: 'audio/wav', buffer: tone() });
  const d = await app.stored(); assert.equal(d.audio.length, 1); assert.ok(Math.abs(d.audio[0].to - 2) < 0.05);
  for (const [name, type] of [['MP4', 'video/mp4'], ['WebM', 'video/webm']]) {
    const f = await app.download(name, small), w = await watch(f.data, type, [[0.5, 0.5]]); if (name === 'MP4') clip = f.data;
    assert.ok(w.first.loud > 0.2, `${name} is silent: ${w.first.loud}`); assert.ok(Math.abs(w.first.pitch - 440) < 6, `${name} pitch ${w.first.pitch}`); assert.ok(w.end.loud < 0.01, `${name} still sounds after the end: ${w.end.loud}`); assert.ok(near(w.colors[0], [244, 241, 233]), `${name} ${w.colors[0]}`);
  }
});

step('a clip keeps its picture and its sound inside another film', async () => {
  await page.click('.top .btn[aria-label="All your designs"]'); await page.waitForSelector('.home'); await app.start('Square post');
  await upload({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: clip }); const d = await app.stored(), e = d.pages[0].els[0]; assert.equal(e.type, 'video'); assert.equal(d.audio.length, 0);
  const at = await pixels((await app.download('PNG')).data, d); assert.ok(near(at(e.x + e.w / 2, e.y + e.h / 2), [244, 241, 233]), `still picture ${at(e.x + e.w / 2, e.y + e.h / 2)}`);
  const f = await app.download('MP4'), i = new Input({ formats: ALL_FORMATS, source: new BufferSource(f.data) }), v = await i.getPrimaryVideoTrack(); assert.equal(v.displayWidth, v.displayHeight); assert.equal((await i.getPrimaryAudioTrack())?.codec, 'aac');
  const w = await watch(f.data, 'video/mp4', [[(e.x + e.w / 2) / d.w, (e.y + e.h / 2) / d.h], [0.02, 0.02]]);
  assert.ok(w.first.loud > 0.2 && Math.abs(w.first.pitch - 440) < 6, JSON.stringify(w.first)); assert.ok(near(w.colors[0], [244, 241, 233]), `middle ${w.colors[0]}`); assert.ok(near(w.colors[1], [255, 255, 255]), `corner ${w.colors[1]}`);
});

step('an own font can be used, and travels in the Planche file, the SVG and the web page', async () => {
  await upload({ name: 'Studio Hand.woff2', mimeType: 'font/woff2', buffer: readFileSync('public/fonts/caveat-latin-wght-normal.woff2') });
  await page.mouse.click(...(await app.at(5, 5))); await page.keyboard.press('t'); await page.keyboard.type('Hamburg'); await page.keyboard.press('Escape');
  const shape = async () => (await app.download('PNG')).data, before = await shape();
  await page.locator('.font-button').first().click(); await page.fill('.font-list input', 'Studio'); await page.click('.font-list .scroll button'); await page.waitForTimeout(500);
  const d = await app.stored(), t = d.pages[0].els.find((e) => e.type === 'text'); assert.equal(t.body.style.font, 'Studio Hand'); assert.notDeepEqual(await shape(), before, 'the picture did not change with the font');
  assert.ok(Object.values(unzipSync((await app.download('Planche file')).data)).some((x) => Buffer.from(x.subarray(0, 4)).toString() === 'wOF2'), 'no font in the Planche file');
  for (const name of ['SVG', 'Web page']) assert.match((await app.download(name)).data.toString(), /@font-face\{[^}]*Studio Hand[^}]*url\("?data:font\/woff2;base64,/, `no font in the ${name}`);
});

step('a QR code on the page is the code of its text, with the margin that scanners need', async () => {
  const text = 'https://example.com/été?a=1&b=2'; await page.click('.top .btn[aria-label="All your designs"]'); await page.waitForSelector('.home'); await app.start('Logo');
  await app.panel('Elements'); await page.fill('input[aria-label="Text of the QR code"]', text); await page.click('form.inline .btn'); await page.waitForTimeout(400);
  const d = await app.stored(), e = d.pages[0].els[0], at = await pixels((await app.download('PNG', async (p) => { await p.locator('dialog input[type=range]').first().fill('4'); })).data, d), q = qrcode(0, 'M'); q.addData(Buffer.from(text).toString('latin1')); q.make();
  const n = q.getModuleCount(), k = e.w / (n + 8), wrong = []; for (let y = -4; y < n + 4; y++) for (let x = -4; x < n + 4; x++) { const dark = x >= 0 && y >= 0 && x < n && y < n && q.isDark(y, x), seen = at(e.x + (x + 4.5) * k, e.y + (y + 4.5) * k)[0] < 128; if (dark !== seen) wrong.push([x, y]); }
  assert.equal(wrong.length, 0, `${wrong.length} of ${(n + 8) ** 2} squares`);
});