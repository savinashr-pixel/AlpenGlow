// Small maths, noise and a flat-shaded geometry builder shared by the world modules.
import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mod = (a, n) => ((a % n) + n) % n;
export const TAU = Math.PI * 2;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

const hash2 = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise2(x, y) { // value noise, 0..1
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; }
  return s / n;
}
export function ridged(x, y, oct = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(noise2(x, y) * 2 - 1); s += a * v * v; n += a; a *= 0.5; x = x * 2.03 + 31.7; y = y * 2.03 + 11.3; }
  return s / n;
}

const colCache = new Map();
export function C(hex) { // linear THREE.Color, cached; never mutate the result
  let c = colCache.get(hex);
  if (!c) colCache.set(hex, (c = new THREE.Color(hex)));
  return c;
}
export const mixHex = (a, b, t) => '#' + C(a).clone().lerp(C(b), t).getHexString();

// Accumulates loose triangles with one colour per face and an optional glow (self-lit) amount.
export class Geo {
  constructor(seed = 1) { this.p = []; this.c = []; this.g = []; this.m = null; this.rand = rng(seed); this.vary = 0; }
  // current transform: rotate about Y, scale, translate
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) { this.m = { x, y, z, c: Math.cos(ry), s: Math.sin(ry), k: s }; return this; }
  _v(v) {
    const m = this.m;
    if (!m) { this.p.push(v[0], v[1], v[2]); return; }
    const x = v[0] * m.k, z = v[2] * m.k;
    this.p.push(m.x + x * m.c + z * m.s, m.y + v[1] * m.k, m.z - x * m.s + z * m.c);
  }
  tri(a, b, c, col, glow = 0) {
    this._v(a); this._v(b); this._v(c);
    const k = typeof col === 'string' ? C(col) : col, j = this.vary ? 1 + (this.rand() - 0.5) * this.vary : 1;
    for (let i = 0; i < 3; i++) { this.c.push(k.r * j, k.g * j, k.b * j); this.g.push(glow); }
    return this;
  }
  quad(a, b, c, d, col, glow = 0) { const v = this.vary; if (v) { const k = typeof col === 'string' ? C(col) : col, j = 1 + (this.rand() - 0.5) * v; col = { r: k.r * j, g: k.g * j, b: k.b * j }; this.vary = 0; } this.tri(a, b, c, col, glow).tri(a, c, d, col, glow); this.vary = v; return this; }
  // axis box standing on y; tx/tz scale the top face
  box(x, y, z, w, h, d, col, o = {}) {
    const { tx = 1, tz = 1, ry = 0, glow = 0, top = col, bottom = false } = o;
    const c = Math.cos(ry), s = Math.sin(ry), W = w / 2, D = d / 2;
    const P = (px, py, pz) => [x + px * c + pz * s, y + py, z - px * s + pz * c];
    const a = [P(-W, 0, -D), P(W, 0, -D), P(W, 0, D), P(-W, 0, D)];
    const b = [P(-W * tx, h, -D * tz), P(W * tx, h, -D * tz), P(W * tx, h, D * tz), P(-W * tx, h, D * tz)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(a[j], a[i], b[i], b[j], col, glow); }
    if (tx * tz > 1e-4) this.quad(b[3], b[2], b[1], b[0], top, glow);
    if (bottom) this.quad(a[0], a[1], a[2], a[3], col, glow);
    return this;
  }
  // frustum/cone standing on y
  cyl(x, y, z, r0, r1, h, n, col, o = {}) {
    const { cap = true, glow = 0, jit = 0, dx = 0, dz = 0, ph = 0, top = col } = o;
    const A = [], B = [];
    for (let i = 0; i < n; i++) {
      const t = ph + (i / n) * TAU, j = jit ? 1 + (this.rand() - 0.5) * jit : 1;
      A.push([x + Math.cos(t) * r0 * j, y, z + Math.sin(t) * r0 * j]);
      B.push([x + dx + Math.cos(t) * r1 * j, y + h, z + dz + Math.sin(t) * r1 * j]);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (r1 < 1e-3) this.tri(A[j], A[i], B[i], col, glow);
      else this.quad(A[j], A[i], B[i], B[j], col, glow);
    }
    if (cap && r1 > 1e-3) for (let i = 1; i < n - 1; i++) this.tri(B[0], B[i + 1], B[i], top, glow);
    return this;
  }
  // rough faceted ball
  ball(x, y, z, r, col, o = {}) {
    const { sy = 1, sx = 1, sz = 1, jit = 0.18, n = 7, rows = 4, glow = 0, topCol = null } = o;
    const R = [];
    for (let i = 0; i <= rows; i++) {
      const row = [], ph = (i / rows) * Math.PI;
      for (let k = 0; k < n; k++) {
        const t = ((k + (i % 2) * 0.5) / n) * TAU, j = 1 + (this.rand() - 0.5) * jit * 2;
        row.push([x + Math.cos(t) * Math.sin(ph) * r * sx * j, y - Math.cos(ph) * r * sy * j, z + Math.sin(t) * Math.sin(ph) * r * sz * j]);
      }
      if (i === 0 || i === rows) for (const q of row) { q[0] = x; q[2] = z; q[1] = row[0][1]; }
      R.push(row);
    }
    for (let i = 0; i < rows; i++) for (let k = 0; k < n; k++) {
      const j = (k + 1) % n, a = R[i], b = R[i + 1], cc = topCol && i >= rows / 2 ? topCol : col, odd = i % 2;
      if (odd) { if (i > 0) this.tri(a[j], a[k], b[j], cc, glow); if (i < rows - 1) this.tri(a[k], b[k], b[j], cc, glow); }
      else { if (i > 0) this.tri(a[j], a[k], b[k], cc, glow); if (i < rows - 1) this.tri(a[j], b[k], b[j], cc, glow); }
    }
    return this;
  }
  // gabled roof: ridge along local z
  gable(x, y, z, w, h, d, col, endCol = col, o = {}) {
    const { ry = 0, over = 0 } = o, c = Math.cos(ry), s = Math.sin(ry), W = w / 2 + over, D = d / 2 + over;
    const P = (px, py, pz) => [x + px * c + pz * s, y + py, z - px * s + pz * c];
    const a = P(-W, 0, -D), b = P(W, 0, -D), e = P(W, 0, D), f = P(-W, 0, D), r0 = P(0, h, -D), r1 = P(0, h, D);
    this.quad(b, r0, r1, e, col).quad(f, r1, r0, a, col).tri(a, r0, b, endCol).tri(e, r1, f, endCol).quad(a, b, e, f, endCol);
    return this;
  }
  // square bar between two points
  bar(a, b, w, col, glow = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
    let ux = -dz / l, uy = 0, uz = dx / l, q = Math.hypot(ux, uz);
    if (q < 1e-3) { ux = 1; uz = 0; q = 1; } ux /= q; uz /= q;
    const vx = (dy * uz - dz * uy) / l, vy = (dz * ux - dx * uz) / l, vz = (dx * uy - dy * ux) / l, h = w / 2;
    const P = (p, i, j) => [p[0] + (ux * i + vx * j) * h, p[1] + (uy * i + vy * j) * h, p[2] + (uz * i + vz * j) * h];
    const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const m = k[i], n = k[(i + 1) % 4]; this.quad(P(a, m[0], m[1]), P(a, n[0], n[1]), P(b, n[0], n[1]), P(b, m[0], m[1]), col, glow); }
    return this;
  }
  get tris() { return this.p.length / 9; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(this.g), 1));
    g.computeVertexNormals(); // loose triangles, so this gives flat face normals
    g.computeBoundingSphere();
    this.p = this.c = this.g = null;
    return g;
  }
}

