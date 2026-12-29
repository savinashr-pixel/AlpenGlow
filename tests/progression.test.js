import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS, CUPS, DIFFICULTIES, MODES, UPGRADES, effectiveStats, getCar, getMode, upgradeCost } from '../shared/catalog.js';
import { MAX_CREDITS } from '../shared/progression.js';
import { ACHIEVEMENTS } from '../shared/achievements.js';
import {
  applyRaceResult, buyCar, buyUpgrade, cupStandings, isUnlocked, newProfile, starsFor, starsNeeded, totalStars,
} from '../shared/progression.js';
import { TRACKS } from '../shared/tracks.js';

const result = (o = {}) => ({
  trackId: 'alpine-pass', mode: 'quickrace', difficulty: 'normal', carId: 'nibbin', position: 8, totalCars: 20,
  totalTime: 200, bestLap: 65, lapTimes: [70, 65, 65], coins: 25, allCoins: false, finished: true, ...o,
});
const field = (position, rivalOrder = [...Array(19).keys()]) => {
  const names = rivalOrder.map((i) => `Rival ${i}`);
  names.splice(position - 1, 0, null);
  return names.map((n, i) => ({ name: n ?? 'Me', carId: 'velisk', isPlayer: n === null, place: i + 1 }));
};
const race = (p, o) => applyRaceResult(p, result(o)).profile;

