// The parts of the updater that need no Electron, so that tests can run them.
const { createHash } = require('node:crypto');
const fs = require('node:fs');

/** Is version `a` newer than `b`? "x.y.z" only; anything else is not. */
function newer(a, b) {
  const [x, y] = [a, b].map((v) => (/^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : null));
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** Downloads the installer, and keeps it only if it is byte for byte the one GitHub lists. */
async function download(get, { url, digest, size }, file, on) {
  if (!/^sha256:[0-9a-f]{64}$/.test(digest ?? '')) throw new Error('This update has no checksum, so it cannot be verified. Download it from the web site.');
  const r = await get(url);
  if (!r.ok || !r.body) throw new Error(`The update could not be downloaded (${r.status}).`);
  const hash = createHash('sha256'), out = fs.createWriteStream(file);
  let got = 0;
  try {
    for await (const part of r.body) { hash.update(part); got += part.length; on(Math.min(1, got / size)); if (!out.write(part)) await new Promise((ok) => out.once('drain', ok)); }
    await new Promise((ok, fail) => { out.once('error', fail); out.end(ok); });
    if (`sha256:${hash.digest('hex')}` !== digest) throw new Error('The download is damaged. Try again.');
  } catch (e) { out.destroy(); fs.rmSync(file, { force: true }); throw e; }
}

const installerArgs = ['/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/RELAUNCH'];
module.exports = { newer, download, installerArgs };
