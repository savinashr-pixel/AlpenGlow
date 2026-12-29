// The people of ALPENGLOW GP: our own low-poly characters with real faces. Seated drivers, and standing passengers whose face and pose show a mood.
// All geometry carries the car attributes (position, normal, color, glow), so it works with worldMaterial and can be instanced.
// Units are metres, +Z is the way they face. A driver's origin is the hip point on the seat; a standing person's is the ground between the feet.
import * as THREE from 'three';
import { Geo, C, TAU, hashStr, worldMaterial } from './util.js';

// skin, hair colour, hair cut, coat, second colour, trousers, eyes, extras
const CAST = [
  { skin: '#f0c4a0', hair: '#6b3f26', cut: 'quiff', coat: '#e2574c', trim: '#fff3e2', legs: '#33406a', eye: '#4a7a4a' },
  { skin: '#8a5636', hair: '#1f1613', cut: 'curls', coat: '#f0b54a', trim: '#2f3b72', legs: '#4a4452', eye: '#4a2f1e' },
  { skin: '#d9a27a', hair: '#2a1d1a', cut: 'bob', coat: '#2f8f9d', trim: '#ffd9a8', legs: '#3a3550', eye: '#3a281c', glasses: '#2b2540' },
  { skin: '#f4d2b4', hair: '#d97a35', cut: 'tail', coat: '#5b3df5', trim: '#ffcf6a', legs: '#2f3b52', eye: '#3f7fb0', freckles: true },
  { skin: '#a86f48', hair: '#3a2a28', cut: 'crop', coat: '#4f9a5c', trim: '#f4efe6', legs: '#5b4a3e', eye: '#3a2618', beard: true },
  { skin: '#5f3b28', hair: '#17110f', cut: 'bun', coat: '#ff8fa8', trim: '#5a2f5f', legs: '#2c3050', eye: '#2a1a12', earring: true },
  { skin: '#eebd98', hair: '#cfd3dc', cut: 'side', coat: '#7a6f9b', trim: '#e8ecf6', legs: '#3f4350', eye: '#5f7f9f', beard: true, glasses: '#8a6a3a' },
  { skin: '#c98f62', hair: '#2b1b18', cut: 'beanie', coat: '#33507f', trim: '#ff7a3a', legs: '#6b5a48', eye: '#4a3320' },
  { skin: '#f6d8c0', hair: '#f0d27a', cut: 'bob', coat: '#d9e2ec', trim: '#e8414e', legs: '#24407a', eye: '#4f8fd0' },
  { skin: '#7a4a30', hair: '#241815', cut: 'crop', coat: '#c8694e', trim: '#ffe2ad', legs: '#33302f', eye: '#33211a', glasses: '#e8ecf6' },
  { skin: '#e2b08a', hair: '#8a8f9c', cut: 'bun', coat: '#a8b545', trim: '#5b4a3e', legs: '#6f5a7a', eye: '#5a7a5a' },
  { skin: '#b97c52', hair: '#171419', cut: 'tail', coat: '#26305e', trim: '#7fe6ff', legs: '#20253f', eye: '#3a2a22', earring: true },
];
const FORCE = { skin: '#d9a27a', hair: '#2a1d1a', cut: 'cap', coat: '#1f4f5f', trim: '#ffcf4a', legs: '#1c2f3a', eye: '#3a281c', badge: true };
export const PEOPLE = CAST.length;
export const MOODS = ['waiting', 'happy', 'scared', 'angry', 'delighted'];
/** The same name always gets the same looks. */
export const styleOf = (name) => hashStr(String(name)) % CAST.length;
const look = (style) => (style === 'police' ? FORCE : CAST[(((Math.floor(style) || 0) % CAST.length) + CAST.length) % CAST.length]);

