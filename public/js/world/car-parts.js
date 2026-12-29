// Details shared by the car bodies: lamps, grilles, mirrors, wings, seats... k = { sh, b, paint, second, dark, light }
import { lerp } from './util.js';
import { GLASS, MATTE } from './shell.js';

export const DARK = '#17171f', TRIM = '#262732', LAMP = '#fff6d8', TAIL = '#f01c30', CHROME = '#c3c7d2', PANE = '#141b30', CREAM = '#fff4dc', TAU = Math.PI * 2;

export const lampF = (k, x, y, rx, ry, o = {}) => { k.b.patch(k.sh, 'front', x, y, rx + 0.028, ry + 0.026, o.rim || DARK, { ...o, off: 0.006 }); k.b.patch(k.sh, 'front', x, y, rx, ry, '#8fa3c8', { glow: 0.12, ...o, off: 0.013, dome: 0.016 }); k.b.patch(k.sh, 'front', x, y, rx * 0.66, ry * 0.66, '#fffaf0', { glow: 1.15, ...o, off: 0.024, dome: 0.016 }); };
export const lampR = (k, x, y, rx, ry, o = {}) => { k.b.patch(k.sh, 'rear', x, y, rx + 0.022, ry + 0.02, DARK, { ...o, off: 0.006 }); k.b.patch(k.sh, 'rear', x, y, rx, ry, TAIL, { glow: 0.8, ...o, off: 0.013, dome: 0.012 }); };
export const mouth = (k, y, rx, ry, o = {}) => k.b.patch(k.sh, 'front', 0, y, rx, ry, DARK, { mirror: false, seg: 28, n: 4, off: 0.016, ...o });
export const mouths = (k, x, y, rx, ry, o = {}) => k.b.patch(k.sh, 'front', x, y, rx, ry, DARK, { n: 3.5, ...o });
export const bar = (k, y, w, h) => { k.b.patch(k.sh, 'rear', 0, y, w + 0.02, h + 0.018, DARK, { mirror: false, seg: 28, n: 8, off: 0.014 }); k.b.patch(k.sh, 'rear', 0, y, w, h, TAIL, { mirror: false, seg: 28, n: 8, glow: 0.85, off: 0.022 }); };
export const mirrors = (k, z, y, o = {}) => { const x = Math.max(k.b.W(z) * 0.86, k.b.sideX(Math.min(y - 0.06, k.b.maxY(z) - 0.06), z)); k.sh.tube([[x - 0.1, y - 0.05, z], [x + 0.09, y, z]], 0.02, DARK, { mirror: true, seg: 4 }); k.sh.rbox(x + 0.13, y + 0.015, z, 0.18, 0.12, 0.12, 0.05, o.col || k.paint, { mirror: true, ry: 0.15 }); };
export const pipes = (k, x, y, r = 0.05) => { const z = k.b.endZ(x, Math.max(y, 0.42), -1); k.sh.tube([[x, y, z + 0.2], [x, y, z - 0.05]], r, CHROME, { mirror: true, seg: 10 }); k.sh.disc(x, y, z - 0.053, r * 0.74, 'z', -1, '#0c0c12', { n: 10, mirror: true }); };
export const diffuser = (k, y, w, h) => k.b.patch(k.sh, 'rear', 0, y, w, h, DARK, { mirror: false, seg: 28, n: 5, off: 0.012 });
export const door = (k, z0, z1, y0, y1) => { for (const z of [z0, z1]) k.b.patch(k.sh, 'side', z, (y0 + y1) / 2, 0.007, (y1 - y0) / 2, k.dark, { n: 8, seg: 8, off: 0.004 }); k.b.patch(k.sh, 'side', z1 + 0.14, y1 - 0.06, 0.07, 0.016, k.dark, { seg: 8, off: 0.012 }); };
export const vent = (k, z, y, rz, ry, o = {}) => k.b.patch(k.sh, 'side', z, y, rz, ry, DARK, { n: 3, ...o });
export const splitter = (k, w, z, y = 0.13, d = 0.34, col = DARK) => k.sh.rbox(0, y, z, w * 2, 0.05, d, 0.024, col, { seg: 1 });
export const wing = (k, y, z, half, chord, col, o = {}) => { const { post = half * 0.62, yb = y - 0.3 } = o; k.sh.foil(y, z, half, chord, 0.035, col, { sweep: 0.05, ...o }); k.sh.rbox(half, y - 0.02, z - 0.04, 0.03, 0.2, chord * 1.15, 0.014, col, { mirror: true, seg: 1 }); k.sh.tube([[post, yb, z + 0.12], [post, y - 0.01, z]], 0.028, TRIM, { mirror: true, seg: 6 }); };
export const seats = (k, q, col = '#33303d', single = false) => { const e = q.scale, o = { mirror: !single && q.x > 0 }; k.sh.rbox(q.x, q.y - 0.07, q.z + 0.1, 0.44 * e, 0.16, 0.5 * e, 0.07, col, o); k.sh.rbox(q.x, q.y + 0.21 * e, q.z - 0.2 * e, 0.42 * e, 0.54 * e, 0.14, 0.065, col, { ...o, rx: -0.16 }); k.sh.rbox(q.x, q.y + 0.53 * e, q.z - 0.26 * e, 0.2 * e, 0.11 * e, 0.08, 0.036, col, o); }; // headrest low, so the driver's head shows from behind
export const steering = (k, x, y, z, r) => { k.sh.tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * TAU; return [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.92, z - Math.sin(a) * r * 0.34]; }), 0.016, '#0f0f16', { seg: 4 }); k.sh.tube([[x, y, z], [x, y - 0.08, z + 0.22]], 0.026, '#0f0f16', { seg: 5 }); k.sh.rbox(x, y, z, r * 1.7, 0.04, 0.03, 0.013, '#0f0f16', { seg: 1 }); };
export const lampPod = (k, x, y, z, w, r) => { k.sh.rbox(x, y, z, w, w * 0.92, 0.14, w * 0.36, DARK, { mirror: true }); k.sh.disc(x, y, z + 0.073, r, 'z', 1, LAMP, { glow: 1.1, mirror: true }); };
// surface of revolution along z: P = [[z, r]...] from front to back
export const lathe = (k, P, x, y, col, o = {}) => k.sh.grid(P.map(([z, r]) => Array.from({ length: 18 }, (_, j) => { const a = (j / 18) * TAU; return [x + Math.cos(a) * r, y + Math.sin(a) * r * (o.sy ?? 1), z]; })), col, { closed: true, flip: true, mirror: !!o.mirror });

