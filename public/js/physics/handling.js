// Arcade car handling in road space: `dist` along the lap (unwrapped) and `d` across it.
// Road space means a car can never tunnel through or fall off the track, and laps are exact.

import { rampProfile, EDGE } from '../../../shared/track.js';   // resolves to /shared/track.js in the browser too
import { MAX_SPEED, helpedTop } from '../../../shared/limits.js';
import { NO_SKILL, skillValue } from './skills.js';

export const TUNING = {
  shoulder: 5,          // the car's centre may go this far past the road edge; the barrier stands 1 m further out
  narrow: 0.5,          // the same on bridges and in tunnels
  carLen: 4.4, carWid: 2.0,
  kerb: 0.5, kerbEase: 3,   // inner edge of a bend: the last metres are taken gently, and the car settles this far inside the line
  gravity: 19,          // arcade gravity, for jumps
  launchSoft: 7,        // m/s upwards at take-off before it is damped
  brake: 36, reverse: 10,
  nitroAccel: 2.0,      // what nitro, boosts and slipstream add to the top speed is in shared/limits.js
  nitroStart: 0.5,      // how full the bar is on the grid
  nitroMin: 0.04,       // needed to light it again after it ran dry
  padFill: 1 / 50,      // share of the bar per metre driven on a pad
  fall: 25,             // gravity on the way down: jumps come back to the road briskly instead of floating
  driftFill: [0.03, 0.1], draftFill: 0.035, jumpFill: 0.2, rollFill: 0.4, crestFill: 0.08, cutFill: 0.2,
  rollTime: 0.6,        // a barrel roll needs at least this long in the air
  rollEnough: 0.72,     // share of the turn from which the car rights itself and the landing still counts
  offroadTop: 0.52,
  limpTop: 0.55,
  handBrake: 17,        // slowing with the handbrake alone (the foot brake does 36)
  handDrag: 0.12,       // what a handbrake slide costs, as a share of the car's own pull, so slow and fast cars pay alike
  handCatch: 0.4,       // this much opposite lock, held for catchTime seconds, catches a handbrake slide; a tap only widens it
  catchTime: 0.45,
  handIn: 3.4, handOut: 5, handWide: 1,   // sideways m/s in a handbrake slide: wheel into the bend, wheel against it, hands off
  driftMin: 0.45, driftBest: 1.7, driftOver: 2.8,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Lateral push coefficient: outward m/s per m/s^2 of cornering. */
export const pushCoef = (car, wet) => (0.205 - 0.095 * car.grip) * wet;
/** Lateral speed the driver can command at full lock. */
export const steerAuthority = (car) => 10.5 + 4.5 * car.handling;
/** Cornering load above which tyres scrub speed. */
export const gripLimit = (car) => 32 + 26 * car.grip;
/** Fastest speed at which `use` (0..1) of full lock still holds the line. */
export function cornerSpeed(car, k, wet, use = 0.85) {
  return Math.sqrt((use * steerAuthority(car)) / (pushCoef(car, wet) * Math.max(1e-5, Math.abs(k))));
}

/** Share of the bar for a drift of t seconds: a little, and more for a longer one. */
export const driftNitro = (t) => TUNING.driftFill[0] + (TUNING.driftFill[1] - TUNING.driftFill[0]) * clamp((t - TUNING.driftMin) / (2.2 - TUNING.driftMin), 0, 1);
/** Seconds until a car `up` metres above the ground and rising at vy comes down. */
export const airTime = (vy, up) => { const rise = Math.max(0, vy) / TUNING.gravity; return rise + Math.sqrt((2 * Math.max(0, up + (vy > 0 ? vy * rise / 2 : 0))) / TUNING.fall); };
/** One step of the steering column: quick to answer, eases in near the wanted angle, snaps back when released. */
export function turnWheel(now, want, v, h) {
  const back = Math.abs(want) < Math.abs(now) || want * now < 0;
  const rate = (back ? 9 : 5.7) * (1 - 0.2 * clamp((v - 48) / 32, 0, 1)), gap = want - now;
  return now + clamp(gap * Math.min(1, (back ? 20 : 15) * h), -rate * h, rate * h);
}
/** Calmer sideways command on fast straights, full command as soon as the road bends. */
export const calm = (v, load) => 1 - 0.24 * clamp((v - 45) / 33, 0, 1) * (1 - clamp(load / 14, 0, 1));

/** What the ground does to a car on a shortcut: share of top speed, and of grip. */
export const ROUGH = {
asphalt: [1, 1], dirt: [1, 0.94], rock: [1, 0.95], grass: [0.985, 0.9], sand: [0.985, 0.9], snow: [0.99, 0.86], ice: [1, 0.76],
};
const PLAIN = [1, 1];

/** Largest |d| per track sample. `left` and `right` are the same per side, narrower or open beside shortcut mouths. Tapers in ahead of bridges and tunnels so nobody meets a wall head-on. */
export function buildLimits(track) {
  const n = track.samples.length, half = track.width / 2, wide = half + TUNING.shoulder, slim = half + TUNING.narrow;
  const out = new Float64Array(n).fill(wide);
  for (const f of track.def?.features || []) {
    if (!['bridge', 'tunnel', 'cave'].includes(f.type)) continue;
    const span = (((f.to - f.from) % 1) + 1) % 1;
    for (let i = 0; i < n; i++) {
      const u = (((i / n - f.from) % 1) + 1) % 1;
      const gap = u <= span ? 0 : Math.min(1 - u, u - span) * track.length;
      out[i] = Math.min(out[i], slim + Math.max(0, gap - 6) / 8);
    }
  }
  out.left = out.slice(); out.right = out.slice();
  for (const c of track.shortcuts || []) {
    for (let i = 0; i < n; i++) {
      const s = i * track.ds;
      const mouth = (s > c.from - 30 && s < c.winIn && c.side) || (s > c.winOut && s < c.to + 30 && c.sideOut) || 0;
      if (!mouth) continue;
      // Open at the mouth, closing in before and after it, because a bridge may be only a few metres away.
      const open = wide - Math.max(0, c.from - s, s - c.to) * 0.25, arr = mouth > 0 ? out.right : out.left;
      if (s < c.winIn || s > c.winOut) { arr[i] = Math.max(arr[i], open); out[i] = Math.max(out[i], open); }
    }
    // Just past the mouth the two roads are still close: the main road's wall stands between them.
    for (let j = 0; j < c.lat.length; j++) {
      const q = c.path.samples[j].s, s = c.from + c.table[j];
      if (!(c.lat[j] < half + c.width / 2 + 8) || (q <= c.openIn && q < c.length / 2) || (q >= c.openOut && q > c.length / 2)) continue;
      const arr = (q < c.length / 2 ? c.side : c.sideOut) > 0 ? out.right : out.left, i = track.indexAt(s);
      for (const k of [i, (i + 1) % n]) arr[k] = Math.min(arr[k], Math.max(half + EDGE, c.lat[j] - c.width / 2 - 2));
    }
  }
  return out;
}

/** Curvature `x` metres further along the road the car is on, or means to take (c.plan = a shortcut). */
export function curvatureAhead(c, x, track) {
  const b = c.br;
  if (b) { const q = c.q + x; return q <= b.length ? b.path.curvatureAt(q) : track.curvatureAt(b.to + q - b.length); }
  if (c.plan) { const L = track.length, a = (((c.plan.from - c.dist) % L) + L) % L; if (x > a && a < 400) return c.plan.path.curvatureAt(Math.min(x - a, c.plan.length)); }
  return track.curvatureAt(c.dist + x);
}

export const roadHeight = (c, track) => (c.br ? c.br.path.heightAt(c.q) : track.heightAt(c.dist));

/** Move a car `dx` metres along whichever road it is on. */
export function shiftCar(c, dx) {
  if (c.br) { c.q += dx; c.dist = c.base + c.br.from + c.br.progress(c.q); } else c.dist += dx;
}

function swapRoad(c, track, to, emit) {
  const L = track.length, was = c.br, P = was ? was.path : track, s0 = was ? c.q : c.dist;
  const A = P.sampleAt(s0), rise = c.y - P.heightAt(s0);
  const w = { x: A.pos.x + A.right.x * c.d, y: A.pos.y + A.right.y * c.d, z: A.pos.z + A.right.z * c.d };
  let B;
  if (to) {
    const s = track.wrap(c.dist), first = Math.abs(s - to.from) < Math.abs(s - to.to);
    const m = to.path.project(w, first ? s - to.from : to.length - (to.to - s));
    c.base = c.dist - s; c.br = to; c.cutClean = true; c.q = m.s; c.d = m.d; c.cameIn = first; c.dist = c.base + to.from + to.progress(c.q);
    B = to.path.sampleAt(c.q);
  } else {
    const m = track.project(w, c.dist), s = track.wrap(c.dist);
    let ds = m.s - s; if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
    c.br = null; c.dist += ds; c.d = m.d; B = track.sampleAt(c.dist);
  }
  // Keep the same motion over the ground while the direction of "along" changes.
  const turn = Math.atan2(B.tangent.x, B.tangent.z) - Math.atan2(A.tangent.x, A.tangent.z), cs = Math.cos(turn), sn = Math.sin(turn);
  const v = c.v, vd = c.vd;
  c.v = v * cs - vd * sn; c.vd = vd * cs + v * sn; c.yaw += Math.atan2(sn, cs);
  c.y = (to ? to.path.heightAt(c.q) : track.heightAt(c.dist)) + rise; c.hop = true; c.ramp = null;
  if (to) emit('shortcut', { id: to.id, on: true, done: false });
  else {
    const done = c.cameIn && c.q > was.length / 2;
    // Right through without touching a wall is worth some nitro, once a lap.
    const clean = done && c.cutClean, paid = clean && c.dist - (c.cutPaid[was.id] ?? -1e9) > L / 2;
    if (done) c.took.add(was.id);
    if (paid) { c.cutPaid[was.id] = c.dist; addNitro(c, TUNING.cutFill); }
    emit('shortcut', { id: was.id, on: false, done, clean, nitro: paid ? TUNING.cutFill : 0 });
  }
}

function changeRoads(c, track, emit) {
  const b = c.br;
  if (b) {
    if (c.q < 0 || c.q > b.length) { swapRoad(c, track, null, emit); return; }
    const first = c.q < b.openIn;
    if (!first && c.q < b.openOut) return;
    // Beside the main road: steering well back over its edge leaves the shortcut again (a gap of 2.5 m, so nobody flickers).
    const j = b.path.indexAt(c.q), sd = first ? b.side : b.sideOut;
    if (b.lat[j] + c.d * sd < track.width / 2 - 1.6) swapRoad(c, track, null, emit);
    return;
  }
  const list = track.shortcuts;
  if (!list || !list.length || Math.abs(c.d) < track.width / 2 + EDGE + 0.3) return;
  const s = track.wrap(c.dist);
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if ((s >= x.from && s <= x.winIn && c.d * x.side > 0) || (s >= x.winOut && s <= x.to && c.d * x.sideOut > 0)) { swapRoad(c, track, x, emit); return; }
  }
}