// ---------------------------------------------------------------- head: an ellipsoid, with every feature laid on its surface
const R = [0.118, 0.148, 0.126]; // half width, height, depth
const shade = (hex, k) => { const c = C(hex); return { r: c.r * k, g: c.g * k, b: c.b * k }; };
const onFace = (x, y, o = 0) => { const k = Math.max(0, 1 - (x / R[0]) ** 2 - (y / R[1]) ** 2); return [x * (1 + o * 2), y, Math.sqrt(k) * R[2] + o]; };
function shell(g, r, c, col, glow, keep, nu = 12, nv = 9) { // the part of an ellipsoid where keep(x, y, z) holds, in unit coordinates
  const P = (i, j) => { const a = (i / nu) * TAU, b = (j / nv) * Math.PI; return [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)]; }, W = (p) => [c[0] + p[0] * r[0], c[1] + p[1] * r[1], c[2] + p[2] * r[2]];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = P(i, j), b = P(i + 1, j), d = P(i + 1, j + 1), e = P(i, j + 1), m = [0, 1, 2].map((k) => (a[k] + b[k] + d[k] + e[k]) / 4); if (keep && !keep(m[0], m[1], m[2])) continue; if (j > 0) g.tri(W(a), W(e), W(b), col, glow); if (j < nv - 1) g.tri(W(b), W(e), W(d), col, glow); }
}
const disc = (g, x, y, rx, ry, o, col, glow = 0.1, n = 10, tilt = 0) => { const c = Math.cos(tilt), s = Math.sin(tilt), p = (i) => { const a = (i / n) * TAU, u = Math.cos(a) * rx, v = Math.sin(a) * ry; return onFace(x + u * c - v * s, y + u * s + v * c, o); }; for (let i = 0; i < n; i++) g.tri(onFace(x, y, o), p(i), p(i + 1), col, glow); };
const stroke = (g, pts, w, o, col, glow = 0.05) => { for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], wa = a[2] ?? w, wb = b[2] ?? w; g.quad(onFace(a[0], a[1] - wa, o), onFace(b[0], b[1] - wb, o), onFace(b[0], b[1] + wb, o), onFace(a[0], a[1] + wa, o), col, glow); } };
const fill = (g, top, bottom, o, col, glow = 0.05) => { for (let i = 0; i < top.length - 1; i++) g.quad(onFace(bottom[i][0], bottom[i][1], o), onFace(bottom[i + 1][0], bottom[i + 1][1], o), onFace(top[i + 1][0], top[i + 1][1], o), onFace(top[i][0], top[i][1], o), col, glow); };
const arc = (w, y, bend, n = 6) => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * 2 - 1; return [t * w, y + bend * t * t]; }); // bend > 0: corners up

