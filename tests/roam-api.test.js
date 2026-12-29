import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { CARS, CUPS, DIFFICULTIES, ROAM_PAY, TAXI_CAR, TAXI_RANKS, getCar, taxiRankFor } from '../shared/catalog.js';
import { ACHIEVEMENTS } from '../shared/achievements.js';
import { applyRaceResult, applyRoamResult, isUnlocked, newProfile, normalizeProfile, roamStars, totalStars } from '../shared/progression.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAP = {
  sites: [{ id: 'trap-1', type: 'speedtrap' }, { id: 'drift-1', type: 'driftzone' }, { id: 'jump-1', type: 'jump' }, { id: 'race-1', type: 'race' }, { id: 'stadium', type: 'football' }, { id: 'pad-1', type: 'pad' }, { id: 'roll-1', type: 'jump', twist: 1 },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `find-${i}`, type: 'collectible' }))],
  regions: [{ id: 'high-alps' }], roads: [{ id: 'pass-road' }], places: [{ id: 'old-town' }], secrets: [{ id: 'sc-1' }],
};
const roam = (o) => ({ type: 'speedtrap', id: 'trap-1', score: 60, stars: 2, ...o });
const taxi = (o = {}, d = {}) => ({ type: 'taxi', id: 'taxi', score: 3000, stars: 2, ...o, details: { fares: 8, shiftTime: 360, lost: 1, ...d } });
const football = (goalsFor, goalsAgainst, d = {}, o = {}) => ({ type: 'football', id: 'stadium', score: goalsFor, stars: goalsFor > goalsAgainst ? 1 : 0, ...o,
  details: { goalsFor, goalsAgainst, won: goalsFor > goalsAgainst, size: 2, difficulty: 'normal', duration: 200, overtime: false, ...d } });
const race = (o = {}, position = 1) => ({ type: 'race', id: 'race-1', score: 90, stars: Math.max(0, 4 - position), ...o, details: { position, total: 8 } });
const pay = (p, r) => { const { profile, rewards } = applyRoamResult(p, r); assert.equal(profile.credits, p.credits + rewards.credits); return { profile, rewards }; };

// The shape version 1 wrote, with a cup in progress.
const V1 = () => ({
  version: 1, id: 'c'.repeat(32), name: 'Old Hand', credits: 7451, ownedCars: ['nibbin', 'velisk'], selectedCar: 'velisk', colors: { nibbin: '#ffd23f' },
  upgrades: { nibbin: { engine: 1, tyres: 0, nitro: 0, tank: 0 }, velisk: { engine: 0, tyres: 2, nitro: 0, tank: 0 } },
  trackResults: { 'smaragd-lakes': { bestPos: 1, bestLap: 36, bestTime: 113, stars: 3, coins: 60 }, 'blossom-hills': { bestPos: 17, bestLap: 43, bestTime: 140, stars: 0, coins: 34 } },
  cupResults: {}, cup: { cupId: 'firstlight', results: [{ trackId: 'smaragd-lakes', position: 1, totalCars: 20, carId: 'nibbin' }, { trackId: 'blossom-hills', position: 17, totalCars: 20, carId: 'nibbin' }] },
  settings: { master: 0.8, difficulty: 'normal', keys: null }, stats: { races: 7, wins: 1 }, recentResults: [{ id: 'x', rewards: { credits: 5 } }], recentPurchases: ['p1'],
});

test('old saves: everything is kept, only new fields are added, and repeating is harmless', () => {
  const old = V1(); const p = normalizeProfile(old);
  assert.deepEqual(old, V1(), 'input is not changed');
  const { roam: added, version, shortcuts, achievements, career, ...rest } = p; const { version: _, ...before } = V1();
  assert.deepEqual(rest, before);
  assert.equal(version, 3);
  const fresh = newProfile('x');
  assert.deepEqual({ added, shortcuts, achievements, career }, { added: fresh.roam, shortcuts: {}, achievements: {}, career: fresh.career });
  assert.deepEqual(normalizeProfile(p), p);
  assert.equal(normalizeProfile({ ...p, roam: { sites: { a: { stars: 1, best: 2 } }, taxi: { bestShift: 9 } } }).roam.taxi.bestShift, 9);
});

