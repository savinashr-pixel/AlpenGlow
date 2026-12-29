import test from 'node:test';
import assert from 'node:assert/strict';
import * as map from '../shared/roam/map.js';
import * as meadow from '../public/js/physics/fake-map.js';
import { CARS } from '../shared/catalog.js';
import { MAX_SPEED } from '../shared/limits.js';
import { createRoam, nearestRoad } from '../public/js/physics/roam.js';
import { createRoamAutopilot } from '../public/js/physics/path-driver.js';
import { createVehicle, VEHICLE } from '../public/js/physics/vehicle.js';
import { createBall, collideCars, BALL } from '../public/js/physics/ball.js';

const S = { topSpeed: 80, accel: 22, handling: 0.8, grip: 0.8, nitro: 3 };
const go = { throttle: 1, brake: 0, steer: 0, nitro: false };
const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const drive = (o, seconds, input, each) => { for (let i = 0; i < seconds * 60; i++) { o.step(1 / 60, typeof input === 'function' ? input(o.state.player) : input); if (each) each(o.state.player, o.state.events); } };
const withSites = (sites) => ({ ...meadow, ROAM: { ...meadow.ROAM, sites } });

for (const region of map.ROAM.regions) {
  test(`random driving in ${region.id}: no NaN, never under the ground, no tunnelling`, () => {
    const rnd = random(region.id.length * 77 + 5), car = CARS[Math.floor(rnd() * CARS.length)], o = createRoam({ map, player: { carId: car.id, stats: car.stats } });
    for (let k = 0; k < 8; k++) {
      const a = rnd() * 6.28, far = rnd() * region.radius * 0.7;
      o.teleport(region.center.x + Math.sin(a) * far, region.center.z + Math.cos(a) * far, rnd() * 6.28);
      let inp = go, hold = 0, was = null;
      drive(o, 60, () => {
        if (--hold < 0) { hold = 20 + rnd() * 120; inp = { throttle: rnd() < 0.85 ? 1 : 0, brake: rnd() < 0.15 ? 1 : 0, steer: rnd() < 0.4 ? 0 : rnd() * 2 - 1, nitro: rnd() < 0.4 }; }
        return inp;
      }, (p, ev) => {
        assert.ok(Number.isFinite(p.pos.x + p.pos.y + p.pos.z + p.heading + p.pitch + p.roll + p.speed + p.nitro));
        assert.ok(p.pos.y >= map.heightAt(p.pos.x, p.pos.z) - 0.01); assert.ok(p.nitro >= 0 && p.nitro <= 1);
        if (was && !ev.some((e) => e.type === 'reset')) assert.ok(Math.hypot(p.pos.x - was.x, p.pos.z - was.z) < Math.abs(p.speed) / 60 + 3.5, `jumped at ${p.pos.x},${p.pos.z}`);
        was = { ...p.pos };
      });
      drive(o, 6, { ...go, throttle: 0 });
      if (!o.state.player.airborne) assert.equal(Math.abs(o.state.player.spin), 0);
    }
  });
}

test('every Valmora ramp launches the car and the rolls end upright', () => {
  const ramps = map.ROAM.sites.filter((s) => s.type === 'ramp');
  assert.ok(ramps.length >= 15 && ramps.some((r) => r.twist));
  for (const r of ramps) {
    const o = createRoam({ map, player: { stats: S } }), ev = [];
    o.teleport(r.x - Math.sin(r.heading) * 25, r.z - Math.cos(r.heading) * 25, r.heading); o.vehicle.c.v = 50;
    drive(o, 5, (p) => (p.airborne || !ev.length ? go : { ...go, throttle: 0, brake: 0.5 }), (p, e) => ev.push(...e.filter((x) => x.type === 'stunt' || x.type === 'ramp')));
    const jump = ev.find((e) => e.type === 'stunt');
    assert.ok(ev.some((e) => e.type === 'ramp' && e.siteId === r.id), `${r.id}: no take-off`);
    assert.ok(jump && jump.clean && jump.kind === (r.twist ? 'roll' : 'jump') && jump.distance > 25, `${r.id}: ${JSON.stringify(jump)}`);
    assert.equal(Math.abs(o.vehicle.c.spin), 0, r.id);
  }
});