// brow: height, inner lift; eye: size; lid: how far it is shut
const FACE = { drive: { brow: 0, tilt: 0, eye: 1, lid: 0.12 }, waiting: { brow: 0.004, tilt: 0.002, eye: 1, lid: 0.08 }, happy: { brow: 0.008, tilt: 0.002, eye: 1, lid: 0.05, blush: true }, scared: { brow: 0.017, tilt: 0.013, eye: 1.28, lid: 0 }, angry: { brow: -0.008, tilt: -0.016, eye: 0.92, lid: 0.3 }, delighted: { brow: 0.019, tilt: 0.002, eye: 1.12, lid: 0, blush: true } };
function drawHead(g, L, mood) {
  const F = FACE[mood] || FACE.drive, sk = L.skin, dark = shade(sk, 0.72), lip = shade(sk, 0.55), hair = L.hair, G = 0.08;
  g.cyl(0, -0.2, -0.018, 0.054, 0.05, 0.12, 8, dark, { cap: false, glow: G }); shell(g, R, [0, 0, 0], sk, G);
  for (const s of [1, -1]) { // ears, eyes, brows
    g.ball(s * 0.119, -0.012, -0.012, 0.027, sk, { sx: 0.5, sy: 1.25, jit: 0, n: 6, rows: 4, glow: G }); if (L.earring) g.ball(s * 0.124, -0.052, -0.008, 0.009, '#ffcf6a', { jit: 0, n: 5, rows: 3, glow: 0.5 });
    const ex = s * 0.043, ey = 0.018, r = 0.0225 * F.eye; disc(g, ex, ey, r * 1.12, r, 0.003, '#fbfdff', 0.22, 12); disc(g, ex, ey - 0.001, r * 0.6, r * 0.66, 0.0045, L.eye, 0.12); disc(g, ex, ey - 0.001, r * 0.33, r * 0.36, 0.006, '#120d14', 0, 8); disc(g, ex + 0.006, ey + 0.007, r * 0.17, r * 0.17, 0.0075, '#ffffff', 0.8, 6);
    if (F.lid) { const top = arc(r * 1.16, ey + r * 1.02, -r * 0.5, 5).map((p) => [p[0] + ex, p[1]]), low = top.map((p, i) => [p[0], Math.min(p[1], ey + r * (1 - 2 * F.lid) + (mood === 'angry' ? s * (i / 5 - 0.5) * 0.012 : 0))]); fill(g, top, low, 0.0072, dark, G); }
    stroke(g, arc(r * 1.14, ey - r * 0.98, r * 0.42, 5).map((p) => [p[0] + ex, p[1]]), 0.0016, 0.005, dark, 0); // lower lid
    const by = 0.056 + F.brow; stroke(g, [[s * 0.018, by + F.tilt, 0.0062], [s * 0.044, by + 0.006 + F.tilt * 0.35, 0.0058], [s * 0.069, by - 0.003 - F.tilt * 0.3, 0.0034]], 0.005, 0.008, hair === '#f0d27a' ? '#b8944a' : hair);
    if (F.blush) disc(g, s * 0.066, -0.03, 0.019, 0.012, 0.003, shade(sk, 0.86).r > 0.3 ? '#f08a7a' : '#a8503f', 0.06, 8); if (L.freckles) for (const [x, y] of [[0.05, -0.018], [0.062, -0.024], [0.056, -0.034], [0.07, -0.014]]) disc(g, s * x, y, 0.0032, 0.0032, 0.004, '#c98a5a', 0, 5);
    if (L.glasses) { const n = 12, q = (i, k) => { const a = (i / n) * TAU, p = onFace(ex + Math.cos(a) * 0.031 * k, ey + Math.sin(a) * 0.028 * k, 0.016); return p; }; for (let i = 0; i < n; i++) g.quad(q(i, 0.86), q(i + 1, 0.86), q(i + 1, 1.04), q(i, 1.04), L.glasses).quad(q(i + 1, 0.86), q(i, 0.86), q(i, 1.04), q(i + 1, 1.04), L.glasses); g.bar(onFace(s * 0.074, 0.022, 0.015), [s * 0.122, 0.012, -0.005], 0.006, L.glasses); if (s > 0) g.bar(onFace(-0.013, 0.024, 0.014), onFace(0.013, 0.024, 0.014), 0.006, L.glasses); }
  }
  const nt = onFace(0, -0.024, 0.026), nb = onFace(0, -0.036, 0.004), nu = onFace(0, 0.016, 0.004); for (const s of [1, -1]) { const w = onFace(s * 0.017, -0.033, 0.003); s > 0 ? g.tri(nu, nt, w, sk, G).tri(nt, nb, w, dark, G) : g.tri(nu, w, nt, sk, G).tri(nt, w, nb, dark, G); }
  const my = -0.068; // ---- mouth
  if (mood === 'scared') { disc(g, 0, my - 0.004, 0.021, 0.024, 0.004, lip); disc(g, 0, my - 0.004, 0.016, 0.019, 0.0055, '#2a1016', 0); disc(g, 0, my + 0.008, 0.012, 0.0045, 0.0068, '#ffffff', 0.15, 6); }
  else if (mood === 'angry') { const t = arc(0.034, my + 0.008, -0.015), b = arc(0.034, my - 0.013, -0.009); fill(g, t.map((p) => [p[0] * 1.12, p[1] + 0.004]), b.map((p) => [p[0] * 1.12, p[1] - 0.004]), 0.004, lip); fill(g, t, b, 0.0055, '#f7f7fa', 0.12); stroke(g, arc(0.034, my - 0.002, -0.012), 0.0013, 0.0068, '#8a8f9c', 0); for (const x of [-0.02, -0.007, 0.007, 0.02]) stroke(g, [[x - 0.0008, my - 0.004, 0.009], [x + 0.0008, my - 0.004, 0.009]], 0.009, 0.0068, '#8a8f9c', 0); }
  else if (mood === 'happy' || mood === 'delighted') { const big = mood === 'delighted', w = big ? 0.046 : 0.041, t = arc(w, my + (big ? 0.004 : 0.001), 0.012), b = arc(w, my - (big ? 0.036 : 0.021), big ? 0.052 : 0.034); fill(g, t.map((p) => [p[0] * 1.07, p[1] + 0.003]), b.map((p) => [p[0] * 1.07, p[1] - 0.004]), 0.004, lip); fill(g, t, b, 0.0055, '#4a1420', 0); fill(g, t, t.map((p, i) => [p[0], Math.max(p[1] - 0.0105, b[i][1])]), 0.0068, '#ffffff', 0.18); if (big) disc(g, 0, my - 0.023, 0.019, 0.0085, 0.0066, '#e8707a', 0.05, 8); }
  else { stroke(g, arc(0.029, my - 0.002, 0.007).map((p, i, a) => [p[0], p[1], i === 0 || i === a.length - 1 ? 0.0015 : 0.0042]), 0.004, 0.005, lip); stroke(g, arc(0.03, my - 0.002, 0.0075), 0.0011, 0.0062, shade(sk, 0.32), 0); }
  // ---- beard and hair: shells a little larger than the skull
  if (L.beard) shell(g, [R[0] * 1.05, R[1] * 1.05, R[2] * 1.05], [0, 0, 0], hair, 0.03, (x, y, z) => z > -0.15 && y < -0.3 && !(Math.abs(x) < 0.4 && y > -0.72 && z > 0.4), 14, 14);
  const cap = (k, line, back, col = hair) => shell(g, [R[0] * k, R[1] * k, R[2] * k], [0, 0.004, -0.004], col, 0.04, (x, y, z) => y > line + (z > 0.35 ? 0.12 : 0) || (z < 0.05 && y > back), 14, 11);
  const lump = (x, y, z, r, o = {}) => g.ball(x, y, z, r, o.col || hair, { jit: 0.05, n: 7, rows: 5, glow: 0.04, ...o });
  if (L.cut === 'crop') cap(1.07, 0.42, -0.25); else if (L.cut === 'quiff') { cap(1.08, 0.42, -0.3); lump(0.02, 0.142, 0.07, 0.052, { sx: 1.5, sy: 0.75 }); lump(-0.03, 0.15, 0.03, 0.05, { sx: 1.3, sy: 0.7 }); }
  else if (L.cut === 'side') { cap(1.08, 0.45, -0.4); lump(0.05, 0.12, 0.06, 0.05, { sx: 1.4, sy: 0.6 }); } else if (L.cut === 'bob') { cap(1.12, 0.45, -0.75); for (const s of [1, -1]) lump(s * 0.112, -0.04, -0.012, 0.05, { sx: 0.6, sy: 2, sz: 1.2 }); lump(0.045, 0.115, 0.078, 0.05, { sx: 1.5, sy: 0.55, sz: 0.7 }); lump(-0.055, 0.112, 0.074, 0.042, { sx: 1.2, sy: 0.6, sz: 0.7 }); }
  else if (L.cut === 'tail') { cap(1.08, 0.42, -0.35); lump(0, 0.03, -0.15, 0.045); lump(0, -0.06, -0.175, 0.045, { sy: 2.2 }); g.ball(0, 0.03, -0.128, 0.026, L.trim, { jit: 0, n: 6, rows: 4 }); } else if (L.cut === 'bun') { cap(1.08, 0.42, -0.35); lump(0, 0.16, -0.055, 0.056); } else if (L.cut === 'curls') { cap(1.06, 0.45, -0.3); for (let i = 0; i < 17; i++) { const a = i * 2.4, y = 0.06 + (i / 17) * 0.1, q = Math.sqrt(Math.max(0.05, 1 - (y / 0.165) ** 2)), x = Math.cos(a) * 0.128 * q, z = Math.sin(a) * 0.13 * q; if (!(z > 0.07 && y < 0.1)) lump(x, y, z - 0.008, 0.041, { n: 6, rows: 4 }); } }
  else if (L.cut === 'beanie') { cap(1.04, 0.5, -0.4); cap(1.14, 0.36, 0.3, L.coat); g.cyl(0, 0.045, -0.004, 0.128, 0.132, 0.036, 14, L.trim, { cap: false }); g.ball(0, 0.178, -0.004, 0.03, L.trim, { n: 7, rows: 5 }); }
  else if (L.cut === 'cap') { cap(1.05, 0.55, -0.35); cap(1.15, 0.4, 0.34, L.coat); g.cyl(0, 0.05, -0.004, 0.128, 0.13, 0.026, 14, L.trim, { cap: false, glow: 0.15 }); g.quad([-0.085, 0.05, 0.1], [0.085, 0.05, 0.1], [0.06, 0.036, 0.19], [-0.06, 0.036, 0.19], '#16323d').quad([0.085, 0.05, 0.1], [-0.085, 0.05, 0.1], [-0.06, 0.036, 0.19], [0.06, 0.036, 0.19], '#16323d'); g.ball(0, 0.098, 0.128, 0.017, L.trim, { jit: 0, n: 6, rows: 4, glow: 0.4 }); }
}