test('old saves: the cup in progress can be finished', () => {
  const { profile, rewards } = applyRaceResult(normalizeProfile(V1()), { trackId: 'alpine-pass', mode: 'championship', cupId: 'firstlight', difficulty: 'normal',
    carId: 'velisk', position: 1, totalCars: 20, totalTime: 150, bestLap: 49, lapTimes: [51, 50, 49], coins: 10, allCoins: false, finished: true });
  assert.equal(rewards.cup.complete, true);
  assert.ok(profile.cupResults.firstlight);
});

test('version 1 content is unchanged for the player: ids, prices, unlock levels, payouts', () => {
  const prices = { nibbin: 0, tarnhopper: 4500, velisk: 6000, drifthorn: 11000, bouldrun: 12500, lumeveer: 14500, halcyra: 25000, fjellwyn: 28500, cindermaw: 32000, quillonix: 49000, zephyrane: 58000, aurenzen: 78000 };
  for (const [id, price] of Object.entries(prices)) assert.equal(getCar(id).price, price, id);
  assert.equal(CARS[0].id, 'nibbin');
  const at = (stars) => ({ ...newProfile('A'), trackResults: { t: { stars } } });
  assert.deepEqual(CUPS[0].trackIds, ['smaragd-lakes', 'blossom-hills', 'alpine-pass']);
  assert.ok(isUnlocked({ ...at(3), cupResults: { firstlight: { bestPos: 6, completed: 1 } } }, 'cup', 'coldwater'));
  for (const [car, stars] of Object.entries({ drifthorn: 3, halcyra: 9, quillonix: 15 })) assert.ok(isUnlocked(at(stars), 'car', car), car);
  assert.deepEqual(DIFFICULTIES.map((d) => d.id), ['beginner', 'easy', 'normal', 'hard', 'expert', 'legend']);
  for (const [id, payout] of Object.entries({ easy: 0.85, normal: 1, hard: 1.3 })) assert.equal(DIFFICULTIES.find((d) => d.id === id).payout, payout);
  assert.equal(getCar(TAXI_CAR).body, 'cab');
});

test('sites: new stars pay once, repeats pay a token, bests only improve', () => {
  const a = pay(newProfile('A'), roam());
  assert.equal(a.rewards.credits, 2 * ROAM_PAY.star);
  const b = pay(a.profile, roam({ score: 50, stars: 1 }));
  assert.equal(b.rewards.credits, ROAM_PAY.repeat);
  assert.deepEqual(b.profile.roam.sites['trap-1'], { stars: 2, best: 60 });
  const c = pay(b.profile, roam({ score: 80, stars: 3 }));
  assert.equal(c.rewards.credits, ROAM_PAY.star); assert.equal(c.rewards.isBest, true);
  const r1 = pay(c.profile, race({ score: 90 }, 2)); const r2 = pay(r1.profile, race({ score: 95 }, 1)); const r3 = pay(r2.profile, race({ score: 80 }, 3));
  assert.equal(r2.profile.roam.sites['race-1'].best, 90); // slower: the old time stays
  assert.deepEqual(r3.profile.roam.sites['race-1'], { stars: 3, best: 80 });
  assert.equal(roamStars(r3.profile), 6); assert.equal(totalStars(r3.profile), 0, 'roam stars do not open the career');
});

test('collectibles and discoveries pay once ever; every tenth find adds a bonus', () => {
  let p = newProfile('A');
  for (let i = 0; i < 10; i++) { const r = pay(p, { type: 'collectible', id: `find-${i}` }); p = r.profile; assert.equal(r.rewards.breakdown.bonus, i === 9 ? ROAM_PAY.collectibleSet : 0); }
  const again = pay(p, { type: 'collectible', id: 'find-3', resultId: 'other' });
  assert.equal(again.rewards.credits, 0); assert.equal(again.rewards.alreadyClaimed, true);
  for (const kind of ['road', 'place', 'region']) assert.equal(pay(p, { type: 'discover', id: `${kind}:x` }).rewards.credits, ROAM_PAY.discover[kind]);
});

