// How fast a route can be driven: speed limits from bends and surfaces, with braking and acceleration worked in.
// Used for fare times, race rivals, speed-trap and jump targets.
import { MAX_SPEED } from '../../../shared/limits.js';
import { SURFACES } from '../physics/vehicle.js';
import { clamp, wrap } from './util.js';

/** Turns car stats into the numbers the profile needs. `use` is the share of the grip a driver dares to use. */
export function driverSpec(stats = {}, { use = 0.62, top = 1, accel = 1 } = {}) {
  return { top: Math.min(MAX_SPEED, (stats.topSpeed ?? 62) * top), accel: (stats.accel ?? 18) * 0.7 * accel, corner: (25 + 17 * (stats.grip ?? 0.6)) * use, brake: 13 };
}

/** Speed at each point of a route and the seconds to get there: {v, t, time}. v0 = speed at the start. */
export function speedProfile(route, spec, { surfaceAt, v0 = 0, vEnd = spec.top, grips } = {}) {
  const P = route.points, C = route.cum, n = P.length, v = new Float64Array(n), t = new Float64Array(n), g = grips || surfaceGrips(route, surfaceAt);
  for (let i = 0; i < n; i++) {
    // Direction change over about 20 m, so a corner made of short pieces counts once.
    let a = i, b = i;
    while (a > 0 && C[i] - C[a] < 10) a--;
    while (b < n - 1 && C[b] - C[i] < 10) b++;
    let k = 0;
    if (a < i && b > i) k = Math.abs(wrap(Math.atan2(P[b].x - P[i].x, P[b].z - P[i].z) - Math.atan2(P[i].x - P[a].x, P[i].z - P[a].z))) / ((C[b] - C[a]) / 2);
    v[i] = clamp(Math.sqrt((spec.corner * g.grip[i]) / Math.max(k, 1e-5)), 6, spec.top * g.top[i]);
  }
  v[n - 1] = Math.min(v[n - 1], vEnd);
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * spec.brake * g.grip[i] * (C[i + 1] - C[i])));
  let s = Math.min(v0, v[0]); const out = new Float64Array(n); out[0] = s;
  for (let i = 1; i < n; i++) {
    const d = C[i] - C[i - 1], a = spec.accel * (0.55 + 0.45 * g.grip[i]) * Math.max(0.02, 1 - (s / spec.top) ** 3), next = Math.min(v[i], Math.sqrt(s * s + 2 * a * d));
    t[i] = t[i - 1] + d / Math.max(2, (s + next) / 2); out[i] = s = next;
  }
  return { v: out, limit: v, t, time: t[n - 1] };
}

export function surfaceGrips(route, surfaceAt) {
  const n = route.points.length, grip = new Float32Array(n).fill(1), top = new Float32Array(n).fill(1);
  if (surfaceAt) {
    let q = SURFACES.asphalt;
    for (let i = 0; i < n; i++) {
      if (i % 4 === 0) { const p = route.points[i]; q = SURFACES[surfaceAt(p.x, p.z)] || SURFACES.asphalt; if (q === SURFACES.water) q = SURFACES.asphalt; }
      grip[i] = q.grip; top[i] = q.top;
    }
  }
  return { grip, top };
}

/** Value of a per-point list at distance s; k is the segment from pointAt. */
export function sampleList(list, route, s, k) { const c = route.cum, l = c[k + 1] - c[k] || 1; return list[k] + (list[k + 1] - list[k]) * clamp((s - c[k]) / l, 0, 1); }
