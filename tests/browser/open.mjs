// Serves the built app and opens it in a headless Edge or Chrome. Used by the browser tests; run `npm run build` first.
import { existsSync, mkdirSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

export async function openApp({ width = 1440, height = 900 } = {}) {
  if (!existsSync('dist/index.html')) throw new Error('Run "npm run build" first.');
  const server = await preview({ preview: { port: 5210 + (process.pid % 700), strictPort: false }, logLevel: 'error' }), url = server.resolvedUrls.local[0];
  let browser;
  for (const channel of ['msedge', 'chrome']) { try { browser = await chromium.launch({ channel, headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); break; } catch (e) { if (channel === 'chrome') throw e; } }
  const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write', 'microphone', 'camera'] }), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(15e3);
  const watch = (p) => { p.on('pageerror', (e) => errors.push(`page: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); }); };
  watch(page); context.on('page', watch);
  await page.goto(url); await page.waitForSelector('.home');
  const app = {
    page, context, errors, url,
    /** Starts a design from the tiles of the home screen. */
    async start(name) { await page.click(`.starts button:has-text("${name}")`); await page.waitForSelector('.editor'); await page.waitForTimeout(300); },
    async template(name) { await page.click('.home-side >> text=Templates'); await page.fill('.home-search input', name); await page.click(`.wall .card:has(b:text-is("${name}"))`); await page.waitForSelector('.editor'); await page.waitForTimeout(600); },
    async panel(name) { const b = page.locator(`.rail button:has-text("${name}")`); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); await page.waitForTimeout(150); },
    /** The open design as it is on disk. */
    async stored() {
      await page.keyboard.press('Control+s'); await page.waitForFunction(() => document.querySelector('.saved')?.textContent === 'Saved');
      return page.evaluate(() => new Promise((ok, fail) => { const r = indexedDB.open('planche'); r.onsuccess = () => { const q = r.result.transaction('designs').objectStore('designs').get(location.hash.split('/')[2]); q.onsuccess = () => { r.result.close(); ok(q.result); }; q.onerror = fail; }; r.onerror = fail; }));
    },
    /** Screen position of a point of page `i`, in the units of the design. */
    async at(x, y, i = 0) {
      const d = await app.stored(), m = await page.evaluate(() => { const h = [...document.querySelectorAll('.page-head')].map((e) => e.getBoundingClientRect()), a = document.querySelector('.add-page').getBoundingClientRect(); return { x: h[0].left, tops: h.map((r) => r.top + 38), ph: (a.top - h[0].top) / h.length - 64 }; }), k = m.ph / d.h;
      return [m.x + x * k, m.tops[i] + y * k];
    },
    async click(x, y, o) { await page.mouse.click(...(await app.at(x, y)), o); await page.waitForTimeout(60); },
    async drag(x1, y1, x2, y2, { keys = [], steps = 8 } = {}) { const a = await app.at(x1, y1), b = await app.at(x2, y2); await page.mouse.move(...a); await page.mouse.down(); for (const k of keys) await page.keyboard.down(k); await page.mouse.move(...b, { steps }); await page.mouse.up(); for (const k of keys) await page.keyboard.up(k); await page.waitForTimeout(60); },
    /** Runs the download dialog; gives the bytes and the file name. */
    async download(format, prepare) {
      await page.keyboard.press('Control+e'); await page.click(`.formats button:has(b:text-is("${format}"))`); await prepare?.(page);
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 40e3 }), page.click('dialog footer .btn.main')]), parts = [];
      for await (const c of await file.createReadStream()) parts.push(c);
      await page.waitForSelector('dialog', { state: 'detached' });
      return { name: file.suggestedFilename(), data: Buffer.concat(parts) };
    },
    async shot(name) { mkdirSync('release/shots', { recursive: true }); await page.screenshot({ path: `release/shots/${name}.png` }); },
    close: async () => { await browser.close(); await server.close(); },
  };
  return app;
}

/** Small pictures to upload: two flat colors each, so a test knows what it should find again. */
export const pictures = (n) => Array.from({ length: n }, (_, i) => {
  const [w, h] = [[600, 400], [400, 600], [500, 500], [800, 300]][i % 4], c = createCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = ['#c8553d', '#2d5d5b', '#f2b63d', '#6a5d92', '#1c8fb3', '#8a9a5b'][i % 6]; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f1e9'; g.fillRect(w * 0.3, h * 0.3, w * 0.4, h * 0.4);
  return { name: `picture ${i + 1}.png`, mimeType: 'image/png', buffer: c.toBuffer('image/png') };
});
