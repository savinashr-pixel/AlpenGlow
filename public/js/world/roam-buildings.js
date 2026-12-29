// Valmora's buildings: a near and a far model for each. They fill exactly the footprint given in shared/roam/objects.js.
// Windows use a negative glow: glass by day, lit at night (roam-env.js). Fronts face +z, foundations reach below y = 0.
import { Geo } from './util.js';

export const G = (seed = 1, vary = 0.06) => { const g = new Geo(seed); g.vary = vary; return g; };
const LIT = ['#ffd48a', '#ffe3b0', '#ffc06a', '#cfe6ff'];
// a flat panel on side s (0 +z, 1 -z, 2 +x, 3 -x) of a W x D block, u along the wall
export const at = (W, D, s, u, y, o) => (s === 0 ? [u, y, D / 2 + o] : s === 1 ? [-u, y, -D / 2 - o] : s === 2 ? [W / 2 + o, y, -u] : [-W / 2 - o, y, u]);
export const panel = (g, W, D, s, u, y, w, h, col, glow = 0, o = 0.06) => g.quad(at(W, D, s, u - w / 2, y, o), at(W, D, s, u + w / 2, y, o), at(W, D, s, u + w / 2, y + h, o), at(W, D, s, u - w / 2, y + h, o), col, glow);
const pane = (g, W, D, s, u, y, w, h, lit = 0.55) => { const on = g.rand() < lit; panel(g, W, D, s, u, y, w, h, on ? LIT[Math.floor(g.rand() * 4)] : '#9fb8d8', on ? -0.95 : -0.03); };
function windows(g, W, D, y0, y1, o = {}) {
  const { fl = 3.4, w = 1.5, h = 1.8, gap = 3, lit = 0.5, sides = [0, 1, 2, 3] } = o;
  for (let y = y0; y + h < y1; y += fl) for (const s of sides) { const len = s < 2 ? W : D, n = Math.max(1, Math.floor((len - 1.6) / gap)); for (let i = 0; i < n; i++) pane(g, W, D, s, (i - (n - 1) / 2) * gap, y, w, h, lit); }
}
const bands = (g, W, D, y0, y1, fl, h, lit = 0.6) => { for (let y = y0; y + h < y1; y += fl) for (let s = 0; s < 4; s++) { const len = (s < 2 ? W : D) - 1.4, n = Math.max(2, Math.round(len / 5)); for (let i = 0; i < n; i++) pane(g, W, D, s, ((i + 0.5) / n - 0.5) * len, y, len / n - 0.35, h, lit); } };
const shopfront = (g, W, D, cols, sides = [0]) => {
  for (const s of sides) {
    const len = (s < 2 ? W : D) - 1, n = Math.max(1, Math.round(len / 6));
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * len, w = len / n - 0.7, c = cols[Math.floor(g.rand() * cols.length)]; panel(g, W, D, s, u, 0.4, w, 2.7, '#ffe2ad', -0.9);
      const a = at(W, D, s, u - w / 2, 3.7, 0), b = at(W, D, s, u + w / 2, 3.7, 0), e = at(W, D, s, u + w / 2, 3.1, 1.3), f = at(W, D, s, u - w / 2, 3.1, 1.3); g.quad(f, e, b, a, c).quad(a, b, e, f, c);
    }
  }
};
const crown = (g, W, D, y, col) => g.box(0, y, 0, W + 0.6, 0.7, D + 0.6, col);
const roofKit = (g, W, D, y) => { const r = g.rand; for (let i = 0; i < 3; i++) g.box((r() - 0.5) * W * 0.6, y, (r() - 0.5) * D * 0.6, 1.6 + r() * 2.4, 1 + r() * 1.8, 1.6 + r() * 2.4, ['#a7a9b4', '#8c8f9c', '#c4bfb8'][i]); };
// a pitched roof with thickness and eaves; ridge along z
function pitched(g, W, D, y, h, col, end, e = 0.5) {
  const w = W / 2 + e, d = D / 2 + e, k = 0.28, dr = (h / (W / 2)) * e;
  g.quad([w, y - dr, d], [w, y - dr, -d], [0, y + h, -d], [0, y + h, d], col).quad([-w, y - dr, -d], [-w, y - dr, d], [0, y + h, d], [0, y + h, -d], col);
  g.quad([w, y - dr - k, -d], [w, y - dr - k, d], [0, y + h - k, d], [0, y + h - k, -d], '#5a4540').quad([-w, y - dr - k, d], [-w, y - dr - k, -d], [0, y + h - k, -d], [0, y + h - k, d], '#5a4540');
  for (const z of [d, -d]) for (const s of [1, -1]) { const a = [s * w, y - dr - k, z], b = [s * w, y - dr, z], c = [0, y + h, z], f = [0, y + h - k, z]; if (z > 0 === s > 0) g.quad(a, b, c, f, col); else g.quad(f, c, b, a, col); }
  for (const s of [1, -1]) g.quad([s * w, y - dr - k, s * d], [s * w, y - dr - k, -s * d], [s * w, y - dr, -s * d], [s * w, y - dr, s * d], col);
  g.tri([-W / 2, y, D / 2], [W / 2, y, D / 2], [0, y + h - 0.1, D / 2], end).tri([W / 2, y, -D / 2], [-W / 2, y, -D / 2], [0, y + h - 0.1, -D / 2], end);
}
const door = (g, W, D, u, col = '#5b3b2e', w = 1.2, h = 2.2, s = 0) => panel(g, W, D, s, u, 0, w, h, col, 0, 0.07);
const chimney = (g, x, y, z, h, col = '#b9a79c') => { g.box(x, y, z, 0.9, h, 0.9, col); g.box(x, y + h, z, 1.1, 0.25, 1.1, '#6f6460'); };
function old(seed, W, D, h, r, wall, roof, beams = false) { // tall gabled town house, gable to the street
  const g = G(seed, 0.05); g.box(0, -4, 0, W, h + 4, D, wall); pitched(g, W, D, h, r, roof, wall, 0.35); windows(g, W, D, 3.6, h, { fl: 2.8, h: 1.5, w: 1, gap: 2.3, lit: 0.65 }); for (const s of [0, 1]) panel(g, W, D, s, 0, h + 0.6, 1, 1.2, '#ffd48a', -0.9);
  panel(g, W, D, 0, -W * 0.22, 0.5, W * 0.4, 2, '#ffe2ad', -0.9); door(g, W, D, W * 0.27); g.box(0, 3, D / 2, W, 0.22, 0.3, '#8a6a52', { bottom: true }); for (let i = -1; i <= 1; i++) g.box(i * 2.3, 3.35, D / 2 + 0.12, 1.2, 0.24, 0.3, ['#e8414e', '#ff9ab0', '#ffd23f'][i + 1], { bottom: true });
  if (beams) for (const s of [0, 1]) { for (const u of [-W / 2 + 0.2, -W / 6, W / 6, W / 2 - 0.2]) panel(g, W, D, s, u, 3, 0.22, h - 3, '#7a4a38', 0, 0.04); panel(g, W, D, s, 0, h - 0.3, W, 0.25, '#7a4a38', 0, 0.045); }
  chimney(g, W * 0.24, h + r * 0.3, -D * 0.22, 2.2); return g;
}

