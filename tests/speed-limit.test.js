// The speed limit of 300 km/h: slower cars in the same order, and records from before it kept apart, never lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { CARS, RULES, effectiveStats } from '../shared/catalog.js';
import { MAX_SPEED } from '../shared/limits.js';
import { applyRaceResult, applyRoamResult, newProfile, normalizeProfile, siteBests, trackBests } from '../shared/progression.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FULL = { engine: 4, tyres: 4, nitro: 4, tank: 4 };
const result = (lap, o = {}) => ({ trackId: 'alpine-pass', mode: 'quickrace', difficulty: 'normal', carId: 'nibbin', position: 9, totalCars: 20, totalTime: lap * 3, bestLap: lap, lapTimes: [lap, lap, lap], coins: 0, allCoins: false, finished: true, ...o });
const now = (lap, o) => result(lap, { rules: RULES, ...o });
const trap = (score, o = {}) => ({ type: 'speedtrap', id: 'trap', score, stars: 2, ...o });

test('cars: fully upgraded they reach about 200 to 265 km/h, in the old order, and nitro has room below the limit', () => {
  const top = (c) => effectiveStats(c, FULL).topSpeed * 3.6;
  const all = CARS.map(top);
  assert.ok(Math.min(...all) >= 198 && Math.max(...all) <= 267, `${Math.min(...all)} to ${Math.max(...all)}`);
  for (const c of CARS.filter((x) => x.tier === 1)) assert.ok(top(c) <= 215, c.id);
  assert.ok(Math.max(...all) / 3.6 < MAX_SPEED - 5);
  const order = ['larkaby', 'nibbin', 'velisk', 'brackenby', 'lumeveer', 'bouldrun', 'dunestrel', 'halcyra', 'cindermaw', 'thundrake', 'zephyrane', 'obsidyne', 'aurenzen'];
  for (let i = 1; i < order.length; i++) assert.ok(top(CARS.find((c) => c.id === order[i])) > top(CARS.find((c) => c.id === order[i - 1])), `${order[i]} after ${order[i - 1]}`);
});

test('lap times: the first race under the limit sets a new best and the old one is kept, untouched, for good', () => {
  let p = applyRaceResult(newProfile('A'), result(39)).profile;
  assert.deepEqual(trackBests(p, 'alpine-pass'), { bestLap: null, bestTime: null, before: { bestLap: 39, bestTime: 117 } });
  let r = applyRaceResult(p, now(50)); p = r.profile;
  assert.equal(r.rewards.isLapRecord, true, 'slower than before, but the best under the limit');
  assert.deepEqual(trackBests(p, 'alpine-pass'), { bestLap: 50, bestTime: 150, before: { bestLap: 39, bestTime: 117 } });
  r = applyRaceResult(p, now(52)); assert.equal(r.rewards.isLapRecord, false); assert.equal(trackBests(r.profile, 'alpine-pass').bestLap, 50);
  // A page that was open during the change still sends old-style results.
  r = applyRaceResult(p, result(38)); assert.equal(r.rewards.isLapRecord, true);
  assert.deepEqual(trackBests(r.profile, 'alpine-pass'), { bestLap: 50, bestTime: 150, before: { bestLap: 38, bestTime: 114 } });
  assert.deepEqual(trackBests(newProfile('B'), 'alpine-pass'), { bestLap: null, bestTime: null, before: null });
  const fresh = applyRaceResult(newProfile('B'), now(50)).profile; assert.equal(trackBests(fresh, 'alpine-pass').before, null);
  assert.equal(trackBests(applyRaceResult(fresh, result(45)).profile, 'alpine-pass').before.bestLap, 45);
});

test('stars, places and coins are shared by both kinds of result', () => {
  const p = applyRaceResult(newProfile('A'), result(39, { position: 1, coins: 50 })).profile;
  const r = applyRaceResult(p, now(50, { position: 4, coins: 10 }));
  const { stars, bestPos, coins } = r.profile.trackResults['alpine-pass'];
  assert.deepEqual([stars, bestPos, coins, r.rewards.newStars], [3, 1, 50, 0]);
});

