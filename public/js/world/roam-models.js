// Plants, rocks, street furniture and one-off landmarks of Valmora.
import { TAU } from './util.js';
import { P } from './props.js';
import { G, at, panel } from './roam-buildings.js';

const cone2 = (a, b, h, snow) => () => { const g = G(3, 0.05); g.cyl(0, 0.4, 0, 2.3, 0, h * 0.62, 5, a, { cap: false }); g.cyl(0, h * 0.4, 0, 1.45, 0, h * 0.6, 5, snow || b, { cap: false, ph: 0.6 }); return g; };
const puff = (c, top, y = 4.6, r = 2.4) => () => { const g = G(3, 0.05); g.box(0, -0.4, 0, 0.5, 3.4, 0.5, '#6b4b36'); g.ball(0, y, 0, r, c, { topCol: top, n: 5, rows: 3, jit: 0.1 }); return g; };
const post = (h, col, w = 0.16) => { const g = G(1, 0); g.bar([0, -0.8, 0], [0, h, 0], w, col); return g; };

// near and far model, cut = distance where they swap, range = where the thing has shrunk away, sway in the wind
export const PROP = {
  pine: { near: () => P.pine(), far: cone2('#2f6b4a', '#3a7a52', 9), cut: 190, range: 640 },
  pineS: { near: () => P.pine({ leaf: '#33685a', leaf2: '#42806c', snow: '#f4f9ff', seed: 4 }), far: cone2('#7fa39c', '#dfeaf2', 9), cut: 190, range: 640 },
  larch: { near: () => P.larch(), far: cone2('#c9792c', '#dc9436', 10), cut: 190, range: 640 },
  tree: { near: () => P.tree(), far: puff('#4f9a3c', '#79bf4d'), cut: 170, range: 560 },
  birch: {
    near: () => { const g = G(8, 0.08); g.cyl(0, -0.6, 0, 0.2, 0.13, 5.4, 5, '#efeae0', { cap: false }); for (const y of [1, 2.1, 3.3]) g.box(0.05, y, 0, 0.4, 0.14, 0.4, '#4a4440'); g.ball(0.2, 5.6, 0, 1.5, '#a9bf4a', { topCol: '#d6d65e', sy: 1.4, n: 6 }); g.ball(-0.7, 4.3, 0.5, 0.95, '#a9bf4a', { topCol: '#c9d25a', n: 5 }); return g; },
    far: puff('#a9bf4a', '#d0d45c', 5.4, 1.7), cut: 150, range: 480,
  },
  palm: {
    near: () => P.palm(), cut: 150, range: 520, sway: 0.012,
    far: () => { const g = G(6); g.bar([0, -0.4, 0], [1.6, 7.8, 0], 0.4, '#8d6b4a'); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4, c = Math.cos(a) * 3, s = Math.sin(a) * 3, A = [1.6, 7.9, 0], B = [1.6 + c - s * 0.35, 7.7, s + c * 0.35], K = [1.6 + c + s * 0.35, 7.7, s - c * 0.35]; g.tri(A, B, K, '#4aa550').tri(A, K, B, '#4aa550'); } return g; },
  },
  cypress: { near: () => P.cypress(), far: () => { const g = G(4); g.cyl(0, 0.3, 0, 0.9, 0, 8.4, 5, '#376a43', { cap: false }); return g; }, cut: 150, range: 560 },
  orchard: { near: () => { const g = P.tree({ leaf: '#5d9440', top: '#86b552', seed: 9, n: 2 }), r = g.rand; for (let i = 0; i < 12; i++) { const a = r() * TAU, k = 1.5 + r() * 1.2; g.box(Math.cos(a) * k, 3 + r() * 2.4, Math.sin(a) * k, 0.3, 0.32, 0.3, '#ff6a3a'); } return g; }, far: puff('#5d9440', '#86b552'), cut: 130, range: 460 },
  cactus: { near: () => P.cactus(), range: 300 },
  rock: { near: () => P.rock(), range: 340 }, rockS: { near: () => P.rock({ c: '#8b8fa4', top: '#f2f8ff', seed: 5 }), range: 380 }, redrock: { near: () => P.rock({ c: '#a9502f', top: '#d9854f', seed: 7 }), range: 380 },
  boulder: { near: () => { const g = G(6, 0.12); g.ball(0, 1.2, 0, 3.3, '#8f8c9a', { topCol: '#b3b0bb', sy: 0.85, jit: 0.22, n: 7 }); return g; }, range: 420 },
  hoodoo: { near: () => P.hoodoo(), far: () => { const g = G(4, 0.1); g.cyl(0, -1, 0, 2.2, 1.5, 6, 5, '#b85a3a', { jit: 0.2, cap: false }); g.cyl(0, 5, 0, 2, 1.7, 6, 5, '#dd8450', { jit: 0.2 }); return g; }, cut: 180, range: 620 },
  serac: { near: () => P.serac(), far: () => { const g = G(4, 0.1); g.cyl(0, -1.5, 0, 2.6, 0.5, 13, 4, '#8fd6f5', { jit: 0.2, dx: 1, glow: 0.12, top: '#ffffff' }); g.cyl(2.2, -1.5, 1, 1.6, 0.2, 8, 4, '#b7e8fb', { glow: 0.12 }); g.cyl(-2, -1.5, -1, 1.5, 0.2, 7, 4, '#6cc3ee', { glow: 0.12 }); return g; }, cut: 170, range: 640, ice: true },
  berg: { near: () => P.berg(), range: 800, ice: true },
  fern: { near: () => P.fern(), range: 95, sway: 0.05 }, tuft: { near: () => P.tuft({ f: ['#ffd84a', '#ffffff', '#ff8fb0'] }), range: 90 },
  bush: { near: () => { const g = G(12, 0.1); g.ball(0, 0.5, 0, 1.05, '#5a9440', { topCol: '#84b552', sy: 0.8, n: 6 }); g.ball(0.9, 0.3, 0.4, 0.7, '#5a9440', { topCol: '#78ab4a', n: 5 }); return g; }, range: 190 },
  stump: { near: () => { const g = G(13); g.cyl(0, -0.4, 0, 0.6, 0.45, 1.05, 7, '#6b4b36', { top: '#d8b080', jit: 0.15 }); return g; }, range: 130 },
  bale: { near: () => P.bale(), range: 320 }, cow: { near: () => P.cow(), range: 260 }, tent: { near: () => P.tent(), range: 260 },
  lamp: { near: () => P.lamp({ h: 7.2, pole: '#4a5068', bulb: '#ffdca0', glow: 2.4 }), range: 380 },
  townlamp: { near: () => { const g = post(4, '#3f3a48', 0.18); g.cyl(0, -0.3, 0, 0.32, 0.2, 0.8, 6, '#3f3a48'); g.cyl(0, 4, 0, 0.18, 0.34, 0.7, 6, '#ffcf8a', { glow: 2.2 }); g.cyl(0, 4.7, 0, 0.46, 0, 0.4, 6, '#3f3a48'); return g; }, range: 260 },
  snowpole: { near: () => { const g = G(1, 0); for (let i = 0; i < 4; i++) g.bar([0, -0.6 + i * 0.7, 0], [0, 0.1 + i * 0.7, 0], 0.13, i % 2 ? '#ff5a2e' : '#fff6ea', i % 2 ? 0.3 : 0.15); return g; }, range: 240 },
  sign: { near: () => { const g = post(2.6, '#8d8894', 0.13); for (const [y, c, f] of [[2.15, '#24538f', 1], [1.6, '#2f7f6a', -1]]) { g.box(f * 0.35, y, 0.08, 1.9, 0.42, 0.08, c, { bottom: true }); g.box(f * 0.25, y + 0.15, 0.13, 1.2, 0.1, 0.02, '#ffffff', { bottom: true, glow: 0.2 }); g.tri([f * 1.3, y, 0.12], [f * 1.3, y + 0.42, 0.12], [f * 1.62, y + 0.21, 0.12], c).tri([f * 1.3, y + 0.42, 0.12], [f * 1.3, y, 0.12], [f * 1.62, y + 0.21, 0.12], c); } return g; }, range: 240 },
  boat: { near: () => P.boat(), range: 900 }, container: { near: () => P.container({ seed: 3 }), range: 700 },
  vine: {
    near: () => { const g = G(9, 0.16), r = g.rand; for (const z of [-3.3, 0, 3.3]) g.bar([0, -0.5, z], [0, 1.65, z], 0.1, '#8a6a4c'); for (let i = 0; i < 6; i++) g.ball((r() - 0.5) * 0.16, 1.05 + (r() - 0.5) * 0.2, -2.9 + i * 1.16, 0.72, '#5f8f3a', { topCol: i % 2 ? '#8fb24a' : '#a3b84a', sx: 0.62, sy: 0.85, n: 5, rows: 3 }); for (let i = 0; i < 5; i++) g.box(i % 2 ? 0.42 : -0.42, 0.65 + r() * 0.3, -2.7 + i * 1.3, 0.16, 0.34, 0.16, '#6a2f7a', { bottom: true }); return g; },
    far: () => { const g = G(9, 0.05); g.box(0, 0.2, 0, 0.8, 1.35, 7, '#688f3e', { tx: 0.5, top: '#98b54a' }); return g; }, cut: 110, range: 520,
  },
  // both are 1 m pieces, stretched along z to the length of their road segment
  rail: { near: () => { const g = G(1, 0); g.box(0, 0.42, 0, 0.1, 0.36, 1, '#d5dae4', { bottom: true }); g.box(0, 0.54, 0, 0.16, 0.12, 1, '#aab2c2', { bottom: true }); g.box(0, -1, 0.42, 0.16, 1.5, 0.03, '#8b92a4'); g.box(0, 0.79, 0, 0.12, 0.05, 1, '#ff7a3a', { glow: 0.15 }); return g; }, range: 420 },
  parapet: { near: () => { const g = G(1, 0); g.box(0, -0.6, 0, 0.5, 1.5, 1, '#cfc8c4', { top: '#e8e2dc' }); g.box(0, 0.9, 0, 0.66, 0.16, 1, '#e8e2dc', { bottom: true }); return g; }, range: 640 },
};