/** True on the strip of shoulder that leads into or out of a shortcut: no grass there. */
function apron(c, track) {
  const list = track.shortcuts; if (!list || !list.length) return false;
  const s = track.wrap(c.dist);
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if ((s > x.from - 25 && s < x.winIn && c.d * x.side > 0) || (s > x.winOut && s < x.to + 25 && c.d * x.sideOut > 0)) return true;
  }
  return false;
}

const TAU = Math.PI * 2;
const addNitro = (c, x) => { c.nitro = Math.min(1, c.nitro + x); };

function land(c, ground, gvy, half, skill, emit) {
  const T = TUNING, impact = Math.max(0, gvy - c.vy), ramp = c.flight, roll = c.spinDir !== 0;
  c.air = false; c.y = ground; c.vy = gvy; c.flight = null; c.squash = clamp(impact / 16, 0, 1);
  const turned = !roll || c.spin >= TAU * T.rollEnough;
  if (c.spin >= TAU * 0.97) { c.spin = 0; c.spinDir = 0; }
  if (c.airT <= 0.2) return;
  emit('land', { airTime: c.airT, intensity: clamp(impact / 14, 0, 1) });
  if (!ramp && c.airT < 0.7) { c.v *= 1 - clamp((impact - 6) * 0.006, 0, 0.08); return; }
  const onRoad = Math.abs(c.d) <= half + 1.5, easy = skill.id === 'airtime';
  const clean = onRoad && !c.touched && (easy || (turned && Math.abs(c.vd) < 7));
  const nitro = clean ? (roll ? T.rollFill : ramp ? T.jumpFill : T.crestFill) : 0;
  if (clean) {
    addNitro(c, nitro); c.boostT = Math.max(c.boostT, roll ? 0.9 : 0.5);
    if (roll) c.rolls++; else if (ramp) c.jumps++;
  } else { c.v *= turned ? 0.86 : 0.78; c.bump += clamp(c.vd * 0.4, -3, 3); c.squash = 1; }
  emit('stunt', { kind: roll ? 'roll' : 'jump', clean, nitro, airTime: c.airT, rampId: ramp ? ramp.id : null });
}

