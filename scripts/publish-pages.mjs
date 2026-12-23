// Publishes release/site to the gh-pages branch of origin: one commit, replaced each time, so the branch stays small.
// Usage: npm run site && node scripts/publish-pages.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';

const dir = 'release/site', git = (args, cwd = '.') => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
if (!existsSync(`${dir}/index.html`)) throw new Error('Run "npm run site" first.');
const origin = git(['remote', 'get-url', 'origin']), who = ['-c', `user.email=${git(['config', 'user.email'])}`, '-c', `user.name=${git(['config', 'user.name'])}`, '-c', 'core.autocrlf=false'];
rmSync(`${dir}/.git`, { recursive: true, force: true });
git(['init', '-q', '-b', 'gh-pages'], dir); git([...who, 'add', '-A'], dir); git([...who, 'commit', '-qm', 'Publish the web site'], dir);
execFileSync('git', ['push', '-f', origin, 'gh-pages'], { cwd: dir, stdio: 'inherit' });
rmSync(`${dir}/.git`, { recursive: true, force: true });
console.log('gh-pages pushed');
