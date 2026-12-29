import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let server, port, dataDir;
before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'alpenglow-test-'));
  server = await createApp({ root, dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
after(async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); await rm(dataDir, { recursive: true, force: true }); });

// http.request sends the path exactly as given; fetch would tidy up "..".
const raw = (method, url, { body, headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
    const chunks = []; res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }));
  });
  req.on('error', reject); req.end(body);
});
const call = async (method, url, body) => {
  const r = await raw(method, url, body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  return { status: r.status, ...JSON.parse(r.text) };
};
const create = async (name = 'Ada') => (await call('POST', '/api/profile', { name })).profile;
const result = (o = {}) => ({ trackId: 'alpine-pass', mode: 'quickrace', difficulty: 'normal', carId: 'nibbin', position: 1, totalCars: 20,
  totalTime: 270, bestLap: 88, lapTimes: [92, 90, 88], coins: 10, allCoins: false, finished: true, ...o });

test('static: serves the three mounts with types and revalidation', async () => {
  for (const [url, type] of [['/', 'text/html'], ['/shared/catalog.js', 'text/javascript'], ['/vendor/three/build/three.module.js', 'text/javascript']]) {
    const r = await raw('GET', url);
    assert.equal(r.status, 200, url); assert.ok(r.headers['content-type'].startsWith(type), url);
    assert.equal((await raw('GET', url, { headers: { 'If-None-Match': r.headers.etag } })).status, 304);
  }
  assert.equal((await raw('HEAD', '/')).text, '');
  assert.equal((await raw('POST', '/')).status, 405);
});

test('static: path traversal is blocked, plain and encoded', async () => {
  for (const url of ['/../package.json', '/shared/../package.json', '/shared/..%2fpackage.json', '/shared/%2e%2e/package.json', '/%2e%2e%2fpackage.json',
    '/shared/%252e%252e%252fpackage.json', '/..%5cpackage.json', '/shared/..%c0%afpackage.json', '/shared/catalog.js%00.html', '//etc/passwd', '/vendor/three/../../package.json',
    '/%', '/.gitignore', '/server/index.js', '/data/', '/vendor/three/../puppeteer-core/package.json']) {
    const r = await raw('GET', url);
    assert.equal(r.status, 404, url); assert.ok(!r.text.includes('alpenglow-gp'), url);
  }
});

test('foreign Host headers are refused', async () => {
  assert.equal((await raw('GET', '/', { headers: { Host: 'evil.example' } })).status, 403);
  assert.equal((await raw('GET', '/', { headers: { Host: 'localhost:5173' } })).status, 200);
});

test('profile: create, read, and reject bad names and ids', async () => {
  const p = await create('  Zoë  K ');
  assert.equal(p.name, 'Zoë K');
  assert.deepEqual((await call('GET', `/api/profile/${p.id}`)).profile, p);
  for (const name of ['', '   ', 'x'.repeat(21), '<img src=x>', 5, null, undefined]) assert.equal((await call('POST', '/api/profile', { name })).status, 400);
  for (const id of ['nope', 'a'.repeat(32), '..%2f..%2fpackage', '%2e%2e']) {
    const r = await call('GET', `/api/profile/${id}`);
    assert.equal(r.status, 404); assert.equal(r.ok, false);
  }
});

test('bodies: type, syntax and size are checked', async () => {
  const json = { 'Content-Type': 'application/json' };
  assert.equal((await raw('POST', '/api/profile', { body: '{"name":"A"}', headers: { 'Content-Type': 'text/plain' } })).status, 415);
  for (const body of ['{', '[]', 'null', '"x"', '']) assert.equal((await raw('POST', '/api/profile', { body, headers: json })).status, 400, body);
  const declared = await new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1', () => s.write('POST /api/profile HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 99999999\r\n\r\n{'));
    s.once('data', (d) => { resolve(d.toString()); s.destroy(); });
  });
  assert.match(declared, /^HTTP\/1\.1 413/);
  const chunked = await new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1', () => {
      s.write('POST /api/profile HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n');
      s.write(`11170\r\n${'x'.repeat(0x11170)}\r\n`);
    });
    s.on('error', () => {}); s.once('data', (d) => { resolve(d.toString()); s.destroy(); });
  });
  assert.match(chunked, /^HTTP\/1\.1 413/);
  assert.equal((await call('DELETE', '/api/profile')).status, 405);
  assert.equal((await call('GET', '/api/nothing')).status, 404);
});

