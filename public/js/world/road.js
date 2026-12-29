// Road ribbon, shoulders, barriers, bridges, tunnels, cut walls, start gantry and corner boards.
import * as THREE from 'three';
import { Geo, C, clamp, lerp, smooth, noise2, fbm, mixHex, rng, hashStr } from './util.js';

export const SHOULDER = 6;           // drivable strip on the road's own plane (car centre stops at +5, its side at +6)
const BARRIER = { alps: 'rail', glacier: 'snow', meadow: 'wood', fjord: 'rail', aurora: 'snow', volcano: 'rail', canyon: 'rail', coast: 'wall', blossom: 'wood', city: 'neon', jungle: 'wood', salt: 'flag',
  summit: 'snow', icefall: 'snow', floe: 'snow', dam: 'rail', stormpeak: 'rail', geyser: 'wood', polder: 'wood', glow: 'wood', quarry: 'wall', dunes: 'flag', keys: 'wood', savanna: 'wood' };
const GRIT = { alps: '#a08c86', glacier: '#dff2fb', aurora: '#c4d8f2', city: '#34345a', salt: '#f2dede', volcano: '#4a3b40', canyon: '#e0a068', coast: '#e6d6ae', blossom: '#cfc0a4', jungle: '#6b6a48', meadow: '#c9bd92', fjord: '#8f949a',
  summit: '#dfe4f4', icefall: '#c6bdf0', floe: '#dcebea', dam: '#b59a5c', stormpeak: '#5b6166', geyser: '#e6d8b8', polder: '#c8b284', glow: '#24504a', quarry: '#f4efe6', dunes: '#8c8ec4', keys: '#fff0c8', savanna: '#c9a05a' };
const POST = { blossom: '#c8463e', jungle: '#5d4a34', geyser: '#8a6a4a', polder: '#ffffff', glow: '#3d5a58', keys: '#ff7a8c', savanna: '#7a5636' };
const BANK = { glacier: ['#ffffff', '#c4e6f6'], aurora: ['#d5e4fa', '#8fa9d8'], summit: ['#ffffff', '#c9cdea'], icefall: ['#e9e2ff', '#a493e0'], floe: ['#ffffff', '#b4d8da'] };