// ---- shared sky / fog GLSL. The fog colour is exactly the sky's own horizon in that direction, so land melts into sky.
export const SKY_GLSL = /* glsl */`
uniform vec3 uTop, uMid, uHor, uFog, uSunCol, uSunDir; uniform float uGlow, uFlash;
vec3 skyBase(vec3 d){
  float e = max(d.y, 0.0);
  vec3 c = mix(uHor, uMid, smoothstep(0.02, 0.26, e));
  c = mix(c, uTop, smoothstep(0.18, 0.75, e));
  c = mix(uFog, c, smoothstep(-0.01, 0.09, e));
  float s = max(dot(d, uSunDir), 0.0);
  c += uSunCol * uGlow * (pow(s, 6.0) * 0.28 + pow(s, 40.0) * 0.35) * (1.0 - 0.55 * smoothstep(0.0, 0.7, e));
  return c + uFlash * vec3(0.45, 0.5, 0.65);
}`;

export function skyUniforms(def, th) {
  const p = def.palette, az = th.sunAz, el = th.sunEl;
  return {
    uTop: { value: C(p.sky[0]).clone() }, uMid: { value: C(p.sky[1]).clone() }, uHor: { value: C(p.sky[2]).clone() },
    uFog: { value: C(p.fog).clone() }, uSunCol: { value: C(p.sun).clone() },
    uSunDir: { value: new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)) },
    uGlow: { value: th.glow ?? 1 }, uFlash: { value: 0 }, uTime: { value: 0 },
    uFogNF: { value: new THREE.Vector2(th.fog[0], th.fog[1]) }, uFogMax: { value: th.fog[2] ?? 1 },
  };
}