test('result: pays by the server rules and ignores client credits', async () => {
  const p = await create();
  const r = await call('POST', `/api/profile/${p.id}/result`, result({ credits: 999999, rewards: { credits: 999999 }, bestLap: 1, resultId: 'one' }));
  assert.equal(r.status, 200);
  assert.ok(r.rewards.credits < 5000);
  assert.equal(r.profile.credits, p.credits + r.rewards.credits);
  assert.equal(r.profile.trackResults['alpine-pass'].bestLap, 88); // taken from lapTimes, not from bestLap
  const again = await call('POST', `/api/profile/${p.id}/result`, result({ resultId: 'one' }));
  assert.equal(again.rewards.duplicate, true);
  assert.equal(again.profile.credits, r.profile.credits);
  assert.deepEqual((await call('GET', `/api/profile/${p.id}`)).profile, r.profile);
});

test('result: impossible or malformed values are rejected', async () => {
  const p = await create(); const url = `/api/profile/${p.id}/result`;
  for (const o of [{ trackId: 'nope' }, { trackId: '__proto__' }, { mode: 'x' }, { difficulty: 'x' }, { carId: 'x' }, { position: 0 }, { position: 21 }, { position: 1.5 },
    { totalCars: 500 }, { lapTimes: [2, 2, 2] }, { lapTimes: [] }, { lapTimes: 'x' }, { lapTimes: Array(61).fill(90) }, { totalTime: 5 }, { totalTime: null },
    { coins: -1 }, { coins: '9' }, { finished: 'yes' }, { resultId: '../x' }, { cupId: 'x' }, { cupId: 'firstlight' },
    { cupId: 'firstlight', mode: 'championship' }]) {
    assert.equal((await call('POST', url, result(o))).status, 400, JSON.stringify(o));
  }
  assert.equal((await call('POST', url, result({ trackId: 'aurora-night' }))).error, 'locked');
  assert.equal((await call('POST', url, result({ carId: 'aurenzen' }))).error, 'not_owned');
  assert.equal((await call('GET', `/api/profile/${p.id}`)).profile.credits, p.credits);
});

test('cup races need a full, consistent field', async () => {
  const p = await create(); const url = `/api/profile/${p.id}/result`;
  const standings = Array.from({ length: 20 }, (_, i) => ({ name: i ? `Rival ${i}` : 'Ada', carId: 'velisk', isPlayer: i === 0, place: i + 1 }));
  const base = { mode: 'championship', cupId: 'firstlight', trackId: 'smaragd-lakes' };
  const ok = await call('POST', url, result({ ...base, standings }));
  assert.equal(ok.status, 200); assert.equal(ok.rewards.cup.racesDone, 1); assert.equal(ok.profile.cup.cupId, 'firstlight');
  assert.equal((await call('POST', url, result({ ...base, position: 2, standings }))).status, 400);
  assert.equal((await call('POST', url, result({ ...base, standings: standings.slice(1) }))).status, 400);
});

test('buy: uses catalogue prices and refuses what cannot be paid', async () => {
  const p = await create(); const url = `/api/profile/${p.id}/buy`;
  const no = await call('POST', url, { kind: 'car', itemId: 'tarnhopper', price: 0, credits: 1e9 });
  assert.equal(no.status, 409); assert.equal(no.error, 'not_enough_credits');
  await call('POST', `/api/profile/${p.id}/result`, result());
  const up = await call('POST', url, { kind: 'upgrade', itemId: 'engine', carId: 'nibbin', price: 0 });
  assert.equal(up.status, 200); assert.equal(up.profile.upgrades.nibbin.engine, 1);
  assert.equal((await call('POST', url, { kind: 'upgrade', itemId: '__proto__', carId: 'nibbin' })).status, 400);
  assert.equal((await call('POST', url, { kind: 'credits', itemId: 'x' })).status, 400);
});

