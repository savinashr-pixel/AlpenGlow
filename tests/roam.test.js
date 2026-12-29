// Free-roam activities, driven by scripts in Node: roads, traffic, taxi, races, sites and car football.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../shared/roam/map.js';
import { CARS, RULES, effectiveStats } from '../shared/catalog.js';
import { MAX_SPEED } from '../shared/limits.js';
import { createRoam } from '../public/js/physics/roam.js';
import { createActivities } from '../public/js/roam/index.js';
import { createFakeMap } from '../public/js/roam/fakemap.js';
import { createNetwork } from '../public/js/roam/network.js';
import { createNavigator, createTracker, pointAt } from '../public/js/roam/navigation.js';
import { createTraffic } from '../public/js/roam/traffic.js';
import { racePlan, RACE_LEVELS } from '../public/js/roam/streetrace.js';
import { createSites } from '../public/js/roam/sites.js';
import { TAXI_LEVELS } from '../public/js/roam/taxi.js';
import { FOOTBALL_LEVELS } from '../public/js/roam/football.js';
import { createArena } from '../public/js/roam/arena.js';
import { PURSUIT_LEVELS, PURSUIT_RULES } from '../public/js/roam/pursuit.js';
import { createPilot } from '../public/js/roam/pilot.js';
import { cleanRoamResult, loadRoamFacts } from '../server/validate.js';

const { ROAM } = map, DT = 1 / 60, net = createNetwork(map), nav = createNavigator(net);
const LEVELS = ['beginner', 'easy', 'normal', 'hard', 'expert', 'legend'];
function visit(opts = {}) {
  const car = CARS[0], roam = createRoam({ map, player: { carId: car.id, stats: car.stats, color: '#fff' }, seed: opts.seed ?? 1 }), act = createActivities({ map, roam, seed: 1, ...opts });
  return { roam, act, S: act.state, P: roam.state.player, step(input = {}) { roam.step(DT, input); act.step(DT); return act.state.events; } };
}
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Puts the car down somewhere, standing still. */
const put = (v, p, heading = p.heading ?? 0) => { v.roam.teleport(p.x, p.z, heading); v.step(); };

test('every taxi stop can be reached from every other, along roads', () => {
  const stops = ROAM.taxiStops; assert.ok(stops.length >= 40);
  for (const a of stops) for (const b of stops) if (a !== b) {
    const r = nav.route(a, b, { heading: a.heading }); assert.ok(r, `${a.id} -> ${b.id}`);
    assert.ok(r.length >= far(a, b) - 25 && Number.isFinite(r.time), `${a.id} -> ${b.id}: ${r.length}`);
    assert.ok(far(r.points.at(-1), b) < 12, `${b.id} is off its road`);
  }
});

test('a route never runs to a junction and back again', () => {
  for (const a of ROAM.taxiStops) for (const b of ROAM.taxiStops.slice(0, 12)) if (a !== b) {
    const p = nav.route(a, b, { heading: a.heading }).points; let turns = 0;
    for (let i = 1; i < p.length - 1; i++) { const ax = p[i].x - p[i - 1].x, az = p[i].z - p[i - 1].z, bx = p[i + 1].x - p[i].x, bz = p[i + 1].z - p[i].z; if ((ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz)) < -0.95) turns++; }
    assert.equal(turns, 0, `${a.id} -> ${b.id}`);
  }
});

test('one-way streets are respected and a tracker follows a route', () => {
  const m = createFakeMap(), n = createNetwork(m), v = createNavigator(n), r = v.route({ x: 200, z: 0 }, { x: -200, z: 0 }); assert.ok(r.length > 440);
  const t = createTracker(r), q = {}; for (let s = 0; s <= r.length; s += 9) { pointAt(r, s, q); t.update(q.x, q.z); assert.ok(Math.abs(t.s - s) < 1, `${t.s} at ${s}`); }
});

