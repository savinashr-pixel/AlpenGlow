// The whole career, walked twice with the same steps: against the real server, and through the page's real api.js without one.
// Guards the reported fault: finishing phase 1 opened a map of the last phase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApp } from '../server/app.js';
import { CARS, CUPS, DIFFICULTIES, MODES, UPGRADES, effectiveStats, getCar } from '../shared/catalog.js';
import { MAX_SPEED } from '../shared/limits.js';
import { ACHIEVEMENTS } from '../shared/achievements.js';
import { applyRaceResult, buyCar, cupLock, isUnlocked, newProfile, normalizeProfile, totalStars } from '../shared/progression.js';
import { TRACKS } from '../shared/tracks.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const field = (position) => Array.from({ length: 20 }, (_, i) => ({ name: i + 1 === position ? 'Me' : `Rival ${i + 1 > position ? i : i + 1}`, carId: 'velisk', isPlayer: i + 1 === position, place: i + 1 }));
const result = (o = {}) => {
  const { rules } = MODES.find((m) => m.id === (o.mode ?? 'quickrace'));
  return { trackId: 'alpine-pass', mode: 'quickrace', difficulty: 'normal', carId: 'nibbin', position: 1, totalCars: rules.opponents + 1, totalTime: 400, bestLap: 100, lapTimes: [100, 100, 100],
    coins: 0, allCoins: false, finished: true, score: 90, timeLeft: 30, timeLimit: 100, legs: ['nibbin', 'tarnhopper', 'velisk'], ...o };
};
const cupRace = (cup, round, position) => result({ cupId: cup.id, trackId: cup.trackIds[round], mode: cup.modes[round], position, totalCars: 20, standings: field(position) });

/** The rule in the contract's words: every earlier cup finished in the top six, and enough stars. */
const shouldBeOpen = (p, i) => CUPS.slice(0, i + 1).every((c, k) => totalStars(p) >= c.unlock.stars && (k === i || p.cupResults[c.id]?.bestPos <= 6));
function checkLocks(p, where) {
  CUPS.forEach((c, i) => {
    assert.equal(isUnlocked(p, 'cup', c.id), shouldBeOpen(p, i), `${where}: cup ${c.id}`);
    // Replay rule: a track that has been raced stays open, and nothing else does.
    for (const t of c.trackIds) assert.equal(isUnlocked(p, 'track', t), shouldBeOpen(p, i) || t in p.trackResults, `${where}: track ${t}`);
  });
}

test('every track belongs to exactly one cup, 8 cups of 3', () => {
  assert.equal(CUPS.length, 8); assert.equal(TRACKS.length, 24);
  assert.deepEqual(CUPS.flatMap((c) => c.trackIds).sort(), TRACKS.map((t) => t.id).sort());
  for (const c of CUPS) { assert.equal(c.trackIds.length, 3); assert.equal(c.modes.length, 3); for (const m of c.modes) assert.ok(MODES.some((x) => x.id === m)); }
});

