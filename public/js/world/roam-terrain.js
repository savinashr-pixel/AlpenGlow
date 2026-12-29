// Valmora's ground: a quadtree of tiles, all 32 x 32 quads, from 8 m triangles underfoot to 128 m ones on the skyline. Every vertex knows its
// height in the next coarser level and slides to it with distance, so levels join without cracks and nothing pops. Also far ranges and water.
import * as THREE from 'three';
import { C, SKY_GLSL, clamp, lerp, smooth, noise2, fbm, ridged } from './util.js';

const HALF = 2048, Q = 32, SPLIT = 1.25; // a tile is drawn when the camera is nearer than SPLIT x its parent's size
const PAL = {
  grass: ['#679a45', '#82ad50', '#aaae58'], vale: ['#6c9c48', '#88b056', '#b9b264'], alps: ['#608c48', '#7ba056', '#9c9a62'], forest: ['#4f7f40', '#668f46', '#7d7a48'], vineyard: ['#879f4a', '#a8aa56', '#c8aa60'], coast: ['#7ea052', '#a0ae60', '#cdbb80'], lake: ['#699b4b', '#83ae58', '#abb468'], city: ['#8fa06a', '#9aa57a', '#a9a48c'],
  sand: ['#ecd7a2', '#f5e4b8', '#dcc08a'], red: ['#d98a52', '#e8a468', '#c67444'], rock: ['#7d7a88', '#9692a0', '#66637a'], redrock: ['#b5593a', '#cf7447', '#8f4433'], snow: ['#f2f7ff', '#ffffff', '#d3e2f8'], ice: ['#bfe6f7', '#d9f3ff', '#93cfec'], pave: ['#8d8a94', '#98949e', '#7f7c88'], floor: ['#5c9b4a', '#68a853', '#5c9b4a'], bed: ['#8f8f78', '#7f8f80', '#5f7f80'],
};
const pal = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, v.map(C)]));

/** Writes the ground colour at a point into `out` (linear r,g,b) and returns how deep into a crevasse it lies (0..1). */
export function makePainter(map) {
  const { groundAt, surfaceAt, regionAt, roadAt, ROAM } = map, c = new THREE.Color(), ra = {};
  const fb = ROAM.sites.find((s) => s.type === 'football');
  return function paint(x, z, y, out, i, step = 8) {
    const n = noise2(x * 0.013, z * 0.013), m = noise2(x * 0.047 + 9, z * 0.047), sf = surfaceAt(x, z), reg = regionAt(x, z).id, e = Math.max(4, step * 0.6);
    const gx = (groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e), gz = (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e), sl = Math.hypot(gx, gz); let P, crev = 0;
    if (y < -0.4) P = pal.bed;
    else if (reg === 'glacier') P = sl > 0.62 ? pal.rock : sf === 'ice' ? pal.ice : pal.snow;
    else if (reg === 'canyon') P = sl > 0.5 ? pal.redrock : pal.red;
    else if (reg === 'city') P = z < 1465 && x > 335 && x < 1085 && z > 885 ? pal.pave : pal.city;
    else if (y < 3.4 && z > 1200) P = pal.sand;
    else P = pal[reg] || pal.vale;
    c.copy(P[0]).lerp(P[1], smooth(0.3, 0.75, n)).lerp(P[2], smooth(0.62, 0.9, m) * 0.55);
    if (P === pal.redrock || P === pal.red) { const b = Math.floor((y + n * 5) / 5.5); if (sl > 0.3) c.multiplyScalar(0.84 + 0.3 * (((b * 7) % 5) / 4)); }
    if (reg !== 'glacier' && reg !== 'canyon' && y >= -0.4) {
      const rock = smooth(0.5, 0.72, sl + (m - 0.5) * 0.16); if (rock > 0) c.lerp(P = pal.rock[0], rock).lerp(pal.rock[1], rock * smooth(0.4, 0.7, n) * 0.6);
      const snow = smooth(156, 186, y + (noise2(x * 0.02, z * 0.02) - 0.5) * 40) * (1 - smooth(0.7, 0.95, sl) * 0.75); if (snow > 0) c.lerp(gx * 0.6 + gz > 0.25 ? pal.snow[2] : pal.snow[0], snow);
    }
    if (reg === 'glacier' && sl < 0.3) { const q = roadAt(x, z, ra); if (!q || q.edge > 5) { const r = ridged(x * 0.0085 + 3, z * 0.0085, 2), far = q ? smooth(5, 10, q.edge) : 1; crev = smooth(0.74, 0.95, r) * smooth(0.32, 0.5, noise2(x * 0.004, z * 0.004 + 20)) * far; } }
    if (Math.abs(x - fb.x) < 61 && Math.abs(z - fb.z) < 37) c.copy(pal.floor[0]);
    out[i] = c.r; out[i + 1] = c.g; out[i + 2] = c.b; return crev;
  };
}