// ---------------------------------------------------------------- one-off landmarks, each at its own origin
export const LANDMARK = {
  clock: () => {
    const g = G(51, 0.04), W = 6.6; g.box(0, -4, 0, 7.4, 6, 7.4, '#b9ada2'); g.box(0, 2, 0, 6.4, 20, 6.4, '#f0dcbc'); for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(x * 3.1, 2, z * 3.1, 0.8, 20.4, 0.8, '#c8694e'); g.box(0, 22, 0, 7.6, 0.8, 7.6, '#c8694e'); g.box(0, 22.8, 0, W, 6, W, '#f7ead2');
    for (let s = 0; s < 4; s++) {
      for (let k = 0; k < 12; k++) { const p = (t, r) => at(W, W, s, Math.sin(t) * r, 25.8 + Math.cos(t) * r, 0.08); g.tri(at(W, W, s, 0, 25.8, 0.08), p(((k + 1) / 12) * TAU, 2.4), p((k / 12) * TAU, 2.4), '#fff6dc', 0.7); }
      panel(g, W, W, s, 0, 25.7, 0.26, 1.9, '#3a2a3a', 0, 0.14); g.quad(at(W, W, s, 0, 25.65, 0.14), at(W, W, s, 1.3, 25, 0.14), at(W, W, s, 1.35, 25.2, 0.14), at(W, W, s, 0, 25.95, 0.14), '#3a2a3a'); panel(g, 6.4, 6.4, s, 0, 8, 1.2, 3, '#ffd48a', -0.9); panel(g, 6.4, 6.4, s, 0, 15, 1.2, 3, '#ffd48a', -0.9);
    }
    g.cyl(0, 28.8, 0, 5.2, 2.6, 4, 4, '#4a6f7a', { ph: 0.785 }); g.box(0, 32.8, 0, 2.6, 2.4, 2.6, '#f7ead2'); g.cyl(0, 35.2, 0, 2.5, 0, 6, 4, '#4a6f7a', { ph: 0.785 }); g.bar([0, 41, 0], [0, 43.4, 0], 0.2, '#ffd27a', 0.6); return g;
  },
  beacon: () => { // a white mast with an amber ramp winding up to a lantern
    const g = G(52, 0.03); g.cyl(0, -4, 0, 9, 8, 6, 12, '#cdbfae'); g.cyl(0, 2, 0, 5, 3.2, 70, 10, '#eef2f4', { cap: false });
    for (let i = 0; i < 64; i++) { const p = (k, o, u) => { const a = k * 0.36, r = 5.4 - k * 0.028 + o; return [Math.cos(a) * r, 4 + k * 1.02 + u, Math.sin(a) * r]; }; g.quad(p(i + 1, 1.7, 0), p(i, 1.7, 0), p(i, 0, 0), p(i + 1, 0, 0), '#ff8a4a', 0.35).quad(p(i, 0, 0), p(i, 1.7, 0), p(i + 1, 1.7, 0), p(i + 1, 0, 0), '#fff3e2', 0.3).quad(p(i, 1.7, 0), p(i + 1, 1.7, 0), p(i + 1, 1.7, 1), p(i, 1.7, 1), '#ffb06a', 0.8).quad(p(i + 1, 1.7, 0), p(i, 1.7, 0), p(i, 1.7, 1), p(i + 1, 1.7, 1), '#ffb06a', 0.8); }
    g.cyl(0, 70, 0, 4, 8, 4, 12, '#2f7f86', { cap: false }); g.cyl(0, 74, 0, 8.1, 8.1, 3, 12, '#ffdfa0', { glow: 1, cap: false }); g.cyl(0, 77, 0, 8.6, 2, 3.6, 12, '#2f7f86'); g.cyl(0, 80.6, 0, 1.2, 0, 14, 6, '#ffb84d', { glow: 0.8 }); return g;
  },
  light: () => {
    const g = G(53, 0.03); g.cyl(0, -5, 0, 5.4, 5, 6.4, 10, '#b3aaa4'); for (let i = 0; i < 6; i++) { const r = (k) => 4 - k * 0.24; g.cyl(0, 1.4 + i * 4.4, 0, r(i), r(i + 1), 4.4, 12, i % 2 ? '#f6f1e8' : '#e8604a', { cap: false }); } g.cyl(0, 27.8, 0, 3.6, 3.6, 0.6, 12, '#3a4a6a'); g.cyl(0, 28.4, 0, 1.9, 1.9, 3.2, 8, '#fff0b8', { glow: 1.8, cap: false }); g.cyl(0, 31.6, 0, 2.7, 0.3, 2.4, 8, '#e8604a');
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, b = ((i + 1) / 12) * TAU, p = (t, y) => [Math.cos(t) * 3.4, y, Math.sin(t) * 3.4]; g.bar(p(a, 28.4), p(a, 29.5), 0.1, '#3a4a6a'); g.bar(p(a, 29.5), p(b, 29.5), 0.1, '#3a4a6a'); } g.box(0, 0.6, 5.1, 1.4, 2.6, 0.5, '#6b3f2c'); return g;
  },
  elm: () => {
    const g = G(54, 0.1); g.cyl(0, -1.5, 0, 2.6, 1.5, 6.5, 8, '#6f5642', { jit: 0.3, cap: false }); g.cyl(0, 5, 0, 1.5, 1, 4, 8, '#7a604a', { cap: false }); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.bar([0, 6.5, 0], [Math.cos(a) * 5, 11, Math.sin(a) * 5], 0.7, '#7a604a'); g.ball(Math.cos(a) * 5.4, 12.4 + (i % 2) * 1.6, Math.sin(a) * 5.4, 3.7, '#5f9a3c', { topCol: '#93c24e', n: 7, rows: 5 }); }
    g.ball(0, 16.4, 0, 5, '#5f9a3c', { topCol: '#a3cc58', n: 8, rows: 5 }); for (let i = 0; i < 8; i++) { const a = i * 0.785, x = Math.cos(a) * 3, z = Math.sin(a) * 3; g.bar([x, 9.6, z], [x, 7.4, z], 0.05, '#4a4440'); g.box(x, 6.9, z, 0.45, 0.6, 0.45, '#ffc878', { glow: 1.4, bottom: true }); } return g;
  },
  windmill: () => { const g = G(55, 0.05); g.cyl(0, -4, 0, 3.6, 2.3, 17, 8, '#f6efe0', { cap: false }); g.cyl(0, 13, 0, 2.7, 0, 3.6, 8, '#c8694e'); g.box(0, 0, 3.1, 1.2, 2.3, 0.4, '#3f7f8a'); for (const [y, r] of [[5, 2.92], [9, 2.6]]) for (const s of [1, -1]) g.box(0, y, s * r, 0.9, 1.2, 0.3, '#ffd48a', { glow: 0.7, bottom: true }); g.bar([0, 12.6, 0], [0, 12.6, 3.5], 0.5, '#6b4b36'); return g; },
  rotor: () => { const g = G(56, 0.04); for (let i = 0; i < 4; i++) { const a = i * 1.571, c = Math.cos(a), s = Math.sin(a), q = (r, w) => [c * r - s * w, s * r + c * w, 0]; g.bar([0, 0, 0], [c * 8.4, s * 8.4, 0], 0.24, '#6b4b36'); g.quad(q(1.6, 0.1), q(8.2, 0.1), q(8.2, 1.7), q(1.6, 1.5), '#fff6e4').quad(q(1.6, 1.5), q(8.2, 1.7), q(8.2, 0.1), q(1.6, 0.1), '#fff6e4'); } g.box(0, -0.5, 0, 1, 1, 0.8, '#6b4b36', { bottom: true }); return g; },
  crane: () => P.crane(),
  summit: () => { // the pass summit: a dry-stone pillar with a hovering brass kestrel, and lines of small flags
    const g = G(59, 0.12), b = '#e8a93a', w = '#ffd27a'; g.cyl(0, -2, 0, 3.4, 2.9, 2.6, 9, '#8b8794', { jit: 0.12, top: '#eef4ff' }); for (let i = 0; i < 5; i++) g.cyl(0, 0.6 + i * 1.5, 0, 1.75 - i * 0.2, 1.62 - i * 0.2, 1.5, 7, ['#9a95a2', '#86818f', '#a8a3ae'][i % 3], { jit: 0.16, ph: i * 0.5 }); g.box(0, 2.6, 1.55, 1.7, 0.9, 0.16, '#24407a', { bottom: true }); g.box(0, 3, 1.66, 1.3, 0.12, 0.04, '#ffffff', { bottom: true, glow: 0.3 }); g.box(0, 2.78, 1.66, 0.9, 0.1, 0.04, '#ffcf6a', { bottom: true, glow: 0.3 });
    g.ball(0, 9.4, 0, 0.55, b, { sz: 2, sy: 0.85, jit: 0.03, n: 8, rows: 5, glow: 0.2 }); g.ball(0, 9.75, 1.15, 0.36, w, { jit: 0.03, n: 7, rows: 5, glow: 0.2 }); g.tri([-0.1, 9.75, 1.45], [0.1, 9.75, 1.45], [0, 9.55, 1.85], '#4a3440'); g.bar([0, 8.1, 0], [0, 9.2, 0], 0.16, b);
    for (const s of [1, -1]) { const q = (a, c, d, e, col) => { g.quad(a, c, d, e, col, 0.2); g.quad(e, d, c, a, col, 0.2); }; q([s * 0.3, 9.6, 0.6], [s * 1.7, 10.6, 0.7], [s * 1.8, 10.5, -0.5], [s * 0.3, 9.5, -0.6], b); q([s * 1.7, 10.6, 0.7], [s * 3.7, 11.1, 0], [s * 3.2, 10.9, -0.6], [s * 1.8, 10.5, -0.5], w); q([0, 9.4, -0.8], [s * 0.15, 9.4, -0.8], [s * 0.85, 9.2, -2.3], [0, 9.25, -2.5], b); }
    for (const s of [1, -1]) { const e = [s * 8.5, 0.6, -3.5]; g.bar([e[0], -2, e[2]], [e[0], 3.4, e[2]], 0.16, '#6b4b36'); for (let i = 0; i < 9; i++) { const p = (t) => [e[0] * t, 6.6 + (3.2 - 6.6) * t - Math.sin(t * Math.PI) * 0.9, e[2] * t], a = p((i + 0.2) / 9), c = p((i + 0.85) / 9), m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 - 0.75, a[2]], col = ['#ff6a3a', '#ffffff', '#3f8fd4', '#ffcf4a'][i % 4]; g.bar(p(i / 9), p((i + 1) / 9), 0.04, '#e8e6ee'); g.tri(a, c, m, col, 0.1).tri(c, a, m, col, 0.1); } } return g;
  },
  balcony: () => { // a timber lookout on the glacier rim with a brass telescope
    const g = G(60, 0.06), o = '#a56b42'; for (const x of [-2.4, 2.4]) for (const z of [-1.8, 1.8]) g.box(x, -3, z, 0.4, 5, 0.4, '#6b4b36'); for (let i = 0; i < 7; i++) g.box(-2.7 + i * 0.9, 1.8, 0, 0.84, 0.18, 4.4, i % 2 ? o : '#b57a4e', { bottom: true }); for (const z of [-2.1, 2.1]) for (let i = 0; i < 5; i++) if (z < 0 || i !== 2) g.box(-2.9 + i * 1.45, 1.98, z, 0.14, 1.1, 0.14, '#6b4b36'); g.box(0, 3.05, -2.1, 6, 0.12, 0.2, '#ff7a3a', { bottom: true }); for (const x of [-2.9, 2.9]) g.box(x, 3.05, 0, 0.2, 0.12, 4.3, '#ff7a3a', { bottom: true });
    for (let i = 0; i < 4; i++) g.box(0, 0.2 + i * 0.42, 4 - i * 0.5, 1.6, 0.16, 0.5, o, { bottom: true }); g.bar([0.8, 2, -1.3], [0.8, 3.1, -1.3], 0.16, '#3a4a6a'); g.bar([0.8, 3.0, -0.8], [0.8, 3.4, -2.1], 0.3, '#e8a93a', 0.2); g.bar([-2.4, 2, -1.8], [-2.4, 5.6, -1.8], 0.14, '#e8e6ee'); g.tri([-2.4, 5.5, -1.8], [-2.4, 4.7, -1.8], [-1, 5.1, -1.8], '#ff5a3a', 0.2).tri([-2.4, 4.7, -1.8], [-2.4, 5.5, -1.8], [-1, 5.1, -1.8], '#ff5a3a', 0.2); return g;
  },
  arch: (hw) => { // red rock grown over the road; the legs stand on the map's two solid boxes
    const g = G(57, 0.16), o = hw + 5.5, N = 14, H = 25, K = ['#c2623a', '#dd8450', '#a94f35', '#cf7447'];
    const rib = (i) => { const t = (i / N) * Math.PI, w = 5 - Math.sin(t) * 1.3 + ((i * 7) % 3) * 0.35, k = 2.8 + Math.sin(t) * 1.4 + ((i * 5) % 4) * 0.25, cx = -Math.cos(t), cy = Math.sin(t), X = Math.sign(cx) * Math.pow(Math.abs(cx), 0.55) * o, Y = -3 + (H + 3) * Math.pow(cy, 0.7), nx = cx * (1 - cy * 0.55); return [[X - nx * k, Y - cy * k, -w], [X + nx * k, Y + cy * k * 1.15, -w * 0.8], [X + nx * k, Y + cy * k * 1.15, w * 0.8], [X - nx * k, Y - cy * k, w]]; };
    for (let i = 0; i < N; i++) { const a = rib(i), b = rib(i + 1); for (let q = 0; q < 4; q++) { const r = (q + 1) % 4; g.quad(a[q], a[r], b[r], b[q], q === 1 ? '#eaa062' : K[(i + q) % 4]); } } return g;
  },
  garageSign: () => { const g = G(58, 0); g.bar([0, -1, 0], [0, 8.4, 0], 0.4, '#2b3350'); g.box(0, 8, 0, 3.4, 3.4, 0.5, '#ff6a3a', { bottom: true, glow: 0.4 }); for (const s of [1, -1]) { const z = s * 0.3; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.box(Math.cos(a) * 0.95, 9.45 + Math.sin(a) * 0.95, z, 0.5, 0.5, 0.12, '#fff6ea', { glow: 1, bottom: true }); } g.box(0, 9.35, z, 0.7, 0.7, 0.14, '#fff6ea', { glow: 1, bottom: true }); } return g; },
};
