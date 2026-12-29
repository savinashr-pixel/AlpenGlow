// Street races on closed public roads: sprints and circuits against rivals who follow a speed plan for the route.
import { finishRoute, pointAt, createTracker } from './navigation.js';
import { MAX_SPEED } from '../../../shared/limits.js';
import { speedProfile, driverSpec, surfaceGrips, sampleList } from './pace.js';
import { CARS } from '../../../shared/catalog.js';
import { clamp, mulberry, wrap, hash, pick } from './util.js';

const NAMES = ['Tova Rinn', 'Mikkel Storr', 'Ada Quill', 'Benno Falk', 'Sanna Weir', 'Jory Pell', 'Ines Marlow', 'Olek Drum', 'Pia Lunde', 'Caspar Voss', 'Remy Tull', 'Greta Sorn'];
/** Pace of the quickest rival, how far the field is spread out, and how strongly the pack stays together. */
export const RACE_LEVELS = {
  beginner: { pace: 0.7, spread: 0.12, ease: 0.1 }, easy: { pace: 0.8, spread: 0.12, ease: 0.08 }, normal: { pace: 0.88, spread: 0.11, ease: 0.06 },
  hard: { pace: 0.93, spread: 0.1, ease: 0.04 }, expert: { pace: 0.97, spread: 0.08, ease: 0.02 }, legend: { pace: 1.01, spread: 0.06, ease: 0 },
};
const RUNOFF = 130, GATE = 420;

/** The road plan of a race site: {route, finish, lapLen, laps, gates:[s], half:[half road width]}. */
export function racePlan({ net, nav, map, site }) {
  const via = site.via.map((id) => net.nodes.get(id)).filter(Boolean), circuit = site.format === 'circuit', laps = circuit ? site.laps || 1 : 1;
  const start = { x: site.x, z: site.z }, stops = [start];
  if (circuit) {
    for (let l = 0; l < laps; l++) stops.push(...via.slice(1), via[0], start);
    stops.push(via[1]);
  } else stops.push(...via.slice(1));
  const raw = nav.routeVia(stops, { heading: site.heading, fresh: laps === 1 }); if (!raw) return null;
  const lapEnd = circuit ? raw.marks[(via.length + 1) * laps] : 0, end = circuit ? Math.min(raw.length, lapEnd + RUNOFF) : raw.length;
  const pts = []; for (let i = 0; i < raw.points.length && raw.cum[i] < end; i++) pts.push(raw.points[i]);
  const e = pointAt(raw, end, {}, 0); if (Math.hypot(e.x - pts[pts.length - 1].x, e.z - pts[pts.length - 1].z) > 0.5) pts.push({ x: e.x, y: e.y, z: e.z });
  const route = finishRoute(pts), finish = circuit ? lapEnd : route.length - RUNOFF, lapLen = finish / laps, gates = [];
  const per = Math.max(2, Math.round(lapLen / GATE));
  for (let l = 0; l < laps; l++) for (let i = 1; i <= per; i++) gates.push(l * lapLen + (i / per) * lapLen);
  const half = new Float32Array(route.points.length), q = {};
  route.points.forEach((p, i) => { half[i] = (net.nearest(p.x, p.z, 25, q)?.edge.width ?? 10) / 2; });
  return { route, finish, lapLen, laps, gates, half, grips: surfaceGrips(route, map.surfaceAt) };
}