test('buy: a repeated requestId is charged once, for cars and upgrades', async () => {
  const p = await create(); const url = `/api/profile/${p.id}/buy`;
  for (let i = 0; i < 6; i++) await call('POST', `/api/profile/${p.id}/result`, result());
  for (const body of [{ kind: 'car', itemId: 'tarnhopper', requestId: 'car-1' }, { kind: 'upgrade', itemId: 'tank', carId: 'nibbin', requestId: 'up-1' }]) {
    const [a, b] = await Promise.all([call('POST', url, body), call('POST', url, body)]);
    assert.deepEqual([a.status, b.status], [200, 200]);
    assert.equal([a, b].filter((r) => r.duplicate).length, 1);
    assert.deepEqual(a.profile, b.profile);
  }
  assert.equal((await call('GET', `/api/profile/${p.id}`)).profile.upgrades.nibbin.tank, 1);
  // A refused purchase is not remembered, so it can succeed later with the same id.
  assert.equal((await call('POST', url, { kind: 'car', itemId: 'tarnhopper', requestId: 'car-2' })).error, 'already_owned');
  assert.equal((await call('POST', url, { kind: 'car', itemId: 'tarnhopper', requestId: 'car-2' })).error, 'already_owned');
  assert.equal((await call('POST', url, { kind: 'car', itemId: 'velisk', requestId: 'x'.repeat(65) })).status, 400);
  const gone = `/api/profile/${'b'.repeat(32)}`;
  assert.equal((await call('GET', gone)).status, 404);
  assert.equal((await call('POST', `${gone}/buy`, { kind: 'car', itemId: 'velisk', requestId: 'r' })).status, 404);
  assert.equal((await call('POST', `${gone}/result`, result())).status, 404);
  assert.equal((await call('PUT', `${gone}/settings`, { settings: { a: 1 } })).status, 404);
});

test('simultaneous requests never lose an update or spend twice', async () => {
  const p = await create();
  const rs = await Promise.all(Array.from({ length: 10 }, () => call('POST', `/api/profile/${p.id}/result`, result({ position: 20, coins: 0 }))));
  const now = (await call('GET', `/api/profile/${p.id}`)).profile;
  assert.equal(now.stats.races, 10);
  assert.equal(now.credits, p.credits + rs.reduce((s, r) => s + r.rewards.credits, 0));
  let paid = 0;
  const buys = await Promise.all(Array.from({ length: 12 }, () => call('POST', `/api/profile/${p.id}/buy`, { kind: 'upgrade', itemId: 'tank', carId: 'nibbin' })));
  paid = buys.filter((b) => b.ok).length;
  const end = (await call('GET', `/api/profile/${p.id}`)).profile;
  assert.equal(end.upgrades.nibbin.tank, paid); assert.ok(end.credits >= 0);
  assert.ok((await readdir(path.join(dataDir, 'profiles'))).every((f) => f.endsWith('.json')), 'no temporary files left');
});

test('settings: partial merge, ownership and limits', async () => {
  const p = await create(); const url = `/api/profile/${p.id}/settings`;
  await call('PUT', url, { settings: { volume: 0.5, keys: { left: 'ArrowLeft' } } });
  const r = await call('PUT', url, { settings: { quality: 'high' }, colors: { nibbin: '#FF00aa' } });
  assert.deepEqual(r.profile.settings, { volume: 0.5, keys: { left: 'ArrowLeft' }, quality: 'high' });
  assert.equal(r.profile.colors.nibbin, '#ff00aa');
  assert.equal((await call('PUT', url, { selectedCar: 'velisk' })).error, 'not_owned');
  for (const body of [{}, { credits: 5 }, { colors: { nibbin: 'red' } }, { colors: { x: '#ffffff' } }, { settings: { a: { b: { c: 1 } } } }, { settings: { a: 'x'.repeat(65) } }, { settings: [] }]) {
    assert.equal((await call('PUT', url, body)).status, 400, JSON.stringify(body));
  }
  const evil = await raw('PUT', url, { body: '{"settings":{"__proto__":{"x":1}}}', headers: { 'Content-Type': 'application/json' } });
  assert.equal(evil.status, 400);
  assert.equal((await call('GET', `/api/profile/${p.id}`)).profile.credits, p.credits);
});

