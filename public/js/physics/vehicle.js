// Free-driving car on a heightmap. Same numbers and tricks as the race car (accel curve, nitro, timed drift boost),
// but the driver steers the path itself. The car keeps a course and a speed; the body may slide around the course,
// so it can look wild without ever spinning out. The ground is a height function: a car cannot fall through it.
import { TUNING, airTime, driftNitro, turnWheel } from './handling.js';
import { MAX_SPEED, helpedTop } from '../../../shared/limits.js';
import { NO_SKILL, readSkill, skillValue } from './skills.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const TAU = Math.PI * 2;
export const wrapAngle = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };

// grip: share of cornering force. top: share of top speed. bite: how fast the course answers the wheel.
export const SURFACES = {
  asphalt: { grip: 1, top: 1, bite: 1 },
  dirt: { grip: 0.8, top: 0.9, bite: 0.7 },
  grass: { grip: 0.72, top: 0.74, bite: 0.7 },
  snow: { grip: 0.62, top: 0.82, bite: 0.5 },
  ice: { grip: 0.42, top: 0.95, bite: 0.3 },
  sand: { grip: 0.66, top: 0.68, bite: 0.55 },
  rock: { grip: 0.8, top: 0.66, bite: 0.8 },
  water: { grip: 0.5, top: 0.3, bite: 0.5 },
};
// How much of the off-road speed loss a body type shrugs off.
const OFFROAD = {
  rally: 0.5, notch: 0.5, suv: 0.6, lodge: 0.6, pickup: 0.6, hauler: 0.6, buggy: 0.8, dune: 0.8, firn: 0.8, van: 0.15, hatch: 0.15, cab: 0.1,
};

export const VEHICLE = {
  radius: 1.05, axle: 1.2,        // two circles stand in for the body
  reverse: 13, minRadius: 5.2,
  waterDepth: 0.7,                // deeper than this and the car is fished out
  steep: 0.75,                    // rise over run where wheels start to lose the hill
  face: 1.5,                      // rise over run that stops a car like a wall
  climb: 20,                      // fastest a slope can carry a car upwards, m/s
  lift: 0.3,                      // gap that counts as leaving the ground
  nitroTrickle: 0.02,             // the bar refills by itself, per second (free roam only)
  nitroStart: 0.6,
};

const sitesOf = new WeakMap();
/** Pads and ramps of a map in a form that is quick to test; shared by all vehicles on it. */
function roadToys(info) {
  let t = sitesOf.get(info);
  if (!t) {
    const list = (type) => (info.sites || []).filter((s) => s.type === type).map((s) => ({ ...s, sin: Math.sin(s.heading), cos: Math.cos(s.heading) }));
    sitesOf.set(info, t = { pads: list('pad'), ramps: list('ramp') });
  }
  return t;
}
const deckAt = (r, u) => r.height * Math.max(0, u) ** 1.5;

const num = (x, d) => (Number.isFinite(x) ? x : d);

