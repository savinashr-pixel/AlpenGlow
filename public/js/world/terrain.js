// Terrain height grid fitted to the road, the terrain mesh, and water.
//
// Why the ground can never cover the road: every grid vertex within CLEAR metres of any road sample is held below
// the lowest road edge among those samples. CLEAR exceeds half the road, plus shoulder, plus one cell diagonal, so all
// corners of any triangle that touches the road are below it.
import * as THREE from 'three';
import { C, SKY_GLSL, clamp, lerp, smooth, noise2, fbm, ridged, hashStr } from './util.js';

const CELL = 11, MARGIN = 430, REACH = 250;
const BRIDGE_DEPTH = { viaduct: 36, ice: 34, wood: 9, suspension: 34, red: 9, steel: 26, expressway: 13, pontoon: 9, causeway: 9, white: 7, dam: 42 };

export function featureAt(def, t) {
  for (const f of def.features || []) if (t >= f.from && t <= f.to) return f;
  return null;
}

export class Ground {
  constructor(track, th) {
    const def = track.def, S = track.samples, L = th.land, W = th.water;
    this.track = track; this.th = th; this.def = def;
    const hw = track.width / 2; this.hw = hw;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const s of S) { x0 = Math.min(x0, s.pos.x); x1 = Math.max(x1, s.pos.x); z0 = Math.min(z0, s.pos.z); z1 = Math.max(z1, s.pos.z); }
    this.centre = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    x0 -= MARGIN; z0 -= MARGIN; x1 += MARGIN; z1 += MARGIN;
    const nx = Math.ceil((x1 - x0) / CELL) + 1, nz = Math.ceil((z1 - z0) / CELL) + 1, N = nx * nz;
    Object.assign(this, { x0, z0, nx, nz });
    const H = this.h = new Float32Array(N), D = this.dist = new Float32Array(N).fill(1e9);
    const near = this.near = new Int32Array(N).fill(-1), ws = new Float32Array(N), wy = new Float32Array(N), cap = new Float32Array(N).fill(1e9);
    const CLEAR = this.clear = hw + 6 + CELL * 1.4143 + 1;
    const step = 2, n = S.length;
    this.feat = S.map((s) => featureAt(def, s.s / track.length));
    for (let i = 0; i < n; i += step) {
      const p = S[i].pos, f = this.feat[i], bridge = f && f.type === 'bridge';
      const edge = p.y - Math.abs(S[i].right.y) * (hw + 6) - (bridge ? 3 : 0.35);
      const a0 = Math.max(0, Math.floor((p.x - REACH - x0) / CELL)), a1 = Math.min(nx - 1, Math.ceil((p.x + REACH - x0) / CELL));
      const b0 = Math.max(0, Math.floor((p.z - REACH - z0) / CELL)), b1 = Math.min(nz - 1, Math.ceil((p.z + REACH - z0) / CELL));
      for (let b = b0; b <= b1; b++) {
        const dz = z0 + b * CELL - p.z;
        for (let a = a0; a <= a1; a++) {
          const dx = x0 + a * CELL - p.x, d2 = dx * dx + dz * dz; if (d2 > REACH * REACH) continue;
          const k = b * nx + a, d = Math.sqrt(d2), w = 1 / (d2 * d2 * 0.0001 + d2 + 40);
          ws[k] += w; wy[k] += w * p.y;
          if (d < D[k]) { D[k] = d; near[k] = i; }
          if (d < CLEAR && edge < cap[k]) cap[k] = edge;
        }
      }
    }
    // shortcuts shape the ground like the road does: the land rises to meet them and stays below their surface
    this.cuts = (track.shortcuts || []).map((c) => ({ c, w: c.width / 2, pts: c.path.samples.filter((q) => q.s >= -1 && q.s <= c.length + 1) }));
    const sd = this.sd = new Float32Array(N).fill(1e9);
    for (const { w, pts } of this.cuts) for (let i = 0; i < pts.length; i += 2) {
      const p = pts[i].pos, R = 120, edge = p.y - Math.abs(pts[i].right.y) * w - 0.3;
      const a0 = Math.max(0, Math.floor((p.x - R - x0) / CELL)), a1 = Math.min(nx - 1, Math.ceil((p.x + R - x0) / CELL)), b0 = Math.max(0, Math.floor((p.z - R - z0) / CELL)), b1 = Math.min(nz - 1, Math.ceil((p.z + R - z0) / CELL));
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
        const dx = x0 + a * CELL - p.x, dz = z0 + b * CELL - p.z, d2 = dx * dx + dz * dz; if (d2 > R * R) continue; const k = b * nx + a, d = Math.sqrt(d2), v = 1 / (d2 * d2 * 0.0004 + d2 + 25);
        ws[k] += v; wy[k] += v * p.y; if (d < sd[k]) sd[k] = d; if (d < w + 2 + CELL * 1.4143 + 1 && edge < cap[k]) cap[k] = edge;
      }
    }
    // coarse outline for inside/outside
    const poly = []; for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 110))) poly.push([S[i].pos.x, S[i].pos.z]);
    const inside = (x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    this.inside = inside;
    let area = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) area += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    this.rightInside = area > 0; // seen from above x is right and z is down, so positive area is a clockwise lap
    const seed = (hashStr(def.id) % 1000) * 0.37; this.seed = seed;
    const far = 0.0009;
    this.lava = W && W.lava ? new Float32Array(N) : null; // vein depth 0..1
    this.crev = L.crevasse ? new Float32Array(N) : null;
    for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
      const k = b * nx + a, x = x0 + a * CELL, z = z0 + b * CELL, d = Math.min(D[k], sd[k] + hw + 4, 400), r = Math.max(0, d - hw - 8);
      const i = near[k];
      const fl = far * (1 + (L.fall || 0) * smooth(20, 120, d)), base = (wy[k] + fl * L.base) / (ws[k] + fl);
      let isIn;
      if (i >= 0 && d < 60) { const s = S[i], side = (x - s.pos.x) * s.right.x + (z - s.pos.z) * s.right.z; isIn = side > 0 === this.rightInside; } else isIn = inside(x, z);
      const ramp = smooth(L.near, L.far, r);
      let big;
      if (L.mesa) { const m = fbm(x * L.freq + seed, z * L.freq + seed, 3); big = L.amp * (smooth(0.5, 0.535, m) * 0.55 + smooth(0.6, 0.63, m) * 0.45); }
      else big = L.amp * lerp(fbm(x * L.freq + seed, z * L.freq + seed, 4), ridged(x * L.freq + seed, z * L.freq + seed, 4), L.ridge) * 1.5;
      const amp = isIn ? (L.inside ?? 1) : (L.outside ?? 1);
      let h = base + ramp * big * amp + (L.flat ? 0 : smooth(0, 40, r) * (fbm(x * L.hillFreq + 9 + seed, z * L.hillFreq, 2) - 0.42) * L.hill * 2);
      if (L.terrace) { const q = h / 3.4, fl = Math.floor(q), fr = q - fl; h = lerp(h, (fl + smooth(0.68, 1, fr)) * 3.4, smooth(6, 40, r)); }
      if (this.crev) { // long cracks in the ice
        const c = Math.abs(noise2(x * 0.011 + z * 0.004 + seed, z * 0.02 - x * 0.006) - 0.5);
        if (c < 0.035 && r > 9) { h -= 15 * (1 - c / 0.035) * smooth(9, 22, r); this.crev[k] = (1 - c / 0.035) * smooth(9, 20, r); }
      }
      if (this.lava) {
        const c = Math.abs(noise2(x * 0.0062 + seed, z * 0.0062 + 5) - 0.5);
        if (c < 0.065 && r > 8) { h -= 7 * (1 - c / 0.065) * smooth(8, 24, r); this.lava[k] = (1 - c / 0.065) * smooth(9, 20, r); }
      }
      if (W) {
        const wob = (noise2(x * 0.02, z * 0.02) - 0.5) * 26;
        if ((W.mode === 'inside' && isIn) || (W.mode === 'outside' && !isIn)) h = lerp(h, W.y - 9, smooth(0, 42, d - hw - W.from - wob));
        else if (W.mode === 'floes') { const v = fbm(x * 0.011 + seed, z * 0.011 + 3, 2); h = lerp(h, v > 0.56 ? W.y + 1.6 + (v - 0.56) * 26 : W.y - 7, smooth(0, 14, d - hw - W.from - wob * 0.3)); }
        else if (W.mode === 'islands') { const v = fbm(x * 0.0085 + seed, z * 0.0085 + 3, 2); h = lerp(h, v > 0.6 ? W.y + 1 + (v - 0.6) * 60 : W.y - 7, smooth(0, 34, d - hw - W.from - wob)); }
        else if (W.mode === 'canals') { if ((a % 12 === 4 || b % 17 === 6) && r > 3) h = W.y - 3; }
        else if (W.mode === 'south') h = lerp(L.base, -6, smooth(0, 14, -z - 38));
        else if (W.mode === 'all') h = W.y - 0.45;
      }
      const f = i >= 0 ? this.feat[i] : null;
      if (f && f.type === 'bridge') {
        const u = (S[i].s / track.length - f.from) / (f.to - f.from), v = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.6);
        const city = f.style === 'expressway', bed = city ? L.base : Math.max(S[i].pos.y - (BRIDGE_DEPTH[f.style] || 14), W && !W.lava && !(f.style === 'dam' && !isIn) ? W.y - 9 : -60);
        h = lerp(h, Math.min(h, bed), v * (city ? 1 : 1 - smooth(110, 240, d)));
        if (this.lava) this.lava[k] = Math.max(this.lava[k], smooth(0.5, 0.9, v) * (1 - smooth(120, 230, d)));
      }
      if (L.steps && !(f && f.type === 'bridge')) h = lerp(h, Math.round(h / L.steps) * L.steps, smooth(4, 18, r));
      const eb = Math.min(a, b, nx - 1 - a, nz - 1 - b) * CELL; // sink the rim under the horizon range
      if (!(W && (W.mode === 'all' || W.mode === 'floes' || W.mode === 'islands')) && !L.flat) h = lerp(Math.min(h, -34), h, smooth(0, 120, eb));
      H[k] = Math.min(h, cap[k]);
    }
  }

  // exact height of the terrain mesh
  at(x, z) {
    const { nx, nz, h } = this, u = clamp((x - this.x0) / CELL, 0, nx - 1.001), v = clamp((z - this.z0) / CELL, 0, nz - 1.001);
    const a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b, k = b * nx + a;
    const A = h[k], B = h[k + 1], E = h[k + nx], D = h[k + nx + 1];
    if ((a + b) % 2) return f + g < 1 ? A + (B - A) * f + (E - A) * g : D + (E - D) * (1 - f) + (B - D) * (1 - g);
    return f > g ? A + (B - A) * f + (D - B) * g : A + (E - A) * g + (D - E) * f;
  }
  slope(x, z) { return Math.hypot(this.at(x + 5, z) - this.at(x - 5, z), this.at(x, z + 5) - this.at(x, z - 5)) / 10; }
  cell(x, z) { return clamp(Math.round((z - this.z0) / CELL), 0, this.nz - 1) * this.nx + clamp(Math.round((x - this.x0) / CELL), 0, this.nx - 1); }
  // horizontal distance to the nearest centre line, any part of the lap
  roadDist(x, z) {
    const k = this.cell(x, z), i = this.near[k]; if (i < 0) return 400;
    const S = this.track.samples, n = S.length; let best = 1e9;
    for (let o = -14; o <= 14; o += 2) { const p = S[(i + o + n) % n].pos, d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) best = d; }
    return Math.min(Math.sqrt(best), this.dist[k] + CELL, this.cuts.length && this.sd[k] < 60 ? this.cutDist(x, z) + this.hw - 1 : 1e9);
  }
  // distance to the centre line of the nearest shortcut, and its height there (cutY)
  cutDist(x, z) { let m = 1e9; for (const { w, pts } of this.cuts) for (let i = 0; i < pts.length; i += 2) { const p = pts[i].pos, d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < m) { m = d; this.cutY = p.y; this.cutW = w; } } return Math.sqrt(m); }
  nearest(x, z) { return this.near[this.cell(x, z)]; }

  // tiles > 0 cuts the mesh into squares of that many cells, so a phone only draws those in view
  buildMesh(mat, tiles = 0) {
    const { nx, nz, h, x0, z0, th, def, seed } = this, p = def.palette, W = th.water;
    const nT = (nx - 1) * (nz - 1) * 2, pos = new Float32Array(nT * 9), nor = new Float32Array(nT * 9), col = new Float32Array(nT * 9), glow = new Float32Array(nT * 3);
    const g0 = C(p.ground), g1 = C(p.groundAlt), rk = C(th.rock), rk2 = rk.clone().multiplyScalar(0.72), sn = C(th.snowCol || '#ffffff');
    const strata = th.strata && th.strata.map(C), shore = W && C(W.shallow).clone().lerp(C(W.ice ? '#e4f2ff' : '#e8dcc0'), 0.62);
    const vein = this.lava || this.crev;
    const t = new THREE.Color(); let o = 0;
    const tri = (xa, ya, za, xb, yb, zb, xc, yc, zc, ka, kb, kc) => {
      const ux = xb - xa, uy = yb - ya, uz = zb - za, vx = xc - xa, vy = yc - ya, vz = zc - za;
      let X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx; const l = Math.hypot(X, Y, Z) || 1; X /= l; Y /= l; Z /= l;
      const mx = (xa + xb + xc) / 3, my = (ya + yb + yc) / 3, mz = (za + zb + zc) / 3;
      const v = noise2(mx * 0.021 + seed, mz * 0.021), j = noise2(mx * 0.63, mz * 0.71);
      t.copy(g0).lerp(g1, smooth(0.25, 0.75, v * 0.75 + j * 0.25));
      if (strata) { const s = Math.min(1, (1 - Y) * 2.6); if (s > 0.18) t.lerp(strata[Math.abs(Math.floor(my / 5.5 + v * 1.4)) % strata.length], clamp(s * 1.6)); }
      else if (th.stripes && Y > 0.97 && my > W.y) { const f = Math.floor((mx - x0) / CELL / 12 - 4 / 12), q = Math.floor((mz - z0) / CELL); if ((f * 7 + Math.floor((q - 6) / 17) * 5 + 90) % 3) t.copy(C(th.stripes[(q * 3 + f * 5 + 400) % th.stripes.length])); } // flower fields: one colour per row of cells
      else t.lerp(j > 0.5 ? rk : rk2, smooth(th.rockSlope + 0.08, th.rockSlope - 0.12, Y));
      if (th.land.snowline) t.lerp(sn, smooth(th.land.snowline - 8, th.land.snowline + 12, my + (v - 0.5) * 30) * smooth(0.45, 0.7, Y));
      if (W && !W.lava && !th.wet && W.mode !== 'all' && my < W.y + 2.6) t.lerp(shore, smooth(W.y + 2.6, W.y + 0.6, my));
      const sh = 0.93 + j * 0.14, q = o * 9;
      pos[q] = xa; pos[q + 1] = ya; pos[q + 2] = za; pos[q + 3] = xb; pos[q + 4] = yb; pos[q + 5] = zb; pos[q + 6] = xc; pos[q + 7] = yc; pos[q + 8] = zc;
      for (let e = 0; e < 3; e++) { nor[q + e * 3] = X; nor[q + e * 3 + 1] = Y; nor[q + e * 3 + 2] = Z; col[q + e * 3] = t.r * sh; col[q + e * 3 + 1] = t.g * sh; col[q + e * 3 + 2] = t.b * sh; }
      if (vein) { glow[o * 3] = vein[ka]; glow[o * 3 + 1] = vein[kb]; glow[o * 3 + 2] = vein[kc]; }
      o++;
    };
    for (let b = 0; b < nz - 1; b++) for (let a = 0; a < nx - 1; a++) {
      const k = b * nx + a, X = x0 + a * CELL, Z = z0 + b * CELL, X1 = X + CELL, Z1 = Z + CELL, A = h[k], B = h[k + 1], E = h[k + nx], D = h[k + nx + 1];
      if ((a + b) % 2) { tri(X, A, Z, X, E, Z1, X1, B, Z, k, k + nx, k + 1); tri(X1, B, Z, X, E, Z1, X1, D, Z1, k + 1, k + nx, k + nx + 1); }
      else { tri(X, A, Z, X1, D, Z1, X1, B, Z, k, k + nx + 1, k + 1); tri(X, A, Z, X, E, Z1, X1, D, Z1, k, k + nx, k + nx + 1); }
    }
    if (tiles) {
      const group = new THREE.Group(), cells = new Map(); group.name = 'terrain'; for (let i = 0, b = 0; b < nz - 1; b++) for (let a = 0; a < nx - 1; a++, i += 2) { const k = Math.floor(a / tiles) + Math.floor(b / tiles) * 1000; (cells.get(k) || cells.set(k, []).get(k)).push(i, i + 1); }
      for (const L of cells.values()) { const g = new THREE.BufferGeometry(); for (const [n, src, sz] of [['position', pos, 9], ['normal', nor, 9], ['color', col, 9], ['glow', glow, 3]]) { const out = new Float32Array(L.length * sz); L.forEach((t, j) => out.set(src.subarray(t * sz, t * sz + sz), j * sz)); g.setAttribute(n, new THREE.BufferAttribute(out, sz / 3)); } g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.name = 'terrain'; m.matrixAutoUpdate = false; group.add(m); }
      return group;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = 'terrain'; m.receiveShadow = true; m.matrixAutoUpdate = false;
    return m;
  }

  // Water covers only cells that dip below the surface; per-vertex depth drives colour and shore foam.
  buildWater(U) {
    const W = this.th.water; if (!W || W.lava) return null;
    const { nx, nz, h, x0, z0 } = this, pos = [], dep = [], y = W.y;
    const push = (a, b) => { pos.push(x0 + a * CELL, y, z0 + b * CELL); dep.push(y - h[b * nx + a]); };
    for (let b = 0; b < nz - 1; b++) for (let a = 0; a < nx - 1; a++) {
      const k = b * nx + a; if (Math.min(h[k], h[k + 1], h[k + nx], h[k + nx + 1]) > y || (W.only && !this.inside(x0 + a * CELL, z0 + b * CELL))) continue;
      push(a, b); push(a, b + 1); push(a + 1, b); push(a + 1, b); push(a, b + 1); push(a + 1, b + 1);
    }
    if (W.mode === 'outside' || W.mode === 'south' || W.mode === 'all' || W.mode === 'floes' || W.mode === 'islands' || W.cloud) { // open sea beyond the grid
      const X0 = x0, Z0 = z0, X1 = x0 + (nx - 1) * CELL, Z1 = z0 + (nz - 1) * CELL, F = 2600;
      const rect = (a, b, c, d) => { if (W.mode === 'south' && d > Z0) return; for (const q of [[a, b], [a, d], [c, b], [c, b], [a, d], [c, d]]) { pos.push(q[0], y, q[1]); dep.push(9); } };
      rect(X0 - F, Z0 - F, X1 + F, Z0); rect(X0 - F, Z1, X1 + F, Z1 + F); rect(X0 - F, Z0, X0, Z1); rect(X1, Z0, X1 + F, Z1);
    }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('depth', new THREE.BufferAttribute(new Float32Array(dep), 1)); g.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({
      transparent: !!(W.mirror || W.cloud), defines: { CLOUD: W.cloud ? 1 : 0, ICE: W.ice ? 1 : 0, MIRROR: W.mirror ? 1 : 0, CITY: this.def.theme === 'city' ? 1 : 0 },
      uniforms: { ...U, uDeep: { value: C(W.deep).clone() }, uShal: { value: C(W.shallow).clone() }, uFoam: { value: C(W.foam).clone() } },
      vertexShader: 'attribute float depth; varying float vD; varying vec3 vP; void main(){ vD = depth; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        precision highp float; varying float vD; varying vec3 vP; uniform float uTime, uFogMax; uniform vec2 uFogNF; uniform vec3 uDeep, uShal, uFoam;
        ${SKY_GLSL}
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec3 v = normalize(vP - cameraPosition); float dist = length(vP - cameraPosition);
          float far = smoothstep(500.0, 60.0, dist);
          #if CLOUD
            vec2 q = vP.xz * 0.006 + uTime * 0.012; float n = vn(q) * 0.55 + vn(q * 2.3 + 4.0) * 0.28 + vn(q * 5.1 - uTime * 0.03) * 0.17;
            float n2 = vn(q + uSunDir.xz * 0.35) * 0.55 + vn((q + uSunDir.xz * 0.35) * 2.3 + 4.0) * 0.28 + 0.085; float lit = clamp(0.5 + (n - n2) * 2.6, 0.0, 1.0);
            vec3 c = mix(uDeep, uShal, smoothstep(0.15, 0.55, lit)); c = mix(c, uFoam, smoothstep(0.5, 0.95, lit)); c += uSunCol * 0.18 * pow(max(dot(v, uSunDir), 0.0), 6.0);
          #elif ICE
            vec3 R = reflect(v, vec3(0.0, 1.0, 0.0));
            vec3 c = mix(uShal, uDeep, smoothstep(0.0, 7.0, vD + vn(vP.xz * 0.05) * 4.0 - 2.0));
            float cr = abs(vn(vP.xz * 0.09) - 0.5); float cr2 = abs(vn(vP.zx * 0.23 + 7.0) - 0.5);
            c = mix(c, uFoam, smoothstep(0.022, 0.0, cr) * 0.8 + smoothstep(0.02, 0.0, cr2) * 0.35 * far);
            c = mix(c, uFoam * 0.9, smoothstep(0.55, 0.75, vn(vP.xz * 0.018)) * 0.6);
            vec3 sk = skyBase(normalize(vec3(R.x, max(R.y, 0.02), R.z)));
            sk += vec3(0.10, 0.65, 0.42) * smoothstep(0.1, 0.35, R.y) * smoothstep(0.75, 0.4, R.y) * (0.4 + 0.6 * vn(vec2(atan(R.z, R.x) * 9.0, uTime * 0.2)));
            c = mix(c, sk, 0.15 + 0.75 * pow(1.0 - max(-v.y, 0.0), 3.0));
          #elif MIRROR
            vec2 q = vP.xz * 0.35; vec3 N = normalize(vec3((vn(q + uTime * 0.3) - 0.5) * 0.02, 1.0, (vn(q.yx - uTime * 0.25) - 0.5) * 0.02));
            vec3 R = reflect(v, N); vec3 sk = skyBase(vec3(R.x, abs(R.y), R.z));
            float cellA = min(abs(vn(vP.xz * 0.11) - 0.5), abs(vn(vP.zx * 0.13 + 4.0) - 0.5));
            vec3 c = mix(sk * 0.97, uFoam * (0.35 + 0.65 * uHor), smoothstep(0.03, 0.0, cellA) * far * 0.4);
            c = mix(c, uShal, 0.10);
          #else
            vec2 q = vP.xz * 0.16; vec2 cell = floor(q + 0.6 * vec2(sin(q.y + uTime * 0.5), cos(q.x * 0.9 + uTime * 0.4)));
            float a = h21(cell), b = h21(cell + 9.1);
            vec3 N = normalize(vec3(sin(a * 6.28 + uTime * 0.9) * 0.10, 1.0, cos(b * 6.28 + uTime * 0.8) * 0.10)); N = normalize(mix(vec3(0.0, 1.0, 0.0), N, 0.12 + 0.88 * smoothstep(320.0, 30.0, dist)));
            vec3 R = reflect(v, N); R.y = abs(R.y);
            vec3 c = mix(uShal, uDeep, smoothstep(0.0, 8.0, vD)); c *= 0.92 + 0.16 * a * far;
            float fr = 0.06 + 0.8 * pow(1.0 - max(dot(-v, N), 0.0), 4.0); c = mix(c, skyBase(R), clamp(fr, 0.0, 0.85));
            c += uSunCol * uGlow * pow(max(dot(R, uSunDir), 0.0), 90.0) * 1.3;
            #if CITY
              float col = floor(vP.x / 26.0); vec3 neon = 0.5 + 0.5 * cos(6.28 * (h21(vec2(col, 2.0)) + vec3(0.0, 0.33, 0.6)));
              c += neon * neon * smoothstep(0.5, 0.0, abs(fract(vP.x / 26.0) - 0.5) + 0.15 * a) * 0.5 * smoothstep(-520.0, -60.0, vP.z);
            #endif
            float f = vD + sin(uTime * 0.9 + vP.x * 0.12 + vP.z * 0.09) * 0.5 + (a - 0.5) * 0.7;
            c = mix(c, uFoam, (1.0 - smoothstep(0.5, 0.9, f)) * 0.85); c = mix(c, uFoam, smoothstep(0.35, 0.0, abs(f - 2.1)) * 0.3);
          #endif
          c = mix(c, skyBase(normalize(vec3(v.x, 0.0, v.z))), smoothstep(uFogNF.x, uFogNF.y, dist) * uFogMax);
          gl_FragColor = vec4(c, 1.0);
          #if MIRROR
            gl_FragColor.a = mix(0.62, 0.8, smoothstep(0.0, 0.4, -v.y));
          #endif
          #if CLOUD
            gl_FragColor.a = smoothstep(0.0, 9.0, vD + vn(vP.xz * 0.05 + uTime * 0.05) * 5.0 - 2.0);
          #endif
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(g, mat); m.name = 'water'; m.matrixAutoUpdate = false; m.renderOrder = W.mirror ? 2 : 0;
    return m;
  }
}
