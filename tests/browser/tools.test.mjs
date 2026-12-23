// The other tools: elements of every kind, motion, presenting, versions, sizes, sheets, brand.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openApp } from './open.mjs';

let app, page;
before(async () => { app = await openApp(); page = app.page; });
after(async () => { await app.close(); });
const step = (name, f) => test(name, async () => { try { await f(); assert.deepEqual(app.errors, []); } catch (e) { await app.shot(`failed ${name.replace(/[^\w ]/g, '')}`); app.errors.length = 0; throw e; } });
const last = async (p = 0) => (await app.stored()).pages[p].els.at(-1), file = async (item) => { await page.click('.top .btn:text-is("File")'); await page.click(`.menu button:has-text("${item}")`); };

step('every shelf of the elements panel puts something on the page', async () => {
  await app.start('Slides'); await app.panel('Elements'); const want = { 'Lines and connectors': 'line', Shapes: 'shape', Frames: 'image', 'Picture grids': 'grid', Stickers: 'graphic', Icons: 'graphic', 'Sticky notes': 'shape', Charts: 'chart', Tables: 'table', 'Hand-drawn marks': 'draw' };
  for (const [shelf, type] of Object.entries(want)) { await page.locator(`.shelf:has(h3:text-is("${shelf}")) .tile`).first().click(); assert.equal((await last()).type, type, shelf); }
  await page.fill('.panel .search input', 'rocket'); await page.waitForSelector('.part .tile'); await page.click('.part .tile >> nth=0'); assert.match((await last()).src, /^emoji:.*rocket/); await page.fill('.panel .search input', ''); await app.shot('elements');
});
step('the look of a chart, a shape and a picture changes from the inspector', async () => {
  await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await page.locator('.shelf:has(h3:text-is("Charts")) .tile').first().click();
  await page.selectOption('select[aria-label="Kind of chart"]', 'donut'); assert.equal((await last()).chart ?? (await last()).kind, 'donut');
  await page.locator('.sheet input >> nth=4').fill('99'); await page.keyboard.press('Tab'); assert.ok(JSON.stringify((await last()).data).includes('99'));
  await page.keyboard.press('Control+a'); await page.locator('.desk').click({ position: { x: 6, y: 6 } }); await page.keyboard.press('r'); await page.click('.color-button[aria-label="Fill"], .color-button[title="Fill"] >> nth=0'); await page.fill('.pop input.text', '#ff8800'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  assert.equal((await last()).fill, '#ff8800');
  await app.panel('Photos'); await page.click('.panel .tile[title] >> nth=0'); await page.click('.looks button >> nth=3', { timeout: 3000 }).catch(async () => { await page.click('.inspector summary:has-text("Looks")'); await page.click('.looks button >> nth=3'); }); assert.ok((await last()).adjust, 'a look sets the adjustments');
});
step('motion plays, and the timeline shows every page', async () => {
  await page.click('.inspector .choice button:has-text("Motion")'); const pick = page.locator('.inspector .effects button, .inspector .choice.wrap button, .inspector select').first(); await pick.waitFor();
  await page.click('.bottom-bar .btn:has-text("Timeline")'); await page.waitForSelector('.timeline .bar'); await page.keyboard.press('p'); await page.waitForTimeout(900); const a = await page.textContent('.time'); await page.waitForTimeout(500); assert.notEqual(await page.textContent('.time'), a, 'the clock runs'); await app.shot('timeline'); await page.keyboard.press('p');
  await page.click('.bottom-bar .btn:has-text("Back to editing")'); await page.click('.bottom-bar .btn:has-text("Pages")');
});
step('pages: add, copy, reorder, delete', async () => {
  await page.keyboard.press('Control+Enter'); await page.keyboard.press('t'); await page.keyboard.type('Second'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); assert.equal((await app.stored()).pages.length, 2);
  await page.locator('.strip button[aria-label^="Page 2"]').dragTo(page.locator('.strip button[aria-label^="Page 1"]')); let d = await app.stored(); assert.equal(d.pages[0].els[0]?.type, 'text', 'page 2 came first');
  await page.click('.bottom-bar .btn[aria-label="All pages at once"]'); await page.click('.page-grid figure >> nth=0 >> .btn[aria-label="Duplicate"]'); await page.waitForTimeout(100); await app.shot('pages'); await page.click('.page-grid figure >> nth=1 >> .btn[aria-label="Delete"]'); await page.click('.page-grid header .btn'); assert.equal((await app.stored()).pages.length, 2);
});
step('presenting goes through the pages and ends where it stopped', async () => {
  await page.locator('.strip button >> nth=0').click(); await page.keyboard.press('F5'); await page.waitForSelector('.present canvas'); await page.waitForTimeout(600); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(900); await page.keyboard.press('c'); await page.waitForTimeout(300); await app.shot('present'); await page.keyboard.press('Escape');
  await page.waitForSelector('.editor'); assert.match(await page.textContent('.count'), /Page 2 of 2/);
});
step('two screens: the audience window follows the speaker', async () => {
  await page.click('.top .btn:has-text("Present")'); const [show] = await Promise.all([app.context.waitForEvent('page'), page.click('.menu button:has-text("Two screens")')]); await page.waitForSelector('.presenter'); await show.waitForSelector('canvas'); await page.waitForTimeout(900);
  const print = () => show.evaluate(() => { const c = document.querySelector('canvas'), g = document.createElement('canvas'); g.width = g.height = 24; const x = g.getContext('2d'); x.drawImage(c, 0, 0, 24, 24); return x.getImageData(0, 0, 24, 24).data.join(); }), a = await print();
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(1500); assert.notEqual(await print(), a, 'the other screen changed page'); await app.shot('presenter'); await page.keyboard.press('Escape'); await page.waitForSelector('.editor');
});
step('versions come back, find and replace changes every page', async () => {
  await file('Versions'); await page.click('dialog .btn:has-text("Keep a version now")'); await page.fill('dialog:last-of-type input.text', 'Before'); await page.click('dialog:last-of-type form .btn.main'); await page.waitForSelector('.versions b:has-text("Before")'); await page.keyboard.press('Escape');
  await page.keyboard.press('Control+f'); await page.fill('input[aria-label="Find"]', 'second'); await page.fill('input[aria-label="Replace with"]', 'Third'); await page.click('dialog .btn.main'); await page.keyboard.press('Escape'); assert.ok(JSON.stringify((await app.stored()).pages).includes('Third'));
  await file('Versions'); await page.click('.versions > div:has(b:text-is("Before")) .btn:has-text("Go back to it")'); const t = JSON.stringify((await app.stored()).pages); assert.ok(t.includes('Second') && !t.includes('Third'));
});
step('a resized copy, and a set of pages filled from rows', async () => {
  const from = await app.stored(); await file('Change the size'); await page.click('.sizes button:has-text("Square post")'); await page.waitForFunction((id) => !location.hash.includes(id), from.id); await page.waitForSelector('.editor'); await page.waitForTimeout(400); const d = await app.stored(); assert.deepEqual([d.w, d.h, d.pages.length], [1080, 1080, 2]);
  for (const e of d.pages.flatMap((p) => p.els)) assert.ok(e.x > -200 && e.y > -200 && e.x + e.w < 1280 && e.y + e.h < 1280, `${e.type} ${e.x} ${e.y}`);
  await page.keyboard.press('t'); await page.keyboard.type('Dear {{name}}'); await page.keyboard.press('Escape'); await file('Fill from a sheet'); await page.fill('dialog textarea', 'name,city\nAda,Lyon\nNoor,Oslo\nMax,Bern'); await page.click('dialog footer .btn.main'); await page.waitForFunction((id) => !location.hash.includes(id), d.id); await page.waitForSelector('.editor'); await page.waitForTimeout(400);
  const t = JSON.stringify((await app.stored()).pages); assert.ok(['Dear Ada', 'Dear Noor', 'Dear Max'].every((x) => t.includes(x)) && !t.includes('{{'));
});
step('layers, brand kit and backdrop', async () => {
  await app.panel('Layers'); const n = await page.locator('.layer').count(); assert.ok(n > 0); await page.locator('.layer .btn >> nth=0').click(); assert.ok((await app.stored()).pages.some((p) => p.els.some((e) => e.hidden)));
  await app.panel('Brand'); await page.click('.panel .btn:has-text("From this design")'); await page.waitForSelector('.panel .swatches button, .panel .color-list button'); await app.panel('Backdrop'); await page.click('.panel .tile >> nth=2'); const d = await app.stored(); assert.ok(d.pages.some((p) => p.bgImage?.src.startsWith('gen:')));
});
step('voice recording becomes a sound, and shows in the timeline', async () => {
  await app.panel('Your files'); await page.click('.panel .btn:has-text("Record voice")'); await page.waitForSelector('.live'); await page.waitForTimeout(1300); await page.click('.panel .btn:has-text("Stop and keep")'); await page.waitForTimeout(1200);
  const d = await app.stored(); if (!d.audio.length) { await page.click('.file-row .btn[aria-label="Add to the design"]'); } assert.ok((await app.stored()).audio.length === 1); await page.click('.bottom-bar .btn:has-text("Timeline")'); await page.waitForSelector('.bar.sound');
});
step('dark look, settings, shortcuts', async () => {
  await page.keyboard.press('?'); await page.waitForSelector('.keys'); await page.keyboard.press('Escape'); await file('Settings'); await page.click('dialog .choice button:has-text("Dark")'); await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark'); await app.shot('dark');
});

step('a page that was fitted to the window has no sideways scroll bar', async () => {
  for (const [name, width, height] of [['Moodboard', 1920, 1009], ['Square post', 1440, 900], ['Slides', 1366, 700]]) {
    if (!(await page.locator('.home').count())) { await page.click('.top .btn[aria-label="All your designs"]'); await page.waitForSelector('.home'); }
    await page.setViewportSize({ width, height }); await app.start(name); assert.equal(await page.evaluate(() => { const s = document.querySelector('.stage'); return s.scrollWidth - s.clientWidth; }), 0, `${name} at ${width}`);
  }
});