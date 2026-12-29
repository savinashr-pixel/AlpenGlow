// Smooth-shaded surface builder for car bodies: lofted grids, rounded boxes, tubes and patches that hug another surface.
// Same vertex layout as Geo (position, normal, color, glow), so the results share the world materials.
// glow: 0 = paint, > 0 = self-lit, -0.25 = matte (rubber), -1 = glass (extra reflective).
import * as THREE from 'three';
import { C, clamp, lerp } from './util.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const GLASS = -1, MATTE = -0.25;

// smooth curve through [x, y] keys (x in any order), flat beyond the ends
export function curve(keys) {
  if (typeof keys === 'number') return () => keys;
  const k = keys.slice().sort((a, b) => a[0] - b[0]), n = k.length, m = [], d = (i) => (k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0]);
  for (let i = 0; i < n; i++) { if (i === 0) m.push(d(0)); else if (i === n - 1) m.push(d(n - 2)); else { const a = d(i - 1), b = d(i); m.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b)); } }
  return (x) => {
    if (x <= k[0][0]) return k[0][1]; if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0; while (x > k[i + 1][0]) i++; const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * k[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

export class Shell {
  constructor() { this.p = []; this.n = []; this.c = []; this.g = []; }
  _tri(a, b, c, na, nb, nc, col, glow) {
    const e = cross(sub(b, a), sub(c, a)); if (e[0] * e[0] + e[1] * e[1] + e[2] * e[2] < 1e-13) return;
    const k = typeof col === 'string' ? C(col) : col;
    for (const [v, n] of [[a, na], [b, nb], [c, nc]]) { this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); this.c.push(k.r, k.g, k.b); this.g.push(glow); }
  }
  // rows[i][j] of points. Faces point along d/dj x d/di; flip reverses them. col: a colour, or (i, j) => colour | [colour, glow] | null for a hole.
  // seam: rows end on x = 0 and are mirrored there, so those normals stay in the centre plane. closed: j wraps round. sharp: flat faces.
  grid(rows, col, { flip = false, mirror = false, seam = false, closed = false, glow = 0, sharp = false } = {}) {
    const R = rows.length, Q = rows[0].length, jn = closed ? Q : Q - 1, N = rows.map((r) => r.map(() => [0, 0, 0])), F = [];
    for (let i = 0; i < R - 1; i++) {
      F.push([]);
      for (let j = 0; j < jn; j++) {
        const q = (j + 1) % Q, a = rows[i][j], b = rows[i][q], c = rows[i + 1][q], d = rows[i + 1][j]; let n = cross(sub(c, a), sub(d, b)); if (flip) n = [-n[0], -n[1], -n[2]]; F[i].push(n);
        for (const t of [N[i][j], N[i][q], N[i + 1][j], N[i + 1][q]]) { t[0] += n[0]; t[1] += n[1]; t[2] += n[2]; }
      }
    }
    for (let i = 0; i < R; i++) for (let j = 0; j < Q; j++) { if (seam && Math.abs(rows[i][j][0]) < 1e-4) N[i][j][0] = 0; N[i][j] = norm(N[i][j]); }
    for (const s of mirror ? [1, -1] : [1]) {
      const X = (v) => (s > 0 ? v : [-v[0], v[1], v[2]]);
      for (let i = 0; i < R - 1; i++) for (let j = 0; j < jn; j++) {
        let k = typeof col === 'function' ? col(i, j) : col, gl = glow; if (k === null) continue; if (Array.isArray(k)) { gl = k[1]; k = k[0]; }
        const q = (j + 1) % Q, P = [rows[i][j], rows[i][q], rows[i + 1][q], rows[i + 1][j]].map(X), f = sharp ? X(norm(F[i][j])) : null, M = f ? [f, f, f, f] : [N[i][j], N[i][q], N[i + 1][q], N[i + 1][j]].map(X);
        const o = (s > 0) !== flip ? [0, 1, 2, 3] : [0, 3, 2, 1];
        this._tri(P[o[0]], P[o[1]], P[o[2]], M[o[0]], M[o[1]], M[o[2]], k, gl); this._tri(P[o[0]], P[o[2]], P[o[3]], M[o[0]], M[o[2]], M[o[3]], k, gl);
      }
    }
    return this;
  }
  // box centred on (x, y, z) with rounded edges; rx/ry/rz tilt it, tx/tz taper the top, mirror adds the twin at -x
  rbox(x, y, z, w, h, d, r, col, o = {}) {
    const { seg = 2, ry = 0, rx = 0, rz = 0, glow = 0, mirror = false, tx = 1, tz = 1 } = o, H = Math.PI / 2; r = Math.min(r, w / 2, h / 2, d / 2);
    const lat = [], lon = []; for (let i = 0; i <= seg; i++) lat.push([-H + (i / seg) * H, -1]); for (let i = 0; i <= seg; i++) lat.push([(i / seg) * H, 1]);
    for (let q = 0; q < 4; q++) for (let i = 0; i <= seg; i++) lon.push([(q + i / seg) * H, q]);
    const ca = Math.cos(ry), sa = Math.sin(ry), cb = Math.cos(rx), sb = Math.sin(rx), cc = Math.cos(rz), sc = Math.sin(rz);
    const rows = lat.map(([a, sy]) => lon.map(([b, q]) => {
      const sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1, t0 = sy * (h / 2 - r) + Math.sin(a) * r, t = t0 / h + 0.5;
      const X = (sx * (w / 2 - r) + Math.cos(a) * Math.cos(b) * r) * lerp(1, tx, t), Z = (sz * (d / 2 - r) + Math.cos(a) * Math.sin(b) * r) * lerp(1, tz, t);
      const x1 = X * cc - t0 * sc, y1 = X * sc + t0 * cc, y2 = y1 * cb - Z * sb, z2 = y1 * sb + Z * cb;
      return [x + x1 * ca + z2 * sa, y + y2, z - x1 * sa + z2 * ca];
    }));
    const cap = (row) => { const m = [0, 0, 0]; for (const v of row) for (let i = 0; i < 3; i++) m[i] += v[i] / row.length; return row.map(() => m); };
    return this.grid([cap(rows[0]), ...rows, cap(rows[rows.length - 1])], col, { closed: true, glow, mirror, flip: true });
  }
  // round tube through points
  tube(pts, r, col, { seg = 6, glow = 0, mirror = false, r1 = r } = {}) {
    const rows = [], n = pts.length; let up = null;
    for (let i = 0; i < n; i++) {
      const t = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])), b = norm(cross(t, up || (Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))), a = cross(b, t), q = lerp(r, r1, i / (n - 1)); up = a;
      rows.push(Array.from({ length: seg }, (_, k) => { const w = (k / seg) * Math.PI * 2, c = Math.cos(w) * q, s = Math.sin(w) * q; return [0, 1, 2].map((e) => pts[i][e] + a[e] * c + b[e] * s); }));
    }
    return this.grid([rows[0].map(() => pts[0]), ...rows, rows[n - 1].map(() => pts[n - 1])], col, { closed: true, glow, mirror });
  }
  // flat ring or disc facing +-z (axis 'z') or +-x (axis 'x')
  disc(x, y, z, r, axis, dir, col, { n = 14, glow = 0, r0 = 0, mirror = false, floor = -9, ceil = null } = {}) {
    const rows = [r0, r].map((q) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a) * q, s = Math.sin(a) * q; return axis === 'x' ? [x, Math.max(floor, ceil ? Math.min(y + s, ceil(z + c)) : y + s), z + c] : [x + c, Math.max(floor, y + s), z]; }));
    return this.grid(rows, col, { glow, mirror, flip: axis === 'x' ? dir < 0 : dir > 0, sharp: true });
  }
  // aerofoil wing across the car. sweep (back), lift (up) and taper grow towards the tips
  foil(y, z, half, chord, th, col, { sweep = 0, lift = 0, taper = 1, tilt = 0.12, n = 8, x0 = null, mirror = false, plan = 2 } = {}) {
    const prof = [[0.5, 0], [0.38, 0.6], [0.1, 1], [-0.25, 0.75], [-0.5, 0.08], [-0.25, -0.05], [0.1, -0.3], [0.38, -0.35]], rows = [];
    const sec = (x, k) => { const e = Math.pow(Math.min(1, Math.abs(x) / half), plan), c = chord * lerp(1, taper, e) * k; return prof.map(([a, b]) => [x, y + lift * e + b * th * k - a * c * tilt * 2, z - sweep * e + a * c]); };
    const a = x0 ?? -half; rows.push(sec(a, 0.02)); for (let i = 0; i <= n; i++) rows.push(sec(lerp(a, half, i / n), 1)); rows.push(sec(half + 0.012, 0.6), sec(half + 0.016, 0.02));
    return this.grid(rows, col, { closed: true, mirror, flip: true });
  }
  get tris() { return this.p.length / 9; }
  build() {
    const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['glow', this.g, 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), s));
    g.computeBoundingSphere(); this.p = this.n = this.c = this.g = null; return g;
  }
}