test('traffic keeps moving without overlaps for ten minutes', () => {
  const T = createTraffic({ net, map, seed: 5 }), me = { pos: { ...ROAM.spawn, y: 0 }, heading: 0, speed: 0 }, stops = ROAM.taxiStops; let r = null, s = 0, k = 0, wait = 0, sum = 0; const q = {};
  for (let i = 0; i < 36000; i++) {
    if (!r || s >= r.length - 1) { r = nav.route(me.pos, stops[(k += 17) % stops.length]); s = 0; }
    pointAt(r, s, q); let v = 20; for (const c of T.cars) { const dx = c.pos.x - me.pos.x, dz = c.pos.z - me.pos.z, a = dx * q.tx + dz * q.tz; if (a > 0 && a < 30 && Math.abs(dz * q.tx - dx * q.tz) < 2.4) v = Math.min(v, Math.max(0, a - 7)); }
    s += v * DT; me.pos.x = q.x - q.tz * 3; me.pos.z = q.z + q.tx * 3; me.pos.y = q.y; me.heading = Math.atan2(q.tx, q.tz); me.speed = v; T.step(DT, me); sum += T.cars.length;
    if (i % 12) continue;
    for (let a = 0; a < T.cars.length; a++) { const c = T.cars[a]; wait = Math.max(wait, c.wait); for (let b = a + 1; b < T.cars.length; b++) assert.ok(far(c.pos, T.cars[b].pos) > 1.7, `overlap at ${(i / 60).toFixed(0)} s: ${c.id} ${T.cars[b].id}`); }
  }
  assert.ok(wait < 35, `someone waited ${wait.toFixed(0)} s`); assert.ok(sum / 36000 > 20 && sum / 36000 <= 40, `${sum / 36000} cars`);
});

test('the same seed gives the same visit, whatever else runs', () => {
  const a = visit({ seed: 4 }), other = visit({ seed: 9 }), b = visit({ seed: 4 });
  for (let i = 0; i < 1200; i++) { const inp = { throttle: 1, steer: Math.sin(i / 50) * 0.2 }; a.step(inp); other.step({ throttle: 1 }); b.step(inp); }
  assert.equal(JSON.stringify(a.act.traffic.cars.map((c) => [c.id, c.pos])), JSON.stringify(b.act.traffic.cars.map((c) => [c.id, c.pos])));
});

test('all races have a road, gates in order and a finish; the field finishes', () => {
  for (const site of ROAM.sites.filter((s) => s.type === 'race')) {
    const p = racePlan({ net, nav, map, site }); assert.ok(p, site.id); assert.ok(p.finish > 1200 && p.finish < 7000, `${site.id}: ${p.finish}`);
    assert.ok(p.gates.every((g, i) => !i || g > p.gates[i - 1]) && Math.abs(p.gates.at(-1) - p.finish) < 1, site.id);
    if (site.format === 'circuit') { const q = pointAt(p.route, p.finish, {}); assert.ok(far(q, site) < 25, `${site.id} does not come back to its start`); }
  }
  const v = visit({ difficulty: 'legend' }); assert.ok(v.act.start('rc-forest').ok); assert.equal(v.act.start('taxi').error, 'busy');
  for (let i = 0; i < 60 * 80; i++) v.step(); const race = v.act.race;
  assert.ok(race.cars.every((c) => c.time > 20), 'a rival did not finish'); assert.equal(v.S.active.place, 6);
  for (let i = 0; i < 60 * 95 && v.S.active; i++) v.step(); assert.equal(v.S.active, null, 'a race left standing ends by itself');
});

test('a race cannot be won by standing at the finish', () => {
  const v = visit(); v.act.start('rc-forest'); for (let i = 0; i < 300; i++) v.step(); const f = pointAt(v.act.race.plan.route, v.act.race.plan.finish, {}); put(v, f);
  for (let i = 0; i < 300; i++) assert.ok(!v.step().some((e) => e.type === 'result' && e.result.type === 'race')); v.act.cancel(); v.step(); assert.equal(v.S.active, null);
});