/** The ramp under the car, or null. Driving into the side or the back of one pushes the car off it. */
function findRamp(c, tr, s, ground, before) {
  const L = tr.length;
  for (let i = 0; i < tr.ramps.length; i++) {
    const r = tr.ramps[i]; let x = s - r.s; if (x < -L / 2) x += L; else if (x > L / 2) x -= L;
    if (c.ramp === r) c.rampU = x / r.length;
    if (x < 0 || x > r.length) continue;
    const y = c.d - r.d, wide = r.width / 2 + 0.7;
    if (Math.abs(y) >= wide) continue;
    const top = r.height * rampProfile(x / r.length);
    if (c.ramp === r || top < 0.5 || c.y > ground + top - 0.5) { c.rampU = x / r.length; return r; }
    let x0 = before - r.s; if (x0 < -L / 2) x0 += L; else if (x0 > L / 2) x0 -= L;
    if (c.v < 0 && x0 > r.length - 0.3) { c.dist += r.length - x + 0.01; c.v = 0; continue; }
    const sd = Math.sign(y) || 1;
    c.d = r.d + sd * wide; if (c.vd * sd < 1) c.vd = sd; c.v *= 0.995;
  }
  return null;
}

function pads(c, tr, s, dx, emit) {
  let hit = false;
  if (!c.air && tr.pads) for (let i = 0; i < tr.pads.length; i++) {
    const p = tr.pads[i]; let x = s - p.s; if (x < 0) x += tr.length;
    if (x <= p.length && Math.abs(c.d - p.d) < p.width / 2 + 0.5) { hit = true; break; }
  }
  if (hit) { addNitro(c, Math.abs(dx) * TUNING.padFill * skillValue(c.skill, 'padrush', 1)); c.padMetres += Math.abs(dx); }
  if (hit !== c.onPad) { c.onPad = hit; emit('pad', { on: hit, nitro: c.nitro }); }
}

