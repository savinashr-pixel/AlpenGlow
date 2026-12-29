// Closed smooth spline with frames and projection. Pure: no DOM, no three.js.
// Conventions: Y up, right-handed. right = tangent x up. d > 0 is right of the centre line.
// curvature > 0 turns right. bank (radians) > 0 puts the RIGHT edge lower, which suits a right turn.

const STEP = 2;          // target sample spacing, metres
const SMOOTH_M = 14;     // box filter width, metres (three passes give a near-Gaussian)

const mod = (a, n) => ((a % n) + n) % n;

function catmull(p0, p1, p2, p3, u) {
  // Centripetal Catmull-Rom (Barry-Goldman): no cusps or loops with uneven point spacing.
  const dt = (a, b) => Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)));
  const t0 = 0, t1 = t0 + dt(p0, p1), t2 = t1 + dt(p1, p2), t3 = t2 + dt(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const out = [0, 0, 0, 0];
  const A = [p0.x, p0.y, p0.z], B = [p1.x, p1.y, p1.z], C = [p2.x, p2.y, p2.z], D = [p3.x, p3.y, p3.z];
  for (let i = 0; i < 3; i++) {
    const a1 = ((t1 - t) * A[i] + (t - t0) * B[i]) / (t1 - t0);
    const a2 = ((t2 - t) * B[i] + (t - t1) * C[i]) / (t2 - t1);
    const a3 = ((t3 - t) * C[i] + (t - t2) * D[i]) / (t3 - t2);
    const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
    const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
    out[i] = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
  }
  const w = u * u * (3 - 2 * u);
  out[3] = (p1.bank || 0) * (1 - w) + (p2.bank || 0) * w;
  return out;
}

function resample(src, n) {
  // src: array of [x,y,z,bank], closed. Returns n points equally spaced along its polyline length.
  const m = src.length, cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = src[i], b = src[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  const L = cum[m];
  if (!n) n = Math.max(16, Math.round(L / STEP));
  const out = new Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = (i / n) * L;
    while (j < m - 1 && cum[j + 1] <= s) j++;
    const f = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
    const a = src[j], b = src[(j + 1) % m];
    out[i] = [0, 1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * f);
  }
  return { pts: out, L };
}

function boxSmooth(pts, half) {
  const n = pts.length, w = 2 * half + 1, out = pts.map(() => [0, 0, 0, 0]);
  for (let k = 0; k < 4; k++) {
    let sum = 0;
    for (let i = -half; i <= half; i++) sum += pts[mod(i, n)][k];
    for (let i = 0; i < n; i++) {
      out[i][k] = sum / w;
      sum += pts[(i + half + 1) % n][k] - pts[mod(i - half, n)][k];
    }
  }
  return out;
}

const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
function norm(v) { const l = Math.hypot(v.x, v.y, v.z) || 1; v.x /= l; v.y /= l; v.z /= l; return v; }

const lerp3 = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f });

/**
 * Frames, lookups and projection for evenly spaced points [x,y,z,bank].
 * Closed: distance wraps at `length`. Open: distance runs from -before to n*ds-before and is clamped at both ends.
 */