export function buildRoad(track, ground, th, mats) {
  const def = track.def, p = def.palette, S = track.samples, n = S.length, hw = ground.hw, ds = track.length / n;
  const theme = def.theme, group = new THREE.Group(), feat = ground.feat, R = rng(hashStr(def.id) + 5);
  const sm = (i) => S[((i % n) + n) % n], F = (i) => feat[((i % n) + n) % n];
  const W = (i, d, h = 0) => { const s = sm(i); return [s.pos.x + s.right.x * d + s.up.x * h, s.pos.y + s.right.y * d + s.up.y * h, s.pos.z + s.right.z * d + s.up.z * h]; };
  const yawAt = (i) => Math.atan2(sm(i).tangent.x, sm(i).tangent.z);
  const add = (geo, mat, name, cast) => { if (!geo.tris) return; const m = new THREE.Mesh(geo.build(), mat); m.name = name; m.castShadow = !!cast; m.receiveShadow = mat !== mats.barrier && name !== 'bridge'; m.matrixAutoUpdate = false; group.add(m); };

  // ---- surface
  {
    const g = new Geo(3), L = hw / 3, cols = [-hw, -hw + 0.95, -hw + 1.25, -hw + 1.55, -L - 0.11, -L + 0.11, L - 0.11, L + 0.11, hw - 1.55, hw - 1.25, hw - 0.95, hw];
    const night = th.night, a = C(p.road), b = C(p.roadAlt), line = C(p.edge), acc = C(p.accent), lite = C(theme === 'city' ? '#2a2a55' : '#fbf7f2');
    const eg = theme === 'city' ? 1.1 : night ? 0.3 : 0.05, stp = 2;
    for (let i = 0; i < n; i += stp) {
      const j = Math.min(i + stp, n), s = i * ds, band = Math.floor(s / 14) % 2, rum = Math.floor(s / 5) % 2, dash = s % 14 < 6;
      const A = cols.map((d) => W(i, d)), B = cols.map((d) => W(j, d));
      for (let c = 0; c < cols.length - 1; c++) {
        let col = band ? b : a, gl = 0;
        if (c === 0 || c === cols.length - 2) { col = rum ? acc : lite; gl = rum && night ? 0.35 : 0; }
        else if (c === 2 || c === cols.length - 4) { col = line; gl = eg; }
        else if ((c === 4 || c === 6) && dash) { col = line; gl = eg * 0.5; }
        g.quad(A[c], A[c + 1], B[c + 1], B[c], col, gl);
      }
    }
    // start line: three rows of squares, 24 mm proud
    const P = (d, r) => { const w = track.toWorld(r * 1.1, d, 0.024); return [w.x, w.y, w.z]; }, sq = (2 * hw - 3.2) / 16;
    for (let q = 0; q < 16; q++) for (let r = 0; r < 3; r++) { const d0 = -hw + 1.6 + q * sq; g.quad(P(d0, r), P(d0 + sq, r), P(d0 + sq, r + 1), P(d0, r + 1), (q + r) % 2 ? '#ffffff' : '#1b1b26'); }
    add(g, mats.road, 'road');
  }
  const cutHere = (x, z, m) => ground.sd[ground.cell(x, z)] < 40 && ground.cutDist(x, z) < ground.cutW + m;

  // ---- shoulders and barriers
  const sh = new Geo(4), bar = new Geo(6), kind = BARRIER[theme] || 'rail';
  const gA = C(p.ground), gB = C(p.groundAlt), grit = C(GRIT[theme] || '#999999');
  const walled = (f) => f && (f.type === 'tunnel' || f.type === 'cave'), step = 3, t1 = new THREE.Color();
  const off = [0, 1.6, SHOULDER, 9, 12.5, 16.5];
  for (const side of [-1, 1]) {
    const row = (i) => {
      const f = F(i), O = [];
      if (f && f.type === 'bridge') return null;
      for (let k = 0; k < off.length; k++) {
        const o = walled(f) ? Math.min(off[k], 3.4) : off[k], q = W(i, side * (hw + o), k ? -0.05 : 0);
        if (o > SHOULDER) {
          const gy = ground.at(q[0], q[2]), t = smooth(SHOULDER, 16.5, o);
          q[1] = lerp(q[1], gy - 0.25, t); if (o < 16 && q[1] < gy + 0.06) q[1] = gy + 0.06;
          if (th.water && th.water.mode === 'all') q[1] = Math.min(q[1], lerp(sm(i).pos.y, th.water.y - 0.3, t));
        }
        if (k && cutHere(q[0], q[2], 1.2)) q[1] = Math.min(q[1], ground.cutY - 0.22); // the shortcut's own surface lies on top here
        O.push(q);
      }
      return O;
    };
    let A = row(0);
    for (let i = 0; i < n; i += step) {
      const j = Math.min(i + step, n), B = row(j);
      if (A && B) for (let k = 0; k < off.length - 1; k++) {
        if (walled(F(i)) && walled(F(j)) && k > 1) continue;
        const v = noise2(i * 0.31 + k * 3.1, side * 5), m = noise2(A[k][0] * 0.021 + ground.seed, A[k][2] * 0.021);
        t1.copy(gA).lerp(gB, smooth(0.25, 0.75, m)); if (k === 0) t1.copy(grit); else if (k === 1) t1.lerp(grit, 0.55);
        t1.multiplyScalar(0.94 + v * 0.12);
        if (side > 0) sh.quad(A[k], A[k + 1], B[k + 1], B[k], t1); else sh.quad(A[k + 1], A[k], B[k], B[k + 1], t1);
      }
      A = B;
    }
    const bd = side * (hw + 6.35), bs = 4;
    const need = (i) => { if (F(i)) return false; const s = sm(i), q = W(i, side * (hw + 18)), e = W(i, bd); if (cutHere(e[0], e[2], 7)) return false; return kind === 'snow' || kind === 'neon' || -s.curvature * side > 0.0035 || ground.at(q[0], q[2]) < s.pos.y - 2.2; };
    for (let i = 0; i < n - 1; i += bs) {
      const j = Math.min(i + bs, n), on = need(i) && need(j);
      if (kind === 'flag') { if (i % 24 === 0) { const a = W(i, bd); bar.bar(a, [a[0], a[1] + 1.5, a[2]], 0.12, '#fff6f0'); bar.box(a[0], a[1] + 1.2, a[2], 0.34, 0.45, 0.34, i % 48 ? p.accent : '#ffffff', { glow: 0.2 }); } continue; }
      if (!on) { const a = W(i, bd); if (i % 20 === 0 && !F(i) && !cutHere(a[0], a[2], 2)) { const tall = kind === 'snow' ? 2.4 : 1.05; bar.box(a[0], a[1] - 0.2, a[2], 0.16, tall, 0.16, '#f7f4f0'); bar.box(a[0], a[1] + tall - 0.55, a[2], 0.18, 0.22, 0.18, p.accent, { glow: 0.7 }); } continue; }
      if (kind === 'snow') {
        const pr = (k) => { const h = 1.0 + noise2(k * 0.17, side) * 1.1; return [W(k, bd - side * 0.3, -0.1), W(k, bd + side * 1.0, h), W(k, bd + side * 3.2, -0.5)]; };
        const a = pr(i), b = pr(j === n ? 0 : j), cc = BANK[theme] || BANK.aurora;
        for (let k = 0; k < 2; k++) side > 0 ? bar.quad(a[k], a[k + 1], b[k + 1], b[k], cc[k]) : bar.quad(a[k + 1], a[k], b[k], b[k + 1], cc[k]);
        if (i % 32 === 0) { const q = W(i, bd + side, 0.6); bar.bar(q, [q[0], q[1] + 2.2, q[2]], 0.13, i % 64 ? p.accent : '#ff7a3a', 0.5); }
      } else if (kind === 'wall') {
        const wd = 0.45 * side, up = 0.85, col = (i / bs) % 2 ? '#fbf6ec' : '#efe6d6', f = [W(i, bd, -0.6), W(j, bd, -0.6), W(j, bd, up), W(i, bd, up)], k = [W(i, bd + wd, -0.6), W(j, bd + wd, -0.6), W(j, bd + wd, up), W(i, bd + wd, up)];
        const q = side > 0 ? (a, b, c, d, e) => bar.quad(a, d, c, b, e) : (a, b, c, d, e) => bar.quad(a, b, c, d, e);
        q(f[0], f[1], f[2], f[3], col); q(f[3], f[2], k[2], k[3], '#ffffff'); q(k[1], k[0], k[3], k[2], '#d9cfbe');
      } else if (kind === 'wood') {
        const a = W(i, bd), b = W(j, bd), col = POST[theme] || '#e9dfc8';
        bar.bar([a[0], a[1] - 0.6, a[2]], [a[0], a[1] + 1.15, a[2]], 0.22, col);
        for (const h of [0.5, 0.95]) bar.bar([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.13, col);
      } else {
        const a = W(i, bd), b = W(j, bd);
        if (kind === 'neon') { bar.bar([a[0], a[1] + 0.3, a[2]], [b[0], b[1] + 0.3, b[2]], 0.7, '#2c2c4c'); bar.bar([a[0], a[1] + 0.8, a[2]], [b[0], b[1] + 0.8, b[2]], 0.13, side > 0 ? '#ff2e93' : '#2ee6ff', 1.6); }
        else {
          bar.bar([a[0], a[1] - 0.7, a[2]], [a[0], a[1] + 0.72, a[2]], 0.16, '#8d8a96');
          const q = [[a[0], a[1] + 0.42, a[2]], [b[0], b[1] + 0.42, b[2]], [b[0], b[1] + 0.78, b[2]], [a[0], a[1] + 0.78, a[2]]];
          bar.quad(q[0], q[1], q[2], q[3], '#d9dbe2').quad(q[1], q[0], q[3], q[2], '#c4c6d0');
          if (i % 16 === 0) bar.box(a[0], a[1] + 0.8, a[2], 0.14, 0.16, 0.14, p.accent, { glow: 0.9 });
        }
      }
    }
  }
  add(sh, mats.ground, 'shoulder');

  // ---- bridges
  const br = new Geo(8), over = new Geo(9);
  const ranges = (def.features || []).map((f) => ({ f, i0: Math.ceil(f.from * n), i1: Math.floor(f.to * n) }));
  for (const { f, i0, i1 } of ranges) {
    if (f.type !== 'bridge') continue;
    const st = f.style, dk = { viaduct: ['#c9b8a6', '#a8968c', '#e2d3c2'], ice: ['#d8f2ff', '#7cc4ea', '#ffffff'], wood: ['#a9855a', '#7d6040', '#d9b98a'], suspension: ['#8b93a3', '#666e80', '#d8402f'], red: ['#d8433a', '#a82f2c', '#ffcf6a'], steel: ['#5a5058', '#3d363e', '#ff8a3a'], expressway: ['#3a3a60', '#26264a', '#2ee6ff'], pontoon: ['#c8502e', '#8a8f92', '#f4f4ee'], causeway: ['#fff4e4', '#d8c8b0', '#ff7a8c'], white: ['#ffffff', '#cfd6de', '#ffffff'], dam: ['#cfc8bc', '#a8a196', '#e4ddd0'] }[st] || ['#aaaaaa', '#888888', '#ffffff'];
    const e = hw + 2.4, thick = st === 'viaduct' || st === 'dam' ? 2.2 : st === 'wood' || st === 'red' ? 0.8 : 1.4, stp = 4;
    for (let i = i0 - 4; i < i1 + 4; i += stp) {
      const j = i + stp;
      for (const sd of [-1, 1]) {
        const q = (a, b, c, d, col, gl) => (sd > 0 ? br.quad(a, b, c, d, col, gl) : br.quad(b, a, d, c, col, gl));
        q(W(i, sd * hw, -0.01), W(i, sd * e, -0.01), W(j, sd * e, -0.01), W(j, sd * hw, -0.01), dk[1]);
        q(W(i, sd * e, 0), W(i, sd * e, -thick), W(j, sd * e, -thick), W(j, sd * e, 0), dk[0]);
        const x = sd * (hw + 1.75);
        if (st === 'viaduct' || st === 'ice' || st === 'dam') {
          const hh = (k) => (st === 'ice' ? 0.7 + noise2(k, sd) * 0.5 : 0.95), w = 0.55 * sd, a = hh(i), b = hh(j);
          q(W(i, x, a), W(i, x, 0), W(j, x, 0), W(j, x, b), dk[0]); br.quad(W(i, x, 0), W(i, x, a), W(j, x, b), W(j, x, 0), dk[0]);
          q(W(i, x, a), W(i, x + w, a), W(j, x + w, b), W(j, x, b), dk[2]); q(W(i, x + w, a), W(i, x + w, -0.2), W(j, x + w, -0.2), W(j, x + w, b), dk[1]);
        } else {
          br.bar(W(i, x, -0.1), W(i, x, 1.1), 0.22, dk[0]); br.bar(W(i, x, 1.05), W(j, x, 1.05), 0.2, dk[2], st === 'expressway' ? 1.5 : 0); br.bar(W(i, x, 0.55), W(j, x, 0.55), 0.13, dk[0]);
          if (st === 'red' && i % 12 === 0) br.box(...W(i, x, 1.1), 0.5, 0.5, 0.5, dk[2], { tx: 0.3, tz: 0.3 });
        }
      }
      br.quad(W(j, -e, -thick), W(j, e, -thick), W(i, e, -thick), W(i, -e, -thick), dk[1]);
    }
    const gap = { viaduct: 11, ice: 22, wood: 8, suspension: 1e9, red: 10, steel: 20, expressway: 17, pontoon: 9, causeway: 10, white: 9, dam: 1e9 }[st];
    for (let i = i0 + Math.round(gap / 2); i < i1; i += gap) {
      const c = W(i, 0, -thick), gy = ground.at(c[0], c[2]) - 2, h = c[1] - gy, ry = yawAt(i); if (h < 1.5) continue;
      if (st === 'viaduct') {
        br.box(c[0], gy, c[2], hw * 2 + 1, h - 1, 4.4, dk[0], { ry, tx: 0.93, tz: 0.62 }); br.box(c[0], c[1] - 1.3, c[2], hw * 2 + 2.6, 1.3, 4.6, dk[2], { ry });
        const rr = gap * ds * 0.5;
        for (const sd of [-1, 1]) for (let q = 0; q < 5; q++) { // half arches either side of each pier
          const a0 = (q / 5) * Math.PI / 2, a1 = ((q + 1) / 5) * Math.PI / 2, y = (a) => -thick - rr * 0.72 * (1 - Math.sin(a)), x = (a) => 1.3 + (rr - 1.3) * (1 - Math.cos(a));
          for (const e2 of [-1, 1]) { const T = (xx, yy) => { const t = track.toWorld(i * ds + sd * xx, e2 * (hw + 0.6), yy); return [t.x, t.y, t.z]; }, A = T(x(a0), y(a0)), B = T(x(a1), y(a1)), E = T(x(a1), -thick), D = T(x(a0), -thick); e2 * sd > 0 ? br.quad(D, A, B, E, dk[2]) : br.quad(A, D, E, B, dk[2]); }
        }
      } else if (st === 'pontoon') { for (const sd of [-1, 1]) { const q = W(i, sd * (hw - 1.5), 0), yw = th.water ? th.water.y : gy; br.box(q[0], yw - 1.2, q[2], 5.4, Math.max(1.4, q[1] - thick - yw + 1.2), 7.2, i % 2 ? '#e8502e' : '#f4f4ee', { ry, tx: 0.86, tz: 0.9 }); } }
      else if (st === 'causeway') { for (const sd of [-1, 1]) { const q = W(i, sd * (hw - 1), -thick); br.cyl(q[0], gy, q[2], 1.1, 0.9, q[1] - gy, 8, dk[0]); br.box(q[0], q[1] - 0.9, q[2], 2.8, 0.9, 2.8, dk[1], { ry }); } }
      else if (st === 'ice') br.cyl(c[0], gy, c[2], 9, 6.4, h, 7, dk[1], { jit: 0.4, glow: 0.12 });
      else if (st === 'expressway') { br.box(c[0], gy, c[2], 3.2, h - 1.6, 2.6, dk[1], { ry }); br.box(c[0], c[1] - 1.8, c[2], hw * 1.9, 1.8, 2.8, dk[0], { ry, tx: 1.05 }); br.box(c[0], gy + h * 0.45, c[2], 3.3, 0.2, 2.7, i % 2 ? '#ff2e93' : '#2ee6ff', { ry, glow: 1.6 }); }
      else for (const sd of [-1, 1]) { const q = W(i, sd * (hw - 0.6), -thick); br.bar([q[0], gy, q[2]], q, st === 'steel' ? 1.5 : 0.7, dk[0]); if (sd < 0) { const r = W(i, hw - 0.6, -thick); br.bar([q[0], lerp(gy, q[1], 0.25), q[2]], [r[0], r[1] - 0.6, r[2]], 0.4, dk[1]); } }
    }
    if (st === 'suspension') {
      const H = 34, m = [Math.round(lerp(i0, i1, 0.24)), Math.round(lerp(i0, i1, 0.76))];
      for (const i of m) for (const sd of [-1, 1]) {
        const b = W(i, sd * (hw + 3.4)), gy = ground.at(b[0], b[2]) - 2; br.bar([b[0], gy, b[2]], [b[0], b[1] + H, b[2]], 2.3, dk[2]); br.box(b[0], b[1] + H, b[2], 1.2, 1.6, 1.2, '#ffffff', { glow: 0.8 });
        if (sd > 0) for (const h of [13, 23, H - 1]) over.bar(W(i, -(hw + 3.4), h), W(i, hw + 3.4, h), 1.5, dk[2]);
      }
      const cable = (i) => { const u = (i - i0) / (i1 - i0); if (u < 0.24) return lerp(1, H, Math.pow(u / 0.24, 1.25)); if (u > 0.76) return lerp(1, H, Math.pow((1 - u) / 0.24, 1.25)); const v = (u - 0.5) / 0.26; return 3 + (H - 3) * v * v; };
      for (const sd of [-1, 1]) for (let i = i0; i < i1; i += 4) { const x = sd * (hw + 3.4), j = Math.min(i1, i + 4); br.bar(W(i, x, cable(i)), W(j, x, cable(j)), 0.42, dk[2]); if (cable(i) > 1.6) br.bar(W(i, x), W(i, x, cable(i)), 0.12, '#f1d4cc'); }
    }
    if (st === 'dam') { // one great curved wall, buttressed on the valley side
      const out = ground.rightInside ? -1 : 1, foot = -46;
      for (let i = i0 - 2; i < i1 + 2; i += 6) {
        const j = Math.min(i1 + 2, i + 6); for (const sd of [-1, 1]) { const e2 = sd * (hw + 2.4), lean = sd === out ? 20 : 3; let A = null; for (let q = 0; q <= 6; q++) { const u = q / 6, o = e2 + sd * lean * u * u, B = [W(i, o, -thick + foot * u), W(j, o, -thick + foot * u)]; if (A) sd > 0 ? br.quad(A[0], B[0], B[1], A[1], q % 2 ? dk[0] : dk[1]) : br.quad(A[1], B[1], B[0], A[0], q % 2 ? dk[0] : dk[1]); A = B; } }
        if (((i - i0 + 2) / 6) % 4 === 2) { const e2 = out * (hw + 2.4); br.box(...W(i, e2 + out * 1.4, -thick - 9), 5, 10.4, 3.4, dk[2], { ry: yawAt(i) }); br.box(...W(i, e2 + out * 3.2, -thick - 6), 2.4, 3, 1, '#ffd98a', { ry: yawAt(i), glow: 0.5 }); }
      }
    }
    if (st === 'white') for (const u of [0.3, 0.7]) { const i = Math.round(lerp(i0, i1, u)); for (const sd of [-1, 1]) { const x = sd * (hw + 3), q = W(i, x); br.box(q[0], q[1] - 5, q[2], 1.2, 15, 1.2, '#ffffff', { ry: yawAt(i), tx: 0.8, tz: 0.8 }); const a = W(i, x, 10), k = u < 0.5 ? 1 : -1; br.bar(a, W(i + k * 14, x, 13), 0.5, '#ffffff'); br.bar(W(i + k * 14, x, 13), W(i + k * 16, x, 1), 0.12, '#cfd6de'); br.bar(a, W(i - k * 5, x, 12), 0.9, '#5a6472'); } }
    if (st === 'steel') for (const sd of [-1, 1]) for (let i = i0; i < i1; i += 10) { const x = sd * (hw + 2.9), j = Math.min(i1, i + 10), H = (k) => 13 * Math.sin(Math.PI * clamp((k - i0) / (i1 - i0))) + 0.5; br.bar(W(i, x, H(i)), W(j, x, H(j)), 0.8, dk[2]); br.bar(W(i, x), W(i, x, H(i)), 0.35, dk[0]); br.bar(W(i, x), W(j, x, H(j)), 0.25, dk[0]); }
  }

  // ---- tunnels and the ice cave: an arched lining inside a faceted hill
  const lining = new Geo(12);
  for (const { f, i0, i1 } of ranges) {
    if (f.type !== 'tunnel' && f.type !== 'cave') continue;
    const cave = f.type === 'cave', rw = hw + (cave ? 4.6 : 3), rh = cave ? 15 : 9.5, NA = cave ? 13 : 10, st = f.style, stp = cave ? 4 : 5;
    const inCol = { stone: ['#7d6c72', '#685a64'], rock: ['#5b6070', '#4b5060'], ice: ['#3fa9e6', '#8fdcff'], neon: ['#23234a', '#1b1b3c'], marble: ['#efe9e0', '#d8cfc4'], log: ['#6b4f3c', '#59412f'] }[st] || ['#6a6670', '#5a5660'];
    const arch = (i, k, grow = 0) => {
      const a = (k / NA) * Math.PI; let r = 1 + grow;
      if (cave && k > 0 && k < NA) r *= 1 + (fbm(i * 0.05, k * 0.9 + 3, 3) - 0.4) * 0.42;
      return W(i, -Math.cos(a) * rw * r, Math.max(-0.3, Math.pow(Math.max(0, Math.sin(a)), 0.72) * rh * r) - (k === 0 || k === NA ? 0.3 : 0));
    };
    for (let i = i0; i < i1; i += stp) {
      const j = Math.min(i + stp, i1), q0 = (i - i0) / stp, rib = q0 % 4 < 1;
      for (let k = 0; k < NA; k++) {
        const v = noise2(i * 0.9, k * 1.7); let col = inCol[(k + q0) % 2], gl = 0;
        if (cave) { const edge = Math.min(i - i0, i1 - i) * ds; col = mixHex('#1572c4', '#b5f0ff', clamp(v * 0.8 + (k > 4 && k < 9 ? 0.2 : 0))); gl = 0.34 + 0.3 * v + 0.25 * (1 - clamp(edge / 40)); }
        else if (st === 'neon') { if (k === 2 || k === NA - 3) { col = k === 2 ? '#2ee6ff' : '#ff2e93'; gl = rib ? 1.7 : 0.35; } }
        else if (rib) col = mixHex(inCol[0], '#ffffff', 0.18);
        if (st === 'log' && !rib && (k + q0) % 5 === 0) { col = '#7affd0'; gl = 0.9; }
        lining.quad(arch(i, k), arch(i, k + 1), arch(j, k + 1), arch(j, k), col, gl);
      }
      if (!cave && st !== 'neon' && q0 % 3 === 1) for (const sd of [-1, 1]) lining.bar(W(i, sd * rw * 0.62, rh * 0.8), W(i + 3, sd * rw * 0.62, rh * 0.8), 0.55, '#ffd58a', 2.2);
      if (cave && R() < 0.75) { const k = 3 + Math.floor(R() * (NA - 5)), q = arch(i, k), l = 1.5 + R() * 3.6; if (q[1] - l > sm(i).pos.y + 6.5) lining.cyl(q[0], q[1] + 0.6, q[2], 0.7, 0, -l - 0.6, 5, '#c8f4ff', { glow: 0.5 }); }
    }
    if (st === 'neon') {
      for (const i of [i0, i1]) for (let k = 0; k < NA; k++) over.bar(arch(i, k), arch(i, k + 1), 0.9, k % 2 ? '#ff2e93' : '#2ee6ff', 1.7);
      for (let i = i0; i < i1; i += 6) { const j = Math.min(i1, i + 6); for (let k = 0; k < NA; k++) over.quad(arch(j, k, 0.1), arch(j, k + 1, 0.1), arch(i, k + 1, 0.1), arch(i, k, 0.1), '#24244a'); }
      continue;
    }
    // hill over the top: lofted cross-sections whose feet sit in the terrain
    const NO = 14, span = 58, topH = cave ? 34 : 36, core = 0.34;
    const sec = (i) => {
      const u = (i - i0) / (i1 - i0), yr = sm(i).pos.y, O = [];
      for (let k = 0; k <= NO; k++) {
        const v = (k / NO) * 2 - 1, m = Math.abs(v), d = Math.sign(v) * (m < core ? (m / core) * (rw + 2.5) : lerp(rw + 2.5, span, (m - core) / (1 - core)));
        const q = W(i, d), gy = Math.min(ground.at(q[0], q[2]), yr + 40) - 1.5, dome = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(d) / span, 1.7)), 0.8);
        let y = yr + topH * dome * (0.72 + 0.6 * noise2(i * 0.06 + 4, k * 0.8)) * (0.62 + 0.38 * Math.sin(Math.PI * clamp(u)));
        if (Math.abs(d) < rw + 3) y = Math.max(y, yr + rh * 1.18 + 1.6);
        q[1] = k === 0 || k === NO ? gy : Math.max(gy, y); O.push(q);
      }
      return O;
    };
    const pal = cave ? ['#f4fbff', '#bfe6f7', '#7cc8ee'] : { alps: ['#fff0ea', '#8d7a86', '#6f6072'], summit: ['#ffffff', '#9a93b4', '#7a7498'], dam: ['#b8913f', '#8f8880', '#78716c'], stormpeak: ['#5f7a52', '#4b515c', '#3a404a'], quarry: ['#f4eee6', '#e2d9ce', '#cfc3b6'], glow: ['#2a5a48', '#4a3a30', '#3a2e28'] }[theme] || ['#6d8a6c', '#6b7180', '#565c6c'];
    over.vary = 0.14;
    const face = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, ny = Math.abs(Y) / (Math.hypot(X, Y, Z) || 1); over.tri(a, b, c, ny > 0.74 ? pal[0] : ny > 0.45 ? pal[1] : pal[2], cave ? 0.06 : 0); };
    let A = sec(i0);
    for (let i = i0; i < i1; i += 9) { const j = Math.min(i1, i + 9), B = sec(j); for (let k = 0; k < NO; k++) { if ((k + i) % 2) { face(A[k], A[k + 1], B[k]); face(A[k + 1], B[k + 1], B[k]); } else { face(A[k], A[k + 1], B[k + 1]); face(A[k], B[k + 1], B[k]); } } A = B; }
    // portals: a wall from the arch out to the hill outline
    const mix3 = (a, b, g) => [lerp(a[0], b[0], g), lerp(a[1], b[1], g), lerp(a[2], b[2], g)];
    for (const [i, s] of [[i0, 1], [i1, -1]]) {
      const O = sec(i), c1 = cave ? '#9fdcf6' : pal[1], q = (a, b, c, d, col) => (s > 0 ? over.quad(b, a, d, c, col) : over.quad(a, b, c, d, col)), yr = sm(i).pos.y, M = 28;
      const outAt = (t) => { const x = t * NO, k = Math.min(NO - 1, Math.floor(x)); return mix3(O[k], O[k + 1], x - k); }, inAt = (t) => { const x = t * NA, k = Math.min(NA - 1, Math.floor(x)); return mix3(arch(i, k), arch(i, k + 1), x - k); };
      const tm = (m) => 0.33 + (m / M) * 0.34, foot = (P) => [P[0], Math.min(P[1], yr - 1.5), P[2]];
      for (let m = 0; m < M; m++) q(inAt(m / M), inAt((m + 1) / M), outAt(tm(m + 1)), outAt(tm(m)), c1);
      for (let m = 0; m < 5; m++) { const l0 = outAt(0.33 * (m / 5)), l1 = outAt(0.33 * ((m + 1) / 5)), r0 = outAt(1 - 0.33 * (m / 5)), r1 = outAt(1 - 0.33 * ((m + 1) / 5)); q(foot(l0), foot(l1), l1, l0, c1); q(foot(r1), foot(r0), r0, r1, c1); }
      q(foot(outAt(0.33)), foot(inAt(0)), inAt(0), outAt(0.33), c1); q(foot(inAt(1)), foot(outAt(0.67)), outAt(0.67), inAt(1), c1);
      if (!cave) for (let k = 0; k < NA; k++) { // dressed stone ring
        const t = sm(i).tangent, fwd = (P) => [P[0] - t.x * 0.5 * s, P[1], P[2] - t.z * 0.5 * s];
        q(fwd(arch(i, k)), fwd(arch(i, k + 1)), fwd(arch(i, k + 1, 0.14)), fwd(arch(i, k, 0.14)), k % 2 ? '#e8dccb' : '#cdbdae');
      }
    }
    over.vary = 0;
  }

  // ---- canyon and ice cuts: walls either side
  for (const { f, i0, i1 } of ranges) {
    if (f.type !== 'canyon') continue;
    const ice = f.style === 'ice', st = 6, pal = f.style === 'marble' ? ['#fbf7f0', '#ece4d8', '#ffffff', '#ddd2c4', '#f4eee4'] : theme === 'icefall' ? ['#a58cf0', '#7fb8f4', '#c8b4ff', '#6a8ae8', '#d8ecff'] : ice ? ['#8fd6f5', '#62bbe9', '#a9e3fb', '#4ba3dc', '#c6effd'] : th.strata;
    const lv = ice ? [[8, -1], [9.2, 0.3], [9.8, 0.62], [12, 0.9], [15, 1], [30, 0.86], [46, 0]] : f.style === 'marble' ? [[8, -1], [8.4, 0.24], [13, 0.25], [13.4, 0.5], [19, 0.51], [19.4, 0.76], [26, 0.77], [26.4, 1], [40, 1], [54, 0]] : [[8, -1], [9.5, 0.22], [12.5, 0.26], [13.5, 0.55], [17, 0.6], [18, 1], [34, 1.02], [52, 0]];
    over.vary = 0.1;
    for (const sd of [-1, 1]) {
      const sec = (i) => {
        const en = Math.pow(Math.max(0, Math.sin(Math.PI * clamp((i - i0) / (i1 - i0)))), 0.35), H = (ice ? 25 : 44) * en * (0.62 + 0.75 * noise2(i * 0.045, sd * 7 + 20)) + 0.5, y0 = sm(i).pos.y;
        return lv.map(([d, h], k) => {
          const w = k ? noise2(i * 0.23, k * 2.3 + sd * 9 + 30) * (ice ? 3.4 : 3) : 0, q = W(i, sd * (hw + d + (1 - en) * 5 + w));
          q[1] = h < 0 ? y0 - 2 : h === 0 ? Math.min(y0 + H * 0.4, ground.at(q[0], q[2])) - 2 : y0 + H * h * (0.92 + 0.16 * noise2(i * 0.4, k + 11)); return q;
        });
      };
      let A = sec(i0);
      for (let i = i0; i < i1; i += st) {
        const j = Math.min(i1, i + st), B = sec(j);
        for (let k = 0; k < lv.length - 1; k++) {
          const top = k >= lv.length - 3, col = top ? (ice ? '#f6fcff' : p.ground) : pal[(k * 2 + (ice ? Math.floor(noise2(i * 0.3, k) * 5) : 0)) % pal.length], gl = ice && !top ? 0.16 : 0;
          if (sd > 0) over.tri(A[k], B[k + 1], B[k], col, gl).tri(A[k], A[k + 1], B[k + 1], col, gl); else over.tri(A[k], B[k], B[k + 1], col, gl).tri(A[k], B[k + 1], A[k + 1], col, gl);
        }
        A = B;
      }
    }
    over.vary = 0;
  }

  // ---- start gantry
  const ga = new Geo(14);
  {
    const i = Math.round(4 / ds), s = sm(i), ry = yawAt(i), e = hw + 7.6, night = th.night ? 1.3 : 0.35, rx = s.right, tx = s.tangent;
    for (const sd of [-1, 1]) { const q = W(i, sd * e, -0.6); ga.box(q[0], q[1], q[2], 1.5, 10.4, 1.5, '#2b2550', { ry, tx: 0.75, tz: 0.75 }); for (let k = 0; k < 4; k++) ga.box(q[0], q[1] + 1.4 + k * 2, q[2], 1.6, 0.5, 1.6, p.accent, { ry, glow: night }); }
    const c = W(i, 0, 8.2); ga.box(c[0], c[1], c[2], e * 2 + 2.2, 2.6, 1.3, '#2b2550', { ry, bottom: true }); ga.box(c[0], c[1] + 2.6, c[2], e * 2 + 2.6, 0.3, 1.6, p.accent, { ry, glow: night });
    const w = (2 * e - 2) / 26;
    for (let r = 0; r < 2; r++) for (let q = 0; q < 26; q++) if ((q + r) % 2) for (const [f, z] of [[-1, -0.68], [1, 0.68]]) {
      const d = -e + 1 + q * w, P = (dd, y) => [c[0] + rx.x * dd + tx.x * z, c[1] + y, c[2] + rx.z * dd + tx.z * z], a = P(d, 0.55 + r * 0.75), b = P(d + w, 0.55 + r * 0.75), b2 = P(d + w, 1.3 + r * 0.75), a2 = P(d, 1.3 + r * 0.75);
      f < 0 ? ga.quad(a, b, b2, a2, '#ffffff', night * 0.5) : ga.quad(b, a, a2, b2, '#ffffff', night * 0.5);
    }
  }
  // ---- chevron boards on the outside of corners
  let last = -99;
  for (let i = 0; i < n; i += 3) {
    const s = S[i], k = s.curvature; if (Math.abs(k) < 0.0068 || F(i) || i - last < 13) continue;
    const sd = k > 0 ? -1 : 1, dir = -sd, q = W(i, sd * (hw + 8.2)), ry = yawAt(i), w = 1.5; if (cutHere(q[0], q[2], 3)) continue; last = i; // right turn: the outside is on the left
    bar.bar([q[0], q[1] - 1, q[2]], [q[0], q[1] + 1, q[2]], 0.2, '#5a5668'); bar.box(q[0], q[1] + 0.9, q[2], w * 2, 2, 0.2, p.accent, { ry, glow: 0.35, bottom: true });
    const P = (x, y) => [q[0] + s.right.x * x - s.tangent.x * 0.14, q[1] + 0.9 + y, q[2] + s.right.z * x - s.tangent.z * 0.14];
    for (const o of [-0.55, 0.35]) {
      const a = P((o - 0.3) * dir, 0.25), b = P((o + 0.25) * dir, 0.25), c = P((o + 0.75) * dir, 1), d = P((o + 0.2) * dir, 1), e = P((o + 0.25) * dir, 1.75), g = P((o - 0.3) * dir, 1.75);
      if (dir > 0) bar.quad(a, b, c, d, '#ffffff', 0.6).quad(d, c, e, g, '#ffffff', 0.6); else bar.quad(b, a, d, c, '#ffffff', 0.6).quad(c, d, g, e, '#ffffff', 0.6);
    }
  }
  add(ga, mats.prop, 'over:gantry', true);
  add(bar, mats.barrier, 'barrier', false);
  add(br, mats.prop2, 'bridge', true);
  add(lining, mats.lining, 'over:lining', false);
  add(over, mats.prop2, 'over:rock', true);
  return group;
}