/** Advance one car by h seconds. `emit(type, extra)` reports events. */
export function stepCar(c, inp, h, env, emit) {
  const T = TUNING, tr = env.track, L = tr.length;
  const thr = clamp(+inp.throttle || 0, 0, 1), brk = clamp(+inp.brake || 0, 0, 1);
  const want = clamp(+inp.steer || 0, -1, 1);

  // Steering eases in and snaps back, so on/off keys feel like a stick.
  c.steer = turnWheel(c.steer, want, c.v, h);

  const br = c.br, rd = br ? br.path : tr, s = br ? c.q : ((c.dist % L) + L) % L;
  const idx = rd.indexAt(s), rough = br ? ROUGH[br.surface] || ROUGH.dirt : PLAIN, skill = c.skill || NO_SKILL, tough = skill.id === 'trailborn';
  const k = rd.curvatureAt(s);
  const half = rd.width / 2, off = Math.abs(c.d) > half + 0.3 && !c.air && !(br ? br.lat[idx] < tr.width / 2 + br.width / 2 + 3 : apron(c, tr));
  if (off && !c.offroad) emit('offroad', { on: true });
  c.offroad = off;

  // Nitro: one bar. Hold to burn, let go to keep the rest.
  if (inp.nitro && c.v > 5 && c.nitro > (c.nitroOn ? 0 : T.nitroMin)) {
    if (!c.nitroOn) emit('nitro', { nitro: c.nitro });
    c.nitroOn = true; c.nitro = Math.max(0, c.nitro - h / c.nitroDur);
  } else {
    c.nitroOn = false;
    if (c.draft > 0.3) addNitro(c, T.draftFill * c.draft * h);
    if (skill.id === 'afterglow') addNitro(c, skill.value * h);
  }
  const nitro = c.nitroOn;
  if (c.boostT > 0) c.boostT = Math.max(0, c.boostT - h);

  // Handbrake: with some steering the rear lets go at once, and the slide lasts as long as the lever is held.
  const pull = !!inp.handbrake && c.v > 1;
  c.handOn = pull; if (!c.drift) c.hand = false;
  if (c.handCd > 0) c.handCd -= h;
  if (pull && !c.air && !off && c.v > 9 && c.handCd <= 0 && (c.drift ? !c.hand : Math.abs(c.steer) > 0.22)) {
    if (!c.drift) { c.drift = Math.sign(c.steer); c.driftT = 0; c.straightT = 0; c.bendT = 0; emit('driftStart', { handbrake: true }); } else c.bendT = c.driftT;
    c.hand = true;
  }

  // Drift: brake-tap while steering into a bend, or lean on full lock in a loaded bend.
  const load = Math.abs(k) * c.v * c.v;
  const into = k * c.steer > 0 && Math.abs(k) > 0.0032;
  if (!c.drift) {
    const loaded = into && !c.air && !off && c.v > 24 && Math.abs(c.steer) > 0.5;
    c.lockT = loaded && Math.abs(c.steer) > 0.9 && load > 13 ? c.lockT + h : Math.min(0, c.lockT + h);
    if (loaded && (brk > 0.2 || c.lockT > 0.32)) { c.drift = Math.sign(k); c.driftT = 0; c.straightT = 0; emit('driftStart', {}); }
  } else {
    c.driftT += h;
    c.straightT = k * c.drift < 0.0025 ? c.straightT + h : 0;
    // Only time spent sliding round a bend earns anything, so swerving along a straight does not.
    if (c.hand && k * c.drift > 0.0015) c.bendT += h;
    c.catchT = c.hand && c.steer * c.drift < -T.handCatch ? c.catchT + h : 0;
    const caught = c.catchT > T.catchTime;
    const over = c.hand ? !pull || caught || c.v < 8 || off : c.steer * c.drift < 0.3 || c.straightT > 0.2 || c.v < 19 || off;
    if (over) {
      const t = c.hand ? c.bendT : c.driftT;
      if (caught) c.handCd = 0.25;
      if (!off && c.v >= 19 && t > T.driftMin) {
        // Full reward for letting go around driftBest; holding far too long earns little.
        const q = t <= T.driftBest ? (t - T.driftMin) / (T.driftBest - T.driftMin)
          : 1 - (t - T.driftBest) / (T.driftOver - T.driftBest);
        const quality = clamp(q, 0.15, 1);
        c.boostT = Math.max(c.boostT, 0.4 + 1.1 * quality);
        const nitro = driftNitro(t); addNitro(c, nitro); c.driftTotal += t;
        emit('driftBoost', { quality, time: t, nitro });
      }
      c.vd *= 0.75;                                                // the tyres bite again: a clear end to the slide
      c.drift = 0; c.driftT = 0; c.lockT = -0.5; c.hand = false;
    }
  }
  const drifting = c.drift !== 0, hand = drifting && c.hand, locked = pull && !drifting && !c.air;

  // Fuel
  const empty = c.fuel <= 0;
  if (!empty && c.v > 1) {
    c.fuel = Math.max(0, c.fuel - c.burn * c.v * h * (0.25 + 0.75 * thr) * (nitro ? 1.6 : 1));
    if (c.fuel <= 0) emit('fuelEmpty', {});
    else if (!c.lowWarned && c.fuel < 0.22 * c.fuelMax) { c.lowWarned = true; emit('fuelLow', { fuel: c.fuel }); }
  }
  if (c.fuel > 0.3 * c.fuelMax) c.lowWarned = false;

  // Forward
  let top = helpedTop(c.top * c.pace, nitro, c.boostT > 0, c.draft * skillValue(skill, 'slipstream', 1));
  if (off && !tough) top *= T.offroadTop + (nitro ? 0.1 : 0);
  if (br && !tough) top *= rough[0];
  if (empty) top *= T.limpTop;
  let a = 0;
  if (thr > 0 && !(brk > 0.2 && !drifting) && !locked) {
    if (c.v < top) {
      const r = Math.max(0, c.v) / top;
      a = c.accel * thr * (nitro ? T.nitroAccel : 1) * (c.boostT > 0 ? 1.5 : 1) * (1 - r * r * r);
    } else a = -Math.min(off ? 32 : 14, (c.v - top) * (off ? 1.6 : 0.9));
  } else if (c.v > 0) {
    a = -(3 + 0.09 * c.v);
    if (c.v > top) a -= Math.min(20, (c.v - top) * 1.2);
  }
  if (c.air) a = Math.min(a, 2);
  if (brk > 0 && !c.air) {
    if (c.v > 0.5) a -= T.brake * brk * (drifting ? 0.22 : 1);
    else if (thr < 0.1) a = c.v > -T.reverse ? -9 * brk : 0;
  } else if (c.v < 0) a += 12;
  if (locked && c.v > 0) a -= T.handBrake;
  if (c.v > 2) {
    if (!c.air) {
      // Tyres start to complain a little before the limit instead of all at once.
      const limit = gripLimit(c) * (tough ? 1 : rough[1]), over = Math.max(0, load - 0.88 * limit);
      a -= over * over / (over + 0.24 * limit) * 0.11 * (drifting ? 0.7 : 1);
      c.scrub = clamp(over / (0.3 * limit), 0, 1);
      if (hand) a -= c.accel * (T.handDrag + (c.bendT > T.driftOver ? 0.05 : 0)) * Math.min(1, c.v / 30);
      else if (drifting) a -= 2.2 + (c.driftT > T.driftOver ? 9 : 0);
    }
    a -= 9.8 * 0.55 * rd.gradeAt(s);
  }
  const v0 = c.v;
  c.v += a * h;
  // The limit holds for the whole motion over the ground, downhill, shoves and sideways included.
  if (c.v > 60) { const room = MAX_SPEED * MAX_SPEED - Math.min(400, c.vd * c.vd); if (c.v * c.v > room) c.v = Math.sqrt(room); }
  if (v0 > 0 && c.v < 0 && brk < 0.1) c.v = 0;
  if (v0 < 0 && c.v > 0 && thr < 0.1) c.v = 0;

  // Sideways: command minus the outward push of the bend.
  const sp = Math.abs(c.v), bite = Math.min(1, sp / 20);
  const auth = steerAuthority(c) * bite * (c.air ? 1 : calm(sp, load)) * (c.air ? 0.35 * skillValue(skill, 'airtime', 1) : off ? 0.8 : drifting ? 1.12 : 1);
  const bank = -rd.samples[idx].right.y;
  const help = clamp(bank * Math.sign(k) * 2, -0.25, 0.35);
  const push = -k * c.v * c.v * pushCoef(c, env.wet) / (tough ? 1 : rough[1]) * (1 - help) * (c.air ? 0.3 : 1);
  let target = c.steer * auth * (c.v < 0 ? -1 : 1) + push + c.bump;
  if (hand) {
    // The slide carries the car round the bend by itself; the wheel only tightens or opens the line, gently near the edges.
    const w = c.steer * c.drift, side = w > 0 ? T.handIn * w - T.handWide * (1 - w) : T.handOut * w - T.handWide, at = c.d * c.drift;
    target = c.drift * side * bite * clamp((half - 1 - (side > 0 ? at : -at)) / 3, 0, 1) + c.bump;
  }
  if (!hand && !c.air && Math.abs(k) > 0.0028) {
    // Holding the wheel over in a bend brings the car to the inner edge, not across it. Shortcut mouths stay open.
    const dir = Math.sign(k), inward = (target - c.bump) * dir;
    if (inward > 0) {
      const room = half - T.kerb - c.d * dir;
      if (room < T.kerbEase && !(br ? br.lat[idx] < tr.width / 2 + br.width / 2 + 3 : apron(c, tr))) target = c.bump + dir * inward * clamp(room / T.kerbEase, 0, 1);
    }
  }
  c.bump *= Math.exp(-h * 5);
  const resp = c.air ? 1.8 : drifting ? 4.5 : 6.3 + 4.3 * c.grip;
  c.vd += (target - c.vd) * (1 - Math.exp(-h * resp));
  c.d += c.vd * h;

  const walls = br ? br.walls : env.limits, lim = (c.d > 0 ? walls.right : walls.left)[idx];
  if (Math.abs(c.d) > lim) {
    const side = Math.sign(c.d), hit = Math.max(0, c.vd * side);
    c.d = side * Math.max(lim, Math.abs(c.d) - (hit + 25) * h);   // never a snap, even where a wall begins abruptly
    if (hit > 1.5) {
      if (c.air) c.touched = true;
      c.cutClean = false;
      if (c.hitCd <= 0) { emit('collision', { wall: true, intensity: clamp(hit / 12, 0.1, 1) }); c.hitCd = 0.4; }
      c.v *= 1 - clamp(hit * 0.012, 0, 0.15);
      c.bump = -side * (2 + hit * 0.35);
    }
    if (c.vd * side > 0) c.vd = -c.vd * 0.3;
  }
  if (c.hitCd > 0) c.hitCd -= h;

  // Along. The inside of a bend is genuinely shorter.
  const adv = c.v / Math.max(0.45, 1 - c.d * k);
  shiftCar(c, adv * h);
  if (!br) pads(c, tr, s, adv * h, emit);
  changeRoads(c, tr, emit);

  // Up and down: leave the ground when it drops away faster than gravity.
  const on = c.br ? c.br.path : tr, s1 = c.br ? c.q : ((c.dist % L) + L) % L;
  let ground = on.heightAt(s1), gvy = on.gradeAt(s1) * adv, thrown = null;
  if (!c.br && tr.ramps && tr.ramps.length) {
    const was = c.ramp, r = findRamp(c, tr, s1, ground, s);
    c.ramp = r;
    if (r) {
      const u = clamp(c.rampU, 0, 1);
      ground += r.height * rampProfile(u); gvy += r.height * 1.6 * u ** 0.6 / r.length * adv;
    } else if (was && !c.air && c.rampU > 0.9) thrown = was;
  }
  if (c.air) {
    c.vy -= (c.vy > 0 ? T.gravity : T.fall) * h; c.y += c.vy * h; c.airT += h;
    if (c.spinDir && c.spin < TAU) c.spin = Math.min(TAU, c.spin + c.spinRate * h);
    if (c.y <= ground) land(c, ground, gvy, half, skill, emit);
  } else if (thrown) {
    c.air = true; c.airT = 0; c.touched = false; c.flight = thrown;
    if (c.vy > T.launchSoft) c.vy = T.launchSoft + (c.vy - T.launchSoft) * 0.35;
    const t = airTime(c.vy, c.y - ground);
    c.spinDir = thrown.twist; c.spin = 0; c.spinRate = thrown.twist ? TAU / clamp(t * 0.8, T.rollTime, 1.05) : 0;
    emit('ramp', { rampId: thrown.id, twist: thrown.twist });
    c.y += c.vy * h;
  } else if (c.y > ground + 0.35 || (c.v > 25 && gvy < c.vy - T.gravity * h)) {
    if (c.vy > T.launchSoft) c.vy = T.launchSoft + (c.vy - T.launchSoft) * 0.35;   // keeps the fastest cars from floating
    c.air = true; c.airT = 0; c.touched = false; c.flight = null; c.vy -= T.gravity * h; c.y += c.vy * h;
    if (c.y < ground) { c.air = false; c.y = ground; c.vy = gvy; }
  } else { c.y = ground; c.vy = gvy; }
  // A roll cut short by the ground is finished quickly: the car always ends on its wheels.
  if (!c.air && c.spin > 0) { c.spin += 11 * h; if (c.spin >= TAU) { c.spin = 0; c.spinDir = 0; } }
  c.squash *= Math.exp(-h * 7);

  // Looks: nose follows the slide.
  const aim = drifting ? c.drift * (0.3 + 0.16 * Math.min(1, c.driftT)) : 0;
  c.slide += (aim - c.slide) * (1 - Math.exp(-h * (drifting ? 7.5 : 9)));
  const yaw = Math.atan2(c.vd - push * 0.6, Math.max(14, sp)) * 0.75 * bite + c.slide;
  c.yaw += (yaw - c.yaw) * (1 - Math.exp(-h * 12));
  const lean = clamp(-(c.steer * auth * 0.004 + k * c.v * c.v * 0.0009), -0.1, 0.1);
  c.lean += (lean - c.lean) * (1 - Math.exp(-h * 8));
  const nose = clamp((c.v - v0) / h * 0.0016, -0.05, 0.05) - 0.05 * c.squash;
  c.nose += (nose - c.nose) * (1 - Math.exp(-h * 8));
}