// Ground veins: the glow attribute carries a 0..1 depth that is cut per pixel, so edges are clean at any mesh size.
const VEIN = {
  lava: `{ float v = vGlow + (vnz(vW.xz * 0.35) - 0.5) * 0.16; float m = smoothstep(0.40, 0.46, v);
    float cr = vnz(vW.xz * 0.22 + uTime * 0.05) * 0.6 + vnz(vW.xz * 0.6 - uTime * 0.08) * 0.4; float hot = smoothstep(0.42, 0.95, v) * 0.6 + cr * 0.55;
    vec3 L = mix(vec3(0.16, 0.012, 0.004), vec3(1.0, 0.16, 0.01), smoothstep(0.25, 0.5, hot)); L = mix(L, vec3(1.0, 0.55, 0.08), smoothstep(0.55, 0.85, hot));
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.35 * smoothstep(0.15, 0.4, v)), vec3(0.0), m); totalEmissiveRadiance += L * 1.25 * m + vec3(0.55, 0.09, 0.01) * smoothstep(0.12, 0.42, v) * (1.0 - m) * 0.5; }`,
  crevasse: `{ float v = vGlow + (vnz(vW.xz * 0.3) - 0.5) * 0.14; float m = smoothstep(0.36, 0.42, v); vec3 c = mix(vec3(0.10, 0.55, 0.85), vec3(0.01, 0.10, 0.28), smoothstep(0.42, 0.85, v));
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.42, 0.80, 0.95), smoothstep(0.1, 0.36, v) * 0.6), c, m); totalEmissiveRadiance += c * 0.35 * m; }`,
};

// Lambert + vertex colours + glow + directional fog, all sharing one uniform block. opts.gloss adds a sky rim.
export function worldMaterial(U, opts = {}) {
  const { gloss = 0, wet = 0, side = THREE.FrontSide, transparent = false, opacity = 1, sway = 0, vein = '', neon = 0, ripple = 1, depthWrite = true, name = 'world' } = opts;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side, transparent, opacity, depthWrite });
  m.name = name; if (gloss && !transparent) m.alphaToCoverage = true; // window glass (glow -1) lets the inside show, without sorting or extra meshes
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow; varying vec3 vW; varying vec3 vWN; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlow = glow;
        ${sway ? `{ float ph = 0.0;
          #ifdef USE_INSTANCING
          ph = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.17;
          #endif
          float k = max(position.y - 1.0, 0.0) * ${sway.toFixed(3)};
          transformed.x += sin(uTime * 1.7 + ph) * k; transformed.z += cos(uTime * 1.3 + ph) * k * 0.6; }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
        #endif
        vW = (modelMatrix * wp).xyz; vWN = mat3(modelMatrix) * wn; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vGlow; varying vec3 vW; varying vec3 vWN; uniform vec2 uFogNF; uniform float uFogMax, uTime;\n${SKY_GLSL}\nfloat nz2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nfloat vnz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(nz2(i), nz2(i+vec2(1,0)), f.x), mix(nz2(i+vec2(0,1)), nz2(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n ${vein ? VEIN[vein] : 'totalEmissiveRadiance += vColor.rgb * max(vGlow, 0.0);'}`)
      .replace('#include <opaque_fragment>', `
        vec3 vdir = normalize(vW - cameraPosition);
        ${gloss || wet ? `{
          vec3 N = normalize(vWN); if (dot(N, vdir) > 0.0) N = -N;
          ${wet && ripple ? 'float rp = 0.05 * exp(-length(vW - cameraPosition) / 26.0); N = normalize(N + rp * vec3(sin(vW.x * 1.7 + vW.z * 0.6), 0.0, sin(vW.z * 1.3 - vW.x * 0.5)));' : ''}
          vec3 R = reflect(vdir, N); float fr = pow(1.0 - max(dot(-vdir, N), 0.0), ${wet ? '2.5' : '3.0'});
          vec3 sky = skyBase(normalize(vec3(R.x, max(R.y, 0.0), R.z)));
          float glass = step(vGlow, -0.5), lit = (1.0 - clamp(vGlow, 0.0, 1.0)) * (1.0 - step(vGlow, -0.1) * (1.0 - glass)); // glow -1 marks window glass, -0.25 matte rubber
          float amt = mix(${(gloss || wet).toFixed(2)} * (0.12 + 0.88 * fr), 0.22 + 0.7 * fr, glass) * mix(0.35, 1.0, smoothstep(-0.25, 0.1, R.y));
          outgoingLight = mix(outgoingLight, sky, amt * lit);
          ${neon ? 'float nk = nz2(floor(vW.xz / 13.0)); vec3 nc = 0.5 + 0.5 * cos(6.28 * (nk + vec3(0.0, 0.33, 0.6))); vec2 nf = abs(fract(vW.xz / 13.0) - 0.5); outgoingLight += nc * nc * smoothstep(0.5, 0.1, nf.x) * smoothstep(0.5, 0.0, nf.y) * fr * 0.4;' : ''}
          ${gloss ? 'outgoingLight += uSunCol * pow(max(dot(R, uSunDir), 0.0), 60.0) * 0.9 * lit;' : ''}
        }` : ''}
        outgoingLight += diffuseColor.rgb * uFlash * 0.5;
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', '')
      .replace('#include <tonemapping_fragment>', `{
          float dist = length(vW - cameraPosition);
          float f = smoothstep(uFogNF.x, uFogNF.y, dist) * uFogMax;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, skyBase(normalize(vec3(vdir.x, clamp(vdir.y, 0.0, 0.05), vdir.z))), f);
          ${gloss && !transparent ? 'gl_FragColor.a = vGlow < -0.5 ? 0.5 : 1.0;' : ''}
        }`);
  };
  m.customProgramCacheKey = () => `agp:${gloss}:${wet}:${sway}:${vein}:${neon}:${ripple}`;
  return m;
}