export const BUILD = {
  tower1: () => { // stepped cream tower with a teal cap
    const g = G(11, 0.03); g.box(0, -4, 0, 24, 12, 24, '#cdbfae'); shopfront(g, 24, 24, ['#e2574c', '#2f8f9d', '#f0b54a'], [0, 1, 2, 3]); g.box(0, 8, 0, 21, 48, 21, '#e9dfd0'); bands(g, 21, 21, 10, 55, 4, 2.5);
    g.box(0, 56, 0, 15, 14, 15, '#d9cbb8'); bands(g, 15, 15, 57.5, 70, 4, 2.5, 0.8); crown(g, 21, 21, 55.6, '#b9654a'); crown(g, 15, 15, 69.6, '#b9654a'); g.cyl(0, 70.2, 0, 5.6, 0, 4, 4, '#2f7f86', { ph: 0.785 }); return g;
  },
  tower2: () => { const g = G(12, 0.03); g.box(0, -4, 0, 22, 62, 30, '#7f9fb0', { top: '#5f7f90' }); bands(g, 22, 30, 5, 56, 3.4, 2.7, 0.45); shopfront(g, 22, 30, ['#f4efe6', '#2f8f9d'], [0, 1]); for (const x of [-10.8, 10.8]) for (const z of [-14.8, 14.8]) g.box(x, -4, z, 1, 63.2, 1, '#eef2f4'); crown(g, 22, 30, 57.6, '#eef2f4'); roofKit(g, 22, 30, 58.3); return g; },
  tower3: () => { const g = G(13, 0.03); g.box(0, -4, 0, 28, 50, 22, '#c8694e', { top: '#8d8a90' }); windows(g, 28, 22, 5.2, 45, { fl: 3.8, w: 1.9, h: 2.3, gap: 3.4 }); shopfront(g, 28, 22, ['#f4efe6', '#3a4a6a', '#f0b54a'], [0, 1, 2, 3]); g.box(0, 4.2, 0, 28.5, 0.6, 22.5, '#f0e2cd'); crown(g, 28, 22, 45.4, '#f0e2cd'); g.cyl(7, 46, 4, 2.4, 2.4, 4, 8, '#8a6a50'); g.cyl(7, 50, 4, 2.7, 0, 1.8, 8, '#6a4e3c'); return g; },
  tower4: () => { // slim tapering blue tower with an amber lantern
    const g = G(14, 0.03); g.box(0, -4, 0, 20, 14, 20, '#39486a'); shopfront(g, 20, 20, ['#ffb84d', '#f4efe6'], [0, 1, 2, 3]); g.box(0, 10, 0, 18, 66, 18, '#4a5f8a', { tx: 0.86, tz: 0.86, top: '#39486a' });
    for (let y = 12; y < 74; y += 3.6) { const k = 1 - ((y - 10) / 66) * 0.14; bands(g, 18 * k + 0.1, 18 * k + 0.1, y, y + 3, 9, 2.6, 0.5); } g.box(0, 76, 0, 10, 7, 10, '#ffb84d', { glow: 0.35, tx: 0.6, tz: 0.6 }); g.bar([0, 83, 0], [0, 92, 0], 0.5, '#eef2f4'); g.box(0, 91.6, 0, 0.8, 0.8, 0.8, '#ff4a3a', { glow: 1.6 }); return g;
  },
  block1: () => { const g = G(15); g.box(0, -4, 0, 26, 26, 16, '#e8b98a', { top: '#a7a2a4' }); windows(g, 26, 16, 4.8, 21.5, { fl: 3.4 }); shopfront(g, 26, 16, ['#2f8f9d', '#e2574c', '#f0b54a', '#6f9a5a']); crown(g, 26, 16, 21.4, '#f6e3c8'); g.box(0, 4, 0, 26.3, 0.4, 16.3, '#f6e3c8'); roofKit(g, 26, 16, 22.1); return g; },
  block2: () => { const g = G(16); g.box(0, -4, 0, 20, 21, 16, '#a8c0b4', { top: '#8f9a98' }); windows(g, 20, 16, 4.8, 16.6, { fl: 3.8, h: 2.2 }); shopfront(g, 20, 16, ['#e2574c', '#f4efe6']); crown(g, 20, 16, 16.4, '#f2efe4'); for (let i = -1; i <= 1; i++) for (const y of [8.2, 12]) g.box(i * 6, y, 8.5, 3.4, 0.9, 1, '#f2efe4', { bottom: true }); return g; },
  block3: () => { const g = G(17); g.box(0, -4, 0, 30, 32, 18, '#d8d2c8', { top: '#96929a' }); bands(g, 30, 18, 5, 27, 3.7, 2, 0.5); shopfront(g, 30, 18, ['#3a4a6a', '#f0b54a', '#e2574c']); for (let i = -2; i <= 2; i++) g.box(i * 7, 4, 8.9, 0.8, 23.4, 0.7, '#f6f1e8'); crown(g, 30, 18, 27.4, '#c8694e'); roofKit(g, 30, 18, 28.1); return g; },
  shop1: () => { const g = G(18); g.box(0, -4, 0, 16, 12.4, 13, '#f2d9a8', { top: '#9a948f' }); windows(g, 16, 13, 4.8, 8.2, { h: 1.9 }); shopfront(g, 16, 13, ['#e2574c', '#2f8f9d']); crown(g, 16, 13, 8.3, '#c8694e'); g.box(0, 9, 5.8, 7, 1.6, 0.4, '#2f8f9d'); panel(g, 16, 12, 0, 0, 9.3, 6, 1, '#fff3d6', -1.1, 0.07); return g; },
  shop2: () => { const g = G(19); g.box(0, -4, 0, 20, 14.4, 13, '#b8c8d8', { top: '#8a8f9c' }); windows(g, 20, 13, 4.8, 10.2, { fl: 3.1, h: 1.7 }); shopfront(g, 20, 13, ['#f0b54a', '#6f9a5a', '#e2574c']); crown(g, 20, 13, 10.3, '#f4f1ea'); return g; },
  warehouse: () => { // saw-tooth roof with north lights
    const g = G(20); g.box(0, -4, 0, 34, 12, 20, '#b85f4a');
    for (let i = 0; i < 4; i++) { const x = -12.75 + i * 8.5; g.quad([x + 4.25, 8, 10], [x + 4.25, 8, -10], [x - 4.25, 11, -10], [x - 4.25, 11, 10], '#8f98a4').quad([x - 4.25, 8, -10], [x - 4.25, 8, 10], [x - 4.25, 11, 10], [x - 4.25, 11, -10], '#bcd4e4', -0.4).tri([x - 4.25, 8, 10], [x + 4.25, 8, 10], [x - 4.25, 11, 10], '#b85f4a').tri([x + 4.25, 8, -10], [x - 4.25, 8, -10], [x - 4.25, 11, -10], '#b85f4a'); panel(g, 34, 20, 0, x, 0, 4.6, 4.6, '#e8dcc8'); panel(g, 34, 20, 0, x, 0, 4, 4.2, '#5a6a7c', 0, 0.1); } return g;
  },
  garage: () => { const g = G(21); g.box(0, -4, 0, 18, 9.2, 12, '#f2efe8', { top: '#8a8f9c' }); g.box(0, 5, 0, 18.4, 1, 12.4, '#ff6a3a'); for (const x of [-5.4, 0, 5.4]) { panel(g, 18, 12, 0, x, 0, 4.4, 3.9, '#2b3350', 0, 0.05); panel(g, 18, 12, 0, x, 2.9, 4.2, 0.9, '#ffe7b8', -1.1, 0.09); } for (const x of [-8.6, 8.6]) g.box(x, -1, 5.7, 0.7, 7, 0.7, '#2b3350'); windows(g, 18, 12, 1.4, 4.6, { sides: [1, 2, 3], gap: 4 }); return g; },
  lodge: () => {
    const g = G(22); g.box(0, -4, 0, 24, 5.4, 14, '#9a938c'); g.box(0, 1.4, 0, 23.4, 5.6, 13.4, '#8f5a38'); for (let y = 2.1; y < 7; y += 0.9) for (const s of [0, 1]) panel(g, 23.4, 13.4, s, 0, y, 23.4, 0.14, '#6f4329', 0, 0.03); windows(g, 23.4, 13.4, 2.6, 6.8, { gap: 3.6, w: 1.7, h: 2, lit: 0.9 });
    g.at(0, 0, 0, Math.PI / 2); pitched(g, 13.4, 23.4, 7, 5.6, '#4f6a4c', '#8f5a38', 1.1); g.at(0, 0, 3.4, 0); pitched(g, 8, 9, 6.6, 4.4, '#4f6a4c', '#a56b42', 0.6); g.m = null; g.quad([-2.6, 7, 7.98], [2.6, 7, 7.98], [1.2, 9.2, 7.98], [-1.2, 9.2, 7.98], '#ffd48a', -1); g.box(0, 1.2, 7.6, 12, 0.3, 1.8, '#a56b42', { bottom: true }); door(g, 23.4, 13.4, 0, '#3f2a20', 1.8, 2.4); chimney(g, 7.5, 8, -2, 5.4, '#9a938c'); return g;
  },
  icehut: () => { const g = G(23); g.box(0, -4, 0, 12, 4.9, 9, '#5b6478'); g.box(0, 0.9, 0, 11.6, 3.2, 8.6, '#ff7a3a', { top: '#eef6ff' }); g.box(0, 4.1, 0, 11.9, 0.5, 8.9, '#f4faff', { tx: 0.9, tz: 0.88 }); windows(g, 11.6, 8.6, 1.7, 4, { h: 1.2, w: 1.7, gap: 3.3, lit: 0.95 }); panel(g, 11.6, 8.6, 0, 4.2, 0.9, 1.3, 2.2, '#2b3350', 0, 0.1); g.bar([-4.6, 4.4, -2.8], [-4.6, 8, -2.8], 0.14, '#eef2f4'); g.box(-4.6, 7.4, -2.4, 0.1, 0.9, 1.2, '#ff4a6a'); return g; },
  gabled1: () => old(31, 9, 11, 7.6, 4.2, '#fbdfae', '#b4513e'), gabled2: () => old(32, 11, 11, 9.2, 4.6, '#dfe8e2', '#8f4438', true), gabled3: () => old(33, 8, 11, 7, 3.8, '#f4b8a0', '#5b6478'),
  chalet: () => {
    const g = G(34); g.box(0, -4, 0, 9.5, 6.6, 10.5, '#ded6cb'); g.box(0, 2.6, 0, 9.5, 3, 10.5, '#a8683e'); pitched(g, 9.5, 10.5, 5.6, 3.2, '#7a4238', '#a8683e', 1.3); windows(g, 9.5, 10.5, 0.7, 2.6, { h: 1.2, w: 1.1, gap: 2.8, lit: 0.8, sides: [0, 1] }); windows(g, 9.5, 10.5, 3.3, 5.6, { h: 1.3, w: 1.2, gap: 2.8, lit: 0.8 });
    for (const s of [1, -1]) { g.box(0, 2.4, s * 5.8, 9.4, 0.16, 1.2, '#7d4b30', { bottom: true }); g.box(0, 2.56, s * 6.35, 9.4, 0.7, 0.1, '#8f5a38', { bottom: true }); for (const x of [-2.8, 0, 2.8]) g.box(x, 3.25, s * 6.38, 1.7, 0.26, 0.2, x ? '#e8414e' : '#ff9ab0'); panel(g, 9.5, 10.5, s > 0 ? 0 : 1, 0, 6.3, 1.1, 1.1, '#ffd48a', -0.9); } door(g, 9.5, 10.5, 3.6); chimney(g, 2.3, 6.4, -2, 2.7); return g;
  },
  church: () => {
    const g = G(35, 0.04); g.box(0, -4, -3.5, 7.8, 10.5, 15, '#f6efe4'); g.at(0, 0, -3.5); pitched(g, 7.8, 15, 6.5, 4.6, '#7a4238', '#f6efe4', 0.5); for (const s of [2, 3]) for (const z of [-4.6, -0.4, 3.8]) panel(g, 7.8, 15, s, z, 1.8, 1, 3, '#ffd48a', -0.9); g.m = null; g.box(0, -4, 7.4, 6, 18, 7, '#fbf6ec');
    g.at(0, 0, 7.4); for (let s = 0; s < 4; s++) { panel(g, 6, 7, s, 0, 9, 1.6, 2.8, '#3f3440'); panel(g, 6, 7, s, 0, 5.4, 1.7, 1.7, '#fff3d6', -0.8); } g.box(0, 13.8, 0, 6.8, 0.6, 7.8, '#e3d6c2'); g.cyl(0, 14.4, 0, 4.7, 0, 11.4, 4, '#5f8f7c', { ph: 0.785 }); g.bar([0, 25.6, 0], [0, 27, 0], 0.18, '#ffd27a', 0.5); g.box(0, 26.6, 0, 0.5, 0.5, 0.5, '#ffd27a', { glow: 0.5 }); door(g, 6, 7, 0, '#6b3f2c', 2, 3.2); g.m = null; return g;
  },
  cabin: () => { const g = G(36); g.box(0, -4, 0, 7, 4.6, 9, '#8f8a86'); g.box(0, 0.6, 0, 7, 2.9, 9, '#8a5638'); for (let y = 1; y < 3.4; y += 0.6) for (let s = 0; s < 4; s++) panel(g, 7, 9, s, 0, y, s < 2 ? 7 : 9, 0.1, '#5e3a26', 0, 0.02); pitched(g, 7, 9, 3.5, 2.8, '#55684e', '#8a5638', 0.7); windows(g, 7, 9, 1.4, 3.4, { h: 1.2, w: 1.2, gap: 2.6, lit: 0.85, sides: [1, 2, 3] }); pane(g, 7, 9, 0, -1.8, 1.4, 1.3, 1.2, 1); door(g, 7, 9, 1.2, '#c9573f'); chimney(g, -1.8, 4, -1.6, 2.6, '#9a938c'); return g; },
  villa: () => {
    const g = G(37); g.box(-2.6, -4, 0, 9.8, 10, 9, '#fbf1df'); g.box(4.9, -4, 0.4, 5.2, 7.2, 8, '#f3dcb8'); g.at(-2.6, 0, 0); pitched(g, 9.8, 9, 6, 2, '#d8683f', '#fbf1df', 0.3); windows(g, 9.8, 9, 0.8, 6.2, { fl: 3, h: 1.6, w: 1.1, gap: 2.8, lit: 0.6 }); door(g, 9.8, 9, 0, '#3f7f8a', 1.4, 2.4);
    g.at(4.9, 0, 0.4); pitched(g, 5.2, 8, 3.2, 1.3, '#d8683f', '#f3dcb8', 0.2); windows(g, 5.2, 8, 0.9, 3, { h: 1.5, w: 1.1, gap: 2.4, sides: [0, 1, 2], lit: 0.6 }); g.m = null; g.box(-2.6, 2.7, 4.1, 5, 0.2, 0.9, '#d9c6a4', { bottom: true }); for (const x of [-4.8, -0.4]) g.box(x, -1, 4.35, 0.25, 3.8, 0.25, '#d9c6a4'); return g;
  },
  farm: () => { const g = G(38); g.box(0, -4, 0, 12, 8.6, 18, '#c0503c'); pitched(g, 12, 18, 4.6, 5, '#6d6f7a', '#c0503c', 0.5); for (const s of [0, 1]) { panel(g, 12, 18, s, 0, 0, 4.6, 4, '#f4ece0'); panel(g, 12, 18, s, 0, 0, 4, 3.7, '#8a3a2c', 0, 0.09); g.quad(at(12, 18, s, -2, 0, 0.12), at(12, 18, s, -1.6, 0, 0.12), at(12, 18, s, 2, 3.7, 0.12), at(12, 18, s, 1.6, 3.7, 0.12), '#f4ece0'); panel(g, 12, 18, s, 0, 6, 1.5, 1.4, '#ffd48a', -0.8); } windows(g, 12, 18, 1.4, 4, { sides: [2, 3], gap: 4.4, w: 1.3, h: 1.3 }); return g; },
  post: () => { // Road Warden post: teal and cream, two bays, a lookout with an amber lamp (no real force's marks)
    const g = G(40, 0.04); g.box(0, -4, 0, 20, 8.6, 12, '#f4ecd9', { top: '#8a8f9c' }); for (let s = 0; s < 4; s++) panel(g, 20, 12, s, 0, 0, s < 2 ? 20 : 12, 1.3, '#1f5f6b', 0, 0.03); g.box(0, 4.6, 0, 20.5, 0.8, 12.5, '#1f5f6b'); for (const x of [-6.6, -1.4]) { panel(g, 20, 12, 0, x, 0, 4.4, 3.7, '#24323a', 0, 0.06); panel(g, 20, 12, 0, x, 2.8, 4.2, 0.8, '#ffe7b8', -1.1, 0.09); for (let i = 0; i < 6; i++) panel(g, 20, 12, 0, x - 1.85 + i * 0.74, 3.8, 0.36, 0.4, i % 2 ? '#ffcf4a' : '#1f5f6b', 0, 0.09); }
    door(g, 20, 12, 3.6, '#1f5f6b', 1.4, 2.4); windows(g, 20, 12, 1.6, 4.4, { sides: [1, 2, 3], gap: 3.6, lit: 0.9 }); g.box(7, 4.6, 2.6, 5, 3.6, 5, '#f4ecd9'); for (const [x, z, w, d] of [[7, 5.12, 4.2, 0.06], [9.52, 2.6, 0.06, 4.2], [4.48, 2.6, 0.06, 4.2]]) g.box(x, 6, z, w, 1.6, d, '#ffe7b8', { glow: -0.9, bottom: true }); g.box(7, 8.2, 2.6, 6, 0.5, 6, '#1f5f6b', { bottom: true }); g.cyl(7, 8.7, 2.6, 0.55, 0.4, 0.8, 8, '#ffb52e', { glow: 1.6 }); g.box(-4, 5.4, 6.1, 9, 1.3, 0.25, '#1f5f6b', { bottom: true });
    for (const s of [1, -1]) g.quad([-4 + s * 1.1, 6.35, 6.26], [-4, 5.7, 6.26], [-4, 6.05, 6.26], [-4 + s * 1.1, 6.6, 6.26], '#ffcf4a', 0.5).quad([-4, 6.05, 6.26], [-4, 5.7, 6.26], [-4 + s * 1.1, 6.35, 6.26], [-4 + s * 1.1, 6.6, 6.26], '#ffcf4a', 0.5); return g; // a plain chevron
  },
  hideout: () => { // a crooked patched barn, one door ajar and light inside
    const g = G(41, 0.12), w = '#7a5a44'; g.box(0, -4, 0, 15, 8, 12, w); for (let i = 0; i < 12; i++) for (const s of [0, 1]) panel(g, 15, 12, s, -6.9 + i * 1.25, 0, 0.12, 4, '#54392b', 0, 0.03); pitched(g, 15, 12, 4, 4, '#6a6f7a', w, 0.7); g.quad([-4, 5.95, 5], [-1.6, 7.25, 5], [-1.6, 7.25, 2], [-4, 5.95, 2], '#b5653f'); g.quad([2, 7.05, -1], [5, 5.45, -1], [5, 5.45, -4], [2, 7.05, -4], '#4f7f8a');
    panel(g, 15, 12, 0, 0, 0, 5, 3.6, '#ffc06a', -0.8, 0.05); panel(g, 15, 12, 0, -1.5, 0, 2.2, 3.6, '#5e4030', 0, 0.09); g.quad([2.5, 0, 6.05], [4.1, 0, 7.7], [4.1, 3.6, 7.7], [2.5, 3.6, 6.05], '#5e4030').quad([4.1, 0, 7.7], [2.5, 0, 6.05], [2.5, 3.6, 6.05], [4.1, 3.6, 7.7], '#5e4030'); g.box(6.2, -0.3, 6.6, 1.2, 1.1, 1.2, '#a56b42'); g.box(5.9, 0.8, 6.5, 0.9, 0.8, 0.9, '#b57a4e'); windows(g, 15, 12, 1.5, 3.8, { sides: [2, 3], gap: 4.5, w: 1.1, h: 1.1, lit: 0.6 });
    g.bar([-6, 6, 0], [-6, 9, 0], 0.12, '#3a3a44'); g.ball(-6, 9.1, 0, 0.22, '#d9e2ec', { sz: 1.6, glow: 0.2 }); g.tri([-6, 9.1, -0.3], [-5.9, 9.1, -0.3], [-6, 8.9, -1], '#24242c'); return g;
  },
  adobe: () => { const g = G(39, 0.05); g.box(0, -4, 0, 12, 7.6, 10, '#d99a68', { top: '#c08052' }); g.box(-2.6, 3.4, -1.4, 6, 1.6, 6, '#e3a878', { tx: 0.94, tz: 0.94 }); for (let i = -2; i <= 2; i++) g.box(i * 2.3, 2.9, 4.95, 0.26, 0.26, 0.9, '#6b4630', { bottom: true }); windows(g, 12, 10, 0.9, 2.9, { h: 1.2, w: 1, gap: 3.2, lit: 0.7 }); door(g, 12, 10, 1.6, '#2f8f9d', 1.3, 2.3); return g; },
};