// ---------------------------------------------------------------- limbs and clothes
const limb = (g, pts, r, col, n = 7) => { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], ra = r[i], rb = r[i + 1], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map((v) => v / l), h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]], ul = Math.hypot(...u), U = u.map((v) => v / ul), V = [w[1] * U[2] - w[2] * U[1], w[2] * U[0] - w[0] * U[2], w[0] * U[1] - w[1] * U[0]], P = (p, q, k) => { const t = (k / n) * TAU, c = Math.cos(t) * q, s = Math.sin(t) * q; return [p[0] + U[0] * c + V[0] * s, p[1] + U[1] * c + V[1] * s, p[2] + U[2] * c + V[2] * s]; }; for (let k = 0; k < n; k++) g.quad(P(a, ra, k), P(a, ra, k + 1), P(b, rb, k + 1), P(b, rb, k), col); if (i < pts.length - 2) g.ball(b[0], b[1], b[2], rb, col, { jit: 0, n: 6, rows: 4 }); } };
const rings = (g, rows, col, n = 12) => { const P = (r, k) => { const t = (k / n) * TAU, c = Math.cos(t), s = Math.sin(t), q = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.75); return [q(c) * r[1], r[0], q(s) * r[2] + (r[3] || 0)]; }; for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n; k++) g.quad(P(rows[i], k + 1), P(rows[i], k), P(rows[i + 1], k), P(rows[i + 1], k + 1), typeof col === 'function' ? col(i, k) : col); };
const hand = (g, p, sk, r = 0.036) => g.ball(p[0], p[1], p[2], r, sk, { jit: 0, n: 7, rows: 5, sy: 1.1, glow: 0.08 });
function trunk(g, L, y0, h, o = 0) { // jacket from the hips to the collar, with a zip or badge and a scarf
  const k = h / 0.52; rings(g, [[y0, 0.15, 0.105, o], [y0 + 0.1 * k, 0.152, 0.108, o], [y0 + 0.28 * k, 0.185, 0.118, o], [y0 + 0.4 * k, 0.2, 0.108, o], [y0 + 0.47 * k, 0.14, 0.085, o], [y0 + 0.52 * k, 0.062, 0.062, o]], L.coat);
  for (const [a, b, z0, z1] of [[0.02, 0.28, 0.111, 0.121], [0.28, 0.42, 0.121, 0.108]]) g.quad([-0.011, y0 + a * k, o + z0], [0.011, y0 + a * k, o + z0], [0.011, y0 + b * k, o + z1], [-0.011, y0 + b * k, o + z1], L.trim, 0.1); g.cyl(0, y0 + 0.47 * k, o, 0.083, 0.068, 0.055, 10, L.trim, { cap: false });
  for (const s of [1, -1]) g.ball(s * 0.182, y0 + 0.435 * k, o, 0.068, L.coat, { jit: 0, n: 8, rows: 6 });
  if (L.badge) { g.ball(0.085, y0 + 0.33 * k, o + 0.115, 0.02, L.trim, { jit: 0, n: 6, rows: 4, sz: 0.5, glow: 0.4 }); for (const s of [1, -1]) g.box(s * 0.15, y0 + 0.435 * k, o, 0.085, 0.012, 0.08, L.trim, { bottom: true }); }
}