// ---- a car body as one lofted skin: smooth in plan, side and section, with real wheel openings
// s: { z: [nose, tail], round: [nose, tail radius], end: [x, y scale at the very ends], w (half width), top (centre line), mid (height of the widest point),
//      sill, tuck, n (section squareness), fender: [front, rear] bulge height, crest (where on the width), wheels: [zf, zr, rf, rr], gap }
export class Body {
  constructor(s) {
    this.s = s; this.W = curve(s.w); this.T = curve(s.top); this.M = curve(s.mid ?? 0.55); this.B = curve(s.sill ?? 0.2); this.N = curve(s.n ?? 3); this.tuck = s.tuck ?? 0.92; this.cache = new Map();
    this.arches = [[s.wheels[0], s.wheels[2]], [s.wheels[1], s.wheels[3]]].map(([z, r]) => ({ z, r, R: r + (s.gap ?? 0.065) })); this.open = this.arches.filter((_, i) => !(s.closed || []).includes(i));
    // every open wheel gets enough fender above it to close over the tyre, however low the bonnet is
    this.fender = this.arches.map((a, i) => { const f = (s.fender || [0, 0])[i], w = this.W(a.z), ym = this.M(a.z), n = this.N(a.z), y = ym + (this.T(a.z) - ym) * Math.pow(Math.max(0, 1 - Math.pow(0.84, n)), 1 / n); return this.open.includes(a) && w ? Math.max(f, a.r + a.R + 0.055 - y) : f; });
  }
  arch(z) { let y = 0; for (const a of this.open) { const d = Math.abs(z - a.z); if (d < a.R) y = Math.max(y, a.r + Math.sqrt(a.R * a.R - d * d)); } return y; }
  // half section from the bottom edge to the top centre: NL steps below the widest point, NU above
  section(z, NL, NU, open = true) {
    const s = this.s, [z0, z1] = s.z, [r0, r1] = s.round || [0.4, 0.35], [ex, ey] = s.end || [0.7, 0.5];
    const d = Math.min((z0 - z) / r0, (z - z1) / r1), k = d >= 1 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - Math.max(0, d)) ** 2)), ky = lerp(ey, 1, k), kb = lerp(lerp(ey, 1, 0.6), 1, k);
    const w = this.W(z) * lerp(ex, 1, k), ym = this.M(z), yt = ym + (this.T(z) - ym) * ky, sill = ym - (ym - this.B(z)) * kb, n = this.N(z), out = [];
    let f = 0; this.arches.forEach((a, i) => { const q = (z - a.z) / (s.fenderLen || 0.72); f += this.fender[i] * Math.exp(-q * q); }); f *= ky;
    const c = s.crest ?? 0.8, cw = s.crestW ?? 0.21, bump = (x) => { const q = Math.max(0, Math.abs(x / w - c) - 0.05) / cw; return f * Math.exp(-q * q); };
    const up = (th) => { const x = w * Math.pow(Math.max(0, Math.cos(th)), 2 / n); return [x, ym + (yt - ym) * Math.pow(Math.max(0, Math.sin(th)), 2 / n) + bump(x) * Math.min(1, Math.sin(th) * 1.6), z]; };
    const lo = Math.max(sill, open ? this.arch(z) : 0); let t0 = 0;
    if (lo >= ym) { let a = 0, b = Math.PI / 2; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (up(m)[1] < lo) a = m; else b = m; } t0 = a; }
    for (let i = 0; i < NL; i++) { if (t0 > 0) { out.push(up(t0)); continue; } const y = lerp(lo, ym, i / NL); out.push([w * (1 - (1 - this.tuck) * Math.pow(clamp((ym - y) / Math.max(0.05, ym - this.B(z))), 1.7)), y, z]); }
    for (let i = 0; i <= NU; i++) out.push(up(lerp(t0, Math.PI / 2, i / NU))); out[out.length - 1][0] = 0; return out;
  }
  sec(z) { const k = Math.round(z * 500); let q = this.cache.get(k); if (!q) this.cache.set(k, (q = this.section(k / 500, 6, 30, false))); return q; }
  // reach of the skin at height y (-1 above it), and height of the skin at x
  outX(y, z) { const q = this.sec(z); let m = -1; if (y < q[0][1] && y > q[0][1] - 0.14) return q[0][0]; for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i]; if (y >= Math.min(a[1], b[1]) && y <= Math.max(a[1], b[1])) { const t = Math.abs(b[1] - a[1]) < 1e-6 ? 0 : (y - a[1]) / (b[1] - a[1]); m = Math.max(m, lerp(a[0], b[0], t)); } } return m; }
  sideX(y, z) { const q = this.sec(z); if (y <= q[0][1]) return q[0][0]; const m = this.outX(y, z); return m < 0 ? 0 : m; }
  topY(x, z) { x = Math.abs(x); const q = this.sec(z); for (let i = q.length - 1; i > 0; i--) if (q[i - 1][0] >= x) return lerp(q[i][1], q[i - 1][1], clamp((x - q[i][0]) / Math.max(1e-5, q[i - 1][0] - q[i][0]))); return q[6][1]; }
  maxY(z) { let m = 0; for (const p of this.sec(z)) m = Math.max(m, p[1]); return m; }
  // where a line along z at (x, y) meets the skin, coming from the nose (dir 1) or the tail (dir -1)
  endZ(x, y, dir) {
    let a = dir > 0 ? this.s.z[0] : this.s.z[1], b = a - dir * 1.3; x = Math.abs(x);
    if (this.outX(y, a) >= x) { // on the domed end cap: find how far out from its middle the point lies
      const cy = this.M(a), e = dir > 0 ? 0.03 : 0.025; let lo = 0.02, hi = 1; for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (this.outX(cy + (y - cy) / m, a) >= x / m) hi = m; else lo = m; }
      return a + dir * e * (hi < 0.6 ? lerp(1, 0.75, hi / 0.6) : lerp(0.75, 0, (hi - 0.6) / 0.4));
    }
    for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (this.outX(y, m) >= x) b = m; else a = m; } return b;
  }

  skin(sh, paint, { stations = 34, NL = 3, NU = 12, colour = null, under = '#17171f', hole = null } = {}) {
    const [z0, z1] = this.s.z, zs = [];
    for (let i = 0; i <= stations; i++) { const t = i / stations, z = z0 + (z1 - z0) * (t - Math.sin(t * Math.PI * 2) * 0.1); if (this.open.every((a) => Math.abs(z - a.z) > a.R + 0.03)) zs.push(z); }
    const na = stations > 24 ? 12 : 7; for (const a of this.open) { for (let i = 0; i <= na; i++) zs.push(a.z + Math.cos((i / na) * Math.PI) * a.R * 0.9995); zs.push(a.z + a.R + 0.002, a.z - a.R - 0.002); }
    zs.sort((a, b) => b - a);
    const rows = zs.map((z) => { const q = this.section(z, NL, NU), b = q[0]; const x = Math.max(0, b[0] - this.s.wheels[4] - 0.24); const xm = (x + b[0]) / 2; let y = b[1], ym = b[1]; for (const p of q) { if (p[0] <= x + 0.06) y = Math.min(y, p[1] - 0.05); if (p[0] <= xm + 0.08) ym = Math.min(ym, p[1] - 0.05); } return [[0, y, z], [x, y, z], [xm, ym, z], ...q]; });
    const cap = (row, dz) => [[0.6, 0.75], [0, 1]].map(([k, e]) => { const cy = this.M(row[0][2]); return row.map((p) => [p[0] * k, cy + (p[1] - cy) * k, p[2] + dz * e]); });
    const nose = cap(rows[0], 0.03), tail = cap(rows[rows.length - 1], -0.025), all = [nose[1], nose[0], ...rows, ...tail];
    if (this.open.length) sh.grid(all, (i, j) => (j < 3 && i > 1 && i < all.length - 3 ? under : null), { mirror: true, seam: true, glow: MATTE }); // wheel wells and floor are closed from the inside too
    return sh.grid(all, (i, j) => { if (j < 3 && i > 1 && i < all.length - 3) return under; if (!colour && !hole) return paint; const a = all[i][j], b = all[i + 1][j + 1]; if (hole && j > 6 && hole((a[0] + b[0]) / 2, (a[2] + b[2]) / 2)) return null; if (!colour) return paint; return colour((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, j - 3); }, { mirror: true, seam: true, flip: true });
  }
  // ---- patches lying on the skin, superellipse or [p, q] outline in -1..1. on: 'front' | 'rear' (u = x, v = y), 'side' (u = z, v = y), 'top' (u = x, v = z)
  patch(sh, on, u, v, ru, rv, col, { rot = 0, n = 3, glow = 0, off = 0.008, mirror = true, seg = 16, shape = null, skew = 0, dome = 0 } = {}) {
    const c = Math.cos(rot), s = Math.sin(rot), m = shape ? shape.length : 0; if (shape) seg = m * 3;
    const rows = [0, 0.4, 0.75, 1].map((k) => Array.from({ length: seg + 1 }, (_, i) => {
      let p, q; if (shape) { const t = ((i / seg) * m) % m, a = Math.floor(t), f = t - a; p = lerp(shape[a][0], shape[(a + 1) % m][0], f); q = lerp(shape[a][1], shape[(a + 1) % m][1], f); }
      else { const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); p = Math.sign(ca) * Math.abs(ca) ** (2 / n); q = Math.sign(sa) * Math.abs(sa) ** (2 / n); }
      p *= ru * k; q *= rv * k; p += q * skew; const U = u + p * c - q * s, W = v + p * s + q * c, o = off + dome * (1 - k * k);
      if (on === 'side') return [this.sideX(W, U) + o, W, U]; if (on === 'top') return [U, this.topY(U, W) + o, W]; const d = on === 'front' ? 1 : -1; return [U, W, this.endZ(U, W, d) + d * o];
    }));
    return sh.grid(rows, col, { mirror, glow, flip: on === 'front' }); // outlines run anticlockwise in (u, v)
  }
  // painted band along the upper skin from z0 back to z1, between x0..x1 at the start and x2..x3 at the end
  stripe(sh, x0, x1, z0, z1, col, { mirror = false, n = 10, off = 0.007, x2 = x0, x3 = x1, glow = 0 } = {}) {
    const rows = []; for (let i = 0; i <= n; i++) { const t = i / n, z = lerp(z0, z1, t), a = lerp(x0, x2, t), b = lerp(x1, x3, t); rows.push([0, 0.5, 1].map((k) => { const x = lerp(a, b, k); return [x, this.topY(x, z) + off, z]; })); }
    return sh.grid(rows, col, { mirror, glow });
  }
  // painted band along the flank between two heights (numbers or curves of z)
  flank(sh, z0, z1, ya, yb, col, { n = 12, off = 0.007, glow = 0 } = {}) {
    const fa = curve(ya), fb = curve(yb), rows = []; for (let i = 0; i <= n; i++) { const z = lerp(z0, z1, i / n), a = fa(z), b = fb(z); rows.push([0, 0.5, 1].map((k) => { const y = lerp(a, b, k); return [this.sideX(y, z) + off, y, z]; })); }
    return sh.grid(rows, col, { mirror: true, glow, flip: true });
  }
  // wheel arch lips
  lips(sh, col, { w = 0.07, out = 0.03, only = null, N = 14 } = {}) {
    this.open.forEach((a, i) => {
      if (only !== null && only !== i) return; const rows = [];
      for (let k = 0; k <= N; k++) {
        const t = lerp(-0.02, Math.PI + 0.02, k / N), P = (R, o) => { const z = a.z + Math.cos(t) * R, y = a.r + Math.sin(t) * R; return [Math.max(this.sideX(Math.min(y, this.maxY(z) - 0.05), z), this.W(a.z) * 0.9) + o, y, z]; };
        rows.push([P(a.R - 0.014, -0.2), P(a.R - 0.014, out * 0.7), P(a.R + 0.01, out), P(a.R + w * 0.6, out * 0.8), P(a.R + w, -0.02)]);
      }
      sh.grid(rows, col, { mirror: true, flip: true }); sh.grid(rows, '#17171f', { mirror: true, glow: MATTE }); // both sides, so nobody looks through the arch
    });
  }
}