test('catalog: ids are unique and stats are in the agreed ranges', () => {
  assert.equal(CARS.length, 30);
  assert.equal(CARS.filter((c) => c.special).length, 6);
  for (const list of [CARS, CUPS, MODES, DIFFICULTIES]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  const ranges = { topSpeed: [62, 95], accel: [14, 26], handling: [0, 1], grip: [0, 1], nitro: [1, 6], fuel: [30, 120] };
  const bodies = ['coupe', 'hatch', 'muscle', 'wedge', 'rally', 'gt', 'proto', 'suv', 'pickup', 'buggy', 'roadster', 'van', 'cab', 'firn', 'shell', 'stream', 'comet', 'manta', 'crown',
    'notch', 'estate', 'stealth', 'dune', 'tourer', 'lodge', 'blower', 'speedster', 'hauler', 'finback', 'halo'];
  assert.equal(new Set(CARS.map((c) => c.body)).size, CARS.length, 'every car has a shape of its own');
  for (const c of CARS) {
    assert.ok(bodies.includes(c.body) && [1, 2, 3, 4].includes(c.tier) && c.colors.length >= 3, c.id);
    for (const [k, [lo, hi]] of Object.entries(ranges)) assert.ok(c.stats[k] >= lo && c.stats[k] <= hi, `${c.id}.${k}`);
  }
  assert.deepEqual(MODES.map((m) => m.id).sort(), ['championship', 'checkpoint', 'duel', 'elimination', 'endurance', 'lapdash', 'quickrace', 'relay', 'stunt', 'timetrial', 'virus']);
});

test('catalog: cups use real tracks, every track is in a cup, bosses drive real cars', () => {
  const ids = new Set(TRACKS.map((t) => t.id));
  const used = new Set(CUPS.flatMap((c) => c.trackIds));
  for (const id of used) assert.ok(ids.has(id), `cup track ${id} is missing from TRACKS`);
  for (const id of ids) assert.ok(used.has(id), `${id} is in no cup, so it can never unlock`);
  for (const c of CUPS) assert.ok(getCar(c.boss.carId), c.id);
});

test('effectiveStats improves with every level, stays in bounds and leaves the car alone', () => {
  for (const c of CARS) {
    const before = structuredClone(c);
    let prev = effectiveStats(c, {});
    assert.deepEqual(prev, c.stats);
    for (let l = 1; l <= 4; l++) {
      const s = effectiveStats(c, { engine: l, tyres: l, nitro: l, tank: l });
      assert.ok(s.topSpeed > prev.topSpeed && s.accel > prev.accel && s.nitro > prev.nitro && s.fuel > prev.fuel);
      assert.ok(s.grip >= prev.grip && s.grip <= 1 && s.handling >= prev.handling && s.handling <= 1);
      prev = s;
    }
    assert.deepEqual(c, before);
  }
});

test('results update records without changing the input', () => {
  const p = newProfile('Ada'); const copy = structuredClone(p);
  const { profile, rewards } = applyRaceResult(p, result({ position: 2 }));
  assert.deepEqual(p, copy);
  assert.equal(profile.credits, p.credits + rewards.credits);
  assert.deepEqual(profile.trackResults['alpine-pass'], { bestPos: 2, bestLap: 65, bestTime: 200, stars: 2, coins: 25 });
  const worse = race(profile, { position: 9, bestLap: 80, totalTime: 300, coins: 3 });
  assert.deepEqual(worse.trackResults['alpine-pass'], profile.trackResults['alpine-pass']);
});

test('stars follow the place and are paid only once', () => {
  assert.deepEqual([1, 2, 3, 4, 6, 7].map((position) => starsFor(result({ position }))), [3, 2, 2, 1, 1, 0]);
  assert.equal(starsFor(result({ position: 1, finished: false })), 0);
  assert.equal(starsFor(result({ position: 1, totalCars: 1, mode: 'timetrial' })), 0);
  assert.equal(starsFor(result({ position: 2, totalCars: 2, mode: 'duel' })), 0);
  assert.equal(starsFor(result({ position: 3, totalCars: 12, mode: 'elimination', finished: false })), 2);
  const a = applyRaceResult(newProfile('A'), result({ position: 1 }));
  const b = applyRaceResult(a.profile, result({ position: 1 }));
  assert.equal(a.rewards.newStars, 3); assert.equal(b.rewards.newStars, 0);
  assert.ok(b.rewards.credits < a.rewards.credits);
});

test('a repeated resultId is not paid twice', () => {
  const a = applyRaceResult(newProfile('A'), result({ resultId: 'r1' }));
  const b = applyRaceResult(a.profile, result({ resultId: 'r1' }));
  assert.equal(b.rewards.duplicate, true);
  assert.equal(b.rewards.credits, a.rewards.credits);
  assert.deepEqual(b.profile, a.profile);
});

test('better places pay more in every mode', () => {
  for (const { id, rules } of MODES.filter((m) => m.rules.opponents)) {
    let last = Infinity;
    for (let position = 1; position <= rules.opponents + 1; position++) {
      const { credits } = applyRaceResult(newProfile('A'), result({ mode: id, position, totalCars: rules.opponents + 1 })).rewards;
      assert.ok(credits > 0 && credits < last, `${id} P${position}`);
      last = credits;
    }
  }
});

test('unlocks: reported once, when the stars are reached', () => {
  let p = newProfile('A');
  assert.equal(isUnlocked(p, 'cup', 'coldwater'), false);
  assert.equal(starsNeeded(p, 'cup', 'coldwater'), 3);
  assert.equal(isUnlocked(p, 'track', 'glacier-run'), false);
  assert.equal(isUnlocked(p, 'cup', 'nope'), false);
  assert.equal(isUnlocked(applyRaceResult(p, result({ position: 1 })).profile, 'cup', 'coldwater'), false, 'stars alone are not enough');
  p.cup = { cupId: 'firstlight', results: CUPS[0].trackIds.slice(0, 2).map((trackId) => ({ trackId, position: 1, totalCars: 20, carId: 'nibbin' })) };
  const last = result({ position: 1, mode: 'championship', cupId: 'firstlight', trackId: 'alpine-pass' });
  const a = applyRaceResult(p, last);
  assert.ok(a.rewards.unlocks.some((u) => u.kind === 'cup' && u.id === 'coldwater'));
  assert.ok(a.rewards.unlocks.some((u) => u.kind === 'track' && u.id === 'glacier-run'));
  assert.ok(a.rewards.unlocks.some((u) => u.kind === 'car' && u.id === 'drifthorn'));
  assert.ok(!a.rewards.unlocks.some((u) => u.id === 'goldenroad' || u.id === 'tulip-polder'));
  assert.deepEqual(applyRaceResult(a.profile, result({ position: 1 })).rewards.unlocks, []);
});

test('buying: price, ownership, locks and limits', () => {
  const p = newProfile('A');
  assert.equal(buyCar(p, 'tarnhopper').error, 'not_enough_credits');
  assert.equal(buyCar(p, 'nibbin').error, 'already_owned');
  assert.equal(buyCar({ ...p, credits: 1e6 }, 'aurenzen').error, 'locked');
  for (const id of ['nope', undefined, '__proto__']) assert.equal(buyCar(p, id).error, 'unknown_item');
  const rich = { ...p, credits: 100000 };
  const car = buyCar(rich, 'tarnhopper');
  assert.equal(car.profile.credits, 100000 - 4500);
  assert.equal(car.profile.selectedCar, 'tarnhopper');
  assert.equal(rich.ownedCars.length, 1);
  assert.equal(buyUpgrade(rich, 'velisk', 'engine').error, 'not_owned');
  for (const k of ['wings', 'constructor', '__proto__']) assert.equal(buyUpgrade(rich, 'nibbin', k).error, 'unknown_item');
  let q = rich;
  for (let l = 1; l <= 4; l++) {
    const r = buyUpgrade(q, 'nibbin', 'engine');
    assert.equal(r.profile.credits, q.credits - upgradeCost('nibbin', 'engine', l));
    q = r.profile;
  }
  assert.equal(q.upgrades.nibbin.engine, 4);
  assert.equal(buyUpgrade(q, 'nibbin', 'engine').error, 'max_level');
});

test('cup standings add points by driver and break ties by wins', () => {
  const t = cupStandings([
    { standings: [{ name: 'Me', isPlayer: true, place: 1 }, { name: 'B', place: 2 }, { name: 'C', place: 3 }] },
    { standings: [{ name: 'B', place: 1 }, { name: 'C', place: 2 }, { name: 'Me', isPlayer: true, place: 3 }] },
  ]);
  assert.deepEqual(t.map((r) => [r.name, r.points, r.place]), [['B', 45, 1], ['Me', 42, 2], ['C', 37, 3]]);
});

test('a cup is raced in order, pays its prize, and repeats pay less', () => {
  const cup = CUPS[0];
  const run = (p) => cup.trackIds.reduce(({ profile }, trackId) =>
    applyRaceResult(profile, result({ mode: 'championship', cupId: cup.id, trackId, position: 1, standings: field(1) })), { profile: p });
  const start = newProfile('A');
  // Skipping ahead still pays for the race but does not count for the cup.
  const skip = applyRaceResult(start, result({ mode: 'championship', cupId: cup.id, trackId: cup.trackIds[2], position: 1, standings: field(1) }));
  assert.equal(skip.rewards.cup, null); assert.equal(skip.profile.cup, null);
  const first = run(start);
  assert.equal(first.rewards.cup.complete, true);
  assert.equal(first.rewards.cup.position, 1);
  assert.equal(first.rewards.cup.prize, cup.prize);
  assert.equal(first.profile.cup, null);
  assert.deepEqual(first.profile.cupResults[cup.id], { bestPos: 1, completed: 1 });
  assert.equal(run(first.profile).rewards.cup.prize, cup.prize * 0.25);
});

test('restarting a cup from its first race drops the old progress', () => {
  const cup = CUPS[0];
  const go = (p, i) => applyRaceResult(p, result({ mode: 'championship', cupId: cup.id, trackId: cup.trackIds[i], position: 5, standings: field(5) })).profile;
  let p = go(go(newProfile('A'), 0), 1);
  assert.equal(p.cup.results.length, 2);
  p = go(p, 0);
  assert.equal(p.cup.results.length, 1);
});

test('economy: first upgrade after 1-2 races, next car after 4-6', () => {
  const cheapest = Math.min(...Object.keys(UPGRADES).map((k) => upgradeCost('nibbin', k, 1)));
  const engine = upgradeCost('nibbin', 'engine', 1);
  const nextCar = Math.min(...CARS.filter((c) => c.price > 0).map((c) => c.price));
  const tracks = CUPS[0].trackIds;
  const until = (price, o) => { let p = newProfile('A'), n = 0; while (p.credits < price) { p = race(p, { trackId: tracks[n % 3], ...o }); n++; } return n; };
  // Even last place on easy with no coins gets a first upgrade in two races.
  assert.ok(until(cheapest, { position: 20, coins: 0, difficulty: 'easy' }) <= 2);
  assert.ok(until(engine, { position: 10, coins: 15 }) <= 2);
  // A typical new player: middle of the field, a realistic coin count, and one upgrade bought on the way.
  for (const position of [4, 6, 8, 10]) {
    const n = until(nextCar + engine, { position, coins: 40 });
    assert.ok(n >= 4 && n <= 6, `P${position} took ${n} races`);
  }
});

test('no dead ends: podiums alone open everything, and even last place can always earn', () => {
  let p = newProfile('A');
  for (const cup of CUPS) {
    assert.ok(isUnlocked(p, 'cup', cup.id), `${cup.id} stuck at ${totalStars(p)} stars`);
    cup.trackIds.forEach((trackId, i) => { p = race(p, { trackId, position: 3, difficulty: 'beginner', mode: cup.modes[i], cupId: cup.id, standings: field(3) }); });
    assert.equal(p.cupResults[cup.id]?.bestPos <= 6, true, cup.id);
  }
  for (const c of CARS) assert.equal(isUnlocked(p, 'car', c.id), !c.special, c.id);
  const worst = applyRaceResult(newProfile('B'), result({ finished: false, position: 20, coins: 0, lapTimes: [], bestLap: null, difficulty: 'easy' }));
  assert.ok(worst.rewards.credits > 0);
});

test('checkpoint races give stars for time left; solo races are never wins or placings', () => {
  const check = (o) => result({ mode: 'checkpoint', position: 1, totalCars: 1, timeLimit: 100, timeLeft: 0, ...o });
  assert.deepEqual([0, 6, 15, 90].map((timeLeft) => starsFor(check({ timeLeft }))), [1, 2, 3, 3]);
  assert.equal(starsFor(check({ finished: false, timeLeft: 50 })), 0);
  const { profile } = applyRaceResult(newProfile('A'), check({ timeLeft: 20 }));
  assert.equal(profile.stats.wins, 0); assert.equal(profile.trackResults['alpine-pass'].bestPos, null);
});

test('lap records ignore Frostbite, where frozen cars get a boost', () => {
  const p = race(newProfile('A'), { mode: 'virus', totalCars: 12, bestLap: 40, lapTimes: [40] });
  assert.equal(p.trackResults['alpine-pass'].bestLap, null);
});

test('race pay stays balanced: no race type pays far more per minute than a plain race', () => {
  const seen = { ...newProfile('A'), trackResults: { 'alpine-pass': { stars: 3, bestLap: 1 } }, achievements: Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, {}])) };
  const lap = 45, start = 20; // seconds per lap; loading and countdown
  const perSecond = (id, position) => {
    const { rules } = getMode(id);
    const time = rules.timeLimit ?? (rules.laps ?? 3 * rules.lapsMul) * lap;
    const o = rules.solo ? { position: 1, totalCars: 1, timeLimit: 100, timeLeft: 20 } : { position, totalCars: rules.opponents + 1 };
    return applyRaceResult(seen, result({ mode: id, coins: 0, ...o })).rewards.credits / (time + start);
  };
  const plain = perSecond('quickrace', 1);
  // Time trials pay little on purpose: they can be repeated without any rival or risk.
  for (const m of MODES.filter((x) => x.id !== 'timetrial')) { const x = perSecond(m.id, 1) / plain; assert.ok(x > 0.45 && x < 1.3, `${m.id} pays ${x.toFixed(2)} times a plain race`); }
});

test('credits: the cap stops gains but never cuts a balance, and no single race comes near it', () => {
  for (const credits of [MAX_CREDITS, MAX_CREDITS + 5e6]) assert.equal(race({ ...newProfile('A'), credits }, { position: 1 }).credits, credits);
  assert.equal(race({ ...newProfile('A'), credits: MAX_CREDITS - 1 }, { position: 1 }).credits, MAX_CREDITS);
  const p = newProfile('A'); CUPS.forEach((c) => { p.cupResults[c.id] = { bestPos: 1, completed: 1 }; });
  for (const t of TRACKS) p.trackResults[t.id] = { stars: 3 };
  p.achievements = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, {}]));
  const best = Math.max(...TRACKS.flatMap((t) => MODES.map((m) => applyRaceResult(p, result({ trackId: t.id, mode: m.id, difficulty: 'legend', position: 1, totalCars: m.rules.solo ? 1 : 20, timeLimit: 100, timeLeft: 90, coins: 1000, allCoins: true })).rewards.credits)));
  assert.ok(best < 20000, `one race paid ${best}`);
});