/** send(result) -> {ok, error?, profile?}. Tries at every step to get ahead of the career, then earns the next cup properly. */
async function walkCareer(send, start) {
  let p = start;
  const play = async (r, where) => { const out = await send(r); assert.ok(out.ok, `${where}: ${out.error}`); p = out.profile; checkLocks(p, where); return out; };
  const refused = async (r, where) => { const out = await send(r); assert.equal(out.ok, false, `${where} was accepted`); assert.equal(out.error, 'locked', where); };
  checkLocks(p, 'new driver');
  for (const [i, cup] of CUPS.entries()) {
    assert.ok(isUnlocked(p, 'cup', cup.id), `${cup.id} should be open`);
    // Nothing further along can be raced, in any race type or as a cup round.
    for (const later of CUPS.slice(i + 1)) for (const [k, trackId] of later.trackIds.entries()) {
      await refused(result({ trackId, mode: MODES[(i + k) % MODES.length].id }), `${trackId} during ${cup.id}`);
      await refused(cupRace(later, k, 1), `${later.id} round ${k + 1} during ${cup.id}`);
    }
    // Every star there is, in every race type, does not open the next cup.
    for (const trackId of cup.trackIds) for (const m of MODES) await play(result({ trackId, mode: m.id }), `${m.id} on ${trackId}`);
    const next = CUPS[i + 1];
    if (next) assert.equal(isUnlocked(p, 'cup', next.id), false, `${next.id} opened by stars alone`);
    // A bad cup does not either. A good one opens exactly one cup.
    for (const round of [0, 1, 2]) await play(cupRace(cup, round, 15), `${cup.id} round ${round + 1}, fifteenth`);
    assert.ok(p.cupResults[cup.id].bestPos > 6);
    if (next) assert.equal(isUnlocked(p, 'cup', next.id), false, `${next.id} opened by fifteenth place`);
    let out;
    for (const round of [0, 1, 2]) out = await play(cupRace(cup, round, 1), `${cup.id} round ${round + 1}`);
    assert.equal(out.rewards.cup.complete, true);
    assert.deepEqual(out.rewards.unlocks.filter((u) => u.kind === 'cup').map((u) => u.id), next ? [next.id] : []);
    // Finished tracks can always be raced again.
    await play(result({ trackId: CUPS[0].trackIds[0] }), 'replay of the first track');
  }
  assert.ok(CUPS.every((c) => isUnlocked(p, 'cup', c.id)));
  return p;
}

