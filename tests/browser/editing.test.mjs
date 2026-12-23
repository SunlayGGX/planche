// Editing in a real browser: keyboard, pointer, clipboard, storage.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openApp, pictures } from './open.mjs';

let app, page;
before(async () => { app = await openApp(); page = app.page; });
after(async () => { await app.close(); });
const texts = (d, p = 0) => d.pages[p].els.map((e) => (e.type === 'text' ? e.body : e.type === 'shape' ? e.text : null)).filter(Boolean).map((b) => b.runs.map((r) => r.t).join(''));
const step = (name, f) => test(name, async () => { try { await f(); assert.deepEqual(app.errors, []); } catch (e) { await app.shot(`failed ${name.replace(/[^\w ]/g, '')}`); app.errors.length = 0; throw e; } });

step('typing makes a text, undo and redo step over it', async () => {
  await app.start('Square post');
  await page.keyboard.press('t'); await page.keyboard.type('Hello wide world'); await page.keyboard.press('Escape');
  assert.deepEqual(texts(await app.stored()), ['Hello wide world']);
  await page.keyboard.press('Control+z'); assert.notDeepEqual(texts(await app.stored()), ['Hello wide world']);
  await page.keyboard.press('Control+y'); assert.deepEqual(texts(await app.stored()), ['Hello wide world']);
});
step('bold for the whole box, then for one double-clicked word', async () => {
  const [t] = (await app.stored()).pages[0].els;
  await page.keyboard.press('Control+b'); assert.equal((await app.stored()).pages[0].els[0].body.style.weight ?? 0, 700);
  await app.click(t.x + 20, t.y + t.h / 2, { clickCount: 2 }); await app.click(t.x + 20, t.y + t.h / 2, { clickCount: 2 });
  await page.keyboard.press('Control+i'); await page.keyboard.press('Escape');
  const runs = (await app.stored()).pages[0].els[0].body.runs;
  assert.ok(runs.length >= 2 && runs.some((r) => r.s?.italic), JSON.stringify(runs));
  await page.keyboard.press('Escape');
});
step('a shape moves, snaps to the middle, resizes and turns', async () => {
  await page.keyboard.press('r'); let s = (await app.stored()).pages[0].els.at(-1);
  assert.equal(s.shape, 'rect');
  await app.drag(s.x + s.w / 2, s.y + s.h / 2, 200, 200, { keys: ['Control'] }); s = (await app.stored()).pages[0].els.at(-1);
  assert.ok(Math.abs(s.x + s.w / 2 - 200) < 6 && Math.abs(s.y + s.h / 2 - 200) < 6, `${s.x + s.w / 2}, ${s.y + s.h / 2}`);
  await app.drag(200, 200, 536, 836); s = (await app.stored()).pages[0].els.at(-1);
  assert.equal(Math.round(s.x + s.w / 2), 540); // four units away from the middle: snapped
  const w = s.w; await app.drag(s.x + s.w, s.y + s.h, s.x + s.w + 80, s.y + s.h + 80); s = (await app.stored()).pages[0].els.at(-1);
  assert.ok(s.w > w + 40, `${w} to ${s.w}`);
  await page.click('.inspector .choice button:has-text("Place")');
  await page.fill('.inspector input[aria-label="Turn"], .inspector input[aria-label="Angle"], .inspector input[aria-label="°"]', '30'); await page.keyboard.press('Enter');
  assert.equal((await app.stored()).pages[0].els.at(-1).rot, 30);
});
step('group, duplicate, copy, paste, lock, order, delete', async () => {
  await page.locator('.desk').click({ position: { x: 8, y: 8 } });
  await page.keyboard.press('Control+a'); await page.keyboard.press('Control+g');
  let els = (await app.stored()).pages[0].els; assert.equal(els.length, 2); assert.equal(els[0].groups[0], els[1].groups[0]);
  await page.keyboard.press('Control+d'); els = (await app.stored()).pages[0].els; assert.equal(els.length, 4); assert.notEqual(els[0].groups[0], els[3].groups[0]);
  await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v'); await page.waitForTimeout(150); assert.equal((await app.stored()).pages[0].els.length, 6);
  await page.keyboard.press('Delete'); assert.equal((await app.stored()).pages[0].els.length, 4);
  await page.keyboard.press('Control+a'); await page.keyboard.press('Control+l'); assert.ok((await app.stored()).pages[0].els.every((e) => e.locked));
  await page.keyboard.press('Delete'); assert.equal((await app.stored()).pages[0].els.length, 4, 'locked things stay');
  await page.keyboard.press('Control+l');
});
step('a table pasted from a sheet, and a cell typed over', async () => {
  await page.evaluate(() => { const c = new DataTransfer(); c.setData('text/plain', 'Name\tCity\nAda\tLyon\nNoor\tOslo'); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: c, bubbles: true, cancelable: true })); });
  await page.waitForTimeout(200);
  let t = (await app.stored()).pages[0].els.at(-1); assert.equal(t.type, 'table'); assert.equal(t.cells[2][1].t, 'Oslo');
  const [x, y] = [t.x + t.w * 0.75, t.y + t.h * 0.84]; await app.click(x, y); await app.click(x, y, { clickCount: 2 });
  await page.keyboard.press('Control+a'); await page.keyboard.type('Bergen'); await page.keyboard.press('Escape');
  t = (await app.stored()).pages[0].els.at(-1); assert.equal(t.cells[2][1].t, 'Bergen'); await page.keyboard.press('Escape');
});
step('uploads land on the page, and can be cropped and replaced', async () => {
  await app.panel('Your files');
  const [files] = await Promise.all([page.waitForEvent('filechooser'), page.click('.panel .btn.main')]); await files.setFiles(pictures(2));
  await page.waitForSelector('.asset >> nth=1'); await page.click('.asset .tile >> nth=0'); await page.waitForTimeout(300);
  let e = (await app.stored()).pages[0].els.at(-1); assert.equal(e.type, 'image'); assert.match(e.src, /^a:[0-9a-f]{24}$/);
  await page.keyboard.press('Enter'); await page.waitForTimeout(200); await page.mouse.move(...(await app.at(e.x + e.w / 2, e.y + e.h / 2))); await page.mouse.wheel(0, -400); await page.waitForTimeout(200); await page.keyboard.press('Escape');
  assert.ok((await app.stored()).pages[0].els.at(-1).crop.w < 1, 'the wheel zooms the crop');
});
step('drawing, connectors and comments', async () => {
  await page.keyboard.press('Control+Enter'); await page.waitForTimeout(400); await page.keyboard.press('Control+0'); await page.waitForTimeout(400);
  const p = async (x, y) => app.at(x, y, 1), stroke = async (...pts) => { await page.mouse.move(...(await p(...pts[0]))); await page.mouse.down(); for (const q of pts.slice(1)) await page.mouse.move(...(await p(...q)), { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(80); };
  await app.panel('Draw'); await page.click('.tools button:has-text("Pen")'); await stroke([100, 100], [300, 140], [420, 90]);
  let els = (await app.stored()).pages[1].els; assert.equal(els[0]?.type, 'draw'); assert.ok(els[0].pts.length > 5);
  await page.click('.tools button:has-text("Select")');
  await page.keyboard.press('o'); await page.waitForTimeout(100); let a = (await app.stored()).pages[1].els.at(-1); await stroke([a.x + a.w / 2, a.y + a.h / 2], [250, 500]); await page.keyboard.press('Escape');
  await page.keyboard.press('r'); await page.waitForTimeout(100); a = (await app.stored()).pages[1].els.at(-1); await stroke([a.x + a.w / 2, a.y + a.h / 2], [800, 760]); await page.keyboard.press('Escape');
  els = (await app.stored()).pages[1].els; const [one, two] = els.slice(-2);
  await page.keyboard.press('l'); await stroke([one.x + one.w, one.y + one.h / 2], [two.x, two.y + two.h / 2]);
  const l = (await app.stored()).pages[1].els.at(-1); assert.equal(l.type, 'line'); assert.deepEqual([l.from, l.to], [one.id, two.id]);
  await page.keyboard.press('Escape'); await page.keyboard.press('Shift+C'); await page.mouse.click(...(await p(900, 200))); await page.keyboard.type('Warmer here'); await page.keyboard.press('Escape');
  assert.equal((await app.stored()).comments[0].text, 'Warmer here');
});
step('everything is still there after a reload', async () => {
  const d = await app.stored(); await page.keyboard.press('Escape'); await page.reload(); await page.waitForSelector('.editor'); await page.waitForTimeout(700);
  const e = await app.stored(); assert.deepEqual(e.pages, d.pages); assert.equal(e.comments.length, 1); await app.shot('editing');
});
step('home shows the design; rename, star, trash and restore', async () => {
  await page.click('.top .btn[aria-label="All your designs"]'); await page.waitForSelector('.designs article');
  const menu = async (item) => { await page.click('.designs article .btn[aria-label^="More about"]'); await page.click(`.menu button:has-text("${item}")`); };
  await menu('Rename'); await page.fill('dialog input', 'First steps'); await page.click('dialog .btn.main'); await page.waitForSelector('.designs b:has-text("First steps")');
  await menu('Add a star'); await page.click('.home-side >> text=Starred'); await page.waitForSelector('.designs b:has-text("First steps")');
  await menu('Move to the trash'); await page.waitForSelector('.empty'); await page.click('.home-side >> text=Trash'); await menu('Put back'); await page.click('.home-side >> text=Your designs'); await page.waitForSelector('.designs b:has-text("First steps")');
  await page.waitForSelector('.designs article img'); await app.shot('home'); // the picture saved with the design
});