test('speed traps and jumps: a repeat that is no better earns nothing', () => {
  const v = visit({ traffic: 0 }), trap = ROAM.sites.find((s) => s.type === 'speedtrap'); let n = 0;
  const pass = (speed) => { v.roam.teleport(trap.x - Math.sin(trap.heading) * 25, trap.z - Math.cos(trap.heading) * 25, trap.heading); v.roam.vehicle.c.v = speed; for (let i = 0; i < 90; i++) for (const e of v.step({ throttle: 0.5 })) if (e.type === 'result' && e.result.id === trap.id) n++; };
  pass(40); assert.equal(n, 1); pass(40); pass(30); assert.equal(n, 1); pass(55); assert.equal(n, 2);
});

test('barrel-roll ramps score a clean roll', () => {
  const v = visit({ traffic: 0 }), s = ROAM.sites.find((o) => o.id === 'jr-arena') || ROAM.sites.find((o) => o.type === 'jump' && o.twist); let r = null;
  v.roam.teleport(s.x - Math.sin(s.heading) * 24, s.z - Math.cos(s.heading) * 24, s.heading); v.roam.vehicle.c.v = 36;
  for (let i = 0; i < 300 && !r; i++) for (const e of v.step({ throttle: 1 })) if (e.type === 'result' && e.result.id === s.id) r = e.result;
  assert.ok(r, 'no result'); assert.ok(r.stars >= 1 && r.details.roll === true && r.score > 10, JSON.stringify(r));
});

test('finds, places, roads and secret ways are each reported once', () => {
  const v = visit({ traffic: 0 }), seen = []; const look = (n) => { for (let i = 0; i < n; i++) for (const e of v.step()) if (e.type === 'result') seen.push(e.result.id); };
  const hare = ROAM.sites.find((s) => s.type === 'collectible'), place = ROAM.places[0], secret = ROAM.secrets?.[0];
  for (let k = 0; k < 2; k++) { for (const p of [hare, place, secret?.points[Math.floor(secret.points.length / 2)]]) if (p) { v.roam.teleport(p.x, p.z, 0); look(400); } }
  for (const id of [hare.id, `place:${place.id}`, ...(secret ? [`secret:${secret.id}`] : [])]) assert.equal(seen.filter((x) => x === id).length, 1, id);
  assert.equal(new Set(seen).size, seen.length);
});

test('taxi: board, deliver, pay, summary, and nothing for an empty shift', () => {
  const v = visit({ traffic: 0 }); put(v, ROAM.taxiStops[3]); assert.ok(v.act.start('taxi').ok); v.step(); const T = v.S.taxi; let left = T.shiftLeft, result = null;
  for (let i = 0; i < 90; i++) v.step();
  assert.ok(T.waiting.length >= 3); assert.ok(T.waiting.every((w) => w.pay > 0 && ['short', 'medium', 'long'].includes(w.band) && w.passenger && w.distance > 200));
  for (let n = 0; n < 3; n++) {
    put(v, T.waiting[0]); for (let i = 0; i < 40 && !T.fare; i++) v.step(); assert.ok(T.fare, 'nobody got in'); assert.ok(T.fare.timeLeft > 10 && T.fare.line && T.fare.destName);
    for (let i = 0; i < 5; i++) v.step(); assert.ok(v.S.route.length > 1 && v.S.routeLength > 100, 'no guide line'); left = T.shiftLeft;
    put(v, v.act.taxi.dest); for (let i = 0; i < 40 && T.fare; i++) v.step(); assert.equal(T.fares, n + 1); assert.ok(T.shiftLeft > left, 'no time given back');
    for (let i = 0; i < 40; i++) v.step();
  }
  assert.ok(T.earned > 200); put(v, ROAM.spawn);
  for (let i = 0; i < 60 * 200 && !T.summary; i++) for (const e of v.step()) if (e.type === 'result' && e.result.type === 'taxi') result = e.result;
  assert.ok(T.summary); assert.equal(T.summary.fares, 3); assert.deepEqual([result.score, result.details.fares], [T.earned, 3]); v.act.cancel(); assert.equal(v.S.taxi, null);
  v.act.start('taxi'); v.step(); v.act.cancel(); const ev = v.step(); assert.ok(v.S.taxi.summary); assert.ok(!ev.some((e) => e.type === 'result' && e.result.type === 'taxi'));
});

