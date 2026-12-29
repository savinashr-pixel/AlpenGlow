// Tests the zip that is sent to friends, the way a friend gets it: unpack, start without Docker, start with Docker, look for anything private.
//   node tests/helpers/zip-check.mjs [path to the zip] [--no-docker] [--e2e]        uses port 5191 and its own Docker names
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), args = process.argv.slice(2), ZIP = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'dist/alpenglow-gp.zip'));
const PORT = 5191, BASE = `http://127.0.0.1:${PORT}`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const step = async (name, fn) => { try { const n = await fn(); console.log(`ok   ${name}${n ? ` (${n})` : ''}`); return true; } catch (e) { fails++; console.log(`FAIL ${name}\n     ${String(e.message).slice(0, 900)}`); return false; } };
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
if (await fetch(BASE).then(() => true, () => false)) { console.error(`port ${PORT} is in use`); process.exit(2); }
const work = await mkdtemp(path.join(tmpdir(), 'alpenglow-zip-')); let game = null;
const walk = async (dir, rel = '') => (await Promise.all((await readdir(path.join(dir, rel), { withFileTypes: true })).map((e) => (e.isDirectory() ? walk(dir, path.join(rel, e.name)) : [path.join(rel, e.name)])))).flat();
const up = async (what) => { for (let i = 0; i < 300; i++) { if (await fetch(BASE).then((r) => r.ok, () => false)) return; await sleep(200); } throw new Error(`${what} does not answer after 60 s`); };
const post = (u, body) => fetch(BASE + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
/** New driver, one bought-nothing race result, and both still there afterwards. */
const play = async () => { const p = (await post('/api/profile', { name: 'Friend' })).profile; must(p?.id && Object.keys(p.trackResults).length === 0, 'a new driver does not start empty'); const r = await post(`/api/profile/${p.id}/result`, { trackId: 'smaragd-lakes', mode: 'quickrace', difficulty: 'easy', carId: 'nibbin', position: 2, totalCars: 20, totalTime: 150, bestLap: 48, lapTimes: [52, 50, 48], coins: 5, allCoins: false, finished: true, resultId: 'zip-1', rules: 2 }); must(r.profile?.trackResults['smaragd-lakes'], `the race was refused: ${JSON.stringify(r).slice(0, 200)}`); return r.profile; };
const kept = async (p) => { const q = (await fetch(`${BASE}/api/profile/${p.id}`).then((r) => r.json())).profile; must(q && q.credits === p.credits && q.trackResults['smaragd-lakes'], 'the save is gone after a restart'); };

try {
  await step('the zip is newer than the game files in it', async () => {
    const t = (await stat(ZIP)).mtimeMs; let last = 0, name = ''; for (const d of ['server', 'shared', 'public']) for (const f of await walk(path.join(ROOT, d))) { const m = (await stat(path.join(ROOT, d, f))).mtimeMs; if (m > last && !/DS_Store/.test(f)) { last = m; name = `${d}/${f}`; } }
    must(t >= last, `packed ${new Date(t).toLocaleString()}, but ${name} changed ${new Date(last).toLocaleString()}`); return `${((await stat(ZIP)).size / 1e6).toFixed(1)} MB`;
  });
  execFileSync('unzip', ['-q', ZIP, '-d', work]); const top = await readdir(work); must(top.length === 1, `the zip holds ${top}`); game = path.join(work, top[0]); const files = await walk(game);
  await step('nothing private is inside', async () => {
    const bad = files.filter((f) => /^(data|backups|dist|\.git|\.claude|web-dist)\/|\.(log|DS_Store)$|improvements\.md|docs\/status/.test(f)).map((f) => `file ${f}`), words = [/\/Users\/[a-z]/i, new RegExp(path.basename(process.env.HOME || 'srinivas'), 'i')];
    // Ids and names of every save on this computer are looked for, but never printed.
    const saves = []; for (const d of [path.join(ROOT, 'data'), ...(await readdir(path.join(ROOT, 'backups')).catch(() => [])).filter((x) => x.startsWith('saves-')).map((x) => path.join(ROOT, 'backups', x))]) for (const f of await readdir(path.join(d, 'profiles')).catch(() => [])) if (f.endsWith('.json')) { const p = JSON.parse(await readFile(path.join(d, 'profiles', f))); saves.push(p); }
    const ids = [...new Set(saves.map((p) => p.id))], names = [...new Set(saves.map((p) => p.name))].filter((n) => n && !['Guest', 'Racer', 'You'].includes(n));
    for (const f of files.filter((x) => !x.startsWith('node_modules/') && /\.(js|mjs|json|html|css|md|yaml|command|bat)$|Dockerfile/.test(x))) { const t = await readFile(path.join(game, f), 'utf8'); if (words.some((w) => w.test(t))) bad.push(`user name or path in ${f}`); if (ids.some((i) => t.includes(i))) bad.push(`a save id in ${f}`); if (names.some((n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'u').test(t))) bad.push(`a driver's name in ${f}`); }
    must(!bad.length, bad.slice(0, 8).join('\n     ')); return `${files.length} files, ${ids.length} save ids and ${names.length} names looked for`;
  });
  await step('without Docker: starts, plays, keeps the save over a restart', async () => {
    const run = () => spawn(process.execPath, ['server/index.js'], { cwd: game, env: { ...process.env, PORT: String(PORT), ALPENGLOW_DATA_DIR: '' }, stdio: 'ignore' }), stop = async (c) => { c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); };
    let c = run(); try { await up('the game'); for (const u of ['/', '/js/main.js', '/shared/catalog.js', '/vendor/three/build/three.module.js']) must((await fetch(BASE + u)).ok, `${u} is missing`); const p = await play(); await stop(c); c = run(); await up('the game'); await kept(p); } finally { if (c.exitCode === null) await stop(c); await rm(path.join(game, 'data'), { recursive: true, force: true }); }
  });
  await step('its own unit tests pass', async () => { const r = spawnSync(process.execPath, ['--test', ...files.filter((f) => /^tests\/[^/]+\.test\.js$/.test(f))], { cwd: game, encoding: 'utf8', maxBuffer: 1e8 }), n = r.stdout.match(/^(?:ℹ|#) pass (\d+)/m)?.[1]; must(r.status === 0, r.stdout.split('\n').filter((l) => /^✖|not ok/.test(l)).slice(0, 5).join('\n     ')); return `${n} tests`; });
  if (!args.includes('--no-docker')) {
    await writeFile(path.join(work, 'qa.yaml'), 'services:\n  game: { image: agp-qa-game }\n  test: { image: agp-qa-test }\n  e2e: { image: agp-qa-e2e }\n');
    const dc = (...a) => { const r = spawnSync('docker', ['compose', '-p', 'agp-qa', '-f', 'compose.yaml', '-f', path.join(work, 'qa.yaml'), ...a], { cwd: game, encoding: 'utf8', env: { ...process.env, ALPENGLOW_PORT: String(PORT) }, maxBuffer: 1e8 }); must(r.status === 0, `docker compose ${a.join(' ')}: exit ${r.status}${r.signal ? `, ${r.signal}` : ''}${r.error ? `, ${r.error.message}` : ''}\n     ${`${r.stderr}\n${r.stdout}`.split('\n').filter((l) => l.trim() && !/^#\d|^PASS/.test(l)).slice(-12).join('\n     ')}`); return r.stdout; };
    try {
      await step('with Docker: builds, plays, keeps the save over down and up', async () => { dc('up', '-d', '--build', '--wait'); await up('the container'); const p = await play(); dc('down'); dc('up', '-d', '--wait'); await up('the container'); await kept(p); const who = dc('exec', '-T', 'game', 'id', '-u').trim(); must(who !== '0', 'it runs as root'); const ports = dc('ps', '--format', '{{.Ports}}').trim(); must(/^127\.0\.0\.1:/.test(ports), `it is open to the network: ${ports}`); return `user ${who}, ${ports}`; });
      if (args.includes('--e2e')) await step('browser suites inside Docker', () => { dc('down'); const o = dc('--profile', 'e2e', 'run', '--rm', '--build', 'e2e'); return `${o.split('\n').filter((l) => l.startsWith('PASS')).length} checks`; });
    } finally { try { dc('down', '-v'); } catch { /* nothing was started */ } spawnSync('docker', ['rmi', 'agp-qa-game', 'agp-qa-test', 'agp-qa-e2e'], { stdio: 'ignore' }); }
  }
} finally { await rm(work, { recursive: true, force: true }); }
console.log(fails ? `${fails} failed` : 'all ok'); process.exit(fails ? 1 : 0);