const FAR = { post: ['#f4ecd9', '#1f5f6b', 0, 5.4], hideout: ['#7a5a44', '#6a6f7a', 4], tower1: ['#e4d9c9', '#b9654a'], tower2: ['#7f9fb0', '#e4e8ea'], tower3: ['#c8694e', '#e0d2bd'], tower4: ['#4a5f8a', '#d8a45a'], block1: ['#e8b98a', '#a7a2a4'], block2: ['#a8c0b4', '#a0a8a4'], block3: ['#d8d2c8', '#a89a98'], shop1: ['#f2d9a8', '#a08a80'], shop2: ['#b8c8d8', '#8a8f9c'], warehouse: ['#b85f4a', '#8f98a4'], garage: ['#f2efe8', '#ff6a3a'], icehut: ['#ff7a3a', '#f4faff'], adobe: ['#d99a68', '#c08052'],
  gabled1: ['#fbdfae', '#b4513e', 7.6], gabled2: ['#dfe8e2', '#8f4438', 9.2], gabled3: ['#f4b8a0', '#5b6478', 7], chalet: ['#b0805c', '#7a4238', 5.6], cabin: ['#8a5638', '#55684e', 3.5], villa: ['#fbf1df', '#d8683f', 5], farm: ['#c0503c', '#6d6f7a', 4.6], lodge: ['#8f5a38', '#4f6a4c', 7], church: ['#f6efe4', '#7a4238', 6.5] };
