// Toolkit for the car interiors: dash shells, steering wheels, dials, bars, live displays and small ornaments.
// Everything is in the car's own space (metres, +Z forward). The driver looks along +Z, so the driver's right is -X.
import * as THREE from 'three';
import { C, clamp, lerp } from './util.js';
import { TAU } from './car-parts.js';

const PI = Math.PI;
export class Fit { // collects static geometry (sh) and moving parts for one interior
  constructor(sh, mat, m) { Object.assign(this, m); this.sh = sh; this.mat = mat; this.group = new THREE.Group(); this.live = []; this.own = []; }
  keep(o) { this.own.push(o); return o; }
  basic(o) { return this.keep(new THREE.MeshBasicMaterial({ toneMapped: false, ...o })); }
  // a holder facing the driver at (x, y, z), leaning back by `tilt`; inside it +x is the driver's right and +y is up
  face(x, y, z, tilt = 0.32, parent = this.group) { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(tilt, PI, 0, 'YXZ'); g.rotation.x = -tilt; parent.add(g); return g; }
  // a moving solid built from its own Shell; draw(sh) works around the origin
  part(Shell, draw, parent = this.group) { const sh = new Shell(); draw(sh); const m = new THREE.Mesh(this.keep(sh.build()), this.mat); m.frustumCulled = false; parent.add(m); return m; }
  canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = this.keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { t, g, w, h }; }
  plane(holder, w, h, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(w, h)), mat); m.position.set(x, y, z); m.frustumCulled = false; holder.add(m); return m; }
  // round instrument. o: { max, label, face, ink, hand, from, to (radians, 0 = up, clockwise), read: s => 0..1, steps, ring, deco(g, r) }
  dial(x, y, z, r, o = {}) {
    const { max = 0, label = '', face = '#14141c', ink = '#f4f0e6', hand = '#ff5a2a', from = -2.2, to = 2.2, read = max ? (s) => s.kmh / max : (s) => s.v, steps = 8, ring = '#c9ccd6', tilt = 0.32, deco = null, parent, holder = null, minor = 5, font = 'italic 700' } = o, H = holder || this.face(x, y, z, tilt, parent);
    const T = this.canvas(256, 256, (g) => { g.translate(128, 128); g.fillStyle = face; g.beginPath(); g.arc(0, 0, 127, 0, TAU); g.fill(); deco?.(g, 120); g.strokeStyle = g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i <= steps * minor; i++) { const a = lerp(from, to, i / (steps * minor)), big = i % minor === 0, s = Math.sin(a), c = -Math.cos(a); g.lineWidth = big ? 6 : 2.5; g.beginPath(); g.moveTo(s * 118, c * 118); g.lineTo(s * (big ? 98 : 108), c * (big ? 98 : 108)); g.stroke(); if (big && max) { g.font = `${font} ${steps > 8 ? 20 : 25}px "Avenir Next", system-ui, sans-serif`; g.fillText(Math.round((max * i) / (steps * minor)), s * 77, c * 77); } }
      if (label) { g.font = '600 19px "Avenir Next", system-ui, sans-serif'; g.fillText(label, 0, 54); } });
    const m = new THREE.Mesh(this.keep(new THREE.CircleGeometry(r, 30)), this.basic({ map: T.t })); m.frustumCulled = false; H.add(m);
    if (ring) { const q = new THREE.Mesh(this.keep(new THREE.TorusGeometry(r * 1.03, r * 0.075, 8, 30)), this.keep(new THREE.MeshLambertMaterial({ color: ring }))); q.frustumCulled = false; H.add(q); }
    const n = new THREE.Group(); n.position.z = 0.006; H.add(n); const nm = this.basic({ color: hand }); this.plane(n, r * 0.075, r * 0.92, nm, 0, r * 0.32); const hub = new THREE.Mesh(this.keep(new THREE.CircleGeometry(r * 0.13, 12)), nm); hub.position.z = 0.001; n.add(hub); let v = 0;
    this.live.push((s) => { v += (clamp(read(s)) - v) * Math.min(1, s.dt * 12); n.rotation.z = -lerp(from, to, v); }); return H;
  }
  // glowing bar that fills. dir 'x' grows to the driver's right, 'y' upwards
  bar(x, y, z, w, h, o = {}) {
    const { color = '#3fd0ff', back = '#10131c', dir = 'x', read = (s) => s.nitro, tilt = 0.32, segments = 0, holder = null, hot = '#ffffff' } = o, H = holder || this.face(x, y, z, tilt); this.plane(H, w + 0.008, h + 0.008, this.basic({ color: back }));
    const mat = this.basic({ color }), m = this.plane(H, 1, 1, mat, 0, 0, 0.002), a = C(color).clone(), b = C(hot).clone(); let v = 0; for (let i = 1; i < segments; i++) this.plane(H, dir === 'x' ? 0.0025 : w, dir === 'x' ? h : 0.0025, this.basic({ color: back }), dir === 'x' ? (i / segments - 0.5) * w : 0, dir === 'x' ? 0 : (i / segments - 0.5) * h, 0.003);
    this.live.push((s) => { v += (clamp(read(s)) - v) * Math.min(1, s.dt * 10); const u = Math.max(0.002, v); if (dir === 'x') { m.scale.set(w * u, h, 1); m.position.x = (u - 1) * w * 0.5; } else { m.scale.set(w, h * u, 1); m.position.y = (u - 1) * h * 0.5; } mat.color.copy(a).lerp(b, s.burn * (0.35 + 0.25 * Math.sin(s.t * 18))); }); return H;
  }
  // live picture: draw(g, w, h, s) runs about 12 times a second, and only when key(s) changes if a key is given
  screen(x, y, z, w, h, draw, o = {}) {
    const { px = 256, tilt = 0.32, key = null, holder = null, transparent = false } = o, H = holder || this.face(x, y, z, tilt), T = this.canvas(px, Math.round((px * h) / w), (g, W, Q) => draw(g, W, Q, { v: 0, kmh: 0, nitro: 0, steer: 0, t: 0, burn: 0, dt: 0 })); this.plane(H, w, h, this.basic({ map: T.t, transparent }), 0, 0, 0.001); let wait = 0, last;
    this.live.push((s) => { wait -= s.dt; if (wait > 0) return; wait = 0.08; const q = key ? key(s) : s.t; if (q === last) return; last = q; if (transparent) T.g.clearRect(0, 0, T.w, T.h); draw(T.g, T.w, T.h, s); T.t.needsUpdate = true; }); return H;
  }
  tick(fn) { this.live.push(fn); }
}