async function startServer(dataDir) {
  const server = await createApp({ root, dataDir, roamMap: { sites: [], regions: [], roads: [], places: [] } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, url, body) => (await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  return { call, stop: () => { server.closeAllConnections(); return new Promise((r) => server.close(r)); } };
}
async function tempDir(t) { const dir = await mkdtemp(path.join(os.tmpdir(), 'alpenglow-career-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; }

test('the whole career on the server: no way to get ahead', async (t) => {
  const { call, stop } = await startServer(await tempDir(t)); t.after(stop);
  const { profile } = await call('POST', '/profile', { name: 'Walker' });
  const end = await walkCareer((r) => call('POST', `/profile/${profile.id}/result`, r), profile);
  assert.deepEqual((await call('GET', `/profile/${profile.id}`)).profile, end);
});

test('the whole career offline, through the page\'s own api.js: the same rules', async (t) => {
  const dir = await tempDir(t);
  const code = (await readFile(path.join(root, 'public/js/api.js'), 'utf8')).replaceAll("'/shared/", `'${pathToFileURL(path.join(root, 'shared')).href}/`);
  await writeFile(path.join(dir, 'api.mjs'), code);
  const kept = new Map(); const real = { fetch: globalThis.fetch, setInterval: globalThis.setInterval };
  const define = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  define('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) });
  define('addEventListener', () => {}); define('setInterval', () => 0); define('fetch', () => Promise.reject(new Error('no network')));
  t.after(() => { define('fetch', real.fetch); define('setInterval', real.setInterval); });
  const { Api } = await import(pathToFileURL(path.join(dir, 'api.mjs')).href);
  const api = new Api(); const start = await api.create('Walker');
  assert.equal(api.offline, true);
  await walkCareer((r) => api.submitResult(api.mirror, r), start);
});

test('finished cups without enough stars wait for the stars, and cupLock says what is missing', () => {
  let p = newProfile('A');
  for (const round of [0, 1, 2]) p = applyRaceResult(p, cupRace(CUPS[0], round, 1)).profile;
  const starless = { ...p, trackResults: {} };
  assert.equal(isUnlocked(starless, 'cup', 'coldwater'), false);
  assert.deepEqual(cupLock(starless, 'coldwater'), { open: false, after: { cupId: 'firstlight', done: true }, stars: { need: 3, have: 0 } });
  assert.equal(isUnlocked(p, 'cup', 'coldwater'), true);
  assert.deepEqual(cupLock(p, 'alpenglow').after, { cupId: 'coldwater', done: false });
  assert.equal(cupLock(p, 'nope'), null);
});

test('any set of finished cups: a gap closes everything behind it', () => {
  for (let mask = 0; mask < 256; mask++) for (const stars of [0, 1, 3]) {
    const p = newProfile('A');
    CUPS.forEach((c, i) => { if (mask & (1 << i)) p.cupResults[c.id] = { bestPos: 6, completed: 1 }; });
    TRACKS.forEach((t, i) => { if ((i + mask) % 3) p.trackResults[t.id] = { bestPos: 1, bestLap: 60, bestTime: 200, stars, coins: 0 }; });
    checkLocks(p, `cups ${mask.toString(2)}, ${stars} stars`);
  }
});

test('replay rule: an old save with nine raced tracks can replay all nine, and its closed cups stay closed', async (t) => {
  const dataDir = await tempDir(t); const { call, stop } = await startServer(dataDir); t.after(stop);
  const raced = ['smaragd-lakes', 'blossom-hills', 'alpine-pass', 'glacier-run', 'salt-mirror', 'aurora-night', 'monsoon-jungle', 'neon-harbor', 'red-canyon'];
  const old = { ...newProfile('Old', 'e'.repeat(32)), version: 1, trackResults: Object.fromEntries(raced.map((id) => [id, { bestPos: 1, bestLap: 90, bestTime: 300, stars: 2, coins: 0 }])) };
  await writeFile(path.join(dataDir, 'profiles', `${old.id}.json`), JSON.stringify(old));
  const send = (r) => call('POST', `/profile/${old.id}/result`, r);
  for (const trackId of raced) {
    const out = await send(result({ trackId })); assert.ok(out.ok, trackId); checkLocks(out.profile, `replay of ${trackId}`);
    assert.deepEqual(CUPS.filter((c) => isUnlocked(out.profile, 'cup', c.id)).map((c) => c.id), ['firstlight']);
    assert.ok(!out.rewards.unlocks.some((u) => u.kind === 'cup' || u.kind === 'track'));
  }
  assert.equal((await send(result({ trackId: 'fjord-line' }))).error, 'locked');
  assert.equal((await send(cupRace(CUPS[1], 2, 1))).error, 'locked', 'a replay is not a cup round');
});

test('a half-finished cup from an old save keeps the rounds that still belong to it', () => {
  const round = (trackId) => ({ trackId, position: 2, totalCars: 20, carId: 'nibbin' });
  const open = { ...newProfile('A'), trackResults: Object.fromEntries(CUPS[0].trackIds.map((t) => [t, { stars: 3 }])), cupResults: { firstlight: { bestPos: 1, completed: 1 } } };
  const cupOf = (cupId, ...ids) => normalizeProfile({ ...open, cup: { cupId, results: ids.map(round) } }).cup;
  assert.equal(cupOf('coldwater', 'fjord-line', 'cliff-coast').results.length, 2);
  assert.equal(cupOf('coldwater', 'fjord-line', 'neon-harbor').results.length, 1);
  assert.equal(cupOf('alpenglow', 'alpine-pass'), null);
  assert.equal(cupOf('gone', 'alpine-pass'), null);
});

test('a cup in progress that is closed under the new rule waits, and goes on once it opens', () => {
  const waiting = { cupId: 'coldwater', results: [{ trackId: 'fjord-line', position: 2, totalCars: 20, carId: 'nibbin' }] };
  let p = normalizeProfile({ ...newProfile('A'), cup: waiting });
  assert.equal(p.cup, null); assert.deepEqual(p.pausedCup, waiting);
  assert.deepEqual(normalizeProfile(p), p);
  for (const round of [0, 1, 2]) p = applyRaceResult(p, cupRace(CUPS[0], round, 1)).profile;
  assert.deepEqual(p.cup, waiting); assert.ok(!('pausedCup' in p));
  const out = applyRaceResult(p, cupRace(CUPS[1], 1, 1));
  assert.equal(out.rewards.cup.racesDone, 2);
});

// ---------- achievements and special cars ----------
const specials = CARS.filter((c) => c.special);
test('achievements: 20 or more, none given at the start, and each special car has exactly one', () => {
  assert.ok(ACHIEVEMENTS.length >= 20);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
  for (const a of ACHIEVEMENTS) { const g = a.progress(newProfile('A')); assert.ok(g.value < g.target && !g.done, a.id); assert.ok(a.difficulty >= 1 && a.difficulty <= 5); }
  for (const c of specials) {
    const from = ACHIEVEMENTS.filter((a) => a.reward.carId === c.id);
    assert.equal(from.length, 1); assert.equal(from[0].id, c.achievementId); assert.ok(c.skill.id && c.skill.name && c.skill.desc);
  }
  assert.equal(new Set(specials.map((c) => c.skill.id)).size, 6);
});

test('achievements: what they ask for exists in the game', async () => {
  const { ROAM } = await import('../shared/roam/map.js');
  const p = { ...newProfile('A'), shortcuts: Object.fromEntries(TRACKS.map((t) => [t.id, (t.shortcuts ?? []).map((s) => s.id)])) };
  p.roam.collectibles = ROAM.sites.filter((s) => s.type === 'collectible').map((s) => s.id);
  p.roam.discovered = [...ROAM.roads, ...ROAM.places, ...ROAM.regions].map((x) => x.id);
  for (const id of ['pathless', 'secret-map', 'collector', 'wanderer']) assert.ok(ACHIEVEMENTS.find((a) => a.id === id).progress(p).done, id);
  assert.ok(ROAM.sites.some((s) => s.type === 'football'));
});

test('achievements: a harder one gives a stronger car', () => {
  const power = ({ stats: s }) => s.topSpeed / 95 + s.accel / 26 + s.handling + s.grip + s.nitro / 4;
  const ranked = specials.map((c) => ({ id: c.id, power: power(c), difficulty: ACHIEVEMENTS.find((a) => a.id === c.achievementId).difficulty }));
  for (const a of ranked) for (const b of ranked) if (a.difficulty > b.difficulty) assert.ok(a.power > b.power, `${a.id} against ${b.id}`);
  assert.ok(power(getCar('aurelion')) > Math.max(...CARS.filter((c) => !c.special).map(power)), 'the hardest car is the best car');
  for (const c of specials) assert.ok(effectiveStats(c, Object.fromEntries(Object.keys(UPGRADES).map((k) => [k, 4]))).topSpeed < MAX_SPEED);
});

test('special cars cannot be bought, sent in a result, or claimed', async (t) => {
  assert.equal(buyCar({ ...newProfile('A'), credits: 9e6 }, 'aurelion').error, 'not_for_sale');
  const { call, stop } = await startServer(await tempDir(t)); t.after(stop);
  const { profile } = await call('POST', '/profile', { name: 'Cheat' }); const at = `/profile/${profile.id}`;
  assert.equal((await call('POST', `${at}/buy`, { kind: 'car', itemId: 'aurelion' })).error, 'not_for_sale');
  assert.equal((await call('POST', `${at}/result`, result({ carId: 'aurelion' }))).error, 'not_owned');
  const r = await call('POST', `${at}/result`, result({ achievements: { 'crown-of-light': 1 }, career: { rolls: 999 }, shortcuts: ['made-up'], feats: { rolls: 1e9, jumps: 1e9, padMetres: 1e9, driftTime: 1e9, bumps: 0 } }));
  assert.ok(!r.profile.ownedCars.includes('aurelion')); assert.deepEqual(r.profile.shortcuts, {});
  assert.ok(r.profile.career.rolls <= 80 && r.profile.career.driftTime <= 400);
});

test('achievements are given once, with the car, and count only what they say', () => {
  const win = (p, o) => applyRaceResult(p, result({ feats: { bumps: 0 }, ...o }));
  let p = newProfile('A'), out;
  for (let i = 0; i < 6; i++) { out = win(p); p = out.profile; }
  assert.deepEqual(out.rewards.unlocks.filter((u) => u.id === 'untouched' || u.id === 'bulwarrick').map((u) => u.kind), ['achievement', 'car']);
  assert.ok(p.ownedCars.includes('bulwarrick') && p.upgrades.bulwarrick);
  assert.equal(p.selectedCar, 'nibbin');
  assert.deepEqual(win(p).rewards.unlocks, []);
  assert.equal(win(newProfile('B'), { feats: { bumps: 3 } }).profile.career.cleanWins, 1);
  // Unknown contact counts, more bumps, duels and solo races do not count as clean wins.
  for (const o of [{ feats: {} }, { feats: { bumps: null } }, { feats: { bumps: 4 } }, { mode: 'duel' }, { mode: 'checkpoint' }, { mode: 'timetrial' }, { position: 2 }]) assert.equal(win(newProfile('B'), o).profile.career.cleanWins, 0, JSON.stringify(o));
});

test('the hardest car takes all eight cups and Legend wins on twelve tracks', () => {
  const p = newProfile('A');
  for (const c of CUPS) p.cupResults[c.id] = { bestPos: 1, completed: 1 };
  for (const t of TRACKS) p.trackResults[t.id] = { stars: 3 };
  p.career.legendTracks = TRACKS.slice(1, 12).map((t) => t.id);
  const go = (q, difficulty) => applyRaceResult(q, result({ trackId: TRACKS[0].id, difficulty })).profile;
  assert.ok(!go(p, 'expert').ownedCars.includes('aurelion'));
  assert.ok(go(p, DIFFICULTIES.at(-1).id).ownedCars.includes('aurelion'));
  assert.ok(!go({ ...p, cupResults: { ...p.cupResults, alpenglow: { bestPos: 2, completed: 1 } } }, 'legend').ownedCars.includes('aurelion'));
});

test('new race types on the server: what fits is paid, what does not is refused', async (t) => {
  const { call, stop } = await startServer(await tempDir(t)); t.after(stop);
  const { profile } = await call('POST', '/profile', { name: 'Modes' }); const send = (o) => call('POST', `/profile/${profile.id}/result`, result(o));
  for (const m of MODES) { const r = await send({ mode: m.id }); assert.ok(r.ok && r.rewards.credits > 0, m.id); assert.ok(r.profile.career.modes.includes(m.id)); }
  assert.ok((await send({ mode: 'virus', lapTimes: [], bestLap: null })).ok);
  for (const o of [{ mode: 'virus', score: 500 }, { mode: 'stunt', score: 'lots' }, { mode: 'checkpoint', position: 5, totalCars: 5 }, { mode: 'checkpoint', timeLeft: 200 }, { mode: 'relay', legs: ['nibbin'] },
    { mode: 'relay', legs: ['nibbin', 'nibbin', 'velisk'] }, { mode: 'relay', legs: undefined }]) assert.equal((await send(o)).error, 'invalid_request', JSON.stringify(o));
  assert.equal((await send({ mode: 'relay', legs: ['nibbin', 'velisk', 'aurelion'] })).error, 'not_owned');
  assert.equal((await send({ mode: 'quickrace', carId: 'velisk' })).error, 'not_owned', 'loaners are for relays only');
  assert.equal((await send({ ...cupRace(CUPS[0], 0, 1), mode: 'virus' })).error, 'invalid_request', 'the wrong race type for a cup round');
  await send({ mode: 'stunt', score: 900 }); await send({ mode: 'stunt', score: 400 });
  assert.equal((await call('GET', '/leaderboard/alpine-pass?mode=stunt')).entries[0].score, 900);
});