export function createVehicle({ map, stats = {}, body = 'coupe', skill }) {
  const base = map.heightAt, toys = roadToys(map.ROAM || map);
  // The deck of the ramp under the car counts as ground. Past the lip it is only extended so that slopes read right.
  const heightAt = (x, z) => (c.ramp ? base(x, z) + deckAt(c.ramp, ((x - c.ramp.x) * c.ramp.sin + (z - c.ramp.z) * c.ramp.cos) / c.ramp.length) : base(x, z));
  const surfaceAt = map.surfaceAt, info = map.ROAM || map;
  const half = num(info.size, 4000) / 2 - 12, water = num(info.waterLevel, -1e9);
  const c = {
    x: 0, y: 0, z: 0, v: 0, course: 0, slide: 0, bx: 0, bz: 0, vy: 0, w: 0, steer: 0, air: false, airT: 0, airX: 0, airZ: 0, airTop: 0,
    drift: 0, driftT: 0, driftLen: 0, hand: false, handOn: false, handCd: 0, catchT: 0, lockT: 0, boostT: 0, nitro: VEHICLE.nitroStart, nitroOn: false, onPad: false,
    ramp: null, flight: null, spinDir: 0, spin: 0, spinRate: 0, touched: false, skill: NO_SKILL,
    draft: 0, surface: 'asphalt', grip: 1, topF: 1, bite: 1, offroad: false, pitch: 0, roll: 0, lean: 0, nose: 0, squash: 0, hitCd: 0, wet: 0, sunk: false,
    top: 72, accel: 14, handling: 0.6, gripS: 0.6, nitroDur: 2.5, tough: 0,
  };
  const near = [], pads = [], ramps = []; let nearT = 0, toyT = 0;

  function setStats(s = {}, b = body, k = null) {
    body = b; c.skill = readSkill(k);
    c.top = clamp(num(s.topSpeed, 72), 20, 130); c.accel = clamp(num(s.accel, 18), 4, 45) * 0.8;
    c.handling = clamp(num(s.handling, 0.6), 0, 1.3); c.gripS = clamp(num(s.grip, 0.6), 0, 1.3);
    c.nitroDur = clamp(num(s.nitro, 2.5), 0.5, 8); c.tough = c.skill.id === 'trailborn' ? 1 : OFFROAD[b] || 0;
  }
  setStats(stats, body, skill);

  /** Largest sideways acceleration on this surface, m/s^2. */
  const cornering = (g = c.grip) => (25 + 17 * c.gripS) * g;
  /** Tightest turn rate at speed v, rad/s. */
  const turnRate = (v, g = c.grip) => Math.min(v / VEHICLE.minRadius, 1.7 + 0.6 * c.handling, cornering(g) / Math.max(1, v));

  function place(x, z, heading) {
    c.ramp = c.flight = null; c.spin = c.spinDir = 0; toyT = 0;
    c.x = clamp(num(x, 0), -half, half); c.z = clamp(num(z, 0), -half, half); c.y = heightAt(c.x, c.z); c.course = wrapAngle(num(heading, 0));
    c.v = c.bx = c.bz = c.vy = c.w = c.steer = c.slide = c.drift = c.driftT = c.boostT = c.airT = c.lockT = c.wet = c.draft = 0;
    c.nitroOn = false; c.air = c.sunk = false; nearT = 0; readSurface(1);
    c.pitch = c.roll = c.lean = c.nose = 0; attitude(1);
  }

  function readSurface(f) {
    const id = surfaceAt(c.x, c.z), q = SURFACES[id] || SURFACES.grass;
    c.surface = SURFACES[id] ? id : 'grass'; c.offroad = id !== 'asphalt';
    const t = q.top + (1 - q.top) * c.tough * (id === 'water' ? 0 : 1);
    c.grip += (q.grip + (1 - q.grip) * c.tough * (c.skill.id === 'trailborn' ? 0.8 : 0.35) - c.grip) * f; c.topF += (t - c.topF) * f; c.bite += (q.bite - c.bite) * f;
  }

  function attitude(f) {
    const h = c.course + c.slide, sx = Math.sin(h), sz = Math.cos(h);
    const grade = (heightAt(c.x + sx * 1.5, c.z + sz * 1.5) - heightAt(c.x - sx * 1.5, c.z - sz * 1.5)) / 3;
    const side = (heightAt(c.x - sz, c.z + sx) - heightAt(c.x + sz, c.z - sx)) / 2;             // rises to the right
    const p = c.air ? clamp(Math.atan2(c.vy, Math.max(12, Math.abs(c.v))) * 0.6, -0.35, 0.3) : Math.atan(grade);
    c.pitch += (p - c.pitch) * f; c.roll += ((c.air ? 0 : -Math.atan(side)) - c.roll) * f;
  }

  function hitThings(emit) {
    if (--nearT <= 0) { nearT = 8; near.length = 0; const got = map.collidersNear(c.x, c.z, 14, near); if (got && got !== near) { near.length = 0; near.push(...got); } }
    if (!near.length) return;
    const hd = c.course + c.slide, fx = Math.sin(hd) * VEHICLE.axle, fz = Math.cos(hd) * VEHICLE.axle, R = VEHICLE.radius;
    for (let end = 1; end >= -1; end -= 2) for (let i = 0; i < near.length; i++) {
      const o = near[i], px = c.x + fx * end, pz = c.z + fz * end;
      let nx, nz, depth;
      if (o.kind === 'box') {
        const a = o.rot || 0, ca = Math.cos(a), sa = Math.sin(a), rx = px - o.x, rz = pz - o.z;
        const lx = rx * ca - rz * sa, lz = rx * sa + rz * ca;                     // rot is a yaw, like heading
        let ex = lx - clamp(lx, -o.hx, o.hx), ez = lz - clamp(lz, -o.hz, o.hz); const m = Math.hypot(ex, ez);
        if (m >= R) continue;
        if (m > 1e-6) { ex /= m; ez /= m; depth = R - m; } else {
          const gx = o.hx - Math.abs(lx), gz = o.hz - Math.abs(lz);
          if (gx < gz) { ex = Math.sign(lx) || 1; ez = 0; depth = gx + R; } else { ex = 0; ez = Math.sign(lz) || 1; depth = gz + R; }
        }
        nx = ex * ca + ez * sa; nz = -ex * sa + ez * ca;
      } else {
        const rx = px - o.x, rz = pz - o.z, m = Math.hypot(rx, rz), rr = (o.r || 0.5) + R;
        if (m >= rr) continue;
        nx = m > 1e-6 ? rx / m : 1; nz = m > 1e-6 ? rz / m : 0; depth = rr - m;
      }
      if (c.air && c.y > heightAt(o.x, o.z) + (o.h ?? 50)) continue;              // flew over it
      if (o.soft) {                                                             // fences, signs: knocked over, barely felt
        if (c.hitCd <= 0) { c.v *= 0.93; c.hitCd = 0.25; emit('smash', { kind: 'prop', x: o.x, z: o.z, intensity: clamp(Math.abs(c.v) / 50, 0.1, 1) }); }
        continue;
      }
      // Deep overlaps (dropping in beside a tall rock) are eased out, always faster than the car can move in.
      const out = Math.min(depth, 0.35 + Math.hypot(c.v, c.bx, c.bz) / 120); c.x += nx * out; c.z += nz * out;
      push(nx, nz, 0.12, emit, { wall: true, kind: o.kind === 'box' ? 'wall' : 'prop' });
    }
  }

  /** Take away motion into a surface with normal (nx,nz). Glancing blows slide along, square ones stop and bounce a little. */
  function push(nx, nz, bounce, emit, extra) {
    const dx = Math.sin(c.course), dz = Math.cos(c.course), into = -((dx * c.v + c.bx) * nx + (dz * c.v + c.bz) * nz);
    if (into <= 0) return 0;
    const s = Math.sign(c.v) || 1, square = -(dx * nx + dz * nz) * s;             // 1 = straight at it
    if (square > 0.8) {
      c.v = -c.v * bounce;
      // Leaning on something at low speed turns the car along it, so holding the throttle works it free.
      if (into < 12) {
        const side = Math.abs(c.steer) > 0.2 ? -Math.sign(c.steer) * s : Math.sign(dx * nz - dz * nx) * -s || 1;
        c.course = wrapAngle(c.course + side * 0.07);
      }
    }
    else if (square > 0) {
      const a = Math.atan2(dx * s + nx * square * 1.04, dz * s + nz * square * 1.04), was = c.course;
      c.course = wrapAngle(s > 0 ? a : a + Math.PI);
      c.slide = clamp(c.slide + wrapAngle(was - c.course) * 0.8, -0.9, 0.9);        // the nose swings round after the course
      c.v *= 1 - square * square * 0.85;
    }
    const b = c.bx * nx + c.bz * nz; if (b < 0) { c.bx -= b * nx; c.bz -= b * nz; }
    c.bx += nx * Math.min(4, into * 0.12); c.bz += nz * Math.min(4, into * 0.12);
    c.drift = 0; c.driftT = 0; if (c.air && into > 1) c.touched = true;
    if (into > 2 && c.hitCd <= 0) { c.hitCd = 0.35; emit('collision', { ...extra, nx: -nx, nz: -nz, intensity: clamp(into / 30, 0.05, 1) }); }
    return into;
  }

  const addNitro = (x) => { c.nitro = Math.min(1, c.nitro + x); };

  function drivePads(dx, emit) {
    let hit = false;
    if (!c.air || c.y - base(c.x, c.z) < 0.7) for (let i = 0; i < pads.length; i++) {
      const p = pads[i], rx = c.x - p.x, rz = c.z - p.z, a = rx * p.sin + rz * p.cos, b = rx * p.cos - rz * p.sin;
      if (a >= 0 && a <= p.length && Math.abs(b) < p.width / 2 + 0.5) { hit = true; break; }
    }
    if (hit) addNitro(dx * TUNING.padFill * skillValue(c.skill, 'padrush', 1));
    if (hit !== c.onPad) { c.onPad = hit; emit('pad', { on: hit, nitro: c.nitro }); }
  }

  /** Finds the ramp under the car. Returns the ramp it has just left over the lip, if any. */
  function driveRamps() {
    const was = c.ramp; c.ramp = null;
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i], rx = c.x - r.x, rz = c.z - r.z, u = (rx * r.sin + rz * r.cos) / r.length, b = rx * r.cos - rz * r.sin, wide = r.width / 2 + 0.7;
      if (r === was && u > 1 && Math.abs(b) < wide) return r;
      if (u < 0 || u > 1 || Math.abs(b) >= wide) continue;
      const top = deckAt(r, u);
      if (r === was || top < 0.5 || c.y > base(c.x, c.z) + top - 0.5) { c.ramp = r; return null; }
      // The side or the back of a ramp is a solid block.
      const back = (1 - u) * r.length, sidewise = wide - Math.abs(b), s = b < 0 ? -1 : 1;
      const nx = back < sidewise ? r.sin : r.cos * s, nz = back < sidewise ? r.cos : -r.sin * s, out = Math.min(back, sidewise) + 0.02;
      c.x += nx * out; c.z += nz * out; push(nx, nz, 0.12, () => {}, {});
    }
    return null;
  }

  function step(inp, h, emit) {
    const T = TUNING;
    const thr = clamp(num(+inp.throttle, 0), 0, 1), brk = clamp(num(+inp.brake, 0), 0, 1), want = clamp(num(+inp.steer, 0), -1, 1);
    c.steer = turnWheel(c.steer, want, c.v, h);
    const wasOff = c.offroad;
    if (!c.air) { readSurface(1 - Math.exp(-h * 9)); if (c.offroad !== wasOff) emit(c.offroad ? 'offroad' : 'onroad', { surface: c.surface }); }
    if (c.hitCd > 0) c.hitCd -= h;

    // One nitro bar: hold to burn, let go to keep the rest.
    if (inp.nitro && c.v > 5 && !c.sunk && c.nitro > (c.nitroOn ? 0 : T.nitroMin)) {
      if (!c.nitroOn) emit('nitro', { nitro: c.nitro });
      c.nitroOn = true; c.nitro = Math.max(0, c.nitro - h / c.nitroDur);
    } else { c.nitroOn = false; addNitro(h * (VEHICLE.nitroTrickle + T.draftFill * (c.draft > 0.3 ? c.draft : 0) + skillValue(c.skill, 'afterglow', 0))); }
    const nitro = c.nitroOn;
    if (--toyT <= 0) {
      toyT = 12; pads.length = ramps.length = 0;
      for (const p of toys.pads) if (Math.abs(p.x - c.x) < 70 && Math.abs(p.z - c.z) < 70) pads.push(p);
      for (const r of toys.ramps) if (Math.abs(r.x - c.x) < 40 && Math.abs(r.z - c.z) < 40) ramps.push(r);
    }
    if (c.boostT > 0) c.boostT = Math.max(0, c.boostT - h);

    // Drift: brake tap (or handbrake) while turning; ends when the wheel is let go. Same timing rule as in races.
    const sp = Math.abs(c.v);
    const pull = !!inp.handbrake && c.v > 0.5 && !c.sunk; c.handOn = pull; if (!c.drift) c.hand = false;
    if (c.handCd > 0) c.handCd -= h;
    // Handbrake: with some steering the rear lets go at once; the slide lasts while the lever is held and also turns the car on the spot.
    if (pull && !c.air && c.v > 5 && c.handCd <= 0 && (c.drift ? !c.hand : Math.abs(c.steer) > 0.22)) {
      if (!c.drift) { c.drift = Math.sign(c.steer); c.driftT = 0; c.driftLen = 0; emit('driftStart', { handbrake: true }); }
      c.hand = true;
    }
    if (!c.drift) {
      const ok = !c.air && c.v > 18 && Math.abs(c.steer) > 0.45;
      c.lockT = ok && Math.abs(c.steer) > 0.95 && c.v > 27 ? c.lockT + h : 0;
      if (ok && (brk > 0.2 || c.lockT > 0.7)) { c.drift = Math.sign(c.steer); c.driftT = 0; c.driftLen = 0; emit('driftStart', {}); }
    } else {
      c.driftT += h; c.driftLen += sp * h;
      c.catchT = c.hand && c.steer * c.drift < -T.handCatch ? c.catchT + h : 0;
      const caught = c.catchT > T.catchTime;
      if (c.hand ? !pull || caught || c.v < 3 || c.air : c.steer * c.drift < 0.2 || c.v < 13 || c.air) {
        if (caught) c.handCd = 0.25;
        const t = c.driftT;
        if (t > T.driftMin && c.v >= 13 && !c.air) {
          const q = clamp(t <= T.driftBest ? (t - T.driftMin) / (T.driftBest - T.driftMin) : 1 - (t - T.driftBest) / (2 * (T.driftOver - T.driftBest)), 0.3, 1);
          c.boostT = Math.max(c.boostT, 0.4 + 1.1 * q); addNitro(driftNitro(t)); emit('driftBoost', { quality: q, nitro: driftNitro(t), time: t, distance: c.driftLen });
        }
        c.drift = 0; c.driftT = 0; c.lockT = 0; c.hand = false;
      }
    }
    const drifting = c.drift !== 0, hand = drifting && c.hand, locked = pull && !drifting && !c.air;

    // Slope of the ground under the car, from points a few metres apart so small facets do not rattle it.
    const dx = Math.sin(c.course), dz = Math.cos(c.course), e = 2.2;
    const gx = (heightAt(c.x + e, c.z) - heightAt(c.x - e, c.z)) / (2 * e), gz = (heightAt(c.x, c.z + e) - heightAt(c.x, c.z - e)) / (2 * e);
    const slope = Math.hypot(gx, gz), along = gx * dx + gz * dz;

    // Forward
    const top = helpedTop(c.top * c.topF, nitro, c.boostT > 0, c.draft * skillValue(c.skill, 'slipstream', 1));
    let a = 0;
    if (thr > 0 && !(brk > 0.2 && !drifting) && !locked) {
      if (c.v < top) { const r = Math.max(0, c.v) / top; a = c.accel * (0.55 + 0.45 * c.grip) * thr * (nitro ? T.nitroAccel : 1) * (c.boostT > 0 ? 1.5 : 1) * (1 - r * r * r); } else a = -Math.min(18, (c.v - top) * 0.9);
    } else if (c.v > 0) { a = -(3 + 0.09 * c.v); if (c.v > top) a -= Math.min(16, (c.v - top) * 0.9); }
    if (brk > 0) {
      if (c.v > 0.5) a -= T.brake * (0.45 + 0.55 * c.grip) * brk * (drifting ? 0.22 : 1);
      else if (thr < 0.1) a = c.v > -VEHICLE.reverse ? -10 * brk : 0;
    } else if (c.v < 0) a += thr > 0 ? 12 : Math.min(10, -c.v / h);
    if (locked && c.v > 0) a -= T.handBrake * (0.45 + 0.55 * c.grip);
    if (c.air) a = 0;
    else {
      if (hand) a -= 1.5 + c.accel * (T.handDrag + (c.driftT > 5 ? 0.15 : 0)) * Math.min(1, sp / 30);
      else if (drifting) a -= 2.5 + (c.driftT > 4 ? 5 : 0);
      if (sp > 1 || slope > VEHICLE.steep) a -= 9.8 * clamp(along, -1.5, 1.5) * (0.55 + 1.6 * clamp((slope - VEHICLE.steep) * 2, 0, 1));
      if (sp > 25) a -= 5 * c.steer * c.steer * clamp((sp - 25) / 45, 0, 1);
    }
    const v0 = c.v; c.v += a * h;
    // Mountainsides are hard work: the climb itself has a top speed. Roads (under 15 %) never feel this.
    if (!c.air && !c.ramp && along > 0.2 && c.v * along > VEHICLE.climb * 0.9) c.v = Math.max(VEHICLE.climb * 0.9 / along, c.v - 70 * h);
    if (v0 > 0 && c.v < 0 && brk < 0.1 && slope < VEHICLE.steep) c.v = 0;
    if (v0 < 0 && c.v > 0 && thr < 0.1) c.v = 0;

    // Turning. The heading falls when turning right.
    const tight = hand ? Math.min(sp / 3.2, 2.5 + 0.6 * c.handling, cornering() * 1.32 / Math.max(1, sp)) : 0;
    const hold = c.air ? 0.12 * skillValue(c.skill, 'airtime', 1) ** 2 : drifting ? 1.22 : 1;
    const w = c.steer * (hand ? tight : turnRate(sp)) * (hand ? 1 : hold) * (c.v < 0 ? -1 : 1);
    c.w += (w - c.w) * (1 - Math.exp(-h * (c.air ? 1.5 : 4 + 8 * c.bite)));
    c.course = wrapAngle(c.course - c.w * h);

    // Body angle: big in a drift, a hint of it on slippery ground.
    const loose = (1 - c.bite) * 0.35 * c.steer * clamp(sp / 35, 0, 1);
    const aim = c.v < 0 ? 0 : drifting ? c.drift * (0.34 + 0.2 * Math.min(1, c.driftT)) * (0.6 + 0.4 * Math.abs(c.steer)) : loose;
    if (c.air) c.slide *= Math.exp(-h * 1.5);                      // the nose straightens out in flight
    else c.slide += (-aim - c.slide) * (1 - Math.exp(-h * (drifting ? 6 : 8)));

    // Very steep ground slides the car down whatever it does.
    if (!c.air && slope > VEHICLE.steep) { const f = 19 * Math.min(1, (slope - VEHICLE.steep) * 1.5) * h / slope; c.bx -= gx * f; c.bz -= gz * f; }
    const fade = Math.exp(-h * (c.air ? 0.3 : 4)); c.bx *= fade; c.bz *= fade;

    // The speed limit holds for the whole motion: engine, slope and shoves together.
    const all = Math.hypot(Math.sin(c.course) * c.v + c.bx, Math.cos(c.course) * c.v + c.bz);
    if (all > MAX_SPEED) { const f = MAX_SPEED / all; c.v *= f; c.bx *= f; c.bz *= f; }
    const mx = Math.sin(c.course) * c.v + c.bx, mz = Math.cos(c.course) * c.v + c.bz;
    const x0 = c.x, z0 = c.z;
    c.x += mx * h; c.z += mz * h;
    // A face too steep to drive up is a wall, not a launch ramp.
    if (!c.ramp) {
      const run = Math.hypot(c.x - x0, c.z - z0), up = base(c.x, c.z);
      if (run > 1e-4 && (c.air ? up > c.y + 0.35 : up - c.y > VEHICLE.face * run && slope > 1)) {
        const l = slope || 1, nx = slope > 0.05 ? -gx / l : -mx * h / run, nz = slope > 0.05 ? -gz / l : -mz * h / run;
        c.x = x0; c.z = z0; push(nx, nz, 0.1, emit, { wall: true, kind: 'wall' });
      } else if (!c.air && up - c.y > VEHICLE.climb * h) {                // a steep facet: go up it no faster than a car can
        const f = (VEHICLE.climb * h) / (up - c.y); c.x = x0 + (c.x - x0) * f; c.z = z0 + (c.z - z0) * f; if (c.v > 0) c.v = Math.max(8, c.v - 70 * h);
      }
    }
    hitThings(emit);
    if (Math.abs(c.x) > half) { const n = -Math.sign(c.x); c.x = -n * half; push(n, 0, 0.1, emit, { wall: true, kind: 'wall', edge: true }); }
    if (Math.abs(c.z) > half) { const n = -Math.sign(c.z); c.z = -n * half; push(0, n, 0.1, emit, { wall: true, kind: 'wall', edge: true }); }

    if (pads.length || c.onPad) drivePads(sp * h, emit);
    const thrown = (ramps.length || c.ramp) && driveRamps();

    // Up and down
    const ground = heightAt(c.x, c.z), gvy = Math.min(VEHICLE.climb, gx * mx + gz * mz);
    if (c.air) {
      c.vy -= (c.vy > 0 ? T.gravity : T.fall) * h; c.y += c.vy * h; c.airT += h; c.airTop = Math.max(c.airTop, c.y - ground);
      if (c.spinDir && c.spin < TAU) c.spin = Math.min(TAU, c.spin + c.spinRate * h);
      if (c.y <= ground) {
        const impact = Math.max(0, gvy - c.vy); c.air = false; c.y = ground; c.vy = gvy; c.squash = clamp(impact / 14, 0, 1);
        if (c.airT > 0.25) {
          c.v *= 1 - clamp((impact - 8) * 0.008, 0, 0.18);
          const roll = c.spinDir !== 0, turned = !roll || c.spin >= TAU * T.rollEnough, easy = c.skill.id === 'airtime';
          if (c.flight || c.airT > 0.8) {
            const clean = !c.touched && ground > water && (easy || (turned && Math.abs(c.slide) < 0.7 && Math.abs(wrapAngle(Math.atan2(mx, mz) - c.course)) < 0.6));
            const nitroWon = clean ? (roll ? T.rollFill : c.flight ? T.jumpFill : T.crestFill) : 0;
            if (clean) { addNitro(nitroWon); c.boostT = Math.max(c.boostT, roll ? 0.9 : 0.5); } else { c.v *= turned ? 0.86 : 0.78; c.squash = 1; }
            emit('stunt', { kind: roll ? 'roll' : 'jump', clean, nitro: nitroWon, airTime: c.airT, distance: Math.hypot(c.x - c.airX, c.z - c.airZ), height: c.airTop, siteId: c.flight ? c.flight.id : null });
          }
          if (c.spin >= TAU * 0.97) { c.spin = 0; c.spinDir = 0; }
          emit('land', { airTime: c.airT, distance: Math.hypot(c.x - c.airX, c.z - c.airZ), height: c.airTop, intensity: clamp(impact / 16, 0, 1) });
        }
      }
    } else if (thrown) {
      c.air = true; c.airT = 0; c.airTop = 0; c.airX = c.x; c.airZ = c.z; c.touched = false; c.flight = thrown;
      if (c.vy > T.launchSoft) c.vy = T.launchSoft + (c.vy - T.launchSoft) * 0.35;
      const t = airTime(c.vy, c.y - ground);
      c.spinDir = Math.sign(thrown.twist || 0); c.spin = 0; c.spinRate = c.spinDir ? TAU / clamp(t * 0.8, T.rollTime, 1.05) : 0;
      emit('ramp', { siteId: thrown.id, twist: c.spinDir });
      c.y += c.vy * h;
    } else if (c.ramp) { c.y = ground; c.vy = gvy; } else if (c.y > ground + 0.5) {     // off the side of a ramp
      c.air = true; c.airT = 0; c.airTop = 0; c.airX = c.x; c.airZ = c.z; c.touched = false; c.flight = null; c.vy = Math.min(c.vy, T.launchSoft);
    } else {
      const t = 0.12, gap = c.y + c.vy * t - 0.5 * T.gravity * t * t - heightAt(c.x + mx * t, c.z + mz * t);
      if (sp > 9 && gap > VEHICLE.lift) {
        c.touched = false; c.flight = null; c.air = true; c.airT = 0; c.airTop = 0; c.airX = c.x; c.airZ = c.z;
        if (c.vy > T.launchSoft) c.vy = T.launchSoft + (c.vy - T.launchSoft) * 0.45;
        c.y = Math.max(ground, c.y + c.vy * h);
      } else { c.y = ground; c.vy = gvy; }
    }
    if (!c.air && c.spin > 0) { c.spin += 11 * h; if (c.spin >= TAU) { c.spin = 0; c.spinDir = 0; } }   // always ends on its wheels
    c.squash *= Math.exp(-h * 7);
    if (!c.air && !c.sunk && ground < water - VEHICLE.waterDepth) { c.sunk = true; c.wet = 0; emit('water', { intensity: clamp(sp / 40, 0.2, 1) }); }
    if (c.sunk) { c.wet += h; c.v *= Math.exp(-h * 3); }

    attitude(1 - Math.exp(-h * (c.air ? 4 : 14)));
    c.lean += (-clamp(c.w * sp * 0.0022, -0.09, 0.09) - c.lean) * (1 - Math.exp(-h * 8));
    c.nose += (clamp((c.v - v0) / h * 0.0016, -0.06, 0.05) - 0.05 * c.squash - c.nose) * (1 - Math.exp(-h * 8));
  }

  return { c, step, place, push, setStats, cornering, turnRate, get heading() { return wrapAngle(c.course + c.slide); } };
}