// ---- greenhouse: a ring of glass and pillars from the body's belt line up to a crowned roof
// c: { f, r (ends at the belt), rf, rr (ends at the roof), h, hr (roof height front, rear), wb, wt (half widths), n (plan squareness), a, b (degrees of the A and C pillars), mid: [degrees of centre pillars], crown, bulge }
export function greenhouse(sh, body, c, { roof, pillar, glass = '#141b30', trim = '#15161d', detail = 1, solid = false }) {
  const pane = [glass, solid ? 0 : GLASS];
  const n = c.n ?? 3.6, A = c.a ?? 50, B = c.b ?? -48, pw = c.pw ?? 5, cw = c.cw ?? 8, seg = [[90, A, 'g', 4], [A, A - pw, 'p', 1]]; let q = A - pw;
  for (const m of c.mid ?? [-4]) { seg.push([q, m + 2, 'g', 3], [m + 2, m - 2, 'p', 1]); q = m - 2; } seg.push([q, B, 'g', 3], [B, B - cw, 'p', 1], [B - cw, -90, c.blind ? 'p' : 'g', 4]);
  const phi = [90], tag = []; for (const [a, b, t, k] of seg) { const m = t === 'p' ? k : Math.max(1, Math.round(k * detail)); for (let i = 1; i <= m; i++) { phi.push(lerp(a, b, i / m)); tag.push(t); } }
  const on = (w, z0, z1, a, e) => { const r = (a * Math.PI) / 180, s = Math.sin(r); return [w * Math.pow(Math.max(0, Math.cos(r)), 2 / e), (z0 + z1) / 2 + ((z0 - z1) / 2) * Math.sign(s) * Math.pow(Math.abs(s), 2 / e)]; };
  const hr = c.hr ?? c.h, base = phi.map((a) => on(c.wb, c.f, c.r, a, n)), top = phi.map((a) => on(c.wt, c.rf, c.rr, a, c.nt ?? n)), yTop = (z) => lerp(hr, c.h, clamp((z - c.rr) / (c.rf - c.rr))), bulge = c.bulge ?? 0.035, crown = c.crown ?? 0.05;
  const belt = c.belt ?? 0.1, rail = c.rail ?? 0.9, ts = detail < 1 ? [0, belt, rail, 1] : [0, belt, 0.36, 0.64, rail, 1];
  const rows = ts.map((t) => phi.map((_, i) => { const [x0, z0] = base[i], [x1, z1] = top[i], y0 = body.topY(Math.min(x0, body.W(z0) * 0.97), z0) - 0.04; return [lerp(x0, x1, t) + bulge * Math.sin(Math.PI * t) * (x0 / c.wb), lerp(y0, yTop(z1) - 0.035, t), lerp(z0, z1, t)]; }));
  const zc = (c.rf + c.rr) / 2, last = ts.length - 1, gi = 1, ge = ts.indexOf(rail);
  for (const [k, y] of detail < 1 ? [[0.86, 0.45], [0, 1]] : [[0.94, 0.25], [0.82, 0.55], [0.45, 0.9], [0, 1]]) rows.push(top.map(([x, z]) => { const Z = zc + (z - zc) * k; return [x * k, yTop(Z) - 0.035 + (0.035 + crown) * y, Z]; }));
  sh.grid(rows, (i, j) => { if (i >= last) return c.glassRoof && i > last ? pane : roof; if (i < gi) return trim; if (tag[j] === 'p') return pillar; return i >= ge ? pillar : pane; }, { mirror: true, seam: true });
  if (!solid) sh.grid(rows, (i, j) => ((i >= last ? c.glassRoof && i > last : i >= gi && i < ge && tag[j] === 'g') ? null : '#2a2833'), { mirror: true, seam: true, flip: true }); // lining, seen through the windows
  return { yTop: (z) => yTop(z) + crown * 0.9 };
}