test('nitro: burns while held, keeps the rest, pads fill it by the metre', () => {
  const pad = withSites([{ id: 'p', type: 'pad', x: 300, z: 20, heading: 0, length: 25, width: 5 }]), o = createRoam({ map: pad, player: { stats: S } });
  o.teleport(300, 5, 0); o.vehicle.c.nitro = 0; o.vehicle.c.v = 35; let on = 0;
  drive(o, 1.6, go, (p) => { on += p.onPad; });
  assert.ok(on > 10 && Math.abs(o.state.player.nitro - 0.5) < 0.09, `bar at ${o.state.player.nitro}`);
  const before = o.state.player.nitro; drive(o, 0.5, { ...go, nitro: true });
  assert.ok(Math.abs(before - o.state.player.nitro - 0.5 / S.nitro) < 0.02);
  const kept = o.state.player.nitro; drive(o, 1, go); assert.ok(o.state.player.nitro >= kept && o.state.player.nitro < kept + 0.05);
});

test('water puts the car back on a road; recover and teleport do as they say', () => {
  const o = createRoam({ map: meadow, player: { stats: S } }), seen = [];
  o.teleport(120, 0, -Math.PI / 2); drive(o, 12, go, (p, e) => seen.push(...e.map((x) => x.type)));
  assert.ok(seen.includes('water') && seen.includes('recover'));
  o.teleport(150, 150, 1); o.recover(); o.step(1 / 60, {});
  assert.ok(nearestRoad(meadow, o.state.player.pos.x, o.state.player.pos.z).dist < 4); assert.ok(Math.abs(o.state.player.speed) < 1);
});

test('surfaces: asphalt beats grass, a rally car loses less, trailborn loses nothing', () => {
  const plain = { ...meadow, heightAt: () => 6, collidersNear: (x, z, r, out) => { out.length = 0; return out; } };
  const top = (surface, body, skill) => { const o = createRoam({ map: { ...plain, ROAM: { ...meadow.ROAM, size: 9000 }, surfaceAt: () => surface }, player: { stats: S, body, skill } }); o.teleport(0, -4000, 0); drive(o, 18, go); return o.state.player.speed; };
  const road = top('asphalt', 'coupe'), grass = top('grass', 'coupe');
  assert.ok(grass < road * 0.8); assert.ok(top('grass', 'rally') > grass * 1.05); assert.ok(top('grass', 'coupe', 'trailborn') > road * 0.97);
});

test('the same inputs give the same drive', () => {
  const run = () => { const o = createRoam({ map, player: { stats: S }, seed: 3 }), r = random(9); drive(o, 40, () => ({ throttle: 1, steer: r() * 2 - 1, nitro: r() < 0.5 })); return JSON.stringify(o.state.player); };
  assert.equal(run(), run());
});

test('a path driver follows main roads without hitting anything', () => {
  for (const road of map.ROAM.roads.filter((r) => r.kind === 'highway' && !r.oneWay)) {
    const P = road.points, o = createRoam({ map, player: { stats: S } }), pilot = createRoamAutopilot(o, { skill: 0.5 }).follow(P); let hits = 0, t = 0;
    o.teleport(P[0].x, P[0].z, Math.atan2(P[1].x - P[0].x, P[1].z - P[0].z));
    while (!pilot.done && t++ < 60 * 400) { o.step(1 / 60, pilot(1 / 60)); hits += o.state.events.filter((e) => e.type === 'collision').length; }
    assert.ok(pilot.done, `${road.id} not finished`); assert.ok(hits <= 1, `${road.id}: ${hits} hits`);
  }
});

