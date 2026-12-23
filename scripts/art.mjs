// Icon and installer pictures, drawn from public/icon.svg.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const svg = readFileSync('public/icon.svg', 'utf8');
async function icon(size, w = size, h = size, back = '') {
  const c = createCanvas(w, h), g = c.getContext('2d');
  if (back) { g.fillStyle = back; g.fillRect(0, 0, w, h); }
  g.drawImage(await loadImage(Buffer.from(svg.replace('width="64" height="64"', `width="${size}" height="${size}"`))), (w - size) / 2, (h - size) / 2, size, size);
  return c;
}
const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;

/** Windows icon: plain bitmaps for the small sizes, which every program reads, and a PNG for the large one. */
function ico(list) {
  const parts = list.map((c) => {
    const n = c.width;
    if (n >= 256) return c.toBuffer('image/png');
    const p = pixels(c), mask = Math.ceil(n / 32) * 4, b = Buffer.alloc(40 + n * n * 4 + mask * n);
    b.writeUInt32LE(40, 0); b.writeInt32LE(n, 4); b.writeInt32LE(n * 2, 8); b.writeUInt16LE(1, 12); b.writeUInt16LE(32, 14);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = ((n - 1 - y) * n + x) * 4, o = 40 + (y * n + x) * 4; b[o] = p[i + 2]; b[o + 1] = p[i + 1]; b[o + 2] = p[i]; b[o + 3] = p[i + 3]; }
    return b;
  });
  const head = Buffer.alloc(6 + 16 * list.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(list.length, 4);
  let at = head.length;
  parts.forEach((b, i) => { const n = list[i].width % 256, o = 6 + 16 * i; head[o] = n; head[o + 1] = n; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length; });
  return Buffer.concat([head, ...parts]);
}
/** 24-bit bitmap for the installer pages. */
function bmp(c) {
  const { width: w, height: h } = c, p = pixels(c), row = Math.ceil((w * 3) / 4) * 4, b = Buffer.alloc(54 + row * h);
  b.write('BM'); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(w, 18); b.writeInt32LE(h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, o = 54 + y * row + x * 3; b[o] = p[i + 2]; b[o + 1] = p[i + 1]; b[o + 2] = p[i]; }
  return b;
}

export async function makeArt(dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/icon.ico`, ico(await Promise.all([16, 20, 24, 32, 40, 48, 64, 128, 256].map((n) => icon(n)))));
  writeFileSync(`${dir}/icon.png`, (await icon(512)).toBuffer('image/png'));
  writeFileSync(`${dir}/wizard.bmp`, bmp(await icon(220, 328, 628, '#e6e8e1')));
  writeFileSync(`${dir}/wizard-small.bmp`, bmp(await icon(104, 110, 116, '#ffffff')));
}
