// Kettle Ball: car football in Valmora. Two teams of one to three cars, one big ball, three minutes.
import { createVehicle } from '../physics/vehicle.js';
import { createArena } from './arena.js';
import { createBall, collideCars } from '../physics/ball.js';
import { CARS } from '../../../shared/catalog.js';
import { clamp, mulberry, wrap } from './util.js';

export const FOOTBALL_RULES = [
  'The ball drops at the centre and rolls off in any direction. Push it into the far goal. Three minutes on the clock; it stops after a goal.',
  'A long shot, struck from well inside your own half, counts double.',
  'Level at the whistle? The next goal wins. After two more minutes it stays a draw.',
  'Hitting the ball fast lifts it. Nitro fills by itself during a match, and a little more with every touch.',
  'Drop back when a team-mate is closer to the ball. They will do the same for you.',
  'If the ball gets stuck, it is thrown back towards the middle.',
];
export const TEAMS = [
  { id: 'ibex', name: 'Kestrel Ibex', short: 'IBX', color: '#6fd3ff' }, { id: 'gulls', name: 'Halcyon Gulls', short: 'GUL', color: '#ff8a3d' },
  { id: 'dockers', name: 'Calder Dockers', short: 'DOC', color: '#ffc857' }, { id: 'owls', name: 'Tannwood Owls', short: 'OWL', color: '#8fe388' },
  { id: 'embers', name: 'Gulch Embers', short: 'EMB', color: '#ff3d7f' }, { id: 'frost', name: 'Auren Frost', short: 'FRO', color: '#c58bff' },
];
/** pace: share of top speed used; react: seconds between decisions; aim: error in radians; reach: seconds they read the ball ahead; boost: use of nitro; craft: how well they allow for the way the ball is already moving; car: pull of their cars against the player's. */
export const FOOTBALL_LEVELS = {
  beginner: { pace: 0.4, react: 0.75, aim: 0.6, reach: 0.8, boost: 0, craft: 0, car: 0.7 }, easy: { pace: 0.55, react: 0.45, aim: 0.4, reach: 1.3, boost: 0, craft: 0.2, car: 0.8 },
  normal: { pace: 0.75, react: 0.25, aim: 0.2, reach: 1.8, boost: 0.25, craft: 0.45, car: 0.9 }, hard: { pace: 0.86, react: 0.16, aim: 0.12, reach: 2.3, boost: 0.5, craft: 0.7, car: 0.98 },
  expert: { pace: 0.95, react: 0.1, aim: 0.07, reach: 2.7, boost: 0.8, craft: 0.9, car: 1.07 }, legend: { pace: 1.04, react: 0.06, aim: 0.05, reach: 3, boost: 1, craft: 1, car: 1.14 },
};
const MATES = ['Pell', 'Tova', 'Quill', 'Storr', 'Rinn', 'Falk', 'Weir', 'Lunde', 'Voss', 'Drum'];
const H = 1 / 120, CLOCK = 180, EXTRA = 120, HARD = ['hard', 'expert', 'legend'];
const PLACES = [[[0, -26]], [[-9, -24], [8, -34]], [[0, -24], [-14, -32], [12, -38]]];
const CONTACT = 3.6;                                                        // metres from ball to car centre when the bumper meets it
const REST = { throttle: 0, brake: 0, steer: 0, nitro: false };