// ---- dash. The hump over the instruments is as high as the driver's line of sight needs unless hump: [height, width] says otherwise.
// o: { top, near, hump: [height, width], wrap, face (lean), drop, lip, cols: [top, face, trim], line }
export function dash(k, o = {}) {
  const { hump = [], hump2 = null, wrap = 0, drop = 0.34, lean = 0.05, cols, near = 0, rise = 0, line = 0.012, edge = 0.03, n = 22, step = null } = o, hh = hump[0] ?? Math.max(0.012, k.gy + 0.105 - k.yt), hw = hump[1] ?? 0.17, w = k.w * 1.04, rows = [], cz = k.zn + near, yt = k.yt + rise;
  for (let i = 0; i <= n; i++) {
    const x = lerp(-w, w, i / n), u = x / w; let y = yt + hh * Math.exp(-(((x - k.S.x) / hw) ** 4)) + (hump2 ? hump2[0] * Math.exp(-(((x - (hump2[2] ?? 0)) / hump2[1]) ** 2)) : 0) - 0.03 * u ** 6; if (step) y += step(u); const z = cz - wrap * u * u;
    rows.push([[x, Math.min(yt, y) - 0.015, k.zf], [x, y - 0.004, lerp(k.zf, z, 0.55)], [x, y, z + edge], [x, y - edge * 0.45, z + edge * 0.1], [x, y - edge - 0.006, z], [x, y - edge - 0.006 - line, z + 0.001], [x, y - 0.17, z + lean], [x, yt - drop, z + lean + 0.12], [x, yt - drop - 0.2, z + lean + 0.3]]);
  }
  k.sh.grid(rows, (i, j) => cols[j < 4 ? 0 : j === 4 ? 2 : j < 7 ? 1 : 0]); return { y: (x) => yt + hh * Math.exp(-(((x - k.S.x) / hw) ** 4)), z: cz };
}
export const doors = (k, col, trim, o = {}) => { const { y0 = k.floor + 0.05, y1 = k.yt - 0.02, rest = true } = o, zb = k.S.z - 0.35, len = k.zn + 0.1 - zb; for (const s of [1, -1]) { k.sh.rbox(s * (k.w * 1.0), (y0 + y1) / 2, zb + len / 2, 0.05, y1 - y0, len, 0.022, col, { seg: 1 }); k.sh.rbox(s * (k.w * 1.0), y1 - 0.05, zb + len / 2, 0.056, 0.02, len * 0.98, 0.008, trim, { seg: 1 }); if (rest) k.sh.rbox(s * (k.w * 0.94), y1 - 0.2, zb + len * 0.4, 0.09, 0.05, len * 0.5, 0.022, trim); } };
export const seatFor = (k, col, trim, x = -k.S.x) => { const e = k.S.scale, y = k.S.y, z = k.S.z; if (!k.solo) { k.sh.rbox(x, y - 0.06, z + 0.1, 0.46 * e, 0.16, 0.52 * e, 0.07, col); k.sh.rbox(x, y + 0.24 * e, z - 0.2 * e, 0.46 * e, 0.6 * e, 0.14, 0.065, col, { rx: -0.16 }); k.sh.rbox(x, y + 0.6 * e, z - 0.27 * e, 0.24 * e, 0.14 * e, 0.09, 0.04, trim); for (const s of [-0.1, 0, 0.1]) k.sh.rbox(x + s, y + 0.24 * e, z - 0.122 * e, 0.012, 0.46 * e, 0.012, 0.005, trim, { rx: -0.16, seg: 1 }); } };
export const tunnel = (k, col, trim, h = 0.2) => { if (!k.solo) { k.sh.rbox(0, k.floor + h / 2, k.S.z + 0.35, 0.2, h, 0.9, 0.05, col); k.sh.rbox(0, k.floor + h + 0.004, k.S.z + 0.35, 0.13, 0.014, 0.7, 0.006, trim, { seg: 1 }); } };
export const mirror = (k, col = '#22222c') => { if (k.cab) { const z = Math.min(k.cab.rf + 0.16, k.zf - 0.1), y = k.roofY - 0.1; k.sh.rbox(0, y, z, 0.24, 0.065, 0.03, 0.02, col); k.sh.rbox(0, y, z - 0.017, 0.21, 0.046, 0.006, 0.002, '#9fc0dc', { glow: 0.12, seg: 1 }); k.sh.tube([[0, y, z + 0.01], [0, y + 0.07, z + 0.08]], 0.008, col, { seg: 4 }); } };