test('leaderboard: one best lap per player, sorted, without profile ids', async () => {
  const a = await create('Slow'); const b = await create('Fast');
  const post = (p, lap) => call('POST', `/api/profile/${p.id}/result`, result({ trackId: 'blossom-hills', lapTimes: [lap], totalTime: lap }));
  await post(a, 99); await post(b, 80); await post(b, 85);
  const r = await call('GET', `/api/leaderboard/blossom-hills?mode=quickrace&profile=${a.id}`);
  assert.deepEqual(r.entries.map((e) => [e.position, e.name, e.bestLap, e.isYou]), [[1, 'Fast', 80, false], [2, 'Slow', 99, true]]);
  assert.ok(!JSON.stringify(r).includes(b.id));
  assert.deepEqual((await call('GET', '/api/leaderboard/blossom-hills?mode=duel')).entries, []);
  assert.equal((await call('GET', '/api/leaderboard/blossom-hills?mode=x')).status, 400);
  assert.equal((await call('GET', '/api/leaderboard/..%2fprofiles')).status, 404);
});

test('ghost: only a faster lap replaces the stored one', async () => {
  const p = await create();
  const ghost = (o = {}) => ({ profileId: p.id, carId: 'nibbin', color: '#ff5a36', lapTime: 90, dt: 0.1, frames: [[0, 0, 0], [5.12345, 1, 0]], ...o });
  assert.equal((await call('GET', '/api/ghost/alpine-pass')).ghost, null);
  assert.equal((await call('POST', '/api/ghost/alpine-pass', ghost())).saved, true);
  assert.equal((await call('POST', '/api/ghost/alpine-pass', ghost({ lapTime: 95 }))).saved, false);
  const g = (await call('GET', '/api/ghost/alpine-pass')).ghost;
  assert.equal(g.lapTime, 90); assert.equal(g.frames[1][0], 5.123); assert.ok(!JSON.stringify(g).includes(p.id));
  for (const o of [{ frames: [] }, { frames: [[0], [1]] }, { frames: [[0, 'x'], [1, 1]] }, { lapTime: 1 }, { dt: 0 }, { color: 'x' }]) {
    assert.equal((await call('POST', '/api/ghost/alpine-pass', ghost(o))).status, 400, JSON.stringify(o));
  }
  assert.equal((await call('POST', '/api/ghost/alpine-pass', ghost({ profileId: '../x' }))).status, 404);
  // A long, realistic recording fits the limit.
  const long = Array.from({ length: 12000 }, (_, i) => [i * 3.1234, 1.234, 0.567]);
  assert.equal((await call('POST', '/api/ghost/alpine-pass', ghost({ lapTime: 80, frames: long }))).saved, true);
});

test('a damaged save is set aside, not fatal', async () => {
  const p = await create();
  await writeFile(path.join(dataDir, 'profiles', `${p.id}.json`), '{"half":');
  assert.equal((await call('GET', `/api/profile/${p.id}`)).status, 404);
  assert.ok((await readdir(path.join(dataDir, 'profiles'))).includes(`${p.id}.json.corrupt`));
});

test('npm start entry: uses the env vars, listens on 127.0.0.1 only, stops cleanly', async () => {
  const dir = path.join(dataDir, 'nested', 'saves');
  const child = spawn(process.execPath, [path.join(root, 'server/index.js')], { env: { ...process.env, PORT: '5182', ALPENGLOW_DATA_DIR: dir } });
  try {
    const line = await new Promise((resolve, reject) => { child.stdout.once('data', (d) => resolve(String(d))); child.stderr.once('data', (d) => reject(new Error(String(d)))); });
    assert.match(line, /http:\/\/localhost:5182/);
    assert.ok((await readdir(dir)).includes('profiles'));
    const lan = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address;
    if (lan) await assert.rejects(new Promise((ok, no) => { const s = net.connect(5182, lan, () => { s.destroy(); ok(); }); s.on('error', no); }));
  } finally { child.kill('SIGTERM'); }
  const code = await new Promise((r) => (child.exitCode !== null ? r(child.exitCode) : child.once('exit', r)));
  assert.equal(code, 0);
});