/** Seated driver as two geometries that can be instanced: torso (with arms on the wheel and legs) and head, modelled round its own neck joint. */
// With { rider: true, mood } it is a passenger in the other seat: no wheel, hands and face follow the mood.
const LAP = { scared: [[0.25, 0.3, 0.12], [0.1, 0.58, 0.2]], delighted: [[0.27, 0.62, 0.04], [0.2, 0.86, 0.12]], angry: [[0.24, 0.26, 0.08], [0.02, 0.3, 0.17]] }, REST = [[0.23, 0.24, 0.1], [0.12, 0.15, 0.32]];
// near: as seen from the driver's seat. Hands stay close to the body, below the chin, and the legs are left out
const NEAR = { scared: [[0.2, 0.3, 0.12], [0.075, 0.45, 0.17]], delighted: [[0.21, 0.28, 0.08], [0.05, 0.4, 0.15]], angry: [[0.21, 0.27, 0.05], [0.03, 0.3, 0.15]] }, FOLD = [[0.21, 0.26, 0.04], [0.05, 0.2, 0.15]];
export function driverParts(style = 0, { rider = false, mood = 'drive', near = false } = {}) {
  const L = look(style), t = new Geo(3), h = new Geo(4), neck = [0, 0.6, -0.02];
  trunk(t, L, 0.02, 0.52, -0.02); t.ball(0, 0.03, 0, 0.155, L.legs, { jit: 0, sy: 0.6, n: 9, rows: 5 });
  for (const s of [1, -1]) { if (!near) { limb(t, [[s * 0.08, 0.03, 0.02], [s * 0.115, 0.07, 0.4], [s * 0.1, -0.26, 0.62]], [0.078, 0.062, 0.045], L.legs); t.box(s * 0.1, -0.34, 0.66, 0.085, 0.09, 0.21, '#2a2430', { bottom: true }); } if (rider) { const [e, w] = (near ? NEAR : LAP)[mood] || (near ? FOLD : REST), X = (v) => [s * v[0], v[1], v[2]]; limb(t, [[s * 0.185, 0.43, -0.02], X(e), X(w)], [0.06, 0.047, 0.037], L.coat); hand(t, [s * w[0], w[1] + 0.02, w[2] + 0.02], L.skin, 0.04); continue; } const H = [s * 0.13, 0.462, 0.4]; limb(t, [[s * 0.185, 0.43, -0.02], [s * 0.235, 0.24, 0.14], [s * 0.145, 0.445, 0.35]], [0.06, 0.047, 0.036], L.coat); limb(t, [[s * 0.156, 0.42, 0.32], [s * 0.143, 0.45, 0.362]], [0.041, 0.041], L.trim); hand(t, H, L.badge ? '#24323a' : L.skin); }
  const q = (x, y, z) => [x, y, z]; t.quad(q(0.16, 0.45, 0.085), q(0.12, 0.47, 0.085), q(-0.135, 0.1, 0.105), q(-0.095, 0.08, 0.105), '#2a2a34').quad(q(0.12, 0.47, 0.085), q(0.16, 0.45, 0.085), q(-0.095, 0.08, 0.105), q(-0.135, 0.1, 0.105), '#2a2a34');
  h.at(0, 0.12, 0.018); drawHead(h, L, rider && MOODS.includes(mood) ? mood : 'drive'); return { torso: t.build(), head: h.build(), neck };
}