test('taxi tips are capped and bumps cost', () => {
  const v = visit({ traffic: 0 }); put(v, ROAM.taxiStops[3]); v.act.start('taxi'); for (let i = 0; i < 90; i++) v.step(); put(v, v.S.taxi.waiting[0]); for (let i = 0; i < 40; i++) v.step();
  const f = v.S.taxi.fare; for (let i = 0; i < 500; i++) v.act.taxi.trick('roll', 1); assert.ok(f.tips <= f.base * 1.25 + 1e-9); assert.ok(v.S.taxi.comboMult <= 2.5);
  const was = f.tips; v.roam.state.events.push({ type: 'collision', intensity: 0.6 }); v.act.step(DT); assert.ok(f.tips < was); assert.equal(v.S.taxi.combo, 0);
});

test('the arena keeps cars and ball in, whichever way it lies', () => {
  const site = { x: 40, z: -30, heading: 0.7, arena: { length: 110, width: 74, corner: 12, wallH: 9, goalW: 18, goalH: 7, goalDepth: 6, y: 5 } }, A = createArena(site), p = A.world(7, 20); const l = A.local(p.x, p.z);
  assert.ok(Math.abs(l.x - 7) < 1e-9 && Math.abs(l.z - 20) < 1e-9); assert.equal(A.wall(0, 0, 2, false), null); assert.equal(A.wall(0, 56, 1, true), null); assert.ok(A.wall(0, 56, 1, false)); assert.ok(A.wall(35, 50, 1, false).nx < 0); assert.ok(A.wall(0, 61, 1, true).nz < 0);
});

const matchLog = [];
for (const size of [1, 2, 3]) test(`football ${size}v${size}: matches end with a sensible score and a free ball`, () => {
  for (const difficulty of size === 1 ? LEVELS : ['beginner', 'legend']) {
    const v = visit({ seed: size, traffic: 0 }); assert.ok(v.act.start('football', { size, difficulty }).ok); const F = v.S.football, A = v.act.match.arena; assert.equal(F.cars.length, size * 2); let r = null, rest = 0, long = 0, bx = 0, bz = 0;
    for (let i = 0; i < 60 * 480 && !r; i++) {
      for (const e of v.step(v.act.match.autopilot('normal'))) if (e.type === 'result' && e.result.type === 'football') r = e;
      const b = A.local(F.ball.x, F.ball.z); assert.ok(Math.abs(b.x) < A.W && Math.abs(b.z) < A.L + A.goalDepth && F.ball.y > A.y + 1, `ball at ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`);
      for (const c of F.cars) { const q = A.local(c.x, c.z); assert.ok(Math.abs(q.x) < A.W + 1 && Math.abs(q.z) < A.L + A.goalDepth + 1, `${c.id} left the arena`); }
      if (F.phase === 'play' || F.phase === 'overtime') { if (Math.hypot(b.x - bx, b.z - bz) > 8) { bx = b.x; bz = b.z; rest = 0; } else long = Math.max(long, (rest += DT)); } else rest = 0;
    }
    assert.ok(r, `${size}v${size} ${difficulty} never ended`); const { goalsFor: a, goalsAgainst: o, won, duration } = r.result.details; matchLog.push(`${size}v${size} ${difficulty} ${a}-${o}`);
    assert.equal(won, a > o); assert.ok(a + o <= 45, `${a}-${o}`); assert.ok(duration >= 178 && duration <= 305, String(duration)); assert.equal(r.result.stars, !won ? 0 : a - o < 2 ? 1 : ['hard', 'expert', 'legend'].includes(difficulty) ? 3 : 2);
    assert.ok(long < 25, `${size}v${size} ${difficulty}: ball in one place for ${long.toFixed(0)} s`); v.act.cancel(); assert.equal(v.S.football, null);
  }
});