export function createStreetRace({ map, roam, site, plan, player, difficulty = 'normal', seed = 1, rivals: count = 5 }) {
  const rng = mulberry(seed ^ hash(site.id)), level = RACE_LEVELS[difficulty] || RACE_LEVELS.normal, { route, finish } = plan;
  const mine = CARS.find((c) => c.id === player.carId), tier = mine?.tier ?? 1, field = CARS.filter((c) => Math.abs(c.tier - tier) <= 1 && !c.special && c.body !== 'cab' && c.id !== player.carId);
  const s0 = mine?.stats || player.stats || {}, s1 = player.stats || s0, half = (k, d) => ((s0[k] ?? d) + (s1[k] ?? d)) / 2;       // rivals keep up with half of what upgrades give
  const spec = driverSpec({ topSpeed: half('topSpeed', 62), accel: half('accel', 18), grip: half('grip', 0.6) }, { use: 0.66 }), base = speedProfile(route, spec, { grips: plan.grips }), names = [...NAMES], cars = [], q = {};
  const lanes = (k) => { const h = sampleList(plan.half, route, 0, 0); return (k % 2 ? 1 : -1) * Math.min(3.2, h - 1.8); };
  for (let i = 0; i < count; i++) {
    const car = pick(rng, field.length ? field : CARS), name = names.splice(Math.floor(rng() * names.length), 1)[0];
    const c = { id: `rv${i + 1}`, kind: 'rival', name, carId: car.id, body: car.body, color: pick(rng, car.colors || ['#ff6a3d']), pos: { x: 0, y: 0, z: 0 }, heading: 0, pitch: 0, roll: 0, speed: 0, vx: 0, vz: 0, len: 4.4, wid: 2, braking: false,
      s: 9 + (count - 1 - i) * 7, lat: lanes(i), aim: 0, pace: level.pace - level.spread * (i / Math.max(1, count - 1)) + (rng() - 0.5) * 0.02, line: rng() * 1.6 - 0.8, phase: rng() * 50, ox: 0, oz: 0, ovx: 0, ovz: 0, hit: 0, k: 0, time: null, nitroActive: false };
    c.aim = c.lat; cars.push(c); pose(c, 1 / 60);
  }
  const track = createTracker(route), start = pointAt(route, 2, {}, 0), lat0 = lanes(1);
  roam.teleport(start.x - start.tz * lat0, start.z + start.tx * lat0, Math.atan2(start.tx, start.tz));
  const hold = { x: roam.vehicle.c.x, z: roam.vehicle.c.z, h: roam.vehicle.c.course };
  const state = { id: site.id, type: 'race', title: site.name, phase: 'countdown', countdown: 3.5, place: count + 1, total: count + 1, lap: 1, laps: plan.laps, checkpoint: [0, plan.gates.length], elapsed: 0, distanceLeft: finish, stars: 0, wrongWay: false, score: null, unit: 's' };
  let gate = 0, wrong = 0, missed = 0, done = null, late = 0, prevS = 2;

  function pose(c, dt) {
    pointAt(route, c.s, q, c.k); c.k = q.k;
    const x = q.x - q.tz * c.lat + c.ox, z = q.z + q.tx * c.lat + c.oz, face = Math.atan2(q.tx, q.tz), y = map.heightAt(x, z);
    const was = c.pos.y; c.vx = (x - c.pos.x) / dt; c.vz = (z - c.pos.z) / dt; c.pos.x = x; c.pos.y = y; c.pos.z = z;
    const turn = wrap(face - c.heading); c.heading = wrap(c.heading + (c.set ? turn * Math.min(1, dt * 7) : turn)); c.set = true;
    c.roll += (clamp(turn * c.speed * 0.02, -0.09, 0.09) - c.roll) * Math.min(1, dt * 6);
    if (c.speed > 2) c.pitch += (clamp(Math.atan2(y - was, c.speed * dt), -0.3, 0.3) - c.pitch) * Math.min(1, dt * 6);
  }

  function drive(c, dt, mePos) {
    const plan0 = sampleList(base.limit, route, c.s, c.k), gap = c.s - track.s;                       // + = ahead of the player
    const band = 1 - level.ease * clamp(gap / 220, -1, 1), wobble = 1 + 0.015 * Math.sin(state.elapsed * 0.35 + c.phase);
    let want = c.s >= finish ? Math.min(plan0, Math.sqrt(Math.max(0, 2 * 16 * (route.length - 4 - c.idx * 9 - c.s)))) : clamp(plan0 * c.pace * band * wobble, 4, MAX_SPEED);
    // Pass whatever is ahead on the freer side, or wait behind it.
    const h = sampleList(plan.half, route, c.s, c.k) - 1.5, side = clamp(c.line * h * 0.7, -h, h); let aim = side;
    const dodge = (s, lat, v, isMe) => {
      const d = s - c.s; if (d < -5.5 || d > 8 + c.speed * 0.9) return;
      const off = lat - c.lat;
      if (d > 0 && Math.abs(lat - aim) < 2.7) { const l = lat - 2.9, r = lat + 2.9; aim = l < -h ? r : r > h ? l : Math.abs(l - c.lat) < Math.abs(r - c.lat) ? l : r; aim = clamp(aim, -h, h); }
      if (d > 0 && Math.abs(off) < 2.2 && c.speed > v) want = Math.min(want, Math.max(isMe ? 3 : 0, v + (d - 5.6) * 1.4));
      if (Math.abs(d) <= 5.5 && Math.abs(off) < 2.7 && (off * (aim - c.lat) > 0)) aim = c.lat;        // side by side: hold the line
    };
    for (const o of cars) if (o !== c && !(o.time != null && o.s > finish + 40 && c.s < finish)) dodge(o.s, o.lat, o.speed, false);
    dodge(mePos.s, mePos.lat, mePos.v, true);
    const v = c.speed, a = v < want ? spec.accel * c.pace * Math.max(0.03, 1 - (v / (spec.top * 1.02)) ** 3) : -Math.min(17, (v - want) * 4);
    c.braking = a < -3; c.speed = Math.max(0, v + a * dt); c.nitroActive = false;
    if (c.hit > 0) { c.hit -= dt; c.speed = Math.max(0, c.speed - 9 * dt); }
    c.lat += clamp((aim - c.lat) * 1.6, -1 - c.speed * 0.09, 1 + c.speed * 0.09) * dt;
    c.s = Math.min(route.length - 1, c.s + c.speed * dt);
    c.ox += c.ovx * dt; c.oz += c.ovz * dt; const f = Math.exp(-3 * dt), b = Math.exp(-1.6 * dt); c.ovx *= f; c.ovz *= f; c.ox *= b; c.oz *= b;
    pose(c, dt);
    if (c.time == null && c.s >= finish) { c.time = state.elapsed; c.idx = cars.filter((o) => o.time != null).length - 1; }
  }
  for (const c of cars) c.idx = 0;

  function step(dt, P, emit) {
    if (state.phase === 'countdown') {
      const was = Math.ceil(state.countdown); state.countdown = Math.max(0, state.countdown - dt); const now = Math.ceil(state.countdown);
      const k = roam.vehicle.c; k.x = hold.x; k.z = hold.z; k.course = hold.h; k.v = k.bx = k.bz = k.slide = 0;
      if (now !== was && now <= 3) emit.sound('tick');
      if (state.countdown > 0) return null;
      state.phase = 'running'; emit.sound('go');
    }
    state.elapsed += dt;
    track.update(P.pos.x, P.pos.z, 60, 200);
    const lat = pointAt(route, track.s, q, track.k) && (P.pos.x - q.x) * -q.tz + (P.pos.z - q.z) * q.tx, along = Math.sin(P.course ?? P.heading) * q.tx + Math.cos(P.course ?? P.heading) * q.tz;
    const me = { s: track.s, lat, v: Math.max(0, P.speed) };
    for (const c of cars) drive(c, dt, me);
    // Rivals never end up inside each other.
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j], ds = Math.abs(a.s - b.s), dl = Math.abs(a.lat - b.lat);
      if (ds < 4.7 && dl < 2.15) { const push = (2.15 - dl) / 2 * Math.min(1, dt * 25), s = Math.sign(a.lat - b.lat) || 1; a.lat += s * push; b.lat -= s * push; const back = a.s < b.s ? a : b; back.speed = Math.max(0, Math.min(back.speed, (back === a ? b : a).speed - 1)); }
    }
    // Gates: come within reach of the next one while it is level with you.
    const next = plan.gates[gate], g = pointAt(route, next, q, 0), dx = P.pos.x - g.x, dz = P.pos.z - g.z, reach = sampleList(plan.half, route, next, q.k) + 13;
    if (dx * dx + dz * dz < reach * reach && dx * q.tx + dz * q.tz > -6 - Math.abs(P.speed) * dt) {
      gate++; missed = 0; if (track.s < next) { track.s = next; track.k = q.k; }
      if (gate === plan.gates.length) return finishUp(emit);
      emit.sound('tick');
    } else if (track.s > next + 45) { if (missed === 0) emit.message('Missed a gate. Go back for it.', 'bad'); missed = 1; }
    const lap = Math.min(plan.laps, 1 + Math.floor(gate / (plan.gates.length / plan.laps))); if (lap > state.lap) { emit.message(lap === plan.laps ? 'Final lap' : `Lap ${lap}`, 'big'); state.lap = lap; }
    const eff = Math.min(track.s, next + 5); let place = 1; for (const c of cars) if (c.time != null || c.s > eff) place++;
    if (place < state.place && state.elapsed > 4) emit.message(`Up to place ${place}`, 'good');
    state.place = place; state.checkpoint[0] = gate; state.distanceLeft = Math.max(0, finish - eff); state.stars = Math.max(0, 4 - place);
    wrong = along < -0.3 && P.speed > 8 && track.off < 25 && track.s <= prevS ? wrong + dt : 0; state.wrongWay = wrong > 1.2; prevS = track.s;
    if (cars.every((c) => c.time != null) && (late += dt) > 90) { emit.message('The road has reopened. Race over.', 'bad'); done = true; return { dnf: true }; }
    return null;
  }
  function finishUp(emit) {
    const place = 1 + cars.filter((c) => c.time != null).length, time = Math.round(state.elapsed * 1000) / 1000, stars = Math.max(0, 4 - place);
    done = true; state.checkpoint[0] = plan.gates.length; state.place = place; state.stars = stars; emit.sound(place <= 3 ? 'fare' : 'ok');
    const lead = [...cars].sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9) || b.s - a.s)[0], mm = `${Math.floor(time / 60)}:${(time % 60).toFixed(2).padStart(5, '0')}`;
    return { result: { type: 'race', id: site.id, score: time, stars, details: { position: place } }, lines: [['Place', `${place} of ${cars.length + 1}`], ['Time', mm], [place === 1 ? 'Runner-up' : 'Winner', lead.name]] };
  }
  /** Reaction to a bump from the player. */
  function hit(e) {
    const c = cars.find((o) => o.id === e.otherId); if (!c) return;
    const p = 1 + (e.intensity ?? 0.3) * 9; c.ovx += (e.nx || 0) * p; c.ovz += (e.nz || 0) * p; c.hit = Math.max(c.hit, 0.15 + (e.intensity ?? 0.3) * 0.7);
    const m = Math.hypot(c.ovx, c.ovz); if (m > 10) { c.ovx *= 10 / m; c.ovz *= 10 / m; }
  }
  /** Next gates for the markers. */
  function markers(out) {
    const n = plan.gates.length;
    for (let i = gate; i < Math.min(n, gate + 2); i++) { const g = pointAt(route, plan.gates[i], {}, 0); out.push({ id: `gate${i}`, type: i === n - 1 ? 'finish' : 'checkpoint', x: g.x, z: g.z, heading: Math.atan2(g.tx, g.tz), name: i === n - 1 ? 'Finish' : `Gate ${i + 1}`, next: i === gate }); }
  }
  return { state, step, hit, cars, markers, plan, track, get done() { return done; } };
}
