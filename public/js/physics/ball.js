// A big, floaty ball in a walled arena with two open goals, pushed around by cars. Node-safe and deterministic.
// Arena: {x, z, heading, y, length, width, corner, wallH, goalW, goalH, goalDepth}. Local z runs along heading, goal to goal.
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const BALL = {
  radius: 2.3, gravity: 11.5, floor: 0.66, wall: 0.78, net: 0.25, drag: 0.12, roll: 0.28, top: 62, headroom: 8,
  punch: 0.35,            // extra speed off a bumper, as a share of the closing speed
  carHalfL: 2.2, carHalfW: 1.0, carH: 1.25,
};

export function createBall({ arena } = {}) {
  const A = { corner: 12, wallH: 9, goalW: 18, goalH: 7, goalDepth: 6, ...arena }, B = BALL, r = B.radius;
  const s = Math.sin(A.heading || 0), c = Math.cos(A.heading || 0), HL = A.length / 2, HW = A.width / 2, GW = A.goalW / 2, floor = A.y || 0, ceil = A.wallH + B.headroom;
  const b = { x: A.x, y: floor + r, z: A.z, vx: 0, vy: 0, vz: 0, r, qx: 0, qy: 0, qz: 0, qw: 1 };
  const w = { x: 0, y: 0, z: 0 }, touched = new Map();
  let time = 0, bounceAt = -1;
  // Local position and velocity of the ball while walls are worked out.
  let lx = 0, ly = 0, lz = 0, ux = 0, uy = 0, uz = 0;
  const enter = () => {
    const dx = b.x - A.x, dz = b.z - A.z; lx = dx * c - dz * s; lz = dx * s + dz * c; ly = b.y - floor;
    ux = b.vx * c - b.vz * s; uz = b.vx * s + b.vz * c; uy = b.vy;
  };
  const leave = () => { b.x = A.x + lx * c + lz * s; b.z = A.z - lx * s + lz * c; b.y = floor + ly; b.vx = ux * c + uz * s; b.vz = -ux * s + uz * c; b.vy = uy; };

  /** Push out of a surface with inward normal n by `depth`, and bounce. */
  function hit(nx, ny, nz, depth, e, emit) {
    lx += nx * depth; ly += ny * depth; lz += nz * depth;
    const v = ux * nx + uy * ny + uz * nz; if (v >= 0) return;
    const k = v < -1.2 ? 1 + e : 1;                                 // slow contact does not jitter
    ux -= k * v * nx; uy -= k * v * ny; uz -= k * v * nz;
    if (v < -3 && time - bounceAt > 0.08) { bounceAt = time; if (emit) emit('ballBounce', { power: clamp(-v / 35, 0.05, 1) }); }
  }
  /** Edge of the goal frame, seen as a line: (a,b) is the offset of the ball from it in the plane across the line. */
  function edge(ax, ay, az, emit) {
    const d = Math.hypot(ax, ay, az); if (d >= r || d < 1e-6) return;
    hit(ax / d, ay / d, az / d, r - d, B.wall, emit);
  }
  function walls(emit) {
    const end = Math.sign(lz) || 1, mouth = Math.abs(lx) < GW && ly < A.goalH;
    if (mouth && Math.abs(lz) > HL) {                               // inside the net
      if (Math.abs(lx) > GW - r) hit(-Math.sign(lx), 0, 0, Math.abs(lx) - GW + r, B.net, emit);
      if (ly > A.goalH - r) hit(0, -1, 0, ly - A.goalH + r, B.net, emit);
      if (Math.abs(lz) > HL + A.goalDepth - r) hit(0, 0, -end, Math.abs(lz) - HL - A.goalDepth + r, B.net, emit);
    } else if (mouth) {
      if (Math.abs(lz) > HL - r) { const sx = Math.sign(lx) || 1; edge(lx - sx * GW, 0, lz - end * HL, emit); edge(0, ly - A.goalH, lz - end * HL, emit); }
    } else if (Math.abs(lz) > HL - r) hit(0, 0, -end, Math.abs(lz) - HL + r, B.wall, emit);
    if (Math.abs(lz) < HL && Math.abs(lx) > HW - r) hit(-Math.sign(lx), 0, 0, Math.abs(lx) - HW + r, B.wall, emit);
    if (A.corner > 0 && !(mouth && Math.abs(lz) > HL)) {
      const over = (Math.abs(lx) + Math.abs(lz) - (HL + HW - A.corner)) * Math.SQRT1_2 + r;
      if (over > 0) hit(-Math.sign(lx) * Math.SQRT1_2, 0, -Math.sign(lz) * Math.SQRT1_2, over, B.wall, emit);
    }
    if (ly > ceil - r) hit(0, -1, 0, ly - ceil + r, 0.4, emit);
    if (ly < r) hit(0, 1, 0, r - ly, B.floor, emit);
  }

  // Nearest point of a car's box to the ball. Returns the overlap; n points from the car to the ball.
  const n = { x: 0, y: 0, z: 0 };
  function overlap(k) {
    const p = k.pos, sh = Math.sin(k.heading), ch = Math.cos(k.heading), dx = b.x - p.x, dz = b.z - p.z;
    if (dx * dx + dz * dz > 40) return 0;
    const HLc = (k.len || 4.4) / 2, HWc = (k.wid || 2) / 2, H = k.height > 0.4 && k.height < 3 && k.tall ? k.height : B.carH;
    const a = dx * sh + dz * ch, q = dx * ch - dz * sh, y = b.y - p.y;
    const ea = a - clamp(a, -HLc, HLc), eq = q - clamp(q, -HWc, HWc), ey = y - clamp(y, 0, H), d = Math.hypot(ea, eq, ey);
    if (d >= r) return 0;
    if (d < 1e-6) { n.x = 0; n.y = 1; n.z = 0; return r; }
    n.x = (ea * sh + eq * ch) / d; n.z = (ea * ch - eq * sh) / d; n.y = ey / d;
    return r - d;
  }
  function carHits(cars, emit) {
    for (let i = 0; i < cars.length; i++) {
      const k = cars[i], depth = overlap(k); if (depth <= 0) continue;
      // Flatten the push a little: a shove along the ground with some lift, not a lob.
      let ny = n.y * 0.62, l = Math.hypot(n.x, ny, n.z); if (l < 1e-3) { ny = 1; l = 1; }
      const nx = n.x / l, nz = n.z / l; ny /= l;
      b.x += n.x * depth; b.y += n.y * depth; b.z += n.z * depth;
      const v = (b.vx - (k.vx || 0)) * nx + (b.vy - (k.vy || 0)) * ny + (b.vz - (k.vz || 0)) * nz;
      if (v < 0) {
        const j = -v * (1 + B.punch); b.vx += nx * j; b.vy += ny * j; b.vz += nz * j;
        if (-v > 1.5 && time - (touched.get(k.id) ?? -9) > 0.15) { touched.set(k.id, time); if (emit) emit('ballHit', { carId: k.id, power: clamp(-v / 45, 0.03, 1) }); }
      }
    }
  }

  function sub(h, cars, emit) {
    time += h;
    b.vy -= B.gravity * h;
    const low = b.y - floor < r + 0.05, f = Math.exp(-h * (low ? B.roll : B.drag)); b.vx *= f; b.vz *= f; if (!low) b.vy *= Math.exp(-h * 0.05);
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    if (cars && cars.length) carHits(cars, emit);
    const sp = Math.hypot(b.vx, b.vy, b.vz); if (sp > B.top) { const k = B.top / sp; b.vx *= k; b.vy *= k; b.vz *= k; }
    enter(); walls(emit); walls(null); leave();
    // Squeezed between a car and a wall: pop up and over the bonnet instead of sticking.
    if (cars) for (let i = 0; i < cars.length; i++) if (overlap(cars[i]) > 0.12) { b.vy = Math.max(b.vy, 9); b.y += 6 * h; }
    // Spin follows the ground when rolling and carries on in the air.
    if (low) { const k = Math.min(1, h * 12); w.x += (b.vz / r - w.x) * k; w.z += (-b.vx / r - w.z) * k; w.y *= 1 - k * 0.3; }
    const { qx, qy, qz, qw } = b, g = h / 2;
    b.qx += g * (w.x * qw + w.y * qz - w.z * qy); b.qy += g * (w.y * qw + w.z * qx - w.x * qz);
    b.qz += g * (w.z * qw + w.x * qy - w.y * qx); b.qw -= g * (w.x * qx + w.y * qy + w.z * qz);
    const l = Math.hypot(b.qx, b.qy, b.qz, b.qw) || 1; b.qx /= l; b.qy /= l; b.qz /= l; b.qw /= l;
  }
  /** Advance by h seconds. cars: [{id, pos, heading, vx, vz, vy?, len?, wid?}]. emit(type, extra) reports ballHit and ballBounce. */
  function step(h, cars, emit) { const k = Math.max(1, Math.ceil(h * 120 - 1e-6)); for (let i = 0; i < k; i++) sub(h / k, cars, emit); }
  function reset(x = A.x, z = A.z, drop = 0) {
    b.x = x; b.z = z; b.y = floor + r + drop; b.vx = b.vy = b.vz = 0; w.x = w.y = w.z = 0; b.qx = b.qy = b.qz = 0; b.qw = 1; touched.clear();
  }
  /** Which goal the ball is fully inside: +1 (end at local +z), -1, or 0. */
  function goal() { enter(); return Math.abs(lx) < GW && ly < A.goalH && Math.abs(lz) > HL + r ? Math.sign(lz) : 0; }
  /** Where and when the ball next meets the floor, walls ignored: {x, z, t}. */
  function landing(out = {}) {
    const y = Math.max(0, b.y - floor - r); out.t = (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * B.gravity * y))) / B.gravity;
    if (y < 0.1 && b.vy < 1) out.t = 0;
    out.x = b.x + b.vx * out.t; out.z = b.z + b.vz * out.t; return out;
  }
  return { b, step, reset, goal, landing };
}