/** A driver as an object: userData.set({steer -1..1, look -1..1, lean -1..1, nod}) moves the head and body, dispose() frees it. Pass the car's material to share it. */
export function createDriver(style = 0, material = null, uniforms = null) {
  const P = driverParts(style), own = material ? null : worldMaterial(uniforms || plain(), { name: 'driver' }), m = material || own, group = new THREE.Group(), body = new THREE.Mesh(P.torso, m), head = new THREE.Mesh(P.head, m); body.name = 'driver:body'; head.name = 'driver:head'; head.position.set(...P.neck); head.rotation.order = 'YXZ'; body.add(head); group.add(body); let yaw = 0, roll = 0;
  group.userData = { set({ steer = 0, look: l = 0, lean = steer, nod = 0 } = {}, k = 0.2) { yaw += (-(steer * 0.5 + l * 0.8) - yaw) * k; roll += (lean * 0.1 - roll) * k; body.rotation.z = roll; head.rotation.set(nod, yaw, roll * 0.8); }, dispose() { P.torso.dispose(); P.head.dispose(); own?.dispose(); } }; return group;
}
const plain = () => ({ uTop: { value: C('#33407a') }, uMid: { value: C('#8f86c8') }, uHor: { value: C('#ffd9c4') }, uFog: { value: C('#ffd9c4') }, uSunCol: { value: C('#ffe0c0') }, uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.6).normalize() }, uGlow: { value: 1 }, uFlash: { value: 0 }, uTime: { value: 0 }, uFogNF: { value: new THREE.Vector2(1e6, 2e6) }, uFogMax: { value: 0 } });