test('a repeated resultId is paid once, even after many others', () => {
  let { profile: p, rewards } = pay(newProfile('A'), taxi({ resultId: 'shift' }));
  for (let i = 0; i < 20; i++) p = pay(p, roam({ resultId: `r${i}` })).profile;
  const again = applyRoamResult(p, taxi({ resultId: 'shift' }));
  assert.equal(again.rewards.duplicate, true); assert.equal(again.rewards.credits, rewards.credits);
  assert.deepEqual(again.profile, p);
});

test('taxi: pay is capped, the best shift only rises, ranks go up and add a bonus', () => {
  const p = newProfile('A');
  const huge = pay(p, taxi({ score: 1e6 }, { fares: 100, shiftTime: 7200 }));
  assert.ok(huge.rewards.credits - huge.rewards.breakdown.achievements <= ROAM_PAY.taxi.maxPerShift);
  assert.ok(pay(p, taxi({ score: 12000 }, { shiftTime: 60 })).rewards.credits <= 60 * ROAM_PAY.taxi.maxPerSecond);
  const worse = pay(huge.profile, taxi({ score: 10 }));
  assert.equal(worse.profile.roam.taxi.bestShift, 1e6); assert.equal(worse.rewards.isBest, false);
  const ranked = pay(p, taxi({}, { fares: 10 }));
  assert.equal(ranked.rewards.taxi.rankUp, true); assert.equal(ranked.rewards.unlocks[0].kind, 'taxiRank'); assert.equal(ranked.rewards.breakdown.bonus, 0);
  assert.ok(pay(ranked.profile, taxi()).rewards.breakdown.bonus > 0);
  assert.equal(taxiRankFor(0), 0); assert.equal(taxiRankFor(1e6), TAXI_RANKS.length - 1);
});

test('balance: no roam activity can outrun racing', () => {
  const claimed = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, {}])); // achievements pay once, so they are no income
  // A first-tier win pays about 1300 credits for some 170 s including loading and countdown.
  const win = applyRaceResult({ ...newProfile('A'), achievements: claimed, trackResults: { 'alpine-pass': { stars: 3 } } }, { trackId: 'alpine-pass', mode: 'quickrace', difficulty: 'normal',
    carId: 'nibbin', position: 1, totalCars: 20, totalTime: 150, bestLap: 49, lapTimes: [51, 50, 49], coins: 50, allCoins: false, finished: true }).rewards.credits;
  const perSecond = win / 170;
  const top = { ...newProfile('A'), achievements: claimed, roam: { ...newProfile('A').roam, taxi: { bestShift: 0, totalFares: 999, totalEarned: 0, shifts: 9, rank: TAXI_RANKS.length - 1 } } };
  for (const shiftTime of [180, 360, 600, 1200]) {
    const rookie = pay({ ...newProfile('A'), achievements: claimed }, taxi({ score: 1e5 }, { fares: 70, shiftTime })).rewards.credits / shiftTime;
    assert.ok(rookie <= perSecond * 1.1, `rookie taxi ${rookie}/s against ${perSecond}/s`);
    assert.ok(pay(top, taxi({ score: 1e5 }, { fares: 70, shiftTime })).rewards.credits / shiftTime <= perSecond * 1.4);
  }
  const seen = pay(newProfile('A'), race()).profile;
  assert.ok(pay(seen, race({ score: 200 })).rewards.credits / 200 < perSecond);
  for (const size of [1, 2, 3]) assert.ok(pay(top, football(9, 0, { size })).rewards.breakdown.activity / 190 < perSecond, 'football');
});

test('football: wins pay most, everything is capped, and matches are counted', () => {
  const p = newProfile('A');
  const [win, draw, loss] = [football(3, 1), football(2, 2), football(1, 3)].map((r) => pay(p, r));
  assert.ok(win.rewards.breakdown.activity > draw.rewards.breakdown.activity && draw.rewards.breakdown.activity > loss.rewards.breakdown.activity && loss.rewards.credits > 0);
  assert.ok(pay(p, football(60, 0, { size: 3, difficulty: 'legend' })).rewards.breakdown.activity <= ROAM_PAY.football.maxPerMatch);
  assert.deepEqual([win.profile.career.footballPlayed, win.profile.career.footballWins, win.profile.career.footballGoals], [1, 1, 3]);
  assert.equal(loss.profile.career.footballWins, 0);
  assert.equal(win.profile.roam.sites.stadium.best, 3);
});

