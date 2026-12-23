// The updater runs what it downloads, so it must never keep a file it could not verify.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const { newer, download } = createRequire(import.meta.url)('../electron/update.cjs');

test('versions compare by number, and only clean ones count', () => {
  assert.ok(newer('0.10.0', '0.9.9')); assert.ok(newer('1.0.0', '0.99.99'));
  for (const [a, b] of [['0.1.0', '0.1.0'], ['0.1.0', '0.2.0'], ['0.2.0-beta.1', '0.1.0'], ['', '0.1.0'], ['99', '0.1.0']]) assert.ok(!newer(a, b), `${a} over ${b}`);
});

test('a download is kept only when its checksum is the listed one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'planche-')), data = Buffer.alloc(300_000, 7), digest = `sha256:${createHash('sha256').update(data).digest('hex')}`, get = async () => new Response(data), url = 'https://example.com/x.exe', shares: number[] = [];
  try {
    const good = join(dir, 'good.exe'); await download(get, { url, digest, size: data.length }, good, (s: number) => shares.push(s));
    assert.deepEqual(readFileSync(good), data); assert.equal(shares.at(-1), 1);
    const bad = join(dir, 'bad.exe'); await assert.rejects(download(get, { url, digest: `sha256:${'0'.repeat(64)}`, size: data.length }, bad, () => {}), /damaged/); assert.ok(!existsSync(bad));
    await assert.rejects(download(get, { url, digest: undefined, size: 1 }, bad, () => {}), /checksum/);
    await assert.rejects(download(async () => new Response('', { status: 404 }), { url, digest, size: 1 }, bad, () => {}), /404/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
