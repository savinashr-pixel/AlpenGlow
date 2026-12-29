// The football ground as shapes: a flat floor, walls with cut corners and two open goals. Local frame: z runs goal to goal
// (team 0 attacks +z), x across. World = centre + x*(cos h, -sin h) + z*(sin h, cos h), so a local heading is heading - h.
export function createArena(site) {
  const a = { ...site.arena, x: site.x, z: site.z, heading: site.heading || 0 }, s = Math.sin(a.heading), c = Math.cos(a.heading), W = a.width / 2, L = a.length / 2, R2 = Math.SQRT1_2, cut = (W + L - a.corner) * R2, G = a.goalW / 2;
  const local = (x, z, out = {}) => { const dx = x - a.x, dz = z - a.z; out.x = dx * c - dz * s; out.z = dx * s + dz * c; return out; };
  const world = (x, z, out = {}) => { out.x = a.x + x * c + z * s; out.z = a.z - x * s + z * c; return out; };
  const p = {}, hit = { nx: 0, nz: 0, depth: 0 };
  /** Deepest wall a circle of radius r at local (x,z) is in, as a local inward normal; null when free. inGoal: may use the goal mouth. */
  function wall(x, z, r, inGoal) {
    let d = 0; const put = (nx, nz, q) => { if (q > d) { d = q; hit.nx = nx; hit.nz = nz; hit.depth = q; } }, ax = Math.abs(x), az = Math.abs(z), sx = Math.sign(x) || 1, sz = Math.sign(z) || 1;
    if (inGoal && ax < G && az > L - r) {                                     // in the mouth: posts, side nets and the back
      put(0, -sz, az + r - (L + a.goalDepth));
      if (az > L) put(-sx, 0, ax + r - G);
      else { const ex = ax - G, ez = az - L, m = Math.hypot(ex, ez); if (m < r && m > 1e-6) put((ex / m) * sx, (ez / m) * sz, r - m); }
    } else { put(-sx, 0, ax + r - W); put(-sx * R2, -sz * R2, (ax + az) * R2 + r - cut); put(0, -sz, az + r - L); }
    return d > 0 ? hit : null;
  }
  /** Keeps a vehicle from physics/vehicle.js inside. */
  function keepIn(car, emit) {
    const k = car.c, h = k.course + k.slide, fx = Math.sin(h) * 1.2, fz = Math.cos(h) * 1.2;
    for (let e = 1; e >= -1; e -= 2) {
      local(k.x + fx * e, k.z + fz * e, p); const q = wall(p.x, p.z, 1.05, k.y < a.y + a.goalH - 1.5); if (!q) continue;
      const nx = q.nx * c + q.nz * s, nz = -q.nx * s + q.nz * c; k.x += nx * q.depth; k.z += nz * q.depth; car.push(nx, nz, 0.15, emit, { wall: true, kind: 'wall' });
    }
  }
  return { ...a, W, L, G, local, world, wall, keepIn, sin: s, cos: c };
}
