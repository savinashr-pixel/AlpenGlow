// Cops and robbers in Valmora: the Road Wardens against the Magpies, on either side, against the clock.
// Cars wear down with contact or are boxed in until they roll to a stop. Nobody is hurt and nothing is fired.
import { MAX_SPEED } from '../../../shared/limits.js';
import { createPilot } from './pilot.js';
import { collideCars } from '../physics/ball.js';
import { CARS } from '../../../shared/catalog.js';
import { clamp, mulberry, pick, wrap } from './util.js';

export const FORCES = { cop: { name: 'Valmora Road Wardens', short: 'Wardens', color: '#5aa9ff' }, robber: { name: 'The Magpies', short: 'Magpies', color: '#ffb52e' } };
export const PURSUIT_RULES = {
  cop: ['Stop every Magpie before the clock runs out.', 'Bump them to wear them down, stay right on their tail, or box them in until they give up.', 'Their last known place is on the map. It is updated when you see them, and by radio every few seconds.',
    'Far from you they drive calmly. Come closer and they run.', 'Stopping them all with time to spare earns more stars.'],
  robber: ['Stay free until the clock runs out.', 'Every bump from a Warden wears your car down. Standing still beside one ends it, and beside two it ends quickly.', 'Break the line of sight behind hills, buildings and corners. After a while they lose you and start to search.',
    'Do not hide too long in one spot: somebody will phone it in.', 'Out of sight your car recovers a little. A car in good shape at the end earns more stars.'],
};
/**
 * top/pace: how fast the computer drives, against the player's car. sight: metres; memory: seconds they remember you; radio: seconds between tips and their error in metres.
 * hurt: wear per bump on the player; box: seconds to box the player in. flee/nerve: speed and toughness of the Magpies; notice: metres at which they run. time: seconds, plus per car.
 */