const chase = (d = {}, o = {}) => ({ type: 'pursuit', id: 'pursuit', score: 60, stars: 1, ...o,
  details: { side: 'cop', caught: 3, total: 3, timeLeft: 40, duration: 140, escaped: false, difficulty: 'normal', ...d } });

test('cops and robbers: both sides pay, losing pays less, and short rounds cannot be farmed', () => {
  const p = { ...newProfile('A'), achievements: Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, {}])) };
  const paid = (r) => pay(p, r).rewards.breakdown.activity;
  const robber = (d) => chase({ side: 'robber', caught: 0, timeLeft: 0, duration: 180, ...d });
  assert.ok(paid(chase()) > paid(chase({ caught: 2, timeLeft: 0, duration: 180 }))); assert.ok(paid(chase({ caught: 0 }, { stars: 0 })) === 0);
  assert.ok(paid(robber({ escaped: true })) > paid(robber({ caught: 1, timeLeft: 90, duration: 90 }))); assert.ok(paid(robber({ caught: 1, timeLeft: 90, duration: 90 })) > 0);
  const win = 1260 / 170; // credits per second of a first-cup win
  for (const difficulty of DIFFICULTIES) for (const total of [1, 6]) for (const duration of [3, 30, 180]) {
    const per = paid(chase({ caught: total, total, duration, difficulty: difficulty.id })) / duration;
    assert.ok(per <= win * difficulty.payout, `${difficulty.id}, ${total} cars in ${duration} s pays ${per}/s`);
  }
  const { career } = pay(p, chase()).profile; assert.deepEqual([career.arrests, career.copWins, career.robberWins], [3, 1, 0]);
  assert.equal(pay(p, robber({ escaped: true, difficulty: 'hard' })).profile.career.hardEscapes, 1);
  assert.equal(pay(p, robber({ escaped: true })).profile.career.hardEscapes, 0);
});

let server, dataDir, base;
before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'alpenglow-roam-'));
  server = await createApp({ root, dataDir, roamMap: MAP });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); await rm(dataDir, { recursive: true, force: true }); });
const call = async (method, url, body) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const create = async (name) => (await call('POST', '/profile', { name })).profile;

test('api: roam results are paid, saved, and paid once', async () => {
  const p = await create('Ada'); const url = `/profile/${p.id}/roam`;
  const [a, b] = await Promise.all([call('POST', url, roam({ resultId: 'q', credits: 1e6 })), call('POST', url, roam({ resultId: 'q' }))]);
  assert.equal([a, b].filter((r) => r.rewards.duplicate).length, 1);
  const now = (await call('GET', `/profile/${p.id}`)).profile;
  assert.equal(now.credits, p.credits + 240);
  assert.equal((await call('POST', url, { type: 'discover', id: 'place:old-town', details: {} })).rewards.credits, ROAM_PAY.discover.place);
  assert.equal((await call('POST', url, { type: 'discover', id: 'secret:sc-1', score: 1, stars: 0 })).rewards.credits, ROAM_PAY.discover.secret);
  assert.equal((await call('POST', `/profile/${'d'.repeat(32)}/roam`, roam())).status, 404);
});

test('api: impossible roam results are refused', async () => {
  const p = await create('Bo');
  for (const r of [roam({ type: 'x' }), roam({ type: '__proto__' }), roam({ id: 'nope' }), roam({ id: 'jump-1' }), roam({ score: 400 }), roam({ score: 'fast' }), roam({ stars: 4 }), roam({ resultId: '../x' }),
    football(3, 1, {}, { score: 9 }), football(3, 1, {}, { stars: 3 }), football(1, 2, {}, { stars: 1 }), football(3, 1, { duration: 20 }), football(3, 1, { size: 4 }), football(3, 1, { difficulty: 'x' }), football(99, 0),
    chase({ side: 'both' }), chase({ caught: 4 }), chase({ total: 9 }), chase({ caught: 2 }, { stars: 2 }), chase({ caught: 0 }), chase({ duration: undefined }), chase({ difficulty: 'x' }), chase({ side: 'robber', caught: 1, escaped: true }), chase({ side: 'robber', caught: 1 }, { stars: 1 }),
    { type: 'pad', id: 'pad-1' }, { type: 'collectible', id: 'trap-1' }, { type: 'discover', id: 'old-town' }, { type: 'discover', id: 'place:atlantis' }, { type: 'discover', id: ['place:old-town'] },
    race({ stars: 3 }, 2), race({ score: 1 }), { ...race(), details: {} },
    taxi({ score: 12001 }), taxi({}, { fares: 61 }), taxi({}, { shiftTime: 1e5 }), taxi({}, { fares: 1.5 }), taxi({ score: -1 }), { ...taxi(), details: 'x' }]) {
    assert.equal((await call('POST', `/profile/${p.id}/roam`, r)).status, 400, JSON.stringify(r));
  }
  assert.equal((await call('GET', `/profile/${p.id}`)).profile.credits, p.credits);
});