function makePath(pts, { closed, width, before = 0, length: openLength = 0 }) {
  const n = pts.length, segs = closed ? n : n - 1;
  const at = closed ? (i) => mod(i, n) : (i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  let total = 0;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    total += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  const ds = total / segs, length = closed ? total : openLength;

  const yaw = new Float64Array(n), grade = new Float64Array(n), ys = new Float64Array(n);
  const samples = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[at(i - 1)], b = pts[at(i + 1)], p = pts[i];
    const tangent = norm({ x: b[0] - a[0], y: b[1] - a[1], z: b[2] - a[2] });
    yaw[i] = Math.atan2(tangent.x, tangent.z);
    grade[i] = tangent.y; ys[i] = p[1];
    const flat = norm(cross(tangent, { x: 0, y: 1, z: 0 }));       // level right vector
    const up0 = cross(flat, tangent);                             // right x tangent = up
    const cb = Math.cos(p[3]), sb = Math.sin(p[3]);
    const right = { x: flat.x * cb - up0.x * sb, y: flat.y * cb - up0.y * sb, z: flat.z * cb - up0.z * sb };
    const up = { x: up0.x * cb + flat.x * sb, y: up0.y * cb + flat.y * sb, z: up0.z * cb + flat.z * sb };
    samples[i] = { s: i * ds - before, pos: { x: p[0], y: p[1], z: p[2] }, tangent, right, up, curvature: 0 };
  }
  const curv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const i1 = at(i + 1), i0 = at(i - 1);
    let dy = yaw[i1] - yaw[i0];
    if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
    curv[i] = -dy / ((closed ? 2 : Math.max(1, i1 - i0)) * ds);    // yaw falls when turning right
    samples[i].curvature = curv[i];
  }

  const wrap = closed ? (s) => mod(s, length) : (s) => s;
  const unit = closed ? (s) => mod(s, length) / ds : (s) => Math.max(0, Math.min(n - 1.000001, (s + before) / ds));

  // Position is Hermite between samples so it is C1 everywhere, seam included.
  function posAt(i, f, out) {
    const A = samples[i], B = samples[(i + 1) % n];
    const f2 = f * f, f3 = f2 * f;
    const h1 = 2 * f3 - 3 * f2 + 1, h2 = (f3 - 2 * f2 + f) * ds, h3 = 3 * f2 - 2 * f3, h4 = (f3 - f2) * ds;
    out.x = h1 * A.pos.x + h2 * A.tangent.x + h3 * B.pos.x + h4 * B.tangent.x;
    out.y = h1 * A.pos.y + h2 * A.tangent.y + h3 * B.pos.y + h4 * B.tangent.y;
    out.z = h1 * A.pos.z + h2 * A.tangent.z + h3 * B.pos.z + h4 * B.tangent.z;
    return out;
  }

  function sampleAt(s) {
    const u = unit(s); let i = Math.floor(u); const f = u - i;
    if (i >= n) i = 0;
    const A = samples[i], B = samples[(i + 1) % n];
    const tangent = norm(lerp3(A.tangent, B.tangent, f));
    const right = lerp3(A.right, B.right, f);
    const k = right.x * tangent.x + right.y * tangent.y + right.z * tangent.z;
    right.x -= k * tangent.x; right.y -= k * tangent.y; right.z -= k * tangent.z; norm(right);
    return {
      s: wrap(s), pos: posAt(i, f, { x: 0, y: 0, z: 0 }), tangent, right, up: cross(right, tangent),
      curvature: A.curvature + (B.curvature - A.curvature) * f,
    };
  }

  function toWorld(s, d, h = 0) {
    const q = sampleAt(s), p = q.pos;
    return { x: p.x + q.right.x * d + q.up.x * h, y: p.y + q.right.y * d + q.up.y * h, z: p.z + q.right.z * d + q.up.z * h };
  }

  // With hintS only +-60 m of road is searched, so crossings and neighbouring sections never capture the car.
  function project(pos, hintS) {
    let best = 0, bd = Infinity;
    const test = (i) => {
      const p = samples[i].pos, dx = pos.x - p.x, dy = pos.y - p.y, dz = pos.z - p.z;
      const q = dx * dx + dy * dy + dz * dz;
      if (q < bd) { bd = q; best = i; }
    };
    if (Number.isFinite(hintS)) {
      const c = Math.round(unit(hintS)), w = Math.min(n >> 1, Math.ceil(60 / ds));
      for (let j = -w; j <= w; j++) test(at(c + j));
    } else for (let i = 0; i < n; i++) test(i);
    let s = best * ds - before, q;
    for (let it = 0; it < 8; it++) {
      q = sampleAt(s);
      const dx = pos.x - q.pos.x, dy = pos.y - q.pos.y, dz = pos.z - q.pos.z;
      const along = dx * q.tangent.x + dy * q.tangent.y + dz * q.tangent.z;
      const d = dx * q.right.x + dy * q.right.y + dz * q.right.z;
      const step = Math.max(-4, Math.min(4, along / Math.max(0.3, 1 - d * q.curvature)));
      s += step;
      if (Math.abs(step) < 1e-5) break;
    }
    q = sampleAt(s);
    const d = (pos.x - q.pos.x) * q.right.x + (pos.y - q.pos.y) * q.right.y + (pos.z - q.pos.z) * q.right.z;
    return { s: q.s, d };
  }

  // Allocation-free scalar lookups for the simulation.
  const scalar = (arr) => (s) => {
    const u = unit(s); let i = u | 0; const f = u - i; if (i >= n) i = 0;
    const a = arr[i]; return a + (arr[i + 1 === n ? 0 : i + 1] - a) * f;
  };
  const curvatureAt = scalar(curv), gradeAt = scalar(grade);
  const indexAt = (s) => Math.min(n - 1, unit(s) | 0);
  function heightAt(s) {
    const u = unit(s); let i = u | 0; const f = u - i; if (i >= n) i = 0;
    const j = i + 1 === n ? 0 : i + 1, f2 = f * f, f3 = f2 * f;
    return (2 * f3 - 3 * f2 + 1) * ys[i] + (f3 - 2 * f2 + f) * ds * grade[i] + (3 * f2 - 2 * f3) * ys[j] + (f3 - f2) * ds * grade[j];
  }
  return { length, width, ds, before, samples, sampleAt, toWorld, project, curvatureAt, gradeAt, heightAt, indexAt, wrap };
}