export function createTerrain({ map, U, mat, scene, level }) {
  const { GRID } = map, H = GRID.h, RD = GRID.road, N = GRID.n, paint = makePainter(map), root = new THREE.Group(); root.name = 'terrain'; scene.add(root);
  const S = SPLIT * level.split, W = Q + 1, levels = [8, 16, 32, 64, 128];
  // Heights per level: a coarse point near a road takes the lowest ground around it, so big triangles cannot rise over the tarmac.
  const LH = levels.map((st, l) => {
    const k = st / 8, n = (N - 1) / k + 1, a = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = j * k, q = i * k; let v = H[p * N + q]; if (l) { let near = 0, lo = v; for (let y = Math.max(0, p - k); y <= Math.min(N - 1, p + k); y++) for (let x = Math.max(0, q - k); x <= Math.min(N - 1, q + k); x++) if (RD[y * N + x]) { near = 1; if (H[y * N + x] < lo) lo = H[y * N + x]; } if (near) v = lo; } a[j * n + i] = v; }
    return { a, n, st };
  });
  const flatAt = (l, x, z) => { // level l's surface at a grid position, on its own triangles
    const L = LH[l], u = (x + HALF) / L.st, v = (z + HALF) / L.st, a = Math.min(L.n - 2, Math.floor(u)), b = Math.min(L.n - 2, Math.floor(v)), f = u - a, g = v - b, k = b * L.n + a, A = L.a[k], B = L.a[k + 1], D = L.a[k + L.n], E = L.a[k + L.n + 1];
    if ((a + b) & 1) return f + g < 1 ? A + (B - A) * f + (D - A) * g : E + (D - E) * (1 - f) + (B - E) * (1 - g); return f > g ? A + (B - A) * f + (E - B) * g : A + (D - A) * g + (E - D) * f;
  };
  // one index for all tiles; the outer ring is a short skirt
  const V = W * W, ring = []; for (let i = 0; i < Q; i++) ring.push(i); for (let i = 0; i < Q; i++) ring.push(i * W + Q); for (let i = Q; i > 0; i--) ring.push(Q * W + i); for (let i = Q; i > 0; i--) ring.push(i * W);
  const ix = []; for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; if ((i + j) & 1) ix.push(a, c, b, b, c, d); else ix.push(a, c, d, a, d, b); }
  for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; ix.push(ring[i], ring[j], V + i, ring[j], V + j, V + i); } const index = new THREE.BufferAttribute(new Uint16Array(ix), 1);

  const mats = levels.map((_, l) => { const m = mat(); const base = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { base(sh, r); sh.uniforms.uSplit = { value: l === levels.length - 1 ? 1e6 : levels[l] * Q * 2 * S }; sh.uniforms.uEye = U.uFocus; }; return m; });
  const nodes = new Map(); let built = 0;
  function build(l, i, j) {
    const st = levels[l], size = st * Q, x0 = i * size - HALF, z0 = j * size - HALF, n = V + ring.length, pos = new Float32Array(n * 3), low = new Float32Array(n), nor = new Int8Array(n * 3), col = new Float32Array(n * 3), glow = new Float32Array(n), L = LH[l]; let lo = 1e9, hi = -1e9;
    for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) { const k = b * W + a, x = x0 + a * st, z = z0 + b * st, y = L.a[(j * Q + b) * L.n + i * Q + a]; pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; low[k] = l < levels.length - 1 ? flatAt(l + 1, x, z) : y; glow[k] = l < 3 ? paint(x, z, y, col, k * 3, st) : (paint(x, z, y, col, k * 3, st), 0); if (y < lo) lo = y; if (y > hi) hi = y;
      const gi = (j * Q + b) * L.n, gj = i * Q + a, dx = (L.a[gi + Math.max(0, gj - 1)] - L.a[gi + Math.min(L.n - 1, gj + 1)]) / (2 * st), dz = (L.a[Math.max(0, j * Q + b - 1) * L.n + gj] - L.a[Math.min(L.n - 1, j * Q + b + 1) * L.n + gj]) / (2 * st), il = 127 / Math.sqrt(dx * dx + dz * dz + 1); nor[k * 3] = dx * il; nor[k * 3 + 1] = il; nor[k * 3 + 2] = dz * il; }
    ring.forEach((k, q) => { const t = V + q; pos[t * 3] = pos[k * 3]; pos[t * 3 + 1] = pos[k * 3 + 1] - st * 0.4; pos[t * 3 + 2] = pos[k * 3 + 2]; low[t] = low[k] - st * 0.4; col.copyWithin(t * 3, k * 3, k * 3 + 3); nor.copyWithin(t * 3, k * 3, k * 3 + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true)); g.setAttribute('low', new THREE.BufferAttribute(low, 1)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('glow', new THREE.BufferAttribute(glow, 1)); g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + size / 2, (lo + hi) / 2, z0 + size / 2), Math.hypot(size * 0.7072, (hi - lo) / 2 + st));
    const m = new THREE.Mesh(g, mats[l]); m.name = `ground:${l}`; m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false; root.add(m); built++; return m;
  }
  const shown = []; let budget = 0;
  const get = (l, i, j) => { const k = l * 4096 + j * 64 + i; let m = nodes.get(k); if (!m && budget > 0) { budget--; nodes.set(k, (m = build(l, i, j))); } return m; };
  const dist = (l, i, j, x, z) => { const s = levels[l] * Q, x0 = i * s - HALF, z0 = j * s - HALF; return Math.hypot(Math.max(x0 - x, 0, x - x0 - s), Math.max(z0 - z, 0, z - z0 - s)); };
  function walk(l, i, j, x, z) {
    if (l > 0 && dist(l, i, j, x, z) < levels[l] * Q * S) { // needs its four children; until all exist the parent stays
      let ok = true; for (let k = 0; k < 4; k++) if (!get(l - 1, i * 2 + (k & 1), j * 2 + (k >> 1))) ok = false;
      if (ok) { for (let k = 0; k < 4; k++) walk(l - 1, i * 2 + (k & 1), j * 2 + (k >> 1), x, z); return; }
    }
    const m = get(l, i, j); if (m) { m.visible = true; shown.push(m); }
  }
  function update(x, z, max = 2) { budget = max; for (let i = 0; i < shown.length; i++) shown[i].visible = false; shown.length = 0; walk(4, 0, 0, x, z); }

  // ---- beyond the map: ranges on three sides, falling to the sea in the south. One mesh, heights continue from the map's edge.
  const far = (() => {
    const E = [0, 50, 110, 180, 260, 350, 450, 570, 700, 850, 1020, 1200, 1400, 1620, 1870, 2150, 2500, 2900, 3400, 4000, 4700], per = level.ring, cut = 512 / per, P = [], c = new THREE.Color(), sn = pal.snow, rk = pal.rock, gr = pal.forest, pos = [], col = [], tint = [0, 0, 0], M = HALF - 6;
    const edge = []; for (let i = 0; i < per; i++) edge.push([-1 + (2 * i) / per, -1]); for (let i = 0; i < per; i++) edge.push([1, -1 + (2 * i) / per]); for (let i = 0; i < per; i++) edge.push([1 - (2 * i) / per, 1]); for (let i = 0; i < per; i++) edge.push([-1, 1 - (2 * i) / per]);
    for (const d of E) P.push(edge.map(([u, v]) => { const k = (HALF + d) / HALF, x = u * HALF * k, z = v * HALF * k, h0 = LH[3].a[Math.round(clamp((v + 1) / 2) * 64) * LH[3].n + Math.round(clamp((u + 1) / 2) * 64)]; if (!d) return [u * HALF, LH[0].a[Math.round((v + 1) * 256) * LH[0].n + Math.round((u + 1) * 256)], v * HALF];
      const south = smooth(1250, 1750, z), rise = smooth(0, 1500, d) * (140 + 760 * Math.pow(ridged(x * 0.00052 + 4, z * 0.00052 + 8, 5), 1.7) * (z < 0 ? 1.15 : 0.85)) * (0.6 + 0.4 * smooth(-1500, 1500, -z)), h = lerp(h0, 90, smooth(0, 700, d)) + rise + (fbm(x * 0.004, z * 0.004, 3) - 0.5) * 70 * smooth(0, 300, d); return [x, lerp(h, -40, south), z]; }));
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), tri = (a, b, d) => {
      e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); e2.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); n.crossVectors(e1, e2).normalize(); const y = (a[1] + b[1] + d[1]) / 3, x = (a[0] + b[0] + d[0]) / 3, z = (a[2] + b[2] + d[2]) / 3, w = noise2(x * 0.004, z * 0.004);
      c.copy(gr[0]).lerp(gr[1], w); c.lerp(rk[0], smooth(0.1, 0.45, 1 - n.y) * 0.9).lerp(rk[1], w * 0.3); c.lerp(sn[0], smooth(210, 300, y + (w - 0.5) * 150) * smooth(0.42, 0.62, n.y)); const off = Math.max(Math.abs(x), Math.abs(z)) - HALF; if (off < 330) { paint(clamp(x, -M, M), clamp(z, -M, M), Math.max(1, y), tint, 0, 8); const k = smooth(60, 330, off); c.setRGB(lerp(tint[0], c.r, k), lerp(tint[1], c.g, k), lerp(tint[2], c.b, k)); } // the land's own colours carry on over the seam
      for (const p of [a, b, d]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); } };
    for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < edge.length; i++) { const k = (i + 1) % edge.length, a = P[j][i], b = P[j][k], d = P[j + 1][i], f = P[j + 1][k]; if (Math.max(a[1], b[1], d[1], f[1]) < -20) continue; if ((i + j) & 1) { tri(a, b, d); tri(b, f, d); } else { tri(a, b, f); tri(a, f, d); } }
    // the seam: the map's edge has a point every 8 m, the ranges fewer. Faces fill what lies between the two lines, and an apron hangs below
    const L0 = LH[0], rim = (i, side) => { const k = side === 0 ? i : side === 1 ? i * L0.n + L0.n - 1 : side === 2 ? (L0.n - 1) * L0.n + i : i * L0.n, v = i * 8 - HALF; return side === 0 ? [v, L0.a[k], -HALF] : side === 1 ? [HALF, L0.a[k], v] : side === 2 ? [v, L0.a[k], HALF] : [-HALF, L0.a[k], v]; };
    for (let q = 0; q < 4; q++) for (let i = 0; i < L0.n - 1; i++) { const a = rim(i, q), b = rim(i + 1, q), lo = (w) => [w[0], w[1] - 70, w[2]], i0 = i - (i % cut), A = rim(i0, q)[1], B = rim(i0 + cut, q)[1], ch = (w, k) => [w[0], A + ((B - A) * (k - i0)) / cut, w[2]], ca = ch(a, i), cb = ch(b, i + 1); tri(a, b, ca); tri(b, cb, ca); tri(a, b, lo(a)); tri(b, lo(b), lo(a)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1)); g.computeVertexNormals(); return g;
  })();

  // ---- water: a grid only where there is some, with its depth baked in, and open sea to the horizon
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, uniforms: U, vertexShader: 'attribute float depth; varying float vD; varying vec3 vP; uniform float uTime; void main(){ vD = depth; vec3 p = position; vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
    fragmentShader: `varying float vD; varying vec3 vP; uniform float uTime, uFogMax, uNight; uniform vec2 uFogNF; ${SKY_GLSL}
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 V = normalize(vP - cameraPosition); float d = length(vP - cameraPosition), a = 0.10 * exp(-d / 260.0) + 0.012, t = uTime * 0.6;
        vec2 g = vec2(vn(vP.xz * 0.32 + t) - vn(vP.xz * 0.32 + t + vec2(0.7, 0.0)), vn(vP.xz * 0.32 - t) - vn(vP.xz * 0.32 - t + vec2(0.0, 0.7))) + 0.5 * vec2(vn(vP.xz * 0.9 - t * 1.6) - 0.5, vn(vP.zx * 0.9 + t * 1.6) - 0.5);
        vec3 N = normalize(vec3(g.x * a * 6.0, 1.0, g.y * a * 6.0)), R = reflect(V, N); R.y = abs(R.y); float fr = 0.06 + 0.94 * pow(1.0 - max(dot(-V, N), 0.0), 4.0), lum = dot(uMid, vec3(0.3, 0.6, 0.1)) + 0.05;
        vec3 deep = vec3(0.02, 0.17, 0.33), sh = vec3(0.10, 0.55, 0.58), c = mix(sh, deep, smoothstep(0.4, 7.0, vD)) * lum * 1.7; c = mix(c, skyBase(R), fr * 0.85); c += uSunCol * pow(max(dot(R, uSunDir), 0.0), 220.0) * 1.6 * step(0.05, uGlow + 0.05) * (1.0 - 0.6 * uNight);
        float foam = smoothstep(0.75, 0.1, vD + (vn(vP.xz * 0.5 + t) - 0.5) * 0.7 + sin(uTime * 0.9 + vn(vP.xz * 0.06) * 9.0) * 0.16); c = mix(c, vec3(0.95, 0.98, 1.0) * lum * 1.5, foam * 0.6 * exp(-d / 700.0));
        c = mix(c, skyBase(normalize(vec3(V.x, 0.02, V.z))), smoothstep(uFogNF.x, uFogNF.y, d) * uFogMax); gl_FragColor = vec4(c, mix(0.72, 0.97, smoothstep(0.0, 3.0, vD)));
        #include <colorspace_fragment>
      }`,
  });
  const wg = (() => {
    const p = [], d = [], idx = [], st = level.sea, sk = st / 8, n = (HALF * 2) / st, vi = new Int32Array((n + 1) * (n + 1)).fill(-1), at = (i, j) => { const k = j * (n + 1) + i; if (vi[k] < 0) { const x = i * st - HALF, z = j * st - HALF; vi[k] = d.length; p.push(x, 0, z); d.push(-map.groundAt(x, z)); } return vi[k]; }, hh = (i, j) => H[j * sk * N + i * sk];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.min(hh(i, j), hh(i + 1, j), hh(i, j + 1), hh(i + 1, j + 1)) < 0.4) idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
    const quad = (x0, z0, x1, z1) => { const k = d.length; p.push(x0, 0, z0, x0, 0, z1, x1, 0, z0, x1, 0, z1); d.push(13, 13, 13, 13); idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }; quad(-9000, HALF, 9000, 11000); quad(-9000, 900, -HALF, HALF); quad(HALF, 900, 9000, HALF);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(d, 1)); g.setIndex(idx); return g;
  })();
  const water = new THREE.Mesh(wg, waterMat); water.name = 'water'; water.renderOrder = 2; water.frustumCulled = false; scene.add(water);
  return { root, far, water, update, paint, get tiles() { return shown.length; }, get built() { return built; }, dispose() { for (const m of nodes.values()) m.geometry.dispose(); for (const m of mats) m.dispose(); far.dispose(); wg.dispose(); waterMat.dispose(); } };
}