/** Keeps free-driving cars (createVehicle) out of each other. Each pair trades speed; nobody gains any. */
export function collideCars(vehicles, emit) {
  for (let i = 0; i < vehicles.length; i++) for (let j = i + 1; j < vehicles.length; j++) {
    const a = vehicles[i], o = vehicles[j], p = a.c, q = o.c;
    if ((p.x - q.x) ** 2 + (p.z - q.z) ** 2 > 24 || Math.abs(p.y - q.y) > 1.6) continue;
    const ha = a.heading, hb = o.heading; let worst = 0, nx = 0, nz = 0;
    for (let e = -1; e <= 1; e += 2) for (let f = -1; f <= 1; f += 2) {
      const dx = q.x + Math.sin(hb) * 1.2 * f - p.x - Math.sin(ha) * 1.2 * e, dz = q.z + Math.cos(hb) * 1.2 * f - p.z - Math.cos(ha) * 1.2 * e, d = Math.hypot(dx, dz), over = 2.1 - d;
      if (over > worst) { worst = over; nx = d > 1e-6 ? dx / d : 1; nz = d > 1e-6 ? dz / d : 0; }
    }
    if (worst <= 0) continue;
    p.x -= nx * worst / 2; p.z -= nz * worst / 2; q.x += nx * worst / 2; q.z += nz * worst / 2;
    const va = (Math.sin(p.course) * p.v + p.bx) * nx + (Math.cos(p.course) * p.v + p.bz) * nz, vb = (Math.sin(q.course) * q.v + q.bx) * nx + (Math.cos(q.course) * q.v + q.bz) * nz;
    const into = va - vb; if (into <= 0) continue;
    // Half of the closing speed goes from the one to the other, as a sideways shove that fades.
    const k = into * 0.55; p.bx -= nx * k; p.bz -= nz * k; q.bx += nx * k; q.bz += nz * k;
    if (into > 2 && emit) emit(i, j, { nx, nz, closing: into, intensity: clamp(into / 30, 0.05, 1) });
  }
}