function smoothClosed(P) {
  const N = P.length, dense = [];
  for (let i = 0; i < N; i++) {
    const p0 = P[mod(i - 1, N)], p1 = P[i], p2 = P[(i + 1) % N], p3 = P[(i + 2) % N];
    const c = Math.max(4, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z)));
    for (let j = 0; j < c; j++) dense.push(catmull(p0, p1, p2, p3, j / c));
  }
  let pts = resample(dense).pts;
  const half = Math.max(1, Math.round(SMOOTH_M / STEP / 2));
  for (let i = 0; i < 3; i++) pts = boxSmooth(pts, half);
  pts = resample(pts).pts;
  // Second pass evens out spacing after the polyline shortcut and gives the final length.
  return resample(pts, pts.length).pts;
}

function resampleOpen(src, step) {
  const m = src.length, cum = [0];
  for (let i = 1; i < m; i++) cum.push(cum[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1], src[i][2] - src[i - 1][2]));
  const n = Math.max(2, Math.round(cum[m - 1] / step) + 1), out = [];
  for (let i = 0, j = 0; i < n; i++) {
    const s = (i / (n - 1)) * cum[m - 1];
    while (j < m - 2 && cum[j + 1] <= s) j++;
    const f = Math.min(1, (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]));
    out.push(src[j].map((v, k) => v + (src[j + 1][k] - v) * f));
  }
  return out;
}

const EXTRA = 60;            // metres of road-parallel lead-in and lead-out around a shortcut
export const EDGE = 0.6;     // past the road edge by this much, at a mouth, a car is on the shortcut

/**
 * A shortcut leaves the main road at `from` and rejoins at `to` (metres). Its own distance q runs 0..length.
 * progress(q) turns q into metres of main road, 0..span, always rising, so laps, places and gaps need no special cases.
 */