export function createFootball({ map, roam, site, size = 1, difficulty = 'normal', team, player = {}, seed = 1 }) {
  size = clamp(Math.round(size) || 1, 1, 3); if (!FOOTBALL_LEVELS[difficulty]) difficulty = 'normal';
  const rng = mulberry(seed ^ 0xf007), level = FOOTBALL_LEVELS[difficulty], mates = level.pace < FOOTBALL_LEVELS.normal.pace ? FOOTBALL_LEVELS.normal : level, A = createArena(site), ball = createBall({ arena: A, seed }), b = ball.b, ghost = createBall({ arena: A });
  const us = TEAMS.find((t) => t.id === team) || TEAMS[Math.floor(rng() * TEAMS.length)], rest = TEAMS.filter((t) => t !== us), them = rest[Math.floor(rng() * rest.length)];
  const flat = { ROAM: { size: 1e6, waterLevel: -1e9 }, heightAt: () => A.y, surfaceAt: () => 'asphalt', collidersNear: (x, z, r, out) => { out.length = 0; return out; } };
  const cars = [], ai = [], names = [...MATES], from = site.gate || site, bodies = CARS.filter((c) => !c.special && c.body !== 'cab');
  // Everybody drives a car like the player's own, so the garage does not decide the match.
  const own = player.stats || CARS.find((c) => c.id === player.carId)?.stats || {}, kit = { topSpeed: (own.topSpeed ?? 62) * (0.6 + 0.4 * level.car), accel: (own.accel ?? 18) * level.car, handling: own.handling ?? 0.7, grip: own.grip ?? 0.65, nitro: own.nitro ?? 2.5 };
  const fast = Math.min(70, own.topSpeed ?? 62);
  for (let t = 0; t < 2; t++) for (let i = 0; i < size; i++) {
    const me = t === 0 && i === 0, look = bodies[Math.floor(rng() * bodies.length)], name = me ? 'You' : names.splice(Math.floor(rng() * names.length), 1)[0];
    const c = {
      id: me ? 'player' : `fb${t}${i}`, kind: 'football', team: t, slot: i, isPlayer: me, name, carId: me ? player.carId : look.id, body: look.body, color: (t ? them : us).color,
      pos: { x: 0, y: A.y, z: 0 }, x: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, vx: 0, vz: 0, vy: 0, len: 4.4, wid: 2, nitroActive: false,
      car: me ? roam.vehicle : createVehicle({ map: flat, stats: kit, body: 'coupe' }),
      role: 'chase', think: rng() * 0.2, err: 0, eta: 0, goal: { x: 0, z: 0, speed: 0, go: false, nitro: false }, inp: { ...REST }, l: { x: 0, z: 0, h: 0 }, rest: 0, swing: 0, turn: 1, way: 1, wayT: 0, plan: -1, planned: 0, wedge: 0, back: 0, idle: 0, home: null,
    };
    cars.push(c); if (!me) ai.push(c);
  }
  const mine = cars[0], sides = [cars.filter((c) => c.team === 0), cars.filter((c) => c.team === 1)];
  const state = {
    phase: 'kickoff', countdown: 3.4, timeLeft: CLOCK, overtime: false, size, difficulty, siteId: site.id, teams: [us, them], score: [0, 0], ball: b, cars, goals: [A.world(0, -A.L, {}), A.world(0, A.L, {})],
    arena: { x: A.x, z: A.z, hx: A.W, hz: A.L, rot: A.heading }, lastTouch: null, lastScorer: null, possession: [0.5, 0.5], stats: { shots: [0, 0], saves: [0, 0] }, summary: null,
  };
  b.landing = null;
  const engines = ai.map((c) => c.car), path = Array.from({ length: 31 }, () => ({ x: 0, y: 0, z: 0 })), lb = { x: 0, z: 0 }, tmp = {}, touches = [0, 0], strikes = [null, null], mute = () => {};
  let readT = 0, roleT = 0, played = 0, touchZ = 0, touchT = -9, target = -1, still = 0, restX = 0, restZ = 0, elapsed = 0, seenSec = 0, auto = null, out = null;

  // ------------------------------------------------------------------ setting up
  function lineUp() {
    const flip = rng() < 0.5 ? 1 : -1, wide = (rng() < 0.5 ? -1 : 1) * (12 + rng() * 6);
    for (const c of cars) {
      const [x, z] = PLACES[size - 1][c.slot], s = c.team ? -1 : 1, lx = x * flip + (c.slot === 0 ? wide : 0), w = A.world(lx * s, z * s, {}), h = A.heading + (c.team ? Math.PI : 0) + Math.atan2(-lx, -z), k = c.car.c;
      if (c.isPlayer) roam.teleport(w.x, w.z, h); else { c.car.place(w.x, w.z, h); if (Number.isFinite(k.nitro)) k.nitro = Math.max(0.35, k.nitro); }
      c.home = { x: w.x, z: w.z, h }; c.goal.go = false; c.back = c.wedge = c.idle = 0; publish(c);
    }
    // It hangs over the centre spot, then drops.
    ball.reset(A.x, A.z, 9); b.landing = null; state.phase = 'kickoff'; state.countdown = 3.4; state.lastTouch = null; strikes[0] = strikes[1] = null; target = -1; still = 0; restX = b.x; restZ = b.z; readT = roleT = 0;
  }
  function publish(c) {
    const k = c.car.c, h = k.course + k.slide; c.pos.x = c.x = k.x; c.pos.y = k.y; c.pos.z = c.z = k.z; c.heading = wrap(h); c.speed = k.v; c.vx = Math.sin(k.course) * k.v + k.bx; c.vz = Math.cos(k.course) * k.v + k.bz; c.vy = k.vy;
    c.pitch = k.pitch + k.nose; c.roll = k.roll + k.lean; c.nitroActive = !!(k.nitroOn ?? k.nitroLeft > 0); c.drifting = k.drift !== 0; c.braking = c.inp.brake > 0.3;
  }

  // ------------------------------------------------------------------ the drivers' heads
  /** Where the ball will be over the next three seconds, if nobody touches it. */
  function readBall() {
    const g = ghost.b; g.x = b.x; g.y = b.y; g.z = b.z; g.vx = b.vx; g.vy = b.vy; g.vz = b.vz; b.landing = null; const high = b.y > A.y + b.r + 1.5;
    for (let i = 0; i <= 30; i++) {
      A.local(g.x, g.z, tmp); path[i].x = tmp.x; path[i].z = tmp.z; path[i].y = g.y - A.y;
      if (high && !b.landing && g.y < A.y + b.r + 0.25) b.landing = { x: g.x, z: g.z, t: i / 10 };
      for (let k = 0; k < 4; k++) ghost.step(0.025);
    }
  }
  const side = (c) => (c.team ? -1 : 1);
  /** Own-team view: everybody attacks +z. */
  function sense(c) { const k = c.car.c, s = side(c); A.local(k.x, k.z, tmp); c.l.x = tmp.x * s; c.l.z = tmp.z * s; c.l.h = wrap(k.course - A.heading + (c.team ? Math.PI : 0)); }
  /** Who goes for the ball, who waits for the rebound, who minds the goal. Team-mates make room for a player who is on the ball. */
  function roles() {
    for (let t = 0; t < 2; t++) {
      const list = sides[t], s = t ? -1 : 1, bx = path[6].x * s, bz = path[6].z * s;
      for (const c of list) {
        sense(c); c.idle = Math.abs(c.car.c.v) < 2 ? c.idle + 0.2 : 0; const dx = bx - c.l.x, dz = bz - c.l.z, off = Math.abs(wrap(Math.atan2(dx, dz) - c.l.h));
        c.eta = Math.hypot(dx, dz) / 24 + off * 0.35 + (c.l.z > bz + 2 ? 0.9 : 0) - (c.role === 'chase' ? 0.3 : 0) - (c.isPlayer && !auto ? 0.15 : 0) + (c.idle > 1.5 ? 3 : 0);
      }
      const order = [...list].sort((x, y) => x.eta - y.eta), others = order.slice(1).sort((x, y) => x.l.z - y.l.z); order[0].role = 'chase';
      if (others.length === 2) { others[0].role = 'guard'; others[1].role = 'support'; } else if (others.length) others[0].role = bz < 12 ? 'guard' : 'support';
    }
  }
  function decide(c, lv) {
    const s = side(c), G = c.goal, me = c.l, { L, W } = A, bx0 = path[0].x * s, bz0 = path[0].z * s; sense(c); G.go = true; G.nitro = false;
    let { role } = c; if (role === 'guard') {
      // The keeper goes when the ball is close, or when it is on its way in.
      let coming = false; for (let i = 0; i < lv.reach * 10; i++) if (path[i].z * s < -L + 6 && Math.abs(path[i].x) < A.G + 4) coming = true;
      if (me.z < bz0 && (coming || (bz0 < -L * 0.45 && Math.hypot(bx0 - me.x, bz0 - me.z) < 26))) role = 'chase';
    }
    if (role === 'guard') {
      const f = clamp(0.16 + ((bz0 + L) / (2 * L)) * 0.36, 0.14, 0.5); G.x = clamp(bx0 * f * 1.1, -W * 0.5, W * 0.5); G.z = -L + 4 + (bz0 + L) * f; G.speed = Math.hypot(G.x - me.x, G.z - me.z) * 1.3; return;
    }
    if (role === 'support') { G.x = clamp(bx0 * 0.35 - Math.sign(bx0 || 1) * 7, -W * 0.7, W * 0.7); G.z = clamp(bz0 - 21, -L + 10, L - 24); G.speed = Math.hypot(G.x - me.x, G.z - me.z) * 1.2; return; }
    // Chase. For each moment on the ball's path: which way can it be hit, where must the car be for that, and is there time?
    const v = Math.abs(c.car.c.v), vmax = fast * Math.min(1, lv.pace), last = Math.round(lv.reach * 10); let ax = 0, az = 1, bx = 0, bz = 0, d = 1, line = 0;
    // Stay with the last plan while it still works, so quick thinkers do not dither.
    const plan = Math.round((c.plan - elapsed) * 10), keep = plan >= 0 && plan <= last && touchT < c.planned;
    for (let q = keep ? -1 : 0; q <= last; q += q < 0 ? 1 : 2) {
      const i = q < 0 ? plan : q, p = path[i]; if (p.y > b.r + 2.2 && i < last - 1) continue;
      bx = p.x * s; bz = p.z * s; const dx = bx - me.x, dz = bz - me.z; d = Math.hypot(dx, dz) || 1;
      // Any forward direction will do in the own half; the closer to their goal, the more it has to be on target.
      // Always a little past the middle, towards the far post: a rolling ball never turns as far as it is asked to.
      const goalward = Math.atan2(-bx, L + 2 - bz), free = 1.15 * clamp((-L * 0.05 - bz) / (L * 0.5), 0, 1) + 0.45 * clamp((-L * 0.55 - bz) / (L * 0.3), 0, 1);
      const turn = wrap(Math.atan2(dx, dz) - goalward), far = Math.atan2(A.G * 0.3 * lv.craft, L + 2 - bz), aim = goalward + c.err + (Math.abs(turn) < free ? turn : Math.sign(turn) * (free - far));
      // The ball keeps the speed it has: hit it so that old and new speed together point the right way.
      const j = Math.min(i, 29), ux = (path[j + 1].x - path[j].x) * s * 10, uz = (path[j + 1].z - path[j].z) * s * 10, V = Math.max(24, ux * Math.sin(aim) + uz * Math.cos(aim) + 14);
      ax = Math.sin(aim) * V - ux * (0.4 + 1.2 * lv.craft); az = Math.cos(aim) * V - uz * (0.4 + 1.2 * lv.craft); const m = Math.hypot(ax, az) || 1; ax /= m; az /= m; line = (dx * ax + dz * az) / d;
      if (line > 0.3) { const k = CONTACT + (1 - line) * Math.min(d * 0.7, 14); if (d < CONTACT + 1.5 && line > 0.8) { G.x = bx + ax * 2; G.z = bz + az * 2; } else { G.x = bx - ax * k; G.z = bz - az * k; } }
      else {
        // On the wrong side: swing round behind the ball without knocking it home.
        if (elapsed > c.wayT) c.way = dx * az - dz * ax > 0 ? -1 : 1; c.wayT = elapsed + 0.5; const { way } = c, wide = clamp(d * 0.4, 4.5, 8); G.x = bx - ax * 9 + az * way * wide; G.z = bz - az * 9 - ax * way * wide;
      }
      // Push the ball along when far out, strike it hard once the goal is in range.
      const run = ((path[1].x - path[0].x) * ax + (path[1].z - path[0].z) * az) * s * 10;
      G.speed = line > 0.3 ? Math.max(14, run + (L - bz < 42 && line > 0.9 ? 34 : 15) + Math.max(0, Math.hypot(G.x - me.x, G.z - me.z) - 1) * 2.2) : 9 + Math.sqrt(26 * Math.hypot(G.x - me.x, G.z - me.z));       // arrive there able to turn
      G.x = clamp(G.x, -W + 2.5, W - 2.5); G.z = clamp(G.z, -L + 2, L - 2);
      const go = Math.hypot(G.x - me.x, G.z - me.z), off = Math.abs(wrap(Math.atan2(G.x - me.x, G.z - me.z) - me.h)), need = go / Math.min(vmax, v * 0.65 + 14) + off * 0.3 + (line > 0.3 ? 0 : 0.5);
      if (need <= i / 10 + (q < 0 ? 0.4 : 0.1)) { c.plan = elapsed + i / 10; if (q >= 0) c.planned = elapsed; break; }
    }
    G.nitro = d > 9 && line > 0.3 && c.car.c.v < vmax && rng() < lv.boost; if (line <= 0.3 && bz < me.z - 14) G.nitro = rng() < lv.boost;
  }
  function drive(c, lv, dt) {
    const I = c.inp, G = c.goal, k = c.car.c;
    if ((c.think -= dt) <= 0) { c.think = lv.react * (0.8 + rng() * 0.4); c.err = (rng() + rng() - 1) * lv.aim * 1.6; decide(c, lv); } else sense(c);
    if (!G.go) { I.throttle = 1; I.brake = I.steer = 0; I.nitro = false; return I; }
    const dx = G.x - c.l.x, dz = G.z - c.l.z, d = Math.hypot(dx, dz), e = wrap(Math.atan2(dx, dz) - c.l.h), off = Math.abs(e), { v } = k;
    let want = Math.min(G.speed, fast * lv.pace); if (off > 0.06) want = Math.min(want, off > 1.45 ? 11 : Math.max(11, Math.sqrt((c.car.cornering() * 0.9 * d) / (2 * Math.sin(off)))));   // no faster than the bend allows
     if (G.speed < 9 && d < 3) want = 0;
    // Aim off for the wheel's lag, and never hold full lock at speed: that would start a slide.
    const lock = v > 24 ? 0.92 : 1; I.steer = clamp((-(e + k.w * (lv.lag ?? 0.03)) * (lv.gain ?? 6)) / Math.max(0.4, c.car.turnRate(Math.max(5, Math.abs(v)))), -lock, lock);
    // Turning right round next to a wall: take the side with room.
    if (off > 1.7 && Math.abs(v) < 26) {
      if ((c.swing -= dt) <= 0) { const r = I.steer > 0 ? 1 : -1, ox = -Math.cos(c.l.h) * 11, oz = Math.sin(c.l.h) * 11; c.turn = A.wall(c.l.x + ox * r, c.l.z + oz * r, 1, false) && !A.wall(c.l.x - ox * r, c.l.z - oz * r, 1, false) ? -r : r; c.swing = 0.6; }
      I.steer = c.turn;
    } else c.swing = 0; I.throttle = v < want ? 1 : 0; I.brake = v > want + 3 ? Math.min(1, (v - want) / 12 + 0.15) : 0; I.nitro = G.nitro && off < 0.25 && v > 8;
    // A target inside the turning circle is never reached by circling: back up, turning towards it.
    if (c.back <= 0 && c.rest <= 0 && off > 0.8 && v < 15 && d < (off > 1.57 ? 15 : 13 * Math.sin(off))) { c.back = 0.75 + 0.2 * off; c.rest = c.back + 0.7; }
    c.rest -= dt;
    // Never bump the ball towards the own goal: go round it.
    if (!lv.free && state.phase !== 'goal' && b.y < A.y + b.r + 1.6) {
      const t = side(c); A.local(b.x, b.z, tmp); const x = tmp.x * t - c.l.x, z = tmp.z * t - c.l.z, r = Math.hypot(x, z) || 1, hx = Math.sin(c.l.h), hz = Math.cos(c.l.h), front = (x * hx + z * hz) / r;
      if (r < 9 + Math.max(0, v) * 0.8 && front > 0.5 && z / r < -0.15 && hz < 0.25) {
        // Pass it on the side the car is already on, unless a wall is there.
        const to = Math.atan2(x, z), miss = 4.6; let s = wrap(c.l.h - to) > 0 ? 1 : -1; if (Math.abs(tmp.x) > A.W - 7) s = (tmp.x * t > 0 ? -1 : 1) * (z < 0 ? 1 : 1);
        const way = to + s * Math.asin(Math.min(0.95, miss / r)), off2 = wrap(way - c.l.h); I.steer = clamp((-off2 * 6) / Math.max(0.4, c.car.turnRate(Math.max(5, v))), -1, 1); if (Math.abs(off2) > 0.6 && r < 8) { I.throttle = 0; I.brake = 0.8; } else { I.throttle = 1; I.brake = 0; }
      }
    }
    const nose = A.wall((c.l.x + Math.sin(c.l.h) * 3.4), (c.l.z + Math.cos(c.l.h) * 3.4), 0.6, true); if (nose && off > 0.7 && Math.abs(v) < 7 && c.back <= 0) c.back = 0.55;   // nose to the wall: back off and turn
    c.wedge = want > 5 && Math.abs(v) < 1.5 && c.back <= 0 ? c.wedge + dt : 0; if (c.wedge > 0.7) { c.back = 0.8; c.wedge = 0; }
    if (c.back > 0) { c.back -= dt; I.throttle = 0; I.brake = 1; I.steer = -Math.sign(I.steer || 1) * 0.8; I.nitro = false; }
    return I;
  }

  // ------------------------------------------------------------------ contact
  function onBall(type, e) {
    if (type !== 'ballHit' || state.phase === 'goal' || state.phase === 'done') return;
    const c = cars.find((o) => o.id === e.carId); if (!c) return;
    const t = c.team, was = target; A.local(b.x, b.z, tmp); target = -1;
    // Is it on its way into a goal now?
    const vz = b.vx * A.sin + b.vz * A.cos, vx = b.vx * A.cos - b.vz * A.sin, dir = Math.sign(vz), eta = (A.L - tmp.z * dir) / Math.max(0.1, Math.abs(vz)); if (Math.abs(vz) > 9 && eta < 2.6 && Math.abs(tmp.x + vx * eta) < A.G) target = dir > 0 ? 0 : 1;
    if (elapsed - touchT > 0.4 || state.lastTouch?.id !== c.id) {
      if (target === t && was !== t) state.stats.shots[t]++;
      if (was === 1 - t && target !== was) { state.stats.saves[t]++; out.event({ type: 'save', team: t, id: c.id }); if (c.isPlayer) out.message('Saved!', 'good'); }
      touches[t]++; const n = touches[0] + touches[1]; state.possession[0] = touches[0] / n; state.possession[1] = touches[1] / n;
      out.event({ type: 'touch', id: c.id, team: t, power: e.power }); if (Number.isFinite(c.car.c.nitro)) c.car.c.nitro = Math.min(1, c.car.c.nitro + 0.06);
    }
    touchT = elapsed;
    // A defender who only gets a corner of a shot on target does not take the goal from the shooter.
    if (was === 1 - t && target === was) return;
    touchZ = tmp.z * side(c); strikes[t] = { id: c.id, team: t, name: c.name, at: elapsed, z: touchZ }; state.lastTouch = { id: c.id, team: t, name: c.name, pushed: (c.vx * A.sin + c.vz * A.cos) * side(c) < -4 };
  }

  // ------------------------------------------------------------------ the match
  function goal(t, emit) {
    // Off a defender who was only in the way it is still the attacker's goal.
    let l = state.lastTouch; if (l && l.team !== t && strikes[t] && elapsed - strikes[t].at < (l.pushed ? 2.5 : 7)) { l = strikes[t]; touchZ = l.z; }
    const own = l ? l.team !== t : false, points = !own && l && touchZ < -8 ? 2 : 1, speed = Math.hypot(b.vx, b.vy, b.vz); state.score[t] += points;
    state.lastScorer = { name: l?.name ?? '', id: l?.id ?? null, team: t, own, points, speed }; state.phase = 'goal'; state.countdown = 2.6;
    emit.event({ type: 'goal', team: t, points, own, name: l?.name, speed }); emit.sound(t === 0 ? 'fare' : 'lost'); emit.message(points === 2 ? `Long shot! Two points for ${state.teams[t].name}` : own ? 'Own goal' : t === 0 ? 'Goal!' : `${them.name} score`, 'big');
  }
  function finish(emit) {
    const [a, o] = state.score, won = a > o, stars = !won ? 0 : a - o < 2 ? 1 : HARD.includes(difficulty) ? 3 : 2, pct = Math.round(state.possession[0] * 100); state.phase = 'done'; state.countdown = 0;
    const lines = [['Score', `${a} : ${o}`], ['Shots', `${state.stats.shots[0]} : ${state.stats.shots[1]}`], ['Saves', `${state.stats.saves[0]} : ${state.stats.saves[1]}`], ['Touches', `${pct}% : ${100 - pct}%`]];
    state.summary = { won, draw: a === o, score: [a, o], stars, overtime: state.overtime, duration: Math.round(played), title: won ? `${us.name} win` : a === o ? 'All square' : `${them.name} win`, lines };
    emit.sound(won ? 'fare' : 'ok'); emit.message(state.summary.title, 'big');
    emit.result({ type: 'football', id: site.id, score: a, stars, details: { goalsFor: a, goalsAgainst: o, won, size, difficulty, duration: Math.round(played), overtime: state.overtime } }, state.summary.title, lines);
  }
  function hold() { for (const c of cars) { const k = c.car.c; k.x = c.home.x; k.z = c.home.z; k.course = c.home.h; k.v = k.bx = k.bz = k.slide = 0; publish(c); } }

  function step(dt, P, physics, emit) {
    out = emit; elapsed += dt;
    for (const e of physics) if (e.type === 'collision' && e.otherId) { const c = ai.find((o) => o.id === e.otherId); if (c) { const p = 1 + (e.intensity ?? 0.3) * 13; c.car.c.bx += (e.nx || 0) * p; c.car.c.bz += (e.nz || 0) * p; } }
    if (state.phase === 'kickoff') {
      const was = Math.ceil(state.countdown); state.countdown = Math.max(0, state.countdown - dt); const n = Math.ceil(state.countdown); if (n !== was && n > 0 && n <= 3) emit.sound('tick');
      hold(); if (state.countdown > 0) return;
      { const a = rng() * 6.283, w = 2 + rng() * 5; b.vx = Math.sin(a) * w; b.vz = Math.cos(a) * w; b.vy = 0; }                                   // no two kick-offs are alike
      state.phase = state.overtime ? 'overtime' : 'play'; emit.sound('go'); emit.event({ type: 'kickoff' });
    }
    // Out of the arena (recover key, a gap)? Back to the own half.
    const k = mine.car.c; A.local(k.x, k.z, tmp);
    if (Math.abs(tmp.x) > A.W + 3 || Math.abs(tmp.z) > A.L + A.goalDepth + 3) { A.world(0, -A.L + 12, tmp); roam.teleport(tmp.x, tmp.z, A.heading); } else A.keepIn(mine.car, mute);

    if ((readT -= dt) <= 0) { readT = 0.1; readBall(); }
    if ((roleT -= dt) <= 0) { roleT = 0.2; roles(); }
    for (const c of ai) if (state.phase === 'done') { c.inp.steer = c.inp.throttle = 0; c.inp.brake = c.car.c.v > 1 ? 0.6 : 0; c.inp.nitro = false; } else drive(c, c.team ? level : mates, dt);
    const n = Math.max(1, Math.round(dt / H)), h = dt / n; publish(mine);
    for (let i = 1; i <= n; i++) {
      for (const c of ai) { c.car.step(c.inp, h, mute); A.keepIn(c.car, mute); }
      collideCars(engines);
      for (const c of ai) publish(c);
      mine.pos.x = k.x - mine.vx * h * (n - i); mine.pos.z = k.z - mine.vz * h * (n - i); ball.step(h, cars, onBall);     // the player's car has already made this frame's move
    }
    for (const c of cars) if (Number.isFinite(c.car.c.nitro)) c.car.c.nitro = Math.min(1, c.car.c.nitro + 0.035 * dt);
    if (state.phase === 'goal') { if ((state.countdown -= dt) <= 0) { if (state.overtime || state.timeLeft <= 0) finish(emit); else lineUp(); } return; }
    if (state.phase === 'done') return;
    played += dt; A.local(b.x, b.z, lb); if (Math.abs(lb.z) > A.L + b.r * 0.4) return goal(lb.z > 0 ? 0 : 1, emit);
    // A ball that stays in one spot is thrown back into play.
    if ((b.x - restX) ** 2 + (b.z - restZ) ** 2 > 36) { restX = b.x; restZ = b.z; still = 0; }
    else if ((still += dt) > 9) {
      still = 0; if (Math.hypot(lb.x, lb.z) > 12) { A.world(lb.x * 0.2, lb.z * 0.2, tmp); b.vx = (tmp.x - b.x) * 0.55; b.vz = (tmp.z - b.z) * 0.55; b.vy = 12; emit.event({ type: 'throwin' }); emit.message('Ball back in play', 'info'); emit.sound('tick'); }
    }
    state.timeLeft = Math.max(0, state.timeLeft - dt); const sec = Math.ceil(state.timeLeft); if (sec !== seenSec && sec <= 10 && sec > 0 && !state.overtime) emit.sound('tick'); seenSec = sec;
    if (state.timeLeft <= 0) {
      if (!state.overtime && state.score[0] === state.score[1]) { state.overtime = true; state.timeLeft = EXTRA; emit.message('Extra time: next goal wins', 'big'); lineUp(); } else finish(emit);
    }
  }

  lineUp();
  return {
    state, step, traffic: ai, arena: A,
    /** Input for the player's own car from the same brain as the others: demos and tests. */
    autopilot(id = 'normal', dt = 1 / 60) { auto = FOOTBALL_LEVELS[id]; return state.phase === 'kickoff' || state.phase === 'done' ? REST : drive(mine, auto, dt); },
    dispose() { roam.teleport(from.x, from.z, from.heading ?? 0); roam.setTraffic([]); },
  };
}
