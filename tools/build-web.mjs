// npm run web: builds the website into web-dist/, plain files that any host can serve, also from a subfolder.
//   node tools/build-web.mjs [--url=https://example.org/game/] [--root=<project folder>] [--out=<folder>]
// --url fills in %SITE_URL% (share picture, canonical address). Without it, tags that need the address are left out.
//
// Only files the pages really load are copied: the tool follows every import from the pages' scripts. It stops with an
// error if a file is missing, an address starts at the site root, or something private would end up in the result.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=')]; }));
for (const k of Object.keys(args)) if (!['url', 'root', 'out'].includes(k)) fail(`unknown option --${k}`);
const root = path.resolve(args.root || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const outDir = path.resolve(args.out || path.join(root, 'web-dist'));
const siteUrl = args.url ? new URL(args.url.endsWith('/') ? args.url : `${args.url}/`).href : null;
const MARKER = 'build.txt'; // proves that a folder was made by this tool and may be replaced

function fail(message) { console.error(`Website not built: ${message}`); process.exit(1); }
if (siteUrl && !/^https?:/.test(siteUrl)) fail('--url must start with https://');

const files = new Map(); // path in web-dist -> Buffer
const isText = (name) => /\.(html|js|mjs|css|json|webmanifest|svg|txt)$/.test(name) || name.endsWith('LICENSE');
const three = path.join(root, 'node_modules/three');

/** Where a file of the website comes from. */
function sourceOf(target) {
  if (target.startsWith('vendor/three/')) return path.join(three, target.slice('vendor/three/'.length));
  if (target.startsWith('shared/')) return path.join(root, target);
  if (target.startsWith('play/')) return path.join(root, 'public', target.slice('play/'.length));
  return path.join(root, 'website', target);
}
async function load(target, wantedBy) {
  if (files.has(target)) return files.get(target);
  const data = await readFile(sourceOf(target)).catch(() => fail(`${target} is missing (needed by ${wantedBy})`));
  files.set(target, data);
  return data;
}

// ---------- scripts ----------
const IMPORT = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)(['"])([^'"\n]+)\2/g;
const edges = new Map(); // script -> Map(address in the source -> file it means)
const atStart = new Map(); // script -> files it needs before it can run (not the ones it asks for later)

/** The file an import means, or null when the text only looks like an import. */
function resolveImport(from, spec) {
  if (spec === 'three') return 'vendor/three/build/three.module.js';
  if (spec.startsWith('three/addons/')) return `vendor/three/examples/jsm/${spec.slice('three/addons/'.length)}`;
  if (spec.startsWith('/shared/')) return spec.slice(1);
  if (spec.startsWith('.')) return path.posix.join(path.posix.dirname(from), spec);
  return null;
}
async function followScript(target, wantedBy) {
  if (edges.has(target)) return;
  const found = new Map(), needed = new Set(); edges.set(target, found); atStart.set(target, needed);
  const code = (await load(target, wantedBy)).toString('utf8');
  for (const [, start, , spec] of code.matchAll(IMPORT)) {
    const to = resolveImport(target, spec);
    if (!to || (!existsSync(sourceOf(to)) && !/\.m?js$/.test(to))) continue;
    found.set(spec, to);
    if (!start.includes('(')) needed.add(to);
  }
  for (const to of found.values()) await followScript(to, target);
}

// ---------- pages and everything they name ----------
const isOutside = (ref) => /^(#|data:|blob:|mailto:|https?:|\/\/|%SITE_URL%)/.test(ref);
async function followPage(target) {
  const html = (await load(target, 'the website')).toString('utf8');
  const dir = path.posix.dirname(target);
  for (const [, , ref] of html.matchAll(/\b(src|href|poster)\s*=\s*["']([^"']+)["']/g)) await followRef(ref, dir, target);
  for (const [, set] of html.matchAll(/\bsrcset\s*=\s*["']([^"']+)["']/g)) for (const part of set.split(',')) await followRef(part.trim().split(/\s+/)[0], dir, target);
  for (const [, ref] of html.matchAll(/content\s*=\s*["']%SITE_URL%([^"']+)["']/g)) await followRef(ref, '.', target);
}
async function followRef(ref, dir, from) {
  if (!ref || isOutside(ref)) return;
  const clean = ref.split(/[?#]/)[0];
  if (!clean || clean.endsWith('/') || clean === '.' || clean === '..') return; // a link to a page
  if (clean.startsWith('/')) fail(`${from} uses ${ref}. Addresses must be relative, so that the site works in a subfolder`);
  const target = path.posix.join(dir, clean);
  if (target.startsWith('..')) fail(`${from} points outside the website: ${ref}`);
  const known = files.has(target);
  if (/\.m?js$/.test(target)) return followScript(target, from);
  const data = await load(target, from);
  if (known) return;
  if (target.endsWith('.css')) for (const [, , url] of data.toString('utf8').matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)) await followRef(url, path.posix.dirname(target), target);
  if (target.endsWith('.webmanifest')) {
    const m = JSON.parse(data.toString('utf8'));
    for (const i of [...(m.icons ?? []), ...(m.screenshots ?? [])]) await followRef(i.src, path.posix.dirname(target), target);
  }
}
/** Pictures that a script picks by name are not found by following links, so whole picture folders come along. */
async function addFolder(source, target) {
  const list = await readdir(source, { withFileTypes: true }).catch(() => []);
  for (const e of list) {
    if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
    if (e.isDirectory()) await addFolder(path.join(source, e.name), `${target}/${e.name}`);
    else if (/\.(png|jpe?g|webp|svg|ico)$/.test(e.name)) await load(`${target}/${e.name}`, 'the website');
  }
}

const hasHome = existsSync(path.join(root, 'website/index.html'));
if (hasHome) { await followPage('index.html'); await addFolder(path.join(root, 'website/img'), 'img'); }
else {
  console.warn('website/index.html does not exist yet: a plain page with a Play link takes its place');
  files.set('index.html', Buffer.from('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>ALPENGLOW GP</title>\n</head>\n<body>\n<h1>ALPENGLOW GP</h1>\n<p><a href="play/?from=home">Play</a></p>\n</body>\n</html>\n'));
}
await followPage('play/index.html');
await addFolder(path.join(root, 'public/icons'), 'play/icons');
await load('vendor/three/LICENSE', 'the licence of three.js');

// ---------- one version for all files ----------
// Browsers keep files for a while. With the version in every address, an update never mixes with older files.
const hash = createHash('sha256');
for (const [name, data] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(name).update('\0').update(data);
const version = hash.digest('hex').slice(0, 10);
const relative = (from, to) => { const r = path.posix.relative(path.posix.dirname(from), to); return r.startsWith('.') ? r : `./${r}`; };

for (const [name, found] of edges) {
  const code = files.get(name).toString('utf8').replace(IMPORT, (all, start, quote, spec) => (found.has(spec) ? `${start}${quote}${relative(name, found.get(spec))}?v=${version}${quote}` : all));
  files.set(name, Buffer.from(code));
}
/** Names every script a page needs at once, so the browser fetches them together instead of finding them one after the other. */
function preloads(page, html) {
  const all = new Set();
  const add = (script) => { if (all.has(script) || !atStart.has(script)) return; all.add(script); for (const x of atStart.get(script)) add(x); };
  const own = [...html.matchAll(/<script[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"'?]+)/g)].map((m) => path.posix.join(path.posix.dirname(page), m[1]));
  own.forEach(add);
  return [...all].filter((x) => !own.includes(x)).sort().map((x) => `<link rel="modulepreload" href="${relative(page, x)}">\n`).join('');
}
for (const name of [...files.keys()].filter((n) => n.endsWith('.html'))) {
  let html = files.get(name).toString('utf8');
  html = siteUrl ? html.replaceAll('%SITE_URL%', siteUrl) : html.replace(/^[^\n]*<(meta|link)\b[^>]*%SITE_URL%[^>]*>[^\n]*\n/gm, '');
  if (html.includes('%SITE_URL%')) fail(`${name}: put each tag with %SITE_URL% on a line of its own`);
  // The scripts name their files directly now, so the game page needs no import map, and with it no inline script at all.
  html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\n?/g, '');
  html = html.replace('</head>', () => `${preloads(name, html)}</head>`);
  html = html.replace(/\b(src|href)=(["'])([^"'?#]+\.(?:js|mjs|css))\2/g, (all, key, q, ref) => (isOutside(ref) ? all : `${key}=${q}${ref}?v=${version}${q}`));
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) fail(`${name} has a script inside the page; move it to a file`);
  if (/\sstyle\s*=\s*["']/i.test(html) || /<style[\s>]/i.test(html)) fail(`${name} has a style inside the page; move it to a file`);
  if (/\son\w+\s*=\s*["']/i.test(html)) fail(`${name} has an on... attribute; add the listener in a script`);
  const policy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; manifest-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'";
  const extra = `<meta http-equiv="Content-Security-Policy" content="${policy}">\n<meta name="referrer" content="no-referrer">\n${name === 'play/index.html' ? '<meta name="agp-build" content="web">\n' : ''}`;
  if (!/<meta charset="utf-8">\n/i.test(html)) fail(`${name} needs the line <meta charset="utf-8">`);
  files.set(name, Buffer.from(html.replace(/<meta charset="utf-8">\n/i, (m) => m + extra)));
}

// ---------- last look before anything is written ----------
const PRIVATE = [[/\/Users\/|\/home\/\w|[A-Z]:\\\\Users/, 'a path on this computer'], [/localhost|127\.0\.0\.1/, 'an address of this computer'], [/\b[a-f0-9]{32}\b/, 'something like a save id'],
  [/[\w.+-]+@[\w-]+\.(com|org|net|io|in)\b/i, 'an email address']];
const user = path.basename(homedir()).toLowerCase();
for (const [name, data] of files) {
  if (/(^|\/)(data|backups|tests|docs|server|\.[^/]+)(\/|$)|\.(md|log|map)$|viewer|fake-?map/i.test(name) && !name.startsWith('vendor/')) fail(`${name} does not belong on the website`);
  if (!isText(name)) continue;
  const text = data.toString('utf8');
  if (!name.startsWith('vendor/')) {
    for (const [re, what] of PRIVATE) { const hit = text.match(re); if (hit) fail(`${name} contains ${what}: ${hit[0].slice(0, 60)}`); }
    if (user.length > 3 && text.toLowerCase().includes(user)) fail(`${name} contains the name of this computer's user`);
  }
  if (/\.(js|mjs)$/.test(name)) {
    const bare = [...text.matchAll(IMPORT)].map((m) => m[3]).filter((s) => /^(three($|\/)|\/)/.test(s));
    if (bare.length) fail(`${name} still imports ${bare[0]}`);
  }
}

// ---------- write next to the old build, then swap ----------
if (existsSync(outDir) && !existsSync(path.join(outDir, MARKER)) && (await readdir(outDir)).length) fail(`${outDir} exists and was not made by this tool`);
files.set(MARKER, Buffer.from(`ALPENGLOW GP website, version ${version}\n`));
files.set('.nojekyll', Buffer.alloc(0)); // GitHub Pages: serve the files as they are
const fresh = `${outDir}.new`;
await rm(fresh, { recursive: true, force: true });
for (const [name, data] of files) { await mkdir(path.dirname(path.join(fresh, name)), { recursive: true }); await writeFile(path.join(fresh, name), data); }
await rm(outDir, { recursive: true, force: true });
await rename(fresh, outDir);

const kb = (n) => `${(n / 1000).toFixed(0)} kB`;
const sizes = [...files].map(([name, data]) => ({ name, raw: data.length, sent: isText(name) ? gzipSync(data, { level: 9 }).length : data.length }));
const total = (list, key) => list.reduce((n, f) => n + f[key], 0);
console.log(`${outDir}\nversion ${version}, ${files.size} files, ${kb(total(sizes, 'raw'))}; about ${kb(total(sizes, 'sent'))} to download when the host compresses text`);
for (const [label, test] of [['home page', (n) => !/^(play|shared|vendor)\//.test(n)], ['game', (n) => /^(play|shared)\//.test(n)], ['three.js', (n) => n.startsWith('vendor/')]]) {
  const part = sizes.filter((f) => test(f.name)); console.log(`  ${label.padEnd(10)} ${kb(total(part, 'raw')).padStart(8)}  compressed ${kb(total(part, 'sent')).padStart(7)}  ${part.length} files`);
}
console.log('largest downloads:');
for (const f of sizes.sort((a, b) => b.sent - a.sent).slice(0, 8)) console.log(`  ${kb(f.sent).padStart(7)}  ${f.name}`);
if (!siteUrl) console.log('No --url given: the share picture and the canonical address are left out.');
