// Moodboards: pictures in, finished board out, downloaded.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { openApp, pictures } from './open.mjs';

let app, page;
before(async () => { app = await openApp(); page = app.page; });
after(async () => { await app.close(); });
const step = (name, f) => test(name, async () => { try { await f(); assert.deepEqual(app.errors, []); } catch (e) { await app.shot(`failed ${name.replace(/[^\w ]/g, '')}`); app.errors.length = 0; throw e; } });
const colorsIn = async (png) => { const i = await loadImage(png), c = createCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data, n = new Map(); for (let k = 0; k < d.length; k += 16) { const h = `#${[d[k], d[k + 1], d[k + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`; n.set(h, (n.get(h) ?? 0) + 1); } return { w: i.width, h: i.height, n }; };

step('five pictures become a board that downloads with all of them on it', async () => {
  const [files] = await Promise.all([page.waitForEvent('filechooser'), page.click('.hero .btn.main')]); await files.setFiles(pictures(5));
  await page.waitForSelector('.board-preview canvas'); await page.waitForTimeout(900); await app.shot('board maker');
  await page.fill('input[aria-label="Title of the board"]', 'Autumn room'); await page.click('.panel .btn:has-text("Make this board")'); await page.waitForTimeout(500);
  const d = await app.stored(), els = d.pages[0].els, src = new Set(els.flatMap((e) => (e.type === 'image' ? [e.src] : e.type === 'grid' ? e.cells.map((c) => c.src) : [])));
  assert.equal(src.size, 5); assert.ok(els.some((e) => e.type === 'text' && e.body.runs[0].t === 'Autumn room')); assert.equal(d.pages.length, 1);
  const f = await app.download('PNG'), { w, h, n } = await colorsIn(f.data); assert.deepEqual([w, h], [3840, 2560]);
  for (const c of ['#c8553d', '#2d5d5b', '#f2b63d', '#6a5d92', '#1c8fb3']) assert.ok((n.get(c) ?? 0) > 2000, `${c} is missing from the downloaded board`);
  await app.shot('board');
});
step('every layout can be added as a page', async () => {
  for (const name of ['Columns', 'One big', 'Pinned', 'Samples']) { await page.click(`.panel .choice button:has-text("${name}")`); await page.click('.panel .btn:has-text("Add as a page")'); await page.waitForTimeout(200); }
  const d = await app.stored(); assert.equal(d.pages.length, 5); assert.equal(new Set(d.pages.map((p) => JSON.stringify(p.els.map((e) => [e.x, e.y, e.cells?.map((c) => [c.x, c.y, c.w])])))).size, 5);
});
step('a palette, a font pair and "surprise me" restyle the whole design', async () => {
  await app.panel('Styles'); const a = await app.stored(); await page.click('.palettes button >> nth=3'); const b = await app.stored(); assert.notDeepEqual(b.pages.map((p) => p.bg), a.pages.map((p) => p.bg));
  await page.click('.pairs button >> nth=2'); const fonts = (d) => d.pages[0].els.filter((e) => e.type === 'text').map((e) => e.body.style.font); assert.notDeepEqual(fonts(await app.stored()), fonts(b));
  await page.click('.panel .btn:has-text("Surprise me")'); await page.keyboard.press('Control+z'); assert.deepEqual(fonts(await app.stored()).length, fonts(b).length);
});
step('a template fills the page, frames take pictures', async () => {
  await app.panel('Templates'); await page.click('.columns .card:has-text("Nine frames")'); await page.waitForTimeout(300);
  let g = (await app.stored()).pages[4].els, frames = g.filter((e) => (e.type === 'image' && !e.src) || e.type === 'grid'); assert.ok(frames.length, 'empty frames');
  const e = frames[0], [x, y] = await app.at(e.x + (e.type === 'grid' ? e.w / 6 : e.w / 2), e.y + (e.type === 'grid' ? e.h / 6 : e.h / 2), 4); await page.mouse.click(x, y); await page.waitForTimeout(100);
  await app.panel('Your files'); await page.click('.asset .tile >> nth=0'); await page.waitForTimeout(200);
  g = (await app.stored()).pages[4].els; const src = g.flatMap((q) => (q.type === 'grid' ? q.cells.map((c) => c.src) : q.type === 'image' ? [q.src] : [])).filter(Boolean); assert.equal(src.length, 1, JSON.stringify(src));
});
step('the background of a picture goes away by itself', async () => {
  await page.keyboard.press('Control+Enter'); await page.waitForTimeout(300); await page.click('.asset .tile >> nth=1'); await page.waitForTimeout(300);
  const before = (await app.stored()).pages[5].els.at(-1).src; await page.click('.inspector .btn:has-text("Remove the background")'); await page.waitForSelector('dialog .cutout'); await page.waitForSelector('.cutout-view:not(.busy)', { timeout: 30e3 }); await page.waitForTimeout(300); await app.shot('cutout');
  await page.click('dialog footer .btn.main'); await page.waitForSelector('dialog', { state: 'detached' }); await page.waitForTimeout(200);
  assert.notEqual((await app.stored()).pages[5].els.at(-1).src, before);
  const f = await app.download('PNG', async (p) => { await p.click('dialog .choice button:has-text("This one")'); await p.click('dialog .check:has-text("Clear background")'); }), i = await loadImage(f.data), c = createCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0);
  const at = (x, y) => [...g.getImageData(Math.round(i.width * x), Math.round(i.height * y), 1, 1).data], e = (await app.stored()).pages[5].els.at(-1), mid = at((e.x + e.w / 2) / 1920, (e.y + e.h / 2) / 1280), edge = at((e.x + e.w * 0.05) / 1920, (e.y + e.h * 0.05) / 1280);
  assert.ok(mid[3] > 200 && edge[3] < 30, `middle ${mid}, edge ${edge}`);
});
