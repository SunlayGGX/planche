// Screenshots for the web site and the README, taken from the built app into site/img.
// Usage: npm run build && node scripts/shots.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { TEXTURES, drawTexture, textureSrc } from '../src/lib/textures.ts';
import { openApp } from '../tests/browser/open.mjs';

mkdirSync('site/img', { recursive: true });
const app = await openApp({ width: 1360, height: 850 }), { page } = app, wait = (ms) => page.waitForTimeout(ms);
async function shot(name) { const i = await loadImage(await page.screenshot()), c = createCanvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); writeFileSync(`site/img/${name}.webp`, c.toBuffer('image/webp', 88)); }
const home = async () => { await page.click('.top .btn[aria-label="All your designs"]'); await page.waitForSelector('.home'); };

// Pictures as somebody would drop them: drawn by Planche's own textures, in different shapes.
const files = ['still', 'arcade', 'linen', 'foliage', 'wood', 'terrazzo', 'plaster'].filter((id) => TEXTURES[id]).map((id, i) => {
  const [w, h] = [[900, 1200], [1200, 900], [900, 900], [1300, 860], [900, 900], [1000, 760], [800, 1100]][i], side = Math.max(w, h), full = createCanvas(side, side), c = createCanvas(w, h);
  drawTexture(full.getContext('2d'), textureSrc(id, 3)); c.getContext('2d').drawImage(full, (w - side) / 2, (h - side) / 2);
  return { name: `${TEXTURES[id].name}.jpg`, mimeType: 'image/jpeg', buffer: c.toBuffer('image/jpeg', 90) };
});
const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click('.hero .btn.main')]); await pick.setFiles(files);
await page.waitForSelector('.board-preview canvas'); await wait(1500); await page.fill('input[aria-label="Title of the board"]', 'Clay and linen'); await page.fill('input[aria-label="Note"]', 'Guest room, warm light, nothing shiny.'); await wait(400);
await page.click('.panel .btn:has-text("Make this board")'); await wait(1200); await shot('board'); await home();

await app.template('Terracotta house'); await wait(1200); await page.mouse.click(760, 330); await wait(500); await shot('editor'); await home();
await app.template('Field report'); await page.click('.bottom-bar .btn:has-text("Timeline")'); await wait(500); await page.keyboard.press('p'); await wait(1500); await page.keyboard.press('p'); await wait(500); await shot('slides'); await page.click('.bottom-bar .btn:has-text("Back to editing")'); await home();
await app.template('Pinned by the sea'); await wait(800); await page.keyboard.press('Control+e'); await wait(700); await shot('download');
if (app.errors.length) throw new Error(app.errors.join('\n'));
await app.close(); console.log('site/img ready');