// ---- steering wheels, drawn round the origin facing the driver (+z of the holder), radius r. Each returns where the hands hold it.
const arc = (a, b, r, n = 18, sq = 0) => Array.from({ length: n + 1 }, (_, i) => { const t = lerp(a, b, i / n), c = Math.cos(t), s = Math.sin(t), q = sq ? 1 / Math.pow(Math.pow(Math.abs(c), sq) + Math.pow(Math.abs(s), sq), 1 / sq) : 1; return [c * r * q, s * r * q, 0]; });
const HOLD = [[0.97, 0.2], [-0.97, 0.2]];
export const WHEELS = {
  two: (sh, r, c) => { sh.tube(arc(0, TAU, r, 28), 0.0125, c.rim, { seg: 7 }); sh.tube([[-r, 0.0, 0], [0, -0.01, -0.03], [r, 0.0, 0]], 0.012, c.spoke, { seg: 6 }); sh.tube(arc(PI * 1.1, PI * 1.9, r * 0.72), 0.005, c.metal, { seg: 5 }); sh.rbox(0, -0.012, -0.022, 0.085, 0.07, 0.035, 0.02, c.hub); return HOLD; },
  three: (sh, r, c) => { sh.tube(arc(0, TAU, r, 28), 0.0165, c.rim, { seg: 7 }); for (const a of [PI * 1.5, 0.12, PI - 0.12]) sh.tube([[Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, -0.045]], 0.011, c.metal, { seg: 5 }); sh.rbox(0, 0, -0.04, 0.08, 0.08, 0.03, 0.024, c.hub); sh.rbox(0, r, 0.002, 0.03, 0.036, 0.036, 0.012, c.mark || c.hub); return HOLD; },
  four: (sh, r, c) => { sh.tube(arc(0, TAU, r, 28), 0.017, c.rim, { seg: 7 }); for (const a of [-0.25, PI + 0.25, PI * 1.38, PI * 1.62]) sh.tube([[Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(a) * 0.04, Math.sin(a) * 0.04, -0.02]], 0.014, c.spoke, { seg: 6 }); sh.rbox(0, -0.01, -0.018, 0.14, 0.1, 0.045, 0.024, c.hub); return HOLD; },
  wood: (sh, r, c) => { sh.tube(arc(0, TAU, r * 1.06, 32), 0.0115, c.rim, { seg: 7 }); sh.tube(arc(0, TAU, r * 0.985, 32), 0.006, c.metal, { seg: 5 }); for (const a of [PI / 2 + PI, 0.06, PI - 0.06]) { const q = [Math.cos(a), Math.sin(a)]; sh.grid([[0.03, 0.02], [r * 0.5, 0.012], [r, 0.02]].map(([d, w]) => [[q[0] * d - q[1] * w, q[1] * d + q[0] * w, -0.02 * (1 - d / r)], [q[0] * d + q[1] * w, q[1] * d - q[0] * w, -0.02 * (1 - d / r)]]), c.metal); for (const d of [0.4, 0.6, 0.8]) sh.disc(q[0] * r * d, q[1] * r * d, 0.004 - 0.02 * (1 - d), 0.007, 'z', 1, '#22222a', { n: 8 }); } sh.rbox(0, 0, -0.016, 0.06, 0.06, 0.03, 0.026, c.hub); return HOLD; },
  flat: (sh, r, c) => { const p = arc(-0.75, PI + 0.75, r, 24); sh.tube([...p, p[0]], 0.0175, c.rim, { seg: 7 }); for (const s of [1, -1]) sh.rbox(s * r * 0.55, -0.005, -0.016, r * 0.95, 0.034, 0.016, 0.007, c.spoke, { rz: s * 0.08 }); sh.rbox(0, -r * 0.42, -0.018, 0.05, r * 0.7, 0.016, 0.007, c.spoke); sh.rbox(0, 0, -0.012, 0.1, 0.075, 0.035, 0.022, c.hub); return HOLD; },
  bus: (sh, r, c) => { sh.tube(arc(0, TAU, r * 1.2, 32), 0.011, c.rim, { seg: 7 }); sh.tube(arc(0, TAU, r * 0.55, 20), 0.005, c.metal, { seg: 5 }); for (const a of [0, PI / 2, PI, PI * 1.5]) sh.tube([[Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2, 0], [0, 0, -0.05]], 0.008, c.metal, { seg: 5 }); sh.rbox(0, 0, -0.04, 0.09, 0.09, 0.04, 0.038, c.hub); return [[1.17, 0.2], [-1.17, 0.2]]; },
  square: (sh, r, c) => { const p = arc(0, TAU, r * 0.92, 32, 5); sh.tube(p, 0.018, c.rim, { seg: 7 }); sh.rbox(0, 0, -0.016, r * 1.75, 0.045, 0.02, 0.009, c.spoke); sh.rbox(0, 0, -0.008, 0.12, 0.06, 0.03, 0.012, c.hub); return [[0.93, 0.18], [-0.93, 0.18]]; },
  yoke: (sh, r, c) => { for (const s of [1, -1]) { sh.tube([[s * r * 0.45, r * 0.5, 0], [s * r * 0.92, r * 0.52, 0], [s * r * 1.02, r * 0.2, 0], [s * r * 0.96, -r * 0.36, 0], [s * r * 0.5, -r * 0.5, 0]], 0.0185, c.rim, { seg: 8 }); sh.rbox(s * r * 0.5, 0, -0.01, r * 0.9, 0.05, 0.022, 0.01, c.spoke); } sh.rbox(0, -0.01, -0.004, r * 0.84, r * 0.58, 0.034, 0.016, c.hub); return [[1.02, 0.02], [-1.02, 0.02]]; },
  horn: (sh, r, c) => { for (const s of [1, -1]) sh.tube([[0, -r * 0.1, -0.03], [s * r * 0.6, -r * 0.16, -0.01], [s * r * 0.95, r * 0.08, 0], [s * r * 0.9, r * 0.62, 0.01]], 0.02, c.rim, { seg: 8, r1: 0.017 }); sh.rbox(0, -r * 0.1, -0.02, 0.1, 0.08, 0.05, 0.03, c.hub); return [[0.94, 0.34], [-0.94, 0.34]]; },
  ring: (sh, r, c) => { sh.tube(arc(0, TAU, r, 30), 0.02, c.rim, { seg: 8 }); sh.tube(arc(0, TAU, r * 0.93, 30), 0.0035, c.metal, { seg: 5, glow: c.glow || 0 }); sh.rbox(0, -r * 0.5, -0.012, 0.075, r * 0.95, 0.024, 0.011, c.spoke); sh.rbox(0, 0, -0.008, 0.095, 0.095, 0.034, 0.03, c.hub); return HOLD; },
};
export const knob = (sh, x, y, z, r, col, glow = 0) => sh.rbox(x, y, z, r * 2, r * 2, r * 1.6, r * 0.7, col, { glow, seg: 1 });
export const kmh = (s) => String(Math.round(s.kmh));
export const say = (g, txt, x, y, px, col, w = '800', al = 'center') => { g.fillStyle = col; g.font = `${w} ${px}px "Avenir Next", system-ui, sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(txt, x, y); };
export const row = (k, n, fn) => { for (let i = 0; i < n; i++) fn(i, n > 1 ? i / (n - 1) : 0.5); };
// flip switches in a line towards the driver's right
export const switches = (k, x, y, z, n, col, gap = 0.028) => row(k, n, (i) => { k.sh.rbox(x - i * gap, y, z, 0.018, 0.03, 0.01, 0.004, '#2a2a34', { seg: 1 }); k.sh.rbox(x - i * gap, y + (i % 2 ? -0.006 : 0.007), z - 0.01, 0.007, 0.017, 0.012, 0.003, Array.isArray(col) ? col[i % col.length] : col, { seg: 1 }); });
export const lever = (k, x, z, h, stick, ball, r = 0.024) => { k.sh.tube([[x, k.floor + 0.18, z], [x, k.floor + 0.18 + h, z - 0.03]], 0.009, stick, { seg: 7 }); k.sh.rbox(x, k.floor + 0.18 + h + r * 0.6, z - 0.034, r * 2, r * 2, r * 2, r, ball); };
// something loose that swings: draw(sh) hangs from the origin
export const hang = (k, x, y, z, draw, swing = 1) => { const m = k.part(k.Shell, draw); m.position.set(x, y, z); let a = 0, v = 0; k.tick((s) => { v += (-s.steer * 0.6 * swing - a) * 38 * Math.min(s.dt, 0.05) - v * 2.4 * Math.min(s.dt, 0.05); a += v * Math.min(s.dt, 0.05); m.rotation.z = clamp(a, -0.9, 0.9); m.rotation.x = Math.sin(s.t * 2.7) * 0.04 * swing; }); return m; };
export const nod = (k, x, y, z, draw, amp = 0.12) => { const m = k.part(k.Shell, draw); m.position.set(x, y, z); m.rotation.y = PI; k.tick((s) => { m.rotation.z = Math.sin(s.t * 7) * amp * (0.3 + s.v) + s.steer * 0.12; m.rotation.x = Math.sin(s.t * 5.3) * amp * 0.6; }); return m; };
export const drum = (o = {}) => (g, W, H, s) => { const { bg = '#f4ecd8', ink = '#22222a', red = '#d8402f' } = o; g.fillStyle = bg; g.fillRect(0, 0, W, H); const q = s.kmh / 10, base = Math.floor(q), f = q - base; for (let i = -2; i <= 2; i++) { const y = H / 2 - (i - f) * H * 0.42; say(g, String(Math.max(0, (base + i) * 10)), W * 0.52, y, H * 0.36, ink, '700'); g.fillStyle = ink; g.fillRect(W * 0.86, y - 2, W * 0.1, 4); } g.fillStyle = red; g.fillRect(0, H / 2 - 3, W * 0.16, 6); };
export const digits = (col = '#7affd0', bg = '#0c1016', unit = 'km/h') => (g, W, H, s) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); say(g, kmh(s), W / 2, H * 0.44, H * 0.62, col, 'italic 800'); say(g, unit, W / 2, H * 0.86, H * 0.16, col, '600'); };