// the opening in the deck: ring(k) gives its outline scaled by k; inside(x, z) tells whether a point lies in it
export const tub = (z0, z1, w) => { const zc = (z0 + z1) / 2, h = (z0 - z1) / 2; return { z0, z1, w, zc, inside: (x, z) => Math.abs(x / w) ** 3.6 + Math.abs((z - zc) / h) ** 3.6 < 0.97, ring: (k, n = 32) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.555 * w * k, zc + Math.sign(s) * Math.abs(s) ** 0.555 * h * k]; }) }; };
export const cockpit = (k, t, floor, edge = TRIM) => { // collar on the deck, walls and a dark floor
  const at = (r, dy, y = null) => t.ring(r).map(([x, z]) => [x, y ?? k.b.topY(x, z) + dy, z]), wall = '#1d1c26';
  k.sh.grid([at(0.96, 0.004), at(1.0, 0.022), at(1.2, 0.006)], edge, { closed: true }); for (const flip of [false, true]) { k.sh.grid([at(0.94, 0, floor), at(0.96, 0.004)], wall, { closed: true, glow: MATTE, flip }); k.sh.grid([at(0.001, 0, floor), at(0.94, 0, floor)], '#131219', { closed: true, glow: MATTE, flip }); }
};
export const screen = (k, z0, z1, w0, w1, h, col) => { // low wrap-round windscreen
  const n = 12, lo = [], hi = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI, x = Math.cos(a), b = Math.pow(Math.sin(a), 0.6), z = z1 + (z0 - z1) * b; lo.push([x * w0, k.b.topY(x * w0, z) - 0.02, z]); hi.push([x * w1, h - (1 - b) * 0.1, z - 0.42 * b - 0.05]); }
  k.sh.grid([lo, hi], [PANE, GLASS]).grid([lo, hi], [PANE, GLASS], { flip: true }); k.sh.tube(hi, 0.022, col, { seg: 6 });
};
export const spare = (k, x, y, z, r, w, axis) => {
  const prof = [[0.55, 0], [0.62, w * 0.42], [0.92, w * 0.5], [1, w * 0.3], [1, -w * 0.3], [0.92, -w * 0.5], [0.62, -w * 0.42], [0.55, 0]];
  k.sh.grid(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r; return prof.map(([q, o]) => (axis === 'z' ? [x + c * q, y + s * q, z + o] : [x + c * q, y + o, z - s * q])); }), '#1d1d26', { glow: MATTE });
};
export const fin = (k, x, lean, h, z, len, y0 = null) => { // upright tail fin, leaning out by `lean`; returns its tip
  const rows = Array.from({ length: 9 }, (_, i) => { const t = i / 8, q = z - t * len, H = h * Math.pow(Math.sin(t * Math.PI * 0.5), 1.8), yb = y0 ?? k.b.topY(x, Math.max(q, k.b.s.z[1] + 0.1)) - 0.06; return [[x + 0.05, yb, q], [x + lean * H * 0.6 + 0.025, yb + H * 0.6, q - 0.12 * t], [x + lean * H, yb + H + 0.05, q - 0.26 * t], [x + lean * H * 0.6 - 0.025, yb + H * 0.6, q - 0.12 * t], [x - 0.05, yb, q]]; });
  k.sh.grid(rows, k.second, { mirror: x > 0, flip: true, closed: true }); return rows[8][2];
};
export const humps = (k, x, z0, len, w, h) => { // headrest fairings
  k.sh.grid(Array.from({ length: 11 }, (_, i) => { const t = i / 10, z = z0 - t * len, r = Math.sin((Math.min(1, t * 5 + 0.25) * Math.PI) / 2) * (1 - t * t); return Array.from({ length: 9 }, (_, j) => { const a = (j / 8) * Math.PI, X = x + Math.cos(a) * w * lerp(1, 0.25, t); return [X, k.b.topY(X, z) - 0.02 + Math.sin(a) * h * r, z]; }); }), k.paint, { mirror: true, flip: true });
  k.sh.tube(Array.from({ length: 9 }, (_, j) => { const a = (j / 8) * Math.PI; return [x + Math.cos(a) * w * 0.87, k.b.topY(x, z0) - 0.05 + Math.sin(a) * 0.36, z0 - 0.04]; }), 0.026, CHROME, { mirror: true });
};
