// The website builder (tools/build-web.mjs), on a tiny project of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tool = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../tools/build-web.mjs');
const skip = !existsSync(tool) && 'the zip for friends has no website tools';
const PAGE = (body = '') => `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<link rel="canonical" href="%SITE_URL%">\n<link rel="stylesheet" href="css/a.css">\n</head>\n<body>${body}</body>\n</html>\n`;
const PROJECT = {
  'website/index.html': PAGE('<a href="play/">Play</a>'), 'website/css/a.css': 'a{}', 'website/img/x.png': 'png',
  'public/index.html': `${PAGE('<script type="module" src="js/main.js"></script>').replace('</head>', '<script type="importmap">{"imports":{}}</script>\n</head>')}`, 'public/css/a.css': 'b{}',
  'public/js/main.js': "import * as T from 'three';\nimport { a } from '/shared/a.js';\nconst later = () => import('./later.js');\nconst text = 'come from \"nowhere\"';\n",
  'public/js/later.js': "import '../../shared/a.js';\n", 'public/js/viewer.html': 'x', 'public/js/unused.js': 'x',
  'shared/a.js': 'export const a = 1;\n', 'node_modules/three/LICENSE': 'MIT', 'node_modules/three/build/three.module.js': "export * from './three.core.js';\n", 'node_modules/three/build/three.core.js': 'export const T = 1;\n',
};
async function project(t, changes = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'web-build-')); t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries({ ...PROJECT, ...changes })) { if (text === null) continue; await mkdir(path.dirname(path.join(dir, name)), { recursive: true }); await writeFile(path.join(dir, name), text); }
  return { dir, out: path.join(dir, 'web-dist'), build: (...more) => { const r = spawnSync(process.execPath, [tool, `--root=${dir}`, ...more], { encoding: 'utf8' }); return { ok: r.status === 0, text: r.stdout + r.stderr }; } };
}

test('only what the pages load is copied, with relative addresses and one version', { skip }, async (t) => {
  const { out, build } = await project(t); const r = build(); assert.ok(r.ok, r.text);
  const files = (await readdir(out, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => path.relative(out, path.join(e.parentPath, e.name))).sort();
  assert.deepEqual(files, ['.nojekyll', 'build.txt', 'css/a.css', 'img/x.png', 'index.html', 'play/css/a.css', 'play/index.html', 'play/js/later.js', 'play/js/main.js', 'shared/a.js',
    'vendor/three/LICENSE', 'vendor/three/build/three.core.js', 'vendor/three/build/three.module.js']);
  const main = await readFile(path.join(out, 'play/js/main.js'), 'utf8'); const v = main.match(/\?v=([a-f0-9]{10})/)[1];
  assert.ok(main.includes(`from '../../vendor/three/build/three.module.js?v=${v}'`) && main.includes(`from '../../shared/a.js?v=${v}'`) && main.includes(`import('./later.js?v=${v}')`));
  assert.ok(main.includes('come from "nowhere"'), 'text that only looks like an import is left alone');
  const page = await readFile(path.join(out, 'play/index.html'), 'utf8');
  assert.match(page, /Content-Security-Policy" content="default-src 'none'; script-src 'self';/); assert.match(page, /<meta name="agp-build" content="web">/);
  assert.ok(!page.includes('importmap') && !page.includes('%SITE_URL%') && !page.includes('canonical')); assert.match(page, new RegExp(`src="js/main\\.js\\?v=${v}"`));
  assert.ok(page.includes('modulepreload" href="../shared/a.js') && !page.includes('later.js'), 'later parts are not fetched early');
  assert.ok(!(await readFile(path.join(out, 'index.html'), 'utf8')).includes('agp-build'));
});

test('the version changes with the content only, and --url fills in the address', { skip }, async (t) => {
  const { dir, out, build } = await project(t); const version = async () => (await readFile(path.join(out, 'build.txt'), 'utf8')).match(/version (\w+)/)[1];
  build(); const a = await version(); build(); assert.equal(await version(), a);
  await writeFile(path.join(dir, 'shared/a.js'), 'export const a = 2;\n'); build('--url=https://example.org/game'); assert.notEqual(await version(), a);
  assert.match(await readFile(path.join(out, 'index.html'), 'utf8'), /href="https:\/\/example\.org\/game\/"/);
});

test('it stops, and keeps the last good build, when something is missing, private or unsafe', { skip }, async (t) => {
  for (const [changes, says] of [[{ 'shared/a.js': null }, /shared\/a\.js is missing/], [{ 'shared/a.js': '// see /Users/someone/x\n' }, /a path on this computer/], [{ 'website/index.html': PAGE('<img src="/img/x.png">') }, /must be relative/],
    [{ 'website/index.html': PAGE('<script>1</script>') }, /script inside/], [{ 'website/index.html': PAGE('<p style="color:red">') }, /style inside/], [{ 'website/index.html': PAGE('<button onclick="x()">') }, /on\.\.\./]]) {
    const p = await project(t, changes); await mkdir(p.out); await writeFile(path.join(p.out, 'build.txt'), 'old');
    const r = p.build(); assert.ok(!r.ok, String(says)); assert.match(r.text, says); assert.equal(await readFile(path.join(p.out, 'build.txt'), 'utf8'), 'old');
  }
  const p = await project(t); await mkdir(p.out); await writeFile(path.join(p.out, 'mine.txt'), 'x');
  assert.match(p.build().text, /not made by this tool/); assert.ok(existsSync(path.join(p.out, 'mine.txt')));
});