const ARENA = { x: 730, z: 500, heading: 1.2, y: 26, length: 110, width: 74, corner: 12, wallH: 9, goalW: 18, goalH: 7, goalDepth: 6 };
const local = (b) => { const dx = b.x - ARENA.x, dz = b.z - ARENA.z, s = Math.sin(ARENA.heading), c = Math.cos(ARENA.heading); return [dx * c - dz * s, b.y - ARENA.y, dx * s + dz * c]; };

test('ball: bounces lower each time, rolls to rest, stays in the arena at any speed', () => {
  const B = createBall({ arena: ARENA }), peaks = []; B.reset(730, 500, 10);
  for (let i = 0, v = 0; i < 1400; i++) { v = B.b.vy; B.step(1 / 120, []); if (v > 0 && B.b.vy <= 0) peaks.push(B.b.y); }
  for (let i = 1; i < 4; i++) assert.ok(peaks[i] < peaks[i - 1]);
  assert.ok(Math.abs(B.b.y - ARENA.y - B.b.r) < 0.01);
  const rnd = random(4);
  for (let k = 0; k < 200; k++) {
    B.reset(730, 500, rnd() * 6); B.b.vx = rnd() * 120 - 60; B.b.vy = rnd() * 40 - 20; B.b.vz = rnd() * 120 - 60;
    let e = Infinity;
    for (let i = 0; i < 480; i++) {
      B.step(1 / 60, []); const [x, y, z] = local(B.b), r = B.b.r - 0.02;
      assert.ok(Math.abs(x) <= 37 - r && y >= r && y <= 17 - r && Math.abs(z) <= 61 - r, `outside at ${x},${y},${z}`);
      const now = (B.b.vx ** 2 + B.b.vy ** 2 + B.b.vz ** 2) / 2 + BALL.gravity * y; assert.ok(now < e + 0.5 || i < 2, 'gains energy'); e = now;
    }
  }
});

test('ball: a shot goes in, a post keeps it out, a car pushes it with lift and is told so', () => {
  const s = Math.sin(ARENA.heading), c = Math.cos(ARENA.heading), B = createBall({ arena: ARENA });
  const shoot = (side) => { B.reset(730 + s * 30 + c * side, 500 + c * 30 - s * side); B.b.vx = s * 40; B.b.vz = c * 40; let g = 0; for (let i = 0; i < 200; i++) { B.step(1 / 120, []); g ||= B.goal(); } return g; };
  assert.equal(shoot(0), 1); assert.equal(shoot(9), 0); assert.equal(shoot(20), 0);
  const ev = [], car = { id: 'a', heading: ARENA.heading, vx: s * 40, vz: c * 40, pos: { x: 730 - s * 12, y: 26, z: 500 - c * 12 } }; B.reset(730, 500); let high = 0;
  for (let i = 0; i < 90; i++) { car.pos.x += car.vx / 120; car.pos.z += car.vz / 120; B.step(1 / 120, [car], (type, e) => ev.push({ type, ...e })); high = Math.max(high, B.b.y - 26 - B.b.r); }
  assert.equal(ev[0].type, 'ballHit'); assert.equal(ev[0].carId, 'a'); assert.ok(high > 0.5 && high < 12, `lift ${high}`);
  assert.ok(B.b.vx * s + B.b.vz * c > 35 && Math.hypot(B.b.vx, B.b.vy, B.b.vz) <= BALL.top + 0.1);
  // Squeezed against the end wall, the ball gets out over the car.
  B.reset(730 + s * 52 + c * 20, 500 + c * 52 - s * 20); const wall = { id: 'b', heading: ARENA.heading, vx: 0, vz: 0, pos: { x: 730 + s * 49.5 + c * 20, y: 26, z: 500 + c * 49.5 - s * 20 } };
  for (let i = 0; i < 360; i++) B.step(1 / 120, [wall]);
  const [x, y, z] = local(B.b); assert.ok(y > B.b.r - 0.05 && Math.abs(z) < 53 && Math.abs(x) < 37);
});

