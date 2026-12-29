// A computer driver for the open world: follows roads to a goal, cuts across country when close, keeps clear of trees,
// water and traffic, and gets itself unstuck. Drives a car from physics/vehicle.js.
import { createVehicle } from '../physics/vehicle.js';
import { createTracker, pointAt } from './navigation.js';
import { speedProfile, driverSpec, sampleList } from './pace.js';
import { clamp, wrap } from './util.js';

const ANGLES = [0, 0.3, -0.3, 0.65, -0.65, 1.05, -1.05, 1.5, -1.5];

export function createPilot({ map, nav, stats, body, pace = 0.9, lane = 0, car: given = null }) {
  const car = given || createVehicle({ map, stats, body }), k = car.c, spec = driverSpec(stats, { use: 0.5 + 0.16 * pace }), inp = { throttle: 0, brake: 0, steer: 0, nitro: false }, near = [], p = {}, end = { x: 0, z: 0 };
  let route = null, track = null, limit = null, askT = 0, feelT = 0, bend = 0, blocked = false, stuck = 0, back = 0, backs = 0, calm = 0, side = 1;

  /** Is a spot free of solid things, deep water and cliffs? */
  function open(x, z, from) {
    near.length = 0; map.collidersNear(x, z, 2.4, near);
    for (const o of near) if (!o.soft) {
      if (o.kind === 'box') { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), dx = x - o.x, dz = z - o.z; if (Math.abs(dx * c - dz * s) < o.hx + 1.7 && Math.abs(dx * s + dz * c) < o.hz + 1.7) return false; }
      else if (Math.hypot(x - o.x, z - o.z) < (o.r || 0.5) + 1.7) return false;
    }
    if (Math.abs(map.heightAt(x, z) - from) > 5.2) return false;
    return map.surfaceAt(x, z) !== 'water';
  }
  function clear(h, reach) {
    let y = map.heightAt(k.x, k.z);
    for (let d = 5; d <= reach; d += 5) { const x = k.x + Math.sin(h) * d, z = k.z + Math.cos(h) * d; if (!open(x, z, y)) return d; y = map.heightAt(x, z); }
    return reach + 1;
  }
  /** Turns a wanted heading into the nearest one with room in front. */
  function feel(want, v) {
    const reach = clamp(8 + v * 0.75, 10, 34); let best = 0, far = -1;
    for (const a of ANGLES) { const d = clear(want + a * side, reach); if (d > reach) { const got = a * side; blocked = Math.abs(a) > 0.1; if (a) side = Math.sign(got); return got; } if (d > far) { far = d; best = a * side; } }
    blocked = true; return best;
  }

  function plan(goal) {
    const r = nav.route({ x: k.x, z: k.z }, goal, { heading: k.course }); if (!r) { route = null; return; }
    route = r; track = createTracker(r); limit = speedProfile(r, spec, { surfaceAt: map.surfaceAt }).limit; end.x = goal.x; end.z = goal.z;
  }

  /**
   * goal {x,z}; direct: head straight for it; max: top speed; others: cars to keep clear of [{pos,heading,speed}]; stopAt: rest there.
   * Returns the controls. `pilot.stuck` counts seconds without getting anywhere.
   */
  function drive(dt, goal, { direct = false, max = 99, others = null, stopAt = false, nitro = false } = {}) {
    const v = Math.abs(k.v); askT -= dt; feelT -= dt; let want, lim = max, dist = Math.hypot(goal.x - k.x, goal.z - k.z);
    if (!direct) {
      const moved = route ? Math.hypot(goal.x - end.x, goal.z - end.z) : 1e9;
      if (askT <= 0 && (!route || moved > Math.max(25, dist * 0.2) || track.off > 30 || track.left < 6)) { askT = 0.8 + Math.min(1.5, dist / 400); plan(goal); }
      if (route) {
        track.update(k.x, k.z, 40, 90); pointAt(route, track.s + 9 + v * 0.38, p, track.k);
        const o = Math.min(Math.abs(lane), track.left / 10) * Math.sign(lane), tx = p.x - p.tz * o, tz = p.z + p.tx * o; want = Math.atan2(tx - k.x, tz - k.z); dist = track.left;
        lim = Math.min(lim, sampleList(limit, route, track.s + v * 0.12, track.k)); if (track.off > 14 && feelT <= 0) { feelT = 0.12; bend = feel(want, v); } else if (track.off <= 14) { bend = 0; blocked = false; }
        want += bend;
      } else direct = true;
    }
    if (direct) { want = Math.atan2(goal.x - k.x, goal.z - k.z); if (feelT <= 0) { feelT = 0.1; bend = dist > 9 ? feel(want, v) : 0; } want += bend; if (blocked) lim = Math.min(lim, 17); }
    const e = wrap(want - k.course), off = Math.abs(e);
    if (off > 0.08) lim = Math.min(lim, off > 1.45 ? 11 : Math.max(9, Math.sqrt((car.cornering() * 0.85 * clamp(direct ? dist : 14 + v * 0.38, 8, 60)) / (2 * Math.sin(off)))));
    if (stopAt) lim = Math.min(lim, Math.sqrt(2 * 9 * Math.max(0, dist - 3)));
    let steer = clamp(-e * 2.5, -1, 1);
    if (others) {
      const fx = Math.sin(k.course), fz = Math.cos(k.course);
      for (const c of others) { const dx = c.pos.x - k.x, dz = c.pos.z - k.z, a = dx * fx + dz * fz; if (a < 1 || a > 8 + v * 0.8) continue; const b = -dx * fz + dz * fx; if (Math.abs(b) < 2.6) steer += (b >= 0 ? -1 : 1) * 0.8 * (1 - a / (9 + v)); }
    }
    inp.steer = clamp(steer, -1, 1); inp.throttle = v < lim ? 1 : 0; inp.brake = v > lim + 2 ? clamp((v - lim) / 9 + 0.15, 0, 1) : 0; inp.nitro = nitro && off < 0.2 && v > 15 && lim > v + 6;
    // Not getting anywhere: back out with the wheel turned, longer each time.
    if (inp.throttle && v < 2 && back <= 0) stuck += dt; else if (v > 6 && back <= 0) { stuck = Math.max(0, stuck - dt * 2); calm += dt; if (calm > 4) backs = 0; } else calm = 0;
    if (stuck > 0.8 && back <= 0) { back = 0.9 + 0.4 * Math.min(3, backs); backs++; stuck = 0; side = -side; route = null; }
    if (back > 0) { back -= dt; inp.throttle = 0; inp.nitro = false; inp.brake = 1; inp.steer = -Math.sign(e ? -e : side) * (backs % 2 ? 0.9 : -0.5); }
    return inp;
  }
  return {
    car, inp, drive, get stuckTimes() { return backs; }, get route() { return route; }, get left() { return track ? track.left : 0; },
    place(x, z, h) { car.place(x, z, h); route = null; stuck = back = backs = bend = 0; },
    forget() { route = null; askT = 0; },
  };
}