/** The far model of a building, added to g at its current transform. B is its {w, d, h}. */
export function farBuilding(g, type, B) {
  const [wall, roof, eave] = FAR[type], h = eave || (type === 'icehut' ? 4.4 : type === 'post' ? 5.4 : B.h);
  if (type === 'tower1') { g.box(0, -4, 0, 24, 12, 24, wall); g.box(0, 8, 0, 21, 48, 21, wall, { top: roof }); g.box(0, 56, 0, 15, 14, 15, wall, { top: roof }); g.cyl(0, 70, 0, 5.6, 0, 4, 4, '#2f7f86', { ph: 0.785 }); }
  else if (type === 'tower4') { g.box(0, -4, 0, 20, 14, 20, '#39486a'); g.box(0, 10, 0, 18, 66, 18, wall, { tx: 0.86, tz: 0.86 }); g.box(0, 76, 0, 10, 7, 10, '#ffb84d', { glow: 0.35, tx: 0.6, tz: 0.6 }); g.box(0, 83, 0, 0.6, 9, 0.6, '#eef2f4'); }
  else if (type === 'church') { g.box(0, -4, -3.5, 7.8, 10.5, 15, wall); g.gable(0, 6.5, -3.5, 7.8, 4.6, 15, roof, wall, { over: 0.4 }); g.box(0, -4, 7.4, 6, 18, 7, wall); g.cyl(0, 14, 7.4, 4.7, 0, 11.6, 4, '#5f8f7c', { ph: 0.785 }); return; }
  else g.box(0, -4, 0, B.w, h + 4, B.d, wall, { top: roof });
  if (type === 'lodge') { const D = B.d / 2 + 1, W = B.w / 2 + 1; g.quad([-W, h, D], [W, h, D], [W, B.h, 0], [-W, B.h, 0], roof).quad([W, h, -D], [-W, h, -D], [-W, B.h, 0], [W, B.h, 0], roof).tri([W, h, D], [W, h, -D], [W, B.h, 0], wall).tri([-W, h, -D], [-W, h, D], [-W, B.h, 0], wall); } else if (eave) g.gable(0, h, 0, B.w, Math.min(5, B.h - h), B.d, roof, wall, { over: 0.4 });
  if (h > 5) { const n = Math.max(1, Math.round(h / 11)), W = type === 'tower1' ? 21 : type === 'tower4' ? 17.4 : B.w, D = type === 'tower1' ? 21 : type === 'tower4' ? 17.4 : B.d; for (let i = 0; i < n; i++) for (let s = 0; s < 4; s++) panel(g, W, D, s, 0, ((i + 0.3) / n) * h + 0.5, (s < 2 ? W : D) * 0.82, (h / n) * 0.3, '#d8b98a', -0.32, 0.12); }
}