test('api: taxi leaderboard keeps each best shift and hides profile ids', async () => {
  const a = await create('Ann'); const b = await create('Ben');
  for (const [p, score] of [[a, 2000], [b, 5000], [b, 100]]) await call('POST', `/profile/${p.id}/roam`, taxi({ score }));
  const r = await call('GET', `/leaderboard/taxi?profile=${a.id}`);
  assert.deepEqual(r.entries.map((e) => [e.position, e.name, e.score, e.isYou]), [[1, 'Ben', 5000, false], [2, 'Ann', 2000, true]]);
  assert.ok(!JSON.stringify(r).includes(b.id));
});

test('api: last position is saved without touching the rest of the roam data', async () => {
  const p = await create('Cy'); await call('POST', `/profile/${p.id}/roam`, roam());
  const r = await call('PUT', `/profile/${p.id}/settings`, { roam: { lastPos: { x: 12, z: -40, heading: 1 }, sites: {} } });
  assert.deepEqual(r.profile.roam.lastPos, { x: 12, z: -40, heading: 1 });
  assert.equal(r.profile.roam.sites['trap-1'].stars, 2);
  assert.equal((await call('PUT', `/profile/${p.id}/settings`, { roam: { lastPos: { x: 'a', z: 0 } } })).status, 400);
  assert.equal((await call('PUT', `/profile/${p.id}/settings`, { settings: { difficulty: 'nightmare' } })).status, 400);
  assert.equal((await call('PUT', `/profile/${p.id}/settings`, { settings: { difficulty: 'legend' } })).status, 200);
});

test('api: a version 1 file on disk loads complete, and reading does not rewrite it', async () => {
  const file = path.join(dataDir, 'profiles', `${V1().id}.json`); const text = JSON.stringify(V1());
  await writeFile(file, text);
  const { profile } = await call('GET', `/profile/${V1().id}`);
  assert.deepEqual(profile, normalizeProfile(V1()));
  assert.equal(await readFile(file, 'utf8'), text);
  const next = (await call('POST', `/profile/${V1().id}/roam`, roam())).profile;
  assert.equal(next.credits, 7451 + 240 + 300); // the old win counts for the first achievement
  assert.deepEqual(Object.keys(next.achievements), ['first-win']); assert.equal(next.cup.results.length, 2);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).version, 3);
});

test('api: a landed barrel-roll jump counts as a roll; the server decides which ramps are', async () => {
  const p = await create('Di'); const jump = (id) => ({ type: 'jump', id, score: 60, stars: 1, details: { roll: true } });
  assert.equal((await call('POST', `/profile/${p.id}/roam`, jump('jump-1'))).profile.career.rolls, 0);
  assert.equal((await call('POST', `/profile/${p.id}/roam`, jump('roll-1'))).profile.career.rolls, 1);
});

test('api: a chase is accepted, and a profile from before it gains the counters', async () => {
  const p = await create('Eve'); const r = await call('POST', `/profile/${p.id}/roam`, chase());
  assert.equal(r.status, 200); assert.equal(r.profile.career.arrests, 3); assert.equal(r.profile.roam.sites['pursuit-cop'].stars, 1);
  const { arrests, copWins, robberWins, hardEscapes, ...career } = newProfile('x').career;
  assert.equal(normalizeProfile({ ...newProfile('x'), career }).career.arrests, 0);
});
