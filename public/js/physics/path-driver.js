// Drives a free-roam vehicle along a list of points. For tests, and for street-race rivals if wanted.
import { wrapAngle } from './vehicle.js';

/** createPathDriver(path [{x,z}], {loop, pace 0..1, lane}) -> {drive(vehicle, dt) -> input, state}. `lane` is metres right of the path. */
export function createPathDriver(path, { loop = false, pace = 0.85, lane = 0, maxSpeed = 999 } = {}) {
  path = path.filter((p, i) => !i || Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) > 0.05);
  if (loop && path.length > 2 && Math.hypot(path[0].x - path.at(-1).x, path[0].z - path.at(-1).z) < 0.5) path.pop();
  const n = path.length, segs = loop ? n : n - 1, cum = [0];
  for (let i = 0; i < segs; i++) cum.push(cum[i] + Math.hypot(path[(i + 1) % n].x - path[i].x, path[(i + 1) % n].z - path[i].z));
  const total = cum[segs], out = { throttle: 0, brake: 0, steer: 0, nitro: false };
  const state = { s: 0, laps: 0, done: false, off: 0, total };
  let seg = 0, stuck = 0, back = 0;
  const at = (s, o = {}) => {
    s = loop ? ((s % total) + total) % total : Math.max(0, Math.min(total - 1e-6, s));
    let lo = 0, hi = segs - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= s) lo = m; else hi = m - 1; }
    const a = path[lo], b = path[(lo + 1) % n], f = (s - cum[lo]) / Math.max(1e-6, cum[lo + 1] - cum[lo]);
    o.x = a.x + (b.x - a.x) * f; o.z = a.z + (b.z - a.z) * f; o.h = Math.atan2(b.x - a.x, b.z - a.z); o.g = ((b.y - a.y) || 0) / Math.max(1e-6, cum[lo + 1] - cum[lo]); return o;
  };
  function locate(x, z) {
    let best = seg, bd = Infinity, bf = 0;
    for (let j = -2; j <= 10; j++) {
      const i = loop ? (seg + j + segs) % segs : Math.min(segs - 1, Math.max(0, seg + j)), a = path[i], b = path[(i + 1) % n];
      const dx = b.x - a.x, dz = b.z - a.z, f = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      const d = (a.x + dx * f - x) ** 2 + (a.z + dz * f - z) ** 2; if (d < bd) { bd = d; best = i; bf = f; }
    }
    if (loop && best < seg - segs / 2) state.laps++; else if (loop && best > seg + segs / 2) state.laps--;
    seg = best; state.off = Math.sqrt(bd); state.s = cum[seg] + bf * (cum[seg + 1] - cum[seg]);
    if (!loop && Math.hypot(path[n - 1].x - x, path[n - 1].z - z) < 7 + Math.abs(lane)) state.done = true;
  }
  const p = {}, q = {}, r = {};
  function drive(car, dt = 1 / 60) {
    const c = car.c, v = Math.max(0, c.v); locate(c.x, c.z);
    at(state.s + 5 + v * 0.36, p);
    const tx = p.x - Math.cos(p.h) * lane, tz = p.z + Math.sin(p.h) * lane, dist = Math.max(3, Math.hypot(tx - c.x, tz - c.z));
    const err = wrapAngle(Math.atan2(tx - c.x, tz - c.z) - c.course);              // + means the target is to the left
    out.steer = Math.max(-1, Math.min(1, (-2 * Math.sin(err) * Math.max(4, v) / dist) / Math.max(0.15, car.turnRate(Math.max(4, v)))));
    let vmax = maxSpeed, crest = 0, crestAt = 0;
    for (let x = 4; x < 30 + v * 2.2; x += 9) {
      if (!loop && state.s + x > total) break;
      at(state.s + x - 7, q); at(state.s + x + 7, r);
      const k = Math.abs(wrapAngle(r.h - q.h)) / 14, vc = Math.sqrt((car.cornering() * 0.56 * pace) / Math.max(k, 1e-4));
      // A crest with a bend behind it must be taken with the wheels on the ground.
      const drop = (q.g - r.g) / 14; if (drop > 0.002 && drop > crest) { crest = drop; crestAt = x; }
      if (crest && k > 0.004 && x - crestAt < 110) vmax = Math.min(vmax, Math.sqrt(12 / crest + 2 * 15 * c.grip * Math.max(0, crestAt - 7)));
      vmax = Math.min(vmax, Math.sqrt(vc * vc + 2 * 15 * c.grip * Math.max(0, x - 7)));
    }
    if (Math.abs(err) > 0.9) vmax = Math.min(vmax, 9);
    if (!loop) vmax = Math.min(vmax, 5 + Math.sqrt(2 * 13 * c.grip * Math.max(0, total - state.s)));
    if (state.done) vmax = 0;
    out.brake = v > vmax + (state.done ? 0.5 : 4) ? Math.min(1, (v - vmax) / 10 + 0.1) : 0; out.throttle = v > vmax || state.done ? 0 : 1;
    // Wedged: back out with the wheel turned the other way.
    stuck = !state.done && Math.abs(c.v) < 1.5 ? stuck + dt : 0; if (stuck > 1) { back = 1.3; stuck = 0; }
    if (back > 0) { back -= dt; out.throttle = 0; out.brake = 1; out.steer = -Math.sign(out.steer || 1); }
    return out;
  }
  return { drive, state, at };
}

/**
 * createRoamAutopilot(roam, {skill 0..1, lane, maxSpeed}) -> pilot.
 * pilot.follow(points [{x,z}], {loop}) sets a path; pilot(dt) returns input; pilot.done is true on arrival; pilot.progress is 0..1.
 */
export function createRoamAutopilot(roam, { skill = 0.5, lane = 0, maxSpeed } = {}) {
  let d = null;
  const rest = { throttle: 0, brake: 0, steer: 0, nitro: false };
  const pilot = (dt = 1 / 60) => (d ? d.drive(roam.vehicle, dt) : rest);
  pilot.follow = (points, { loop = false } = {}) => { d = points && points.length > 1 ? createPathDriver(points, { loop, lane, maxSpeed, pace: 0.55 + 0.45 * skill }) : null; return pilot; };
  Object.defineProperties(pilot, {
    done: { get: () => !d || d.state.done }, progress: { get: () => (d ? Math.min(1, d.state.s / d.state.total) : 1) },
    laps: { get: () => d?.state.laps ?? 0 }, offPath: { get: () => d?.state.off ?? 0 },
  });
  return pilot;
}