function buildShortcut(def, main, trackWidth) {
  const L = main.length, half = trackWidth / 2, width = def.width || 8, P = def.points;
  if (!Array.isArray(P) || P.length < 4) throw new Error(`shortcut ${def.id}: needs at least 4 points`);
  const A = main.project(P[0], def.from * L), B = main.project(P[P.length - 1], def.to * L), span = B.s - A.s;
  if (!(span > 40)) throw new Error(`shortcut ${def.id}: must rejoin further on, without crossing the start line`);
  const pre = [], post = [];
  for (let x = EXTRA + 20; x >= 10; x -= 10) pre.push(main.toWorld(A.s - x, A.d));
  for (let x = 10; x <= EXTRA + 20; x += 10) post.push(main.toWorld(B.s + x, B.d));
  const all = [...pre, ...P, ...post], dense = [];
  for (let i = 1; i + 2 < all.length; i++) {
    const c = Math.max(2, Math.ceil(Math.hypot(all[i + 1].x - all[i].x, all[i + 1].z - all[i].z)));
    for (let j = 0; j < c; j++) dense.push(catmull(all[i - 1], all[i], all[i + 1], all[i + 2], j / c));
  }
  let pts = resampleOpen(dense, 2);
  for (let r = 0; r < 3; r++) {
    pts = pts.map((_, i) => {
      const w = Math.min(4, i, pts.length - 1 - i), o = [0, 0, 0, 0];
      for (let j = i - w; j <= i + w; j++) for (let k = 0; k < 4; k++) o[k] += pts[j][k] / (2 * w + 1);
      return o;
    });
  }
  pts = resampleOpen(pts, 2);
  let path = makePath(pts, { closed: false, width });
  const q0 = path.project(main.toWorld(A.s, A.d)).s, q1 = path.project(main.toWorld(B.s, B.d)).s, length = q1 - q0;
  // Lean with the main road at the mouths, so cars change over without a step.
  pts.forEach((p, i) => {
    const q = i * path.ds - q0, near = q < length / 2 ? q : length - q;
    const bank = Math.asin(Math.max(-1, Math.min(1, -main.sampleAt(q < length / 2 ? A.s + q : B.s - (length - q)).right.y)));
    p[3] = bank * Math.max(0, Math.min(1, 1 - (near - 30) / 40));
  });
  path = makePath(pts, { closed: false, width, before: q0, length });

  // How far the centre line is from the main road, near each mouth. The mouth is open until the two are apart.
  const side = Math.sign(A.d) || 1, sideOut = Math.sign(B.d) || side, clear = half + width / 2 + 3;
  const n = path.samples.length, main0 = new Float64Array(n).fill(NaN), lat = new Float64Array(n).fill(NaN);
  const near = (q) => Math.min(q, length - q);
  const limit = Math.min(120, length * 0.4);
  for (let i = 0; i < n; i++) {
    const q = path.samples[i].s; if (near(q) > limit) continue;
    const first = q < length / 2, m = main.project(path.samples[i].pos, first ? A.s + q : B.s - (length - q));
    let s = m.s - A.s; if (s > L / 2) s -= L; else if (s < -L / 2) s += L;
    main0[i] = s; lat[i] = m.d * (first ? side : sideOut);
  }
  let openIn = limit, openOut = length - limit;
  for (let i = 0; i < n; i++) { const q = path.samples[i].s; if (q > 0 && lat[i] > clear) { openIn = q; break; } }
  for (let i = n - 1; i >= 0; i--) { const q = path.samples[i].s; if (q < length && lat[i] > clear) { openOut = q; break; } }
  if (openOut <= openIn) throw new Error(`shortcut ${def.id}: never gets clear of the main road`);
  const table = new Float64Array(n);
  const sIn = main0[path.indexAt(openIn)], sOut = main0[path.indexAt(openOut)], qa = path.samples[path.indexAt(openIn)].s, qb = path.samples[path.indexAt(openOut)].s;
  for (let i = 0; i < n; i++) {
    const q = path.samples[i].s;
    table[i] = q <= qa || q >= qb ? (Number.isFinite(main0[i]) ? main0[i] : q <= 0 ? q : span + q - length) : sIn + ((sOut - sIn) * (q - qa)) / (qb - qa);
    if (i && table[i] <= table[i - 1]) table[i] = table[i - 1] + 1e-3;
  }
  const look = (q) => {
    const u = Math.max(0, Math.min(n - 1.000001, (q + q0) / path.ds)), i = u | 0; return [i, u - i];
  };
  const progress = (q) => { const [i, f] = look(q); return table[i] + (table[i + 1] - table[i]) * f; };

  // Walls, per side of the shortcut (left = negative d) and for the main road beside the mouths.
  const walls = { left: new Float64Array(n), right: new Float64Array(n) }, tight = width / 2 + 0.5;
  for (let i = 0; i < n; i++) {
    const q = path.samples[i].s, first = q < length / 2, sd = first ? side : sideOut, e = near(q), past = first ? q - openIn : openOut - q;
    const outer = tight + Math.max(0, half + 5 - Math.abs(first ? A.d : B.d) - tight - Math.max(0, e) / 6), inner = past < 0 ? 99 : tight + Math.max(0, 3 - past / 5);
    walls[sd > 0 ? 'right' : 'left'][i] = outer; walls[sd > 0 ? 'left' : 'right'][i] = inner;
  }
  return {
    id: def.id, def, from: A.s, to: B.s, span, length, width, side, sideOut, path, walls, progress, openIn, openOut,
    winIn: A.s + sIn, winOut: A.s + sOut, lat, table, surface: def.surface || 'dirt', hint: def.hint || '', saves: span - length,
  };
}