export const PURSUIT_LEVELS = {
  beginner: { top: 0.74, pace: 0.5, sight: 95, memory: 4, radio: 24, error: 150, hurt: 0.5, box: 4.5, flee: 0.62, nerve: 0.6, notice: 90, time: 90, per: 60, hold: 100 },
  easy: { top: 0.8, pace: 0.6, sight: 115, memory: 5, radio: 21, error: 130, hurt: 0.65, box: 4, flee: 0.7, nerve: 0.75, notice: 110, time: 85, per: 55, hold: 115 },
  normal: { top: 0.86, pace: 0.7, sight: 135, memory: 6, radio: 18, error: 110, hurt: 0.8, box: 3.4, flee: 0.77, nerve: 0.9, notice: 130, time: 80, per: 50, hold: 130 },
  hard: { top: 0.92, pace: 0.82, sight: 155, memory: 7.5, radio: 16, error: 90, hurt: 0.95, box: 3, flee: 0.85, nerve: 1.2, notice: 150, time: 75, per: 46, hold: 145 },
  expert: { top: 0.97, pace: 0.92, sight: 175, memory: 9, radio: 14, error: 70, hurt: 1.05, box: 2.6, flee: 0.92, nerve: 1.38, notice: 170, time: 72, per: 43, hold: 160 },
  legend: { top: 0.99, pace: 1, sight: 195, memory: 10, radio: 12, error: 55, hurt: 1.02, box: 2.3, flee: 0.95, nerve: 1.5, notice: 190, time: 72, per: 45, hold: 170 },
};
const WARDENS = ['Warden Holm', 'Warden Birk', 'Warden Aster', 'Warden Pine', 'Warden Slate', 'Warden Lark'], MAGPIES = ['Quick Tansy', 'Uncle Gravel', 'The Twins', 'Velvet Joss', 'Penny Swift', 'Old Buttons'];
const H = 1 / 120, MAX_SCORE = 3600, POLICE_BODY = 'patrol';
const quiet = () => {};
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createPursuit({ map, net, nav, roam, traffic, side = 'robber', count = 2, difficulty = 'normal', site = null, player = {}, seed = 1 }) {
  side = side === 'cop' ? 'cop' : 'robber'; count = clamp(Math.round(count) || 1, 1, 6); if (!PURSUIT_LEVELS[difficulty]) difficulty = 'normal';
  const base = PURSUIT_LEVELS[difficulty], crowd = 1 + 0.3 * (count - 1), L = { ...base, hurt: base.hurt / crowd, box: base.box * (1 + 0.12 * (count - 1)) }, rng = mulberry(seed ^ 0xc0b5), police = side === 'robber', me = roam.vehicle.c, nodes = [...net.nodes.values()], near = [], engines = [], units = [];
  const own = player.stats || CARS.find((c) => c.id === player.carId)?.stats || {}, f = police ? L.top : L.flee, stats = { topSpeed: (own.topSpeed ?? 62) * f, accel: (own.accel ?? 18) * (0.62 + 0.38 * f), handling: 0.75, grip: police ? 0.68 : 0.6, nitro: 2.5 };
  const total = police ? L.hold : L.time + L.per * count, names = [...(police ? WARDENS : MAGPIES)], looks = CARS.filter((c) => !c.special && !['cab', 'van'].includes(c.body)), mine = { id: 'player', name: 'You', role: side, isPlayer: true, state: 'free', mode: 'player', police: side === 'cop', siren: false, lights: side === 'cop', worn: 0, seen: true, x: 0, z: 0, heading: 0 };
  const state = { phase: 'countdown', countdown: 3.5, timeLeft: total, timeTotal: total, side, difficulty, caught: 0, total: police ? 1 : count, force: FORCES.cop, crew: FORCES.robber, units: [mine], targetId: null, worn: 0, boxed: 0, sight: police ? 1 : 0, status: police ? 'seen' : 'clear', hidden: false, lastSeen: null, search: null,
    hideouts: map.ROAM.sites.filter((s) => s.type === 'pursuit' && s.side === 'robber').map(({ id, name, x, z }) => ({ id, name, x, z })), bonus: 0, score: 0, summary: null, siteId: site?.id ?? null };
  const known = { x: 0, z: 0, vx: 0, vz: 0, age: 0 }, rest = { x: 0, z: 0, t: 0 }, tmp = {}; let elapsed = 0, freeT = 0, radioT = L.radio, tick = 0, wasHidden = false, escapes = 0, hold = null, bumpT = -9, boxSaid = false;

  // ------------------------------------------------------------------ seeing
  /** Clear line between two spots at window height? Hills and buildings block it. */
  function sees(ax, ay, az, bx, by, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 9);
    for (let i = 1; i < n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t + 1.5; if (map.heightAt(x, z) > y) return false;
      near.length = 0; map.collidersNear(x, z, 1.2, near);
      for (const o of near) if (!o.soft && (o.h ?? 50) > 2.2) {
        if (o.kind !== 'box') { if ((o.r || 0) > 1.4 && Math.hypot(x - o.x, z - o.z) < o.r) return false; continue; }
        const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), dx = x - o.x, dz = z - o.z; if (Math.abs(dx * c - dz * s) < o.hx && Math.abs(dx * s + dz * c) < o.hz) return false;
      }
    }
    return true;
  }
  /** Could the player see this spot now? Cars are only ever moved where the answer is no. */
  function inView(x, z) {
    const d = Math.hypot(x - me.x, z - me.z); if (d > 420) return false; if (d < 90) return true;
    const ahead = ((x - me.x) * Math.sin(me.course) + (z - me.z) * Math.cos(me.course)) / d; return ahead > -0.2 && sees(me.x, me.y, me.z, x, map.heightAt(x, z), z);
  }
  /** A spot on a road between lo and hi metres from `at`, out of the player's view. */
  function hiddenSpot(at, lo, hi) {
    for (let i = 0; i < 12; i++) {
      const a = rng() * 6.283, r = lo + rng() * (hi - lo), q = net.nearest(at.x + Math.sin(a) * r, at.z + Math.cos(a) * r, 120, tmp); if (!q || q.edge.width < 7) continue;
      const d = gap(q, at); if (d < lo * 0.8 || d > hi * 1.3 || inView(q.x, q.z) || units.some((u) => gap(u.pos, q) < 14) || Math.hypot(q.x - me.x, q.z - me.z) < 110) continue;
      const toward = (at.x - q.x) * q.tx + (at.z - q.z) * q.tz >= 0 ? 1 : -1; return { x: q.x, z: q.z, h: Math.atan2(q.tx * toward, q.tz * toward) };
    }
    return null;
  }

  // ------------------------------------------------------------------ setting up
  if (site) roam.teleport(site.x, site.z, site.heading ?? me.course);
  hold = { x: me.x, z: me.z, h: me.course }; known.x = rest.x = me.x; known.z = rest.z = me.z;
  for (let i = 0; i < count; i++) {
    const look = pick(rng, looks), u = {
      id: `${police ? 'wd' : 'mp'}${i + 1}`, kind: police ? 'police' : 'robber', name: names.splice(Math.floor(rng() * names.length), 1)[0], role: police ? 'cop' : 'robber', isPlayer: false, police, state: 'free', mode: police ? 'chase' : 'cruise', worn: 0, boxed: 0, seen: false, siren: false, lights: police,
      carId: police ? null : look.id, body: police ? POLICE_BODY : look.body, color: police ? '#f2f6fb' : pick(rng, look.colors || ['#ffb52e']), pos: { x: 0, y: 0, z: 0 }, x: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, steer: 0, drift: 0, vx: 0, vz: 0, len: 4.4, wid: 2, braking: false, nitroActive: false,
      pilot: createPilot({ map, nav, stats, body: police ? 'coupe' : look.body, pace: police ? L.pace : 0.55 + 0.45 * L.flee, lane: ((i % 3) - 1) * 2.1 }), i, view: false, eyeT: i * 0.04, goal: { x: 0, z: 0 }, goalT: 0, tryN: 0, best: null, hitT: -9, wet: 0, last: { x: 0, z: 0 }, moveT: 0, farT: 0,
    };
    let s = null; for (let k = 0; k < 14 && !s; k++) s = hiddenSpot(hold, police ? 190 : 240 + i * 60, (police ? 300 : 460 + i * 90) + k * 60);
    if (!s) { const n = nodes.filter((o) => gap(o, hold) > 200).sort((a, b) => gap(a, hold) - gap(b, hold))[i * 2]; s = { x: n.x, z: n.z, h: 0 }; }
    u.pilot.place(s.x, s.z, s.h); u.last.x = s.x; u.last.z = s.z; units.push(u); engines.push(u.pilot.car); publish(u); state.units.push(u);
  }
  state.cars = state.units;
  function publish(u) {
    const k = u.pilot.car.c; u.pos.x = u.x = k.x; u.pos.y = k.y; u.pos.z = u.z = k.z; u.heading = wrap(k.course + k.slide); u.pitch = k.pitch + k.nose; u.roll = k.roll + k.lean; u.speed = k.v; u.steer = k.steer; u.drift = clamp(-k.slide / 0.54, -1, 1);
    u.vx = Math.sin(k.course) * k.v + k.bx; u.vz = Math.cos(k.course) * k.v + k.bz; u.braking = u.pilot.inp.brake > 0.3; u.nitroActive = !!k.nitroOn;
  }
  /** Moves a car that is lost, wet or wedged, if nobody can see it go or arrive. */
  function relocate(u, at, lo, hi) { if (elapsed < u.moveT || elapsed < freeT) return false; u.moveT = elapsed + 1.2; freeT = elapsed + 0.15; if (inView(u.x, u.z)) return false; const s = hiddenSpot(at, lo, hi); if (!s) return false; u.pilot.place(s.x, s.z, s.h); u.wet = u.farT = 0; publish(u); return true; }

  // ------------------------------------------------------------------ wardens after the player
  /** Shared knowledge: every warden hears what one of them sees. */
  function look(dt) {
    let any = false;
    for (const u of units) {
      if ((u.eyeT -= dt) <= 0) {
        u.eyeT = 0.2; const dx = me.x - u.x, dz = me.z - u.z, d = Math.hypot(dx, dz), front = (dx * Math.sin(u.heading) + dz * Math.cos(u.heading)) / (d || 1);
        u.view = d < 22 || (d < L.sight && (front > 0.1 || d < 40) && sees(u.x, u.pos.y, u.z, me.x, me.y, me.z));
      }
      any ||= u.view; u.seen = u.view;
    }
    return any;
  }
  function chaseBrain(dt, emit) {
    const any = look(dt), S = state;
    if (any) {
      if (S.sight <= 0) { emit.sound('spotted'); emit.message('They have seen you', 'bad'); emit.event({ type: 'pursuit', kind: 'spotted' }); }
      Object.assign(known, { x: me.x, z: me.z, vx: Math.sin(me.course) * me.v, vz: Math.cos(me.course) * me.v, age: 0 }); S.sight = 1; radioT = L.radio;
    } else { known.age += dt; S.sight = Math.max(0, 1 - known.age / L.memory); if (known.age < 1.5) { known.x = me.x; known.z = me.z; } }          // they can guess the next corner
    S.hidden = S.sight <= 0; S.status = any ? 'seen' : S.hidden ? 'hidden' : 'hunted'; S.lastSeen = { x: known.x, z: known.z };
    if (S.hidden && !wasHidden) { S.search = { x: known.x, z: known.z, r: 90 }; if (escapes < 5) { escapes++; S.bonus += 100; } emit.sound('hidden'); emit.message('You have lost them', 'good'); emit.event({ type: 'pursuit', kind: 'hidden' }); }
    if (!S.hidden) S.search = null; wasHidden = S.hidden;
    // Tips by radio: rough on the move, exact for somebody who stays put.
    if (gap(rest, me) > 45) { rest.x = me.x; rest.z = me.z; rest.t = 0; } else rest.t += dt;
    if (S.hidden) {
      S.search.r = Math.min(260, S.search.r + 6 * dt);
      if ((radioT -= dt) <= 0) {
        const put = rest.t > 20, a = rng() * 6.283, r = Math.sqrt(rng()) * (put ? 22 : L.error); radioT = put ? L.radio * 0.6 : L.radio; known.x = me.x + Math.sin(a) * r; known.z = me.z + Math.cos(a) * r; known.vx = known.vz = 0; S.search = { x: known.x, z: known.z, r: put ? 45 : L.error + 40 };
        for (const u of units) u.goalT = 0; emit.message(put ? 'Somebody has phoned in where you are' : 'The Wardens have a tip', 'info'); emit.event({ type: 'pursuit', kind: 'hint' });
      }
    }
    const order = [...units].sort((a, b) => gap(a, known) - gap(b, known));
    order.forEach((u, n) => {
      const d = gap(u, me); u.siren = u.lights = !S.hidden; u.goalT -= dt; u.state = 'free';
      if (S.hidden) {
        if (u.mode !== 'search') { u.mode = 'search'; u.goalT = 0; }
        if (u.goalT <= 0 || gap(u, u.goal) < 16) { const a = rng() * 6.283, r = Math.sqrt(rng()) * S.search.r; u.goal.x = S.search.x + Math.sin(a) * r; u.goal.z = S.search.z + Math.cos(a) * r; u.goalT = 14; u.pilot.forget(); }
        return;
      }
      // The nearest hangs on; the others make for the road ahead.
      const lead = n === 0 ? clamp(d / 45, 0.15, 1.3) : clamp(d / 32, 0.3, 2.2 + n * 0.8), cut = n > 0 && d > 45 && Math.hypot(known.vx, known.vz) > 14; u.mode = cut ? 'cutoff' : 'chase'; u.goal.x = known.x + known.vx * lead; u.goal.z = known.z + known.vz * lead;
    });
  }
  function driveWarden(u, dt, others) {
    const d = gap(u, me), k = u.pilot.car.c, S = state; let direct = false, max = 99, nitro = false;
    if (u.mode === 'search') max = 19 + 12 * L.pace;
    else {
      direct = u.view && d < 75 && (d < 30 || Math.abs(me.y - k.y) < 10); nitro = d > 60 && L.pace > 0.8;
      if (d < 60) max = Math.abs(me.v) + (d > 14 ? 13 : 6 + 9 * L.pace);                                    // close in, do not ram at full speed
      if (elapsed < bumpT + 1.3 && d < 12) max = Math.max(0, Math.abs(me.v) - 4);                          // after a bump: give the player a moment
    }
    // Catches up while out of sight, but never past the speed limit.
    k.top = Math.min(MAX_SPEED, stats.topSpeed * (d > 230 && !u.view ? 1.18 : 1)); return u.pilot.drive(dt, u.goal, { direct, max, nitro, others });
  }

  // ------------------------------------------------------------------ magpies on the run
  function flightBrain(u, dt, emit) {
    const d = gap(u, me); if (u.state === 'caught') return;
    if ((u.eyeT -= dt) <= 0) { u.eyeT = 0.25; u.view = d < 25 || (d < 280 && sees(u.x, u.pos.y, u.z, me.x, me.y, me.z)); }
    if (u.view) { u.last.x = u.x; u.last.z = u.z; if (!u.seen) { u.seen = true; emit.event({ type: 'pursuit', kind: 'spotted', unitId: u.id, name: u.name }); } u.farT = 0; } else { u.seen = false; if ((u.farT += dt) > L.radio * 0.4) { u.farT = 0; u.last.x = u.x; u.last.z = u.z; } }
    const run = u.mode === 'flee' ? d < L.notice * 2 || elapsed - u.hitT < 6 : (d < L.notice && u.view) || elapsed - u.hitT < 1; if (run !== (u.mode === 'flee')) { u.mode = run ? 'flee' : 'cruise'; u.goalT = 0; if (run) emit.sound('siren'); }
    u.state = run ? 'chased' : 'free'; u.goalT -= dt;
    // Look at one possible way out per step and keep the best; choose anew now and then, or when the police car is in the way.
    if (u.goalT <= 0 || u.pilot.left < 50 || (run && u.goalT < 7 && ahead(u) && d < 90)) {
      if (!u.tryN) { u.tryN = 6; u.best = null; }
      const n = pick(rng, nodes), r = gap(n, u) > (run ? 350 : 200) && gap(n, u) < 1100 ? nav.route({ x: u.x, z: u.z }, n, { heading: u.pilot.car.c.course }) : null;
      if (r) {
        let worst = 1e9; for (let i = 0; i < r.points.length && r.cum[i] < 320; i += 2) worst = Math.min(worst, gap(r.points[i], me) - r.cum[i] * 0.12);
        const w = run ? Math.min(worst, 90) * 6 + gap(n, me) * 0.4 : rng() * 100; if (!u.best || w > u.best.w) u.best = { w, x: n.x, z: n.z };
      }
      if (--u.tryN <= 0 && u.best) { u.goal.x = u.best.x; u.goal.z = u.best.z; u.goalT = run ? 11 : 40; u.pilot.forget(); u.tryN = 0; }
    }
  }
  /** Is the player in front of this car, close to its road? */
  function ahead(u) { const dx = me.x - u.x, dz = me.z - u.z, d = Math.hypot(dx, dz); return d > 6 && (dx * Math.sin(u.heading) + dz * Math.cos(u.heading)) / d > 0.75; }
  function driveMagpie(u, dt, others) {
    const k = u.pilot.car.c; if (u.state === 'caught') { const I = u.pilot.inp; I.throttle = 0; I.brake = k.v > 0.4 ? 0.6 : 0; I.steer = 0.15; I.nitro = false; return I; }
    const tired = 1 - 0.22 * u.worn; k.top = stats.topSpeed * tired; return u.pilot.drive(dt, u.goal, { max: u.mode === 'flee' ? 99 : 15, nitro: u.mode === 'flee' && L.flee > 0.8, others });
  }

  // ------------------------------------------------------------------ contact
  function contact(e, emit) {
    const u = units.find((o) => o.id === e.otherId); if (!u) return; const p = e.intensity ?? 0.2, k = u.pilot.car.c, push = 1 + p * 9; k.bx += (e.nx || 0) * push; k.bz += (e.nz || 0) * push;
    if (elapsed - u.hitT < 0.7 || p < 0.05 || u.state === 'caught') return; u.hitT = elapsed;
    if (police) { if (elapsed - bumpT < 0.7) return; bumpT = elapsed; state.worn = Math.min(1, state.worn + (0.035 + 0.22 * p) * L.hurt); }
    else { u.worn = Math.min(1, u.worn + (0.13 + 0.5 * p) / L.nerve); k.v *= 0.86; }
    emit.event({ type: 'pursuit', kind: 'bump', unitId: u.id, name: u.name, power: p });
  }
  /** Units against everyday traffic: both give way. */
  function jostle() {
    for (const u of units) { const k = u.pilot.car.c; for (const c of traffic.cars) {
      const dx = k.x - c.pos.x, dz = k.z - c.pos.z; if (dx * dx + dz * dz > 20) continue; const s = Math.sin(c.heading), q = Math.cos(c.heading), a = clamp(dx * s + dz * q, -1.3, 1.3), ex = dx - s * a, ez = dz - q * a, d = Math.hypot(ex, ez) || 1, over = 2.15 - d; if (over <= 0) continue;
      const nx = ex / d, nz = ez / d; k.x += nx * over; k.z += nz * over; const into = -((Math.sin(k.course) * k.v - c.vx) * nx + (Math.cos(k.course) * k.v - c.vz) * nz); if (into <= 1) continue;
      k.v *= 0.8; k.bx += nx * Math.min(4, into * 0.2); k.bz += nz * Math.min(4, into * 0.2); traffic.hit({ otherId: c.id, nx: -nx, nz: -nz, intensity: clamp(into / 30, 0.05, 1) }, roam.state.player);
    } }
  }

  // ------------------------------------------------------------------ the round
  function finish(won, emit) {
    const S = state, left = S.timeLeft / S.timeTotal; S.phase = 'done';
    const stars = side === 'cop' ? (won ? (left > 0.35 ? 3 : left > 0.12 ? 2 : 1) : S.caught * 2 >= S.total ? 1 : 0) : won ? (S.worn < 0.35 ? 3 : S.worn < 0.7 ? 2 : 1) : 0, played = Math.round(elapsed * 10) / 10;
    S.score = Math.round(clamp(side === 'cop' ? S.caught * 300 + (won ? S.timeLeft * 5 : 0) : elapsed * 8 + S.bonus + (won ? 600 + (1 - S.worn) * 600 : 0), 0, MAX_SCORE));
    const title = side === 'cop' ? (won ? 'Every Magpie stopped' : `${S.caught} of ${S.total} stopped`) : won ? 'You got away' : 'The Wardens have you', mm = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    const lines = side === 'cop' ? [['Stopped', `${S.caught} of ${S.total}`], ['Time left', mm(S.timeLeft)], ['Score', S.score]] : [['Free for', mm(elapsed)], ['Shaken off', escapes], ['Car', `${Math.round((1 - S.worn) * 100)}%`], ['Score', S.score]];
    S.summary = { won, side, caught: S.caught, total: S.total, timeLeft: S.timeLeft, escaped: side === 'robber' && won, stars, score: S.score, title, line: won ? (side === 'cop' ? 'The shiny things go back where they belong.' : 'Not a feather lost.') : side === 'cop' ? 'They will be bragging about this one.' : 'They only want the hubcaps back.', lines };
    for (const u of units) { u.siren = false; } emit.sound(won ? 'fare' : side === 'robber' ? 'caught' : 'lost'); emit.message(title, 'big');
    emit.result({ type: 'pursuit', id: S.siteId ?? 'pursuit', score: S.score, stars, details: { side, caught: S.caught, total: side === 'cop' ? S.total : count, timeLeft: Math.round(S.timeLeft * 10) / 10, duration: played, escaped: side === 'robber' && won, difficulty } }, title, lines);
  }
  function catchUnit(u, emit) { u.state = 'caught'; u.mode = 'caught'; u.worn = 1; state.caught++; emit.sound('caught'); emit.message(`${u.name} stopped`, 'big'); emit.event({ type: 'pursuit', kind: 'caught', unitId: u.id, name: u.name }); if (state.caught === state.total) finish(true, emit); }

  function step(dt, P, physics, emit) {
    const S = state; mine.x = P.pos.x; mine.z = P.pos.z; mine.heading = P.heading; mine.worn = S.worn;
    if (S.phase === 'countdown') {
      const was = Math.ceil(S.countdown); S.countdown = Math.max(0, S.countdown - dt); const n = Math.ceil(S.countdown); me.x = hold.x; me.z = hold.z; me.course = hold.h; me.v = me.bx = me.bz = me.slide = 0;
      if (n !== was && n > 0 && n <= 3) emit.sound('tick'); if (S.countdown > 0) return; S.phase = 'running'; emit.sound('siren'); emit.message(side === 'cop' ? 'Go get them' : 'Run', 'big');
    }
    const live = S.phase === 'running'; if (live) elapsed += dt;
    mine.siren = live && side === 'cop';
    if (live) for (const e of physics) if (e.type === 'collision' && e.otherId) contact(e, emit);
    const others = traffic.cars;
    if (live && police) chaseBrain(dt, emit);
    for (const u of units) {
      const I = !live ? Object.assign(u.pilot.inp, { throttle: 0, brake: u.pilot.car.c.v > 0.4 ? 0.7 : 0, steer: 0, nitro: false }) : police ? driveWarden(u, dt, others) : (flightBrain(u, dt, emit), driveMagpie(u, dt, others)); u.inp = I;
    }
    const n = Math.max(1, Math.round(dt / H)); for (let i = 0; i < n; i++) { for (const u of units) u.pilot.car.step(u.inp, dt / n, quiet); collideCars(engines); } jostle(); for (const u of units) publish(u);
    if (!live) return;

    // Lost, wet or wedged cars start again somewhere the player cannot see.
    for (const u of units) if (u.state !== 'caught') {
      const k = u.pilot.car.c, d = gap(u, me); u.wet = k.sunk || u.pilot.stuckTimes > 3 ? u.wet + dt : 0; u.farT = police ? (d > 520 ? u.farT + dt : 0) : u.farT;
      if (u.wet > 1.5 || (police && u.farT > 3)) relocate(u, police ? (S.hidden ? S.search : me) : { x: me.x, z: me.z }, police ? 200 : 260, police ? 380 : 620); else if (k.sunk && k.wet > 6) { k.sunk = false; k.wet = 0; }
    }
    // Boxed in?
    if (police) {
      let by = 0; if (Math.abs(P.speed) < 4.5) for (const u of units) if (gap(u, me) < 7.5) by++;                // one car alone needs far longer than two
      S.boxed = clamp(S.boxed + (by ? (dt / L.box) * (by > 1 ? 1 : 0.45) : -dt * 0.8), 0, 1);
      if (S.boxed > 0.35 && !boxSaid) { boxSaid = true; emit.message('Boxed in: get moving', 'bad'); emit.event({ type: 'pursuit', kind: 'boxed' }); } else if (S.boxed <= 0) boxSaid = false;
      if (S.hidden) S.worn = Math.max(0, S.worn - 0.012 * dt);
      if (S.worn >= 1 || S.boxed >= 1) { S.caught = 1; S.boxed = 1; emit.event({ type: 'pursuit', kind: 'caught', unitId: 'player' }); mine.state = 'caught'; return finish(false, emit); }
      mine.state = S.boxed > 0.2 ? 'boxed' : S.hidden ? 'hiding' : 'chased';
    } else {
      let near1 = null, nd = 1e9;
      for (const u of units) if (u.state !== 'caught') {
        const d = gap(u, me); if (d < nd) { nd = d; near1 = u; } u.boxed = clamp(u.boxed + (d < 8 && Math.abs(u.speed) < 4 ? dt / 2.6 : -dt * 0.5), 0, 1); if (d < 15 && Math.abs(u.speed) > 6) u.worn = Math.min(1, u.worn + (0.04 * dt) / L.nerve);              // someone right on your tail is tiring
        if (u.boxed > 0.2) u.state = 'boxed';
        if (u.worn >= 1 || u.boxed >= 1) { catchUnit(u, emit); if (S.phase === 'done') return; }
      }
      S.targetId = near1?.id ?? null;
    }
    S.timeLeft = Math.max(0, S.timeLeft - dt); const sec = Math.ceil(S.timeLeft); if (sec !== tick && sec <= 10 && sec > 0) emit.sound('tick'); tick = sec;
    if (S.timeLeft <= 0) finish(side === 'robber', emit);
  }
  function markers(out) {
    if (police) { for (const u of units) if (u.view || gap(u, me) < 160) out.push({ id: u.id, type: 'warden', x: u.x, z: u.z, name: u.name }); if (state.search) out.push({ id: 'search', type: 'hidearea', x: state.search.x, z: state.search.z, r: state.search.r, name: 'Search area' }); for (const o of state.hideouts) out.push({ ...o, type: 'pursuit' }); } else for (const u of units) if (u.state !== 'caught') out.push({ id: u.id, type: 'suspect', x: u.last.x, z: u.last.z, name: u.name, seen: u.seen, worn: u.worn });
  }
  return { state, step, markers, cars: units, inView, sees, dispose() { units.length = 0; } };
}
