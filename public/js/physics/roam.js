// Free roam: one player car on an open map, with traffic contact, water, recovery and teleport.
// Runs in Node, no DOM or three.js, deterministic for the same calls.
import { TUNING } from './handling.js';
import { createVehicle, wrapAngle } from './vehicle.js';
import { CARS } from '../../../shared/catalog.js';

const H = 1 / 120;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Nearest point on any road: {roadId, x, z, heading, dist, width, oneWay, index}. heading follows the road's point order. */
export function nearestRoad(map, x, z, filter) {
  let best = null, bd = Infinity;
  for (const r of (map.ROAM || map).roads) {
    if (filter && !filter(r)) continue;
    const P = r.points;
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      if (l2 < 1e-9) continue;
      const f = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1), qx = a.x + dx * f, qz = a.z + dz * f, d = (x - qx) ** 2 + (z - qz) ** 2;
      if (d < bd) { bd = d; best = { roadId: r.id, x: qx, z: qz, heading: Math.atan2(dx, dz), width: r.width, oneWay: !!r.oneWay, index: i }; }
    }
  }
  if (best) best.dist = Math.sqrt(bd);
  return best;
}

export function createRoam({ map, player = {}, seed = 1 } = {}) {
  const info = map.ROAM || map, bodyOf = (id, b) => b || CARS.find((k) => k.id === id)?.body || 'coupe';
  const skillOf = (id, s) => (s !== undefined ? s : CARS.find((k) => k.id === id)?.skill);
  const spec = { carId: player.carId ?? null, color: player.color || '#ff6b35', name: player.name || 'You' };
  const car = createVehicle({ map, stats: player.stats, body: bodyOf(player.carId, player.body), skill: skillOf(player.carId, player.skill) }), c = car.c;
  const state = { time: 0, seed, player: { id: 'player', isPlayer: true }, traffic: [], events: [] };
  const prev = { x: 0, y: 0, z: 0, course: 0, slide: 0, v: 0, spin: 0 }, waiting = [];
  let shieldAt = 0, acc = 0, dry = null, dryT = 0, stepping = false;
  // Calls made between steps (teleport, recover) are reported by the next step.
  const emit = (type, extra) => (stepping ? state.events : waiting).push({ type, carId: 'player', isPlayer: true, ...extra });
  const save = () => { prev.x = c.x; prev.y = c.y; prev.z = c.z; prev.course = c.course; prev.slide = c.slide; prev.v = c.v; prev.spin = c.spin; };

  function moveTo(x, z, heading) { car.place(x, z, heading); dry = null; dryT = 0; save(); publish(1); }
  function teleport(x, z, heading = 0) { moveTo(x, z, heading); emit('reset', { reason: 'teleport' }); }

  /** Back to the nearest road, in the right-hand lane, facing the way the car was going. */
  function recover(reason = 'recover') {
    const from = dry && c.sunk ? dry : c, q = nearestRoad(map, from.x, from.z), course = c.course;
    if (!q) moveTo(info.spawn.x, info.spawn.z, info.spawn.heading);
    else {
      let h = q.heading;
      if (!q.oneWay && Math.cos(h - course) < 0) h = wrapAngle(h + Math.PI);
      const o = q.oneWay ? 0 : Math.min(q.width / 4, 3.5);
      moveTo(q.x - Math.cos(h) * o, q.z + Math.sin(h) * o, h);
    }
    emit('recover', { reason }); emit('reset', { reason });
  }

  // Traffic belongs to the activities code: it is read here, never moved. The event tells its owner which way to shove.
  function traffic(h) {
    let draft = 0; const list = state.traffic, hd = car.heading, fx = Math.sin(hd), fz = Math.cos(hd);
    for (let i = 0; i < list.length; i++) {
      const o = list[i], p = o.pos, rx = p.x - c.x, rz = p.z - c.z;
      if (rx * rx + rz * rz > 1700 || Math.abs(p.y - c.y) > 2.2) continue;
      const ox = Math.sin(o.heading), oz = Math.cos(o.heading), ovx = o.vx ?? ox * (o.speed || 0), ovz = o.vz ?? oz * (o.speed || 0);
      const long = rx * fx + rz * fz, lat = -rx * fz + rz * fx;
      if (long > 5 && long < 40 && Math.abs(lat) < 2.4 && c.v > 30 && ox * fx + oz * fz > 0.7) draft = Math.max(draft, 1 - Math.max(0, long - 12) / 30);
      const L = (o.len || 4.4) / 2, W = (o.wid || 2) / 2, oa = Math.max(0, L - W);
      if (o.contact === false) continue;                          // its owner handles the bumps (football, pursuit)
      let worst = 0, nx = 0, nz = 0;
      for (let e = -1; e <= 1; e += 2) for (let g = -1; g <= 1; g++) {
        const ax = c.x + fx * 1.2 * e - (p.x + ox * oa * g), az = c.z + fz * 1.2 * e - (p.z + oz * oa * g), d = Math.hypot(ax, az), over = W + 1.05 - d;
        if (over > worst) { worst = over; nx = d > 1e-6 ? ax / d : -fx; nz = d > 1e-6 ? az / d : -fz; }
      }
      if (worst <= 0) continue;
      c.x += nx * worst; c.z += nz * worst;
      const dx = Math.sin(c.course), dz = Math.cos(c.course), into = -((dx * c.v + c.bx - ovx) * nx + (dz * c.v + c.bz - ovz) * nz);
      if (into <= 0) continue;
      if (into > 7 && shieldAt <= state.time && c.skill.id === 'shield') { shieldAt = state.time + 25; emit('shieldUsed', {}); continue; }
      const square = -(dx * nx + dz * nz);                        // 1 = nose first
      if (square > 0.8 && c.v > 0) c.v = Math.max(0, c.v - into * 0.6); else c.v *= 1 - Math.min(0.2, into * 0.006);
      c.bx += nx * Math.min(6, into * 0.3); c.bz += nz * Math.min(6, into * 0.3);
      c.drift = 0;
      if (into > 1 && c.hitCd <= 0) { c.hitCd = 0.3; emit('collision', { kind: 'traffic', wall: false, otherId: o.id, nx: -nx, nz: -nz, closing: into, intensity: clamp(into / 30, 0.05, 1) }); }
    }
    c.draft += clamp(draft - c.draft, -1.2 * h, 0.9 * h);
  }

  function publish(alpha) {
    const o = state.player, mix = (a, b) => a + (b - a) * alpha;
    o.name = spec.name; o.carId = spec.carId; o.color = spec.color;
    const x = mix(prev.x, c.x), z = mix(prev.z, c.z), ground = map.heightAt(x, z), y = c.air ? Math.max(ground, mix(prev.y, c.y)) : ground;
    o.pos = { x, y, z }; o.height = y - ground;
    const course = prev.course + wrapAngle(c.course - prev.course) * alpha;
    o.course = wrapAngle(course); o.heading = wrapAngle(course + mix(prev.slide, c.slide));
    o.vx = Math.sin(c.course) * c.v + c.bx; o.vz = Math.cos(c.course) * c.v + c.bz; o.vy = c.vy;
    o.pitch = c.pitch + c.nose; o.spin = c.spin >= prev.spin ? mix(prev.spin, c.spin) * c.spinDir : 0; o.roll = c.roll + c.lean + o.spin; o.speed = mix(prev.v, c.v); o.steer = c.steer;
    o.drift = clamp(-c.slide / 0.54, -1, 1); o.drifting = c.drift !== 0; o.handbrake = c.handOn; o.driftTime = c.driftT;
    o.airborne = c.air && c.airT > 0.05; o.airTime = c.air ? c.airT : 0;
    o.surface = c.surface; o.offroad = c.offroad; o.inWater = c.sunk; o.slipstream = c.draft; o.boost = c.boostT > 0;
    o.nitro = c.nitro; o.nitroActive = c.nitroOn; o.nitroDuration = c.nitroDur; o.onPad = c.onPad; o.shield = c.skill.id === 'shield' && shieldAt <= state.time;
    o.finished = false; o.eliminated = false;
  }

  const idle = {};
  function step(dt, input) {
    state.events.length = 0; state.events.push(...waiting); waiting.length = 0; stepping = true;
    acc += clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    while (acc >= H - 1e-9) {
      acc -= H; save(); state.time += H;
      car.step(c.sunk ? idle : input || idle, H, emit);
      if (state.traffic.length) traffic(H);
      if (c.sunk) { if (c.wet > 1.3) recover('water'); } else if (!c.air && (dryT += H) > 0.5 && c.surface !== 'water') { dryT = 0; dry = { x: c.x, z: c.z }; }
    }
    stepping = false; publish(clamp(acc / H, 0, 1));
    return state;
  }

  function setCar({ carId, stats, color, body, name, skill } = {}) {
    if (carId !== undefined) spec.carId = carId;
    if (color) spec.color = color;
    if (name) spec.name = name;
    car.setStats(stats || CARS.find((k) => k.id === spec.carId)?.stats, bodyOf(spec.carId, body), skillOf(spec.carId, skill)); publish(1);
  }

  moveTo(info.spawn.x, info.spawn.z, info.spawn.heading);
  return { state, step, teleport, recover: () => recover(), setCar, setTraffic(cars) { state.traffic = cars || []; }, map, vehicle: car };
}