export const rampProfile = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u ** 1.6);

/** Every nitro pad gets a trail of coins leading in and along it, unless the track already has coins there. */
function addPadCoins(pickups, pads, ramps, length) {
  const gap = (a, b) => { const x = Math.abs(a - b) % length; return Math.min(x, length - x); };
  for (const p of pads) {
    for (let x = -18; x <= p.length - 1; x += 8) {
      const s = (((p.s + x) % length) + length) % length;
      if (pickups.some((k) => gap(k.s, s) < 5 && Math.abs(k.d - p.d) < 2.2)) continue;
      if (ramps.some((r) => Math.abs(r.d - p.d) < r.width / 2 + 1 && gap(r.s + r.length / 2, s) < r.length / 2 + 3)) continue;
      pickups.push({ id: pickups.length, s, d: p.d, type: 'coin', pad: p.id });
    }
  }
}

export function buildTrack(def) {
  if (!Array.isArray(def.points) || def.points.length < 4) throw new Error(`track ${def.id}: needs at least 4 points`);
  const width = def.width || 16, main = makePath(smoothClosed(def.points), { closed: true, width }), { length, wrap } = main;
  const place = (lane) => (lane || 0) * (width / 2 - 1.6);

  const pickups = (def.pickups || []).map((p, id) => ({ id, s: wrap(p.t * length), d: place(p.lane), type: p.type }));
  // Pads and ramps start at t and run forwards for `length` metres.
  const pads = (def.pads || []).map((p, id) => ({ id, s: wrap(p.t * length), length: p.length, width: p.width || 3.4, d: place(p.lane) }));
  const ramps = (def.ramps || []).map((r, id) => ({
    id, s: wrap(r.t * length), length: r.length || 13, width: r.width || 5, height: r.height || 1.8, twist: Math.sign(r.twist || 0), d: place(r.lane),
  }));
  addPadCoins(pickups, pads, ramps, length);
  const shortcuts = (def.shortcuts || []).map((s) => buildShortcut(s, main, width));

  /** Sample of the road a car is really on (shortcuts included), `ahead` metres further on. car: {s, branch, q}. */
  function locate(car, ahead) {
    const b = car.branch ? shortcuts.find((x) => x.id === car.branch) : null;
    if (!b) return [main, car.s + ahead];
    const q = car.q + ahead;
    return q > b.length ? [main, b.to + q - b.length] : q < 0 ? [main, b.from + q] : [b.path, q];
  }
  const sampleFor = (car, ahead = 0) => { const [p, s] = locate(car, ahead); return p.sampleAt(s); };
  const curvatureFor = (car, ahead = 0) => { const [p, s] = locate(car, ahead); return p.curvatureAt(s); };

  return { def, ...main, pickups, pads, ramps, shortcuts, rampHeight: (r, u) => r.height * rampProfile(u), sampleFor, curvatureFor };
}