test('Valmora: bests start again under the limit, stars stay, and nothing is paid twice', () => {
  let p = applyRoamResult(newProfile('A'), trap(105, { stars: 3 })).profile;
  assert.deepEqual(siteBests(p, 'trap'), { best: null, before: 105 });
  let r = applyRoamResult(p, trap(70, { rules: RULES })); p = r.profile;
  assert.equal(r.rewards.isBest, true); assert.equal(r.rewards.newStars, 0); assert.equal(r.rewards.breakdown.stars, 0);
  assert.deepEqual(p.roam.sites.trap, { stars: 3, best: 70, bestBefore: 105, rules: RULES });
  r = applyRoamResult(p, trap(60, { rules: RULES })); assert.equal(r.rewards.isBest, false); assert.equal(r.profile.roam.sites.trap.best, 70);
  r = applyRoamResult(p, trap(110)); assert.deepEqual(siteBests(r.profile, 'trap'), { best: 70, before: 110 });
  // A street race already won once pays the repeat share, also the first time under the limit.
  const race = (o) => ({ type: 'race', id: 'r', score: 90, stars: 3, details: { position: 1 }, ...o });
  const first = applyRoamResult(newProfile('A'), race()); const again = applyRoamResult(first.profile, race({ rules: RULES, score: 120 }));
  assert.ok(again.rewards.breakdown.activity / 120 < first.rewards.breakdown.activity / 90); assert.equal(again.profile.roam.sites.r.best, 120);
});

test('server: separate boards and ghosts, tighter limits with the mark, old pages still accepted', async (t) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'alpenglow-limit-')); t.after(() => rm(dataDir, { recursive: true, force: true }));
  await mkdir(path.join(dataDir, 'leaderboards'), { recursive: true });
  const oldBoard = JSON.stringify({ quickrace: [{ profileId: 'x', name: 'Quick', carId: 'nibbin', bestLap: 30, totalTime: 95, laps: 3, date: '2026-12-28T00:00:00.000Z' }] });
  await writeFile(path.join(dataDir, 'leaderboards', 'alpine-pass.json'), oldBoard);
  const site = (id, type) => ({ id, type });
  const server = await createApp({ root, dataDir, roamMap: { sites: [site('trap', 'speedtrap'), site('station', 'pursuit')], regions: [], roads: [], places: [] } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); return new Promise((r) => server.close(r)); });
  const call = async (method, url, body) => (await fetch(`http://127.0.0.1:${server.address().port}/api${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  const { profile } = await call('POST', '/profile', { name: 'Ada' }); const at = `/profile/${profile.id}`;
  const file = path.join(dataDir, 'leaderboards', 'alpine-pass.json');

  assert.equal((await call('POST', `${at}/result`, now(50))).ok, true);
  assert.equal(await readFile(file, 'utf8'), oldBoard, 'the old board file is not touched');
  assert.deepEqual((await call('GET', '/leaderboard/alpine-pass?mode=quickrace&rules=2')).entries.map((e) => e.bestLap), [50]);
  assert.deepEqual((await call('GET', '/leaderboard/alpine-pass?mode=quickrace')).entries.map((e) => e.bestLap), [30]);
  assert.equal((await call('POST', `${at}/result`, now(25))).error, 'invalid_request', 'faster than the limit allows');
  assert.equal((await call('POST', `${at}/result`, result(25))).ok, true, 'from a page opened before the change');
  assert.equal((await call('POST', `${at}/result`, now(50, { rules: 3 }))).error, 'invalid_request');
  assert.equal((await call('GET', '/leaderboard/alpine-pass?rules=x')).error, 'invalid_request');

  const ghost = (lapTime, o) => ({ profileId: profile.id, carId: 'nibbin', color: '#ff5a36', lapTime, dt: 0.1, frames: [[0, 0], [5, 1]], ...o });
  assert.equal((await call('POST', '/ghost/alpine-pass', ghost(35))).saved, true);
  assert.equal((await call('POST', '/ghost/alpine-pass', ghost(48, { rules: 2 }))).saved, true);
  assert.equal((await call('GET', '/ghost/alpine-pass')).ghost.lapTime, 35);
  assert.equal((await call('GET', '/ghost/alpine-pass?rules=2')).ghost.lapTime, 48);

  assert.equal((await call('POST', `${at}/roam`, trap(105, { rules: 2 }))).error, 'invalid_request');
  assert.equal((await call('POST', `${at}/roam`, trap(83, { rules: 2 }))).ok, true);
  const chase = { type: 'pursuit', id: 'station', score: 600, stars: 1, rules: 2, details: { side: 'cop', caught: 1, total: 1, timeLeft: 10, duration: 100, escaped: false, difficulty: 'normal' } };
  assert.equal((await call('POST', `${at}/roam`, chase)).profile.roam.sites.station.best, 600, 'kept under its own place');
  assert.equal((await call('POST', `${at}/roam`, { ...chase, id: 'pursuit' })).profile.roam.sites['pursuit-cop'].best, 600);
});

test('loading an old save changes none of its records', () => {
  const p = applyRoamResult(applyRaceResult(newProfile('A'), result(39)).profile, trap(105)).profile;
  assert.deepEqual(normalizeProfile(p), p);
});