test('all six difficulties exist everywhere', () => { for (const t of [TAXI_LEVELS, RACE_LEVELS, FOOTBALL_LEVELS, PURSUIT_LEVELS]) assert.deepEqual(Object.keys(t), LEVELS); });

test('taxi: nobody waits where the last rider got out, and it is somebody else', () => {
  const v = visit({ traffic: 0, seed: 6 }); put(v, ROAM.taxiStops[8]); v.act.start('taxi'); for (let i = 0; i < 90; i++) v.step(); const T = v.S.taxi;
  for (let n = 0; n < 12; n++) {
    const w = T.waiting[n % T.waiting.length], who = w.passenger; put(v, w); for (let i = 0; i < 40 && !T.fare; i++) v.step(); assert.ok(T.fare.look.style && T.fare.face); const at = { ...v.act.taxi.dest };
    put(v, at); for (let i = 0; i < 40 && T.fare; i++) v.step(); assert.equal(T.last.passenger, who);
    for (let i = 0; i < 90; i++) { v.step(); for (const o of T.waiting) { assert.ok(far(o, at) >= 120, `${o.name} is ${far(o, at).toFixed(0)} m from the last drop-off`); assert.notEqual(o.passenger, who); assert.equal(o.mood, 'waiting'); } }
    assert.ok(T.waiting.length > 0);
  }
});

/** Drives the player's car to the end of a street race or a chase with the ordinary computer driver. */
const pilotFor = (v, pace) => createPilot({ map, nav: v.act.nav, stats: CARS[0].stats, pace, lane: 1.5, car: v.roam.vehicle });
const facts = await loadRoamFacts();
const accepted = (e) => cleanRoamResult(JSON.parse(JSON.stringify(e.result)), facts);

test('street races are driven to the flag, gate by gate, on easy and legend', () => {
  for (const [id, difficulty] of [['rc-lake', 'easy'], ['rc-kestrel', 'legend'], ['rc-grid', 'normal']]) {
    const v = visit({ difficulty }); v.act.start(id); const race = v.act.race, pilot = pilotFor(v, 1); let r = null, gates = 0, jump = 0, last = { ...v.P.pos };
    for (let i = 0; i < 60 * 300 && !r && v.act.race; i++) {
      const goal = pointAt(race.plan.route, Math.min(race.track.s + 160, race.plan.route.length), {}), on = v.S.active.phase === 'running';
      for (const e of v.step(on ? pilot.drive(DT, goal, { others: race.cars }) : {})) if (e.type === 'result' && e.result.type === 'race') r = e;
      gates = Math.max(gates, race.state.checkpoint[0]); jump = Math.max(jump, far(last, v.P.pos)); last = { ...v.P.pos };
    }
    assert.ok(r, `${id}: no finish, gate ${gates}`); assert.ok(jump < 6, 'the car was moved'); assert.equal(gates, race.plan.gates.length - 0, id); const c = accepted(r); assert.ok(c.score > 30 && c.details.position >= 1);
    if (difficulty === 'easy') assert.equal(c.details.position, 1);
  }
});