// ---------------------------------------------------------------- passengers
// where the hands are: left and right elbow and hand, and whether the right arm moves as a waving arm
const POSE = { waiting: [[0.27, 1.06, 0.02], [0.2, 0.92, 0.16], [-0.33, 1.3, 0.05], [-0.36, 1.62, 0.08]], happy: [[0.29, 1.1, 0.06], [0.22, 1.02, 0.24], [-0.34, 1.33, 0.05], [-0.38, 1.66, 0.08]], scared: [[0.25, 1.12, 0.14], [0.12, 1.4, 0.15], [-0.25, 1.12, 0.14], [-0.12, 1.4, 0.15]], angry: [[0.33, 1.1, -0.02], [0.17, 0.95, 0.08], [-0.28, 1.16, 0.16], [-0.23, 1.38, 0.34]], delighted: [[0.31, 1.52, 0.04], [0.27, 1.82, 0.06], [-0.31, 1.52, 0.04], [-0.27, 1.82, 0.06]] };
/** A standing person: body (left arm included), head round its neck joint, and the right arm round its shoulder. 1.75 m tall. */
export function personParts(style = 0, mood = 'waiting') {
  const L = look(style), b = new Geo(5), h = new Geo(6), a = new Geo(7), p = POSE[mood] || POSE.waiting, sh = [-0.19, 1.34, 0], neck = [0, 1.47, 0];
  for (const s of [1, -1]) { limb(b, [[s * 0.08, 0.86, 0], [s * 0.095, 0.47, 0.015], [s * 0.095, 0.07, -0.01]], [0.085, 0.064, 0.052], L.legs); b.box(s * 0.095, 0, 0.035, 0.1, 0.09, 0.25, '#2a2430', { bottom: true, tx: 0.85, tz: 0.8 }); } trunk(b, L, 0.84, 0.58); b.ball(0, 0.87, 0, 0.142, L.legs, { jit: 0, sy: 0.5, sz: 0.72, n: 9, rows: 5 });
  limb(b, [[0.19, 1.34, 0], p[0], p[1]], [0.063, 0.05, 0.038], L.coat); hand(b, [p[1][0], p[1][1] + (mood === 'delighted' ? 0.03 : -0.01), p[1][2] + 0.02], L.skin, 0.042);
  if (mood === 'waiting' || mood === 'happy') { b.box(0.38, 0, 0.02, 0.34, 0.46, 0.2, L.trim, { bottom: true }); b.box(0.38, 0.2, 0.02, 0.35, 0.05, 0.21, L.coat); b.bar([0.31, 0.46, 0.02], [0.31, 0.56, 0.02], 0.025, '#2a2430'); b.bar([0.45, 0.46, 0.02], [0.45, 0.56, 0.02], 0.025, '#2a2430'); b.bar([0.3, 0.56, 0.02], [0.46, 0.56, 0.02], 0.03, '#2a2430'); } // a suitcase
  const r = (q) => [q[0] - sh[0], q[1] - sh[1], q[2] - sh[2]]; limb(a, [[0, 0, 0], r(p[2]), r(p[3])], [0.063, 0.05, 0.038], L.coat); const f = r(p[3]); hand(a, [f[0], f[1] + 0.03, f[2] + 0.01], L.skin, 0.044); if (mood !== 'angry') for (const [x, y] of [[-0.03, 0.08], [0, 0.095], [0.03, 0.08]]) a.bar([f[0] + x * 0.5, f[1] + 0.04, f[2] + 0.01], [f[0] + x, f[1] + y, f[2] + 0.01], 0.02, L.skin, 0.08); else a.bar([f[0], f[1] + 0.03, f[2] + 0.02], [f[0], f[1] + 0.05, f[2] + 0.1], 0.022, L.skin, 0.08);
  h.at(0, 0.125, 0.012, 0, 1.08); drawHead(h, L, mood); return { body: b.build(), head: h.build(), arm: a.build(), neck, shoulder: sh };
}
/** A standing passenger as an object. userData.set(mood) changes face and pose, userData.update(time) keeps them alive, dispose() frees it. */
export function createPassenger(style = 0, mood = 'waiting', material = null, uniforms = null) {
  const own = material ? null : worldMaterial(uniforms || plain(), { name: 'person', side: THREE.DoubleSide }), m = material || own, g = new THREE.Group(), cache = new Map(), mesh = (n) => { const o = new THREE.Mesh(undefined, m); o.name = `person:${n}`; o.castShadow = true; g.add(o); return o; }, body = mesh('body'), head = mesh('head'), arm = mesh('arm'); let now = '', phase = (Math.abs(Math.floor(style)) * 1.7) % 6;
  const set = (k) => { if (k === now) return; now = k; let P = cache.get(k); if (!P) cache.set(k, (P = personParts(style, k))); body.geometry = P.body; head.geometry = P.head; arm.geometry = P.arm; head.position.set(...P.neck); arm.position.set(...P.shoulder); }; set(MOODS.includes(mood) ? mood : 'waiting');
  g.userData = { get mood() { return now; }, set, update(t) { const a = t + phase, joy = now === 'delighted', fear = now === 'scared'; g.children[0].position.y = 0; head.rotation.set(now === 'angry' ? 0.1 : Math.sin(a * 1.3) * 0.05, now === 'angry' ? Math.sin(a * 9) * 0.12 : Math.sin(a * 0.8) * 0.22, fear ? Math.sin(a * 31) * 0.03 : Math.sin(a * 1.1) * 0.05); arm.rotation.set(now === 'angry' ? Math.sin(a * 9) * 0.2 : 0, 0, fear ? 0 : joy ? Math.sin(a * 11) * 0.2 : now === 'angry' ? 0 : Math.sin(a * 5) * 0.22); return joy ? Math.abs(Math.sin(a * 6)) * 0.16 : 0; }, dispose() { for (const P of cache.values()) { P.body.dispose(); P.head.dispose(); P.arm.dispose(); } own?.dispose(); } };
  return g;
}