test('football cars shove each other apart and gain no speed', () => {
  const cars = [0, 1].map(() => createVehicle({ map: meadow, stats: S })); cars[0].place(300, 0, 0); cars[1].place(300.4, 12, Math.PI); cars[0].c.v = 30; cars[1].c.v = 30; let hits = 0;
  for (let i = 0; i < 240; i++) { for (const k of cars) k.step(go, 1 / 120, () => {}); collideCars(cars, () => hits++); }
  assert.ok(hits > 0 && Math.hypot(cars[0].c.x - cars[1].c.x, cars[0].c.z - cars[1].c.z) > 1.9); assert.ok(Math.abs(cars[0].c.v) <= 80);
});

test('handbrake: tight turns at low speed, a held slide, and nothing new without it', () => {
  const plain = { ...meadow, ROAM: { ...meadow.ROAM, size: 9000 }, heightAt: () => 6, surfaceAt: () => 'asphalt', collidersNear: (x, z, r, out) => { out.length = 0; return out; } };
  const turn = (v, handbrake) => { const o = createRoam({ map: plain, player: { stats: S } }); o.teleport(0, 0, 0); o.vehicle.c.v = v; let far = 0, all = 0, h = 0, n = 0; while (all < Math.PI && n++ < 720) { o.step(1 / 60, { throttle: 0.6, steer: 1, handbrake }); const p = o.state.player, d = p.heading - h; all += Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); h = p.heading; far = Math.max(far, Math.hypot(p.pos.x, p.pos.z)); } return far; };
  assert.ok(turn(12, true) < turn(12, false) * 0.6 && turn(35, true) < turn(35, false) * 0.85);
  const o = createRoam({ map: plain, player: { stats: S } }), ev = []; o.teleport(0, 0, 0); o.vehicle.c.v = 40;
  drive(o, 2, { ...go, steer: 0.7, handbrake: true }, (p, e) => ev.push(...e)); assert.ok(o.state.player.drifting && o.state.player.handbrake); drive(o, 0.2, go, (p, e) => ev.push(...e));
  assert.ok(ev.some((e) => e.type === 'driftBoost') && !o.state.player.drifting);
  drive(o, 12, { throttle: 0, handbrake: true }); assert.ok(Math.abs(o.state.player.speed) < 0.6, 'comes to rest and stays there');
  const run = (extra) => { const k = createRoam({ map, player: { stats: S } }), r = random(4); drive(k, 60, () => ({ throttle: 1, brake: r() < 0.1 ? 1 : 0, steer: r() * 2 - 1, ...extra })); return JSON.stringify(k.state.player); };
  assert.equal(run({}), run({ handbrake: false }));
});

test('speed limit in Valmora: 83.3 m/s in every direction, downhill with nitro included', () => {
  const steep = { ...meadow, ROAM: { ...meadow.ROAM, size: 9000 }, heightAt: (x, z) => 3000 - z * 0.3, surfaceAt: () => 'asphalt', collidersNear: (x, z, r, out) => { out.length = 0; return out; } };
  const o = createRoam({ map: steep, player: { stats: { topSpeed: 95, accel: 30, nitro: 8, grip: 1, handling: 1 } } }); o.teleport(0, -4000, 0); let was = null, best = 0;
  drive(o, 40, (p) => ({ ...go, nitro: true, steer: Math.sin(o.state.time) * 0.3 }), (p) => { if (was) best = Math.max(best, Math.hypot(p.pos.x - was.x, p.pos.z - was.z) * 60); was = { ...p.pos }; });
  assert.ok(best > 80 && best <= MAX_SPEED + 0.05, `${best} m/s`);
});

test('free roam costs little', () => {
  const o = createRoam({ map, player: { stats: S } }), t0 = performance.now(); drive(o, 60, { ...go, steer: 0.1 });
  assert.ok((performance.now() - t0) / 3600 < 0.3); assert.ok(VEHICLE.radius > 0);
});