function chase(side, difficulty, count, seed, pace = 0.9) {
  const v = visit({ seed, difficulty }); assert.ok(v.act.start('pursuit', { side, count, difficulty }).ok); const C = v.act.chase, S = v.S.pursuit, pilot = pilotFor(v, pace), nodes = [...net.nodes.values()], was = new Map(), rest = new Map(); let r = null, goal = null, t = 0, k = seed * 31, seen = 0, stuck = 0;
  assert.equal(C.cars.length, count); assert.ok(C.cars.every((u) => far(u.pos, v.P.pos) > 100));
  for (let i = 0; i < 60 * 480 && !r; i++) {
    let inp = {}; t -= DT; const free = C.cars.filter((u) => u.state !== 'caught'), near = free.reduce((a, u) => (!a || far(u, v.P.pos) < far(a, v.P.pos) ? u : a), null);
    if (S.phase === 'running' && side === 'robber') {
      if (!goal || t <= 0 || far(goal, v.P.pos) < 60) { let best = -1; for (let q = 0; q < 10; q++) { const m = nodes[(k = (k * 7 + 13) % 9973) % nodes.length], d = far(m, v.P.pos); if (d < 300 || d > 1500) continue; const p = nav.route(v.P.pos, m, { heading: v.P.course }); let w = 1e9; for (let j = 0; j < p.points.length && p.cum[j] < 350; j += 2) for (const u of free) w = Math.min(w, far(p.points[j], u) - p.cum[j] * 0.1); w = Math.min(w, 100) * 6 + Math.min(...free.map((u) => far(m, u))) * 0.3; if (w > best) { best = w; goal = m; } } t = 9; pilot.forget(); }
      inp = pilot.drive(DT, goal || v.P.pos, { others: v.roam.state.traffic });
    } else if (S.phase === 'running' && near) { const d = far(near, v.P.pos), a = Math.min(1.2, d / 50), vis = near.seen || d < 180; inp = pilot.drive(DT, vis ? { x: near.x + near.vx * a, z: near.z + near.vz * a } : near.last, { direct: vis && d < 55, nitro: d > 25 }); }
    for (const u of C.cars) was.set(u.id, { x: u.x, z: u.z, seen: C.inView(u.x, u.z) });
    for (const e of v.step(inp)) if (e.type === 'result' && e.result.type === 'pursuit') r = e;
    for (const u of C.cars) { const o = was.get(u.id); if (far(o, u) > 8 && (o.seen || C.inView(u.x, u.z))) seen++; const n = S.phase === 'running' && u.state !== 'caught' && Math.abs(u.speed) < 1 && far(u, v.P.pos) > 15 ? (rest.get(u.id) || 0) + DT : 0; rest.set(u.id, n); stuck = Math.max(stuck, n); }
    for (const u of C.cars) assert.ok(Number.isFinite(u.x + u.z + u.heading));
  }
  assert.ok(r, 'the round never ended'); assert.equal(seen, 0, 'a car was moved in plain sight'); assert.ok(stuck < 12, `a car stood for ${stuck.toFixed(0)} s`); accepted(r); assert.equal(v.S.pursuit.phase, 'done'); v.act.cancel(); assert.equal(v.S.pursuit, null); return S.summary;
}
for (const side of ['cop', 'robber']) test(`cops and robbers: a good driver can win as ${side} on every level`, () => {
  for (const level of LEVELS) { let won = 0; for (let seed = 1; seed <= 12 && !won; seed++) won += chase(side, level, 2, seed).won ? 1 : 0; assert.ok(won, `${side} on ${level}: no win in twelve rounds`); }
});
test('cops and robbers: it can be lost, too', () => {
  const v = visit({ seed: 2 }); v.act.start('pursuit', { side: 'robber', count: 3, difficulty: 'hard' }); let r = null; for (let i = 0; i < 60 * 200 && !r; i++) for (const e of v.step()) if (e.type === 'result' && e.result.type === 'pursuit') r = e.result;
  assert.equal(r.details.escaped, false); assert.equal(r.stars, 0); assert.ok(r.details.duration < 145); assert.equal(r.details.caught, 1);
  const w = visit({ seed: 2 }); w.act.start('pursuit', { side: 'cop', count: 1, difficulty: 'beginner' }); r = null; for (let i = 0; i < 60 * 200 && !r; i++) for (const e of w.step()) if (e.type === 'result' && e.result.type === 'pursuit') r = e.result; assert.equal(r.details.caught, 0); assert.equal(r.stars, 0);
  assert.ok(PURSUIT_RULES.cop.length && PURSUIT_RULES.robber.length);
});
test('cops and robbers: hiding works, but not for ever in one spot', () => {
  const v = visit({ seed: 3, traffic: 0 }); v.act.start('pursuit', { side: 'robber', count: 1, difficulty: 'normal' }); const C = v.act.chase, S = v.S.pursuit, u = C.cars[0]; let tip = null, hid = 0;
  for (let i = 0; i < 60 * 60 && !tip; i++) {
    if (S.phase === 'running' && !tip) { u.pilot.place(-u.last.x, 1500, 0); u.eyeT = 0; }           // the warden is sent far away
    for (const e of v.step()) { if (e.type === 'pursuit' && e.kind === 'hidden') hid = i / 60; if (e.type === 'pursuit' && e.kind === 'hint') tip = i / 60; }
  }
  assert.ok(hid > 3 && hid < 14, `lost after ${hid} s`); assert.ok(tip > hid + 8, `tip at ${tip}`); assert.equal(S.status, 'hidden'); assert.ok(S.bonus >= 100); assert.ok(far(S.search, v.P.pos) <= PURSUIT_LEVELS.normal.error + 1);
});

test('nothing in Valmora goes faster than 300 km/h, helped or not', () => {
  const car = CARS.reduce((a, c) => (c.stats.topSpeed > a.stats.topSpeed ? c : a)), stats = effectiveStats(car, { engine: 4, tyres: 4, nitro: 4, tank: 4 });
  for (const [id, opts] of [['rc-lake', {}], ['pursuit', { side: 'robber', count: 6 }], ['pursuit', { side: 'cop', count: 4 }], ['football', { size: 3 }]]) {
    const roam = createRoam({ map, player: { carId: car.id, stats }, seed: 2 }), act = createActivities({ map, roam, seed: 2, difficulty: 'legend' }); assert.ok(act.start(id, { ...opts, difficulty: 'legend' }).ok); let top = 0;
    for (let i = 0; i < 60 * 70; i++) { roam.vehicle.c.nitro = 1; roam.step(DT, { throttle: 1, nitro: true, steer: Math.sin(i / 200) * 0.05 }); act.step(DT); top = Math.max(top, Math.abs(roam.state.player.speed), ...roam.state.traffic.map((c) => Math.abs(c.speed))); }
    assert.ok(top <= MAX_SPEED + 0.01, `${id}: ${(top * 3.6).toFixed(0)} km/h`); act.dispose();
  }
});

test('results carry the rules mark, and bests from before the speed limit do not stand in the way', () => {
  const trap = ROAM.sites.find((s) => s.type === 'speedtrap'), run = (rules) => {
    const v = visit({ traffic: 0, profile: { roam: { sites: { [trap.id]: { stars: 2, best: 88, ...(rules ? { rules } : {}) } }, collectibles: [], discovered: [] } } }); let r = null;
    v.roam.teleport(trap.x - Math.sin(trap.heading) * 25, trap.z - Math.cos(trap.heading) * 25, trap.heading); v.roam.vehicle.c.v = 42; for (let i = 0; i < 90; i++) for (const e of v.step({ throttle: 0.5 })) if (e.type === 'result' && e.result.id === trap.id) r = e.result;
    assert.equal(v.act.sites.stars.get(trap.id), 2); return r;
  };
  const r = run(); assert.ok(r, 'an old best blocks the new one'); assert.equal(r.rules, RULES); assert.equal(run(RULES), null);
});

test('every scored site has three rising targets', () => { const S = createSites({ map, net }); for (const s of ROAM.sites) if (['speedtrap', 'driftzone', 'jump'].includes(s.type)) { const t = S.defs.get(s.id)?.targets; assert.ok(t && t[0] > 0 && t[0] < t[1] && t[1] < t[2], s.id); } });

test('a frame of activities stays far below a millisecond', () => {
  const v = visit({ traffic: 40 }), t = []; v.act.start('taxi'); for (let i = 0; i < 5000; i++) { v.roam.step(DT, { throttle: 0.6 }); const a = performance.now(); v.act.step(DT); t.push(performance.now() - a); }
  t.sort((a, b) => a - b); assert.ok(t[2500] < 0.5, `median ${t[2500].toFixed(3)} ms`);
});
