// Nitro pads, ramps and secret shortcuts: everything a driver can hunt for on a lap.
import * as THREE from 'three';
import { Geo, SKY_GLSL, TAU, noise2, mixHex, smooth, worldMaterial, rng, hashStr } from './util.js';

const PAD_LIFT = 0.035;
// ground of a shortcut: [colour, darker colour, wheel track]
const SURFACE = { dirt: ['#a07a50', '#8a6642', '#6e5034'], snow: ['#f4f8ff', '#dbe6f6', '#b9c8e2'], ice: ['#a6e2f8', '#7ccbee', '#e8fbff'], grass: ['#7fae4e', '#6b9a42', '#5a7a3a'], sand: ['#ecc98e', '#d9b277', '#bd945e'], rock: ['#8a8488', '#767076', '#5c565e'], asphalt: ['#5a5a6a', '#52525f', '#44444f'] };

export function buildExtras(track, ground, th, U, mats) {
  const def = track.def, group = new THREE.Group(), hw = track.width / 2, acc = def.palette.accent, night = th.night ? 1 : 0, R = rng(hashStr(def.id) + 31), own = [];
  const add = (geo, mat, name, cast = false) => { if (!geo.tris) return; const m = new THREE.Mesh(geo.build(), mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); };
  const W = (s, d, h = 0) => { const q = track.toWorld(s, d, h); return [q.x, q.y, q.z]; };

  // ---- pads: one mesh, chevrons run along them on the GPU
  const pads = track.pads || [];
  if (pads.length) {
    const pos = [], uv = [], len = [], side = new Geo(2);
    for (const p of pads) {
      const n = Math.max(2, Math.ceil(p.length / 4)), w = p.width / 2, q = (s, x) => { const v = W(p.s + s * p.length, p.d + x * w, PAD_LIFT); pos.push(...v); uv.push(x, s * p.length); len.push(p.length); };
      for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; q(a, -1); q(a, 1); q(b, 1); q(a, -1); q(b, 1); q(b, -1); }
      for (const x of [-1, 1]) for (let i = 0; i <= Math.max(1, Math.round(p.length / 12)); i++) { const v = W(p.s + (i / Math.max(1, Math.round(p.length / 12))) * p.length, p.d + x * (w + 0.12), 0); side.box(v[0], v[1], v[2], 0.16, 0.13, 0.5, '#dffcff', { glow: 1.6 }); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('len', new THREE.BufferAttribute(new Float32Array(len), 1)); g.computeBoundingSphere();
    const m = new THREE.ShaderMaterial({
      uniforms: U, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute float len; varying vec2 vU; varying float vL; varying vec3 vP; void main(){ vU = uv; vL = len; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vU; varying float vL; varying vec3 vP; uniform float uTime, uFogMax; uniform vec2 uFogNF; ${SKY_GLSL}
        void main(){ float x = abs(vU.x), y = vU.y; float far = length(vP - cameraPosition);
          float c = fract((y + x * 1.5) / 3.0 - uTime * 2.2); float band = smoothstep(0.0, 0.06, c) * smoothstep(0.5, 0.42, c);
          float edge = smoothstep(0.86, 0.9, x), cap = step(y, 0.45) + step(vL - 0.45, y), t = clamp(y / vL, 0.0, 1.0);
          vec3 lo = vec3(0.01, 0.10, 0.30), hi = mix(vec3(0.05, 0.75, 1.0), vec3(0.55, 1.0, 0.95), t); // brighter towards the far end
          vec3 col = mix(lo, hi, mix(0.42, band, smoothstep(170.0, 60.0, far))); col = mix(col, vec3(0.75, 1.0, 1.0), max(edge, min(cap, 1.0)));
          vec3 d = (vP - cameraPosition) / far; col = mix(col, skyBase(vec3(d.x, 0.02, d.z)), smoothstep(uFogNF.x, uFogNF.y, far) * uFogMax * 0.75);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.name = 'pads'; mesh.matrixAutoUpdate = false; group.add(mesh); add(side, mats.prop, 'padlights');
  }

  // ---- ramps
  const rg = new Geo(3), helix = new Geo(4);
  for (const r of track.ramps || []) {
    const N = 10, hot = r.twist ? '#ff3fa4' : '#ff8a1f', pale = r.twist ? '#ffe1f3' : '#fff1d6', h = (u) => (track.rampHeight ? track.rampHeight(r, u) : r.height * Math.pow(u, 1.6));
    const P = (u, x) => { const tilt = 0.45 * r.twist * u * u; return W(r.s + u * r.length, r.d + x * r.width / 2, Math.max(0.03, h(u) - Math.tan(tilt) * x * r.width / 2)); }, G = (u, x) => W(r.s + u * r.length, r.d + x * r.width / 2, -0.1);
    for (let i = 0; i < N; i++) {
      const a = i / N, b = (i + 1) / N;
      for (const [x0, x1, c, gl] of [[-1, -0.86, '#ffffff', 0.45], [-0.86, 0, pale, 0.1], [0, 0.86, pale, 0.1], [0.86, 1, '#ffffff', 0.45]]) rg.quad(P(a, x0), P(a, x1), P(b, x1), P(b, x0), c, gl);
      for (const s of [-1, 1]) { const A = [G(a, s), G(b, s), P(b, s), P(a, s)]; s > 0 ? rg.quad(A[1], A[0], A[3], A[2], '#3a3556') : rg.quad(A[0], A[1], A[2], A[3], '#3a3556'); }
    }
    const up = (u, x) => { const p = P(Math.max(0, Math.min(1, u)), x); p[1] += 0.03; return p; }; // chevrons point up the ramp
    for (let c = 0; c < 4; c++) { const u0 = 0.2 + c * 0.235, arm = 0.14, th = 0.115; for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const xa = (k / 3) * 0.78, xb = ((k + 1) / 3) * 0.78, q = [up(u0 - arm * xa / 0.78 - th, s * xa), up(u0 - arm * xb / 0.78 - th, s * xb), up(u0 - arm * xb / 0.78, s * xb), up(u0 - arm * xa / 0.78, s * xa)]; s > 0 ? rg.quad(q[0], q[1], q[2], q[3], hot, 0.6 + night * 0.3) : rg.quad(q[1], q[0], q[3], q[2], hot, 0.6 + night * 0.3); } }
    rg.quad(G(1, 1), G(1, -1), P(1, -1), P(1, 1), '#2b2744'); for (const x of [-0.6, 0, 0.6]) rg.bar(G(1, x), P(1, x), 0.16, hot, 0.4);
    for (const s of [-1, 1]) { const b = P(1, s * 1.04), g = G(0.98, s * 1.04); rg.bar(g, [b[0], b[1] + 0.9, b[2]], 0.16, '#ffffff', 0.3); rg.box(b[0], b[1] + 0.85, b[2], 0.3, 0.3, 0.3, hot, { glow: 1.6, bottom: true }); }
    const n = 26, span = r.twist ? 24 : 20; // where the car will fly: a loose spiral for a roll, a row of arrows for a jump
    if (r.twist) for (const ph of [0, Math.PI]) { let A = null; for (let i = 0; i <= n; i++) { const u = i / n, a = ph + u * TAU * 1.15 * r.twist, q = W(r.s + r.length + 3 + u * span, r.d + Math.sin(a) * 3.5, 3.9 + Math.sin(u * Math.PI) * 0.8 + Math.cos(a) * 3.1); if (A) helix.bar(A, q, 0.14, i % 4 < 2 ? hot : '#ffffff', 1.5); A = q; } }
    else for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const y = 5.2 + i * 0.5, q = (x, k) => W(r.s + r.length + 4 + i * 6 + k, r.d + s * x, y); helix.bar(q(2.6, 0), q(0.1, 1.6), 0.18, hot, 1.4); }
  }
  add(rg, mats.prop2, 'ramps', true); add(helix, mats.prop2, 'rampmarks');

  // ---- shortcuts: a ribbon of their own ground, left out where the road already is
  const cutM = worldMaterial(U, { name: 'cut' }); cutM.polygonOffset = true; cutM.polygonOffsetFactor = -1; cutM.polygonOffsetUnits = -1; own.push(cutM);
  const cg = new Geo(5), deco = new Geo(6); deco.vary = 0.1;
  for (const c of track.shortcuts || []) {
    const S = c.path.samples.filter((q) => q.s >= -2 && q.s <= c.length + 2), w = c.width / 2, col = SURFACE[c.surface] || SURFACE.dirt, X = [-1, -0.62, -0.38, 0.38, 0.62, 1];
    const pt = (q, d, h = 0) => [q.pos.x + q.right.x * d + q.up.x * h, q.pos.y + q.right.y * d + q.up.y * h, q.pos.z + q.right.z * d + q.up.z * h];
    const off = S.map((q) => track.project(q.pos, c.from + (c.to - c.from) * Math.max(0, Math.min(1, q.s / c.length))).d); // sideways distance from the main road
    const sideAt = (i) => Math.sign(off[i]) || c.side, clip = (i, x) => { const s = sideAt(i), e = (s * hw - off[i]) / w; return s > 0 ? Math.max(x, Math.min(1, e)) : Math.min(x, Math.max(-1, e)); }; // never over the road itself
    const plain = (i, k) => mixHex(col[k], def.palette.ground, 0.78 * (1 - smooth(0.02, 0.3, Math.min(S[i].s, c.length - S[i].s) / c.length))); // the mouths look like open ground
    for (let i = 0; i < S.length - 2; i += 2) {
      const a = S[i], b = S[i + 2];
      for (let k = 0; k < 5; k++) { const a0 = clip(i, X[k]), a1 = clip(i, X[k + 1]), b0 = clip(i + 2, X[k]), b1 = clip(i + 2, X[k + 1]); if (a1 - a0 < 1e-3 && b1 - b0 < 1e-3) continue; const v = noise2(i * 0.4 + k * 5, 3); cg.quad(pt(a, a0 * w, 0.02), pt(a, a1 * w, 0.02), pt(b, b1 * w, 0.02), pt(b, b0 * w, 0.02), plain(i, k === 1 || k === 3 ? 2 : v > 0.5 ? 0 : 1)); }
      for (const s of [-1, 1]) { // the verge falls away to the terrain
        const e = (q, j) => { const p = pt(q, s * w, 0.02), o = pt(q, s * (w + 5)); if (Math.abs(off[j] + s * (w + 5)) < hw + 6) return null; o[1] = Math.min(p[1] + 0.5, ground.at(o[0], o[2]) - 0.2); return [p, o]; }, A = e(a, i), B = e(b, i + 2);
        if (A && B) { const cc = mixHex(col[1], def.palette.ground, 0.55); s > 0 ? cg.quad(A[0], A[1], B[1], B[0], cc) : cg.quad(A[1], A[0], B[0], B[1], cc); }
      }
    }
    // mouths: subtle things to notice from the road, and a gate a little way in
    const find = (f) => { let i = f > 0 ? 0 : S.length - 1; while (i > 0 - (f > 0 ? 1 : 0) && i < S.length && Math.abs(off[i]) < hw + 9.5 + w) i += f; return Math.max(2, Math.min(S.length - 3, i)); };
    for (const f of [1, -1]) {
      const i = find(f), q = S[i], ry = Math.atan2(q.tangent.x, q.tangent.z), e = w + 1.5; gate(deco, (d, h, z = 0) => { const p = pt(q, d, h); return [p[0] + q.tangent.x * z, p[1], p[2] + q.tangent.z * z]; }, e, ry, f > 0);
    }
    for (let i = 14; i < S.length - 14; i += 11) if (Math.abs(off[i]) > hw + 12) for (const s of [-1, 1]) { const p = pt(S[i], s * (w + 1.6 + R())); deco.ball(p[0], Math.min(p[1], ground.at(p[0], p[2]) + 0.4), p[2], 0.35 + R() * 0.45, col[2], { sy: 0.7, n: 5, rows: 3 }); }
  }
  function gate(g, P, e, ry, entry) {
    const t = def.theme, gl = night ? 1.2 : 0.35, post = (col, h, r = 0.35) => { for (const s of [-1, 1]) g.bar(P(s * e, -1), P(s * e, h), r, col); };
    if (['glacier', 'icefall', 'floe', 'summit', 'aurora'].includes(t)) { // an arch of ice
      const N = 9, pal = t === 'icefall' ? ['#c8b4ff', '#8fa8f4'] : ['#bfeaff', '#7fcdf2']; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI, b = ((i + 1) / N) * Math.PI, q = (x, k) => P(-Math.cos(x) * (e + k), Math.sin(x) * (5.6 + k) - 0.6); g.bar(q(a, 0.6), q(b, 0.6), 1.5 + (i % 2) * 0.4, pal[i % 2], 0.22); }
    } else if (['jungle', 'glow', 'blossom', 'meadow', 'fjord', 'alps', 'dam', 'savanna'].includes(t)) { // leaning trunks and a small sign
      const bark = t === 'glow' ? '#3d5a58' : t === 'blossom' ? '#c8463e' : '#6b4f3a'; g.bar(P(-e - 0.6, -1), P(-e + 0.9, 6.6), 0.55, bark); g.bar(P(e + 0.6, -1), P(e - 0.9, 6.2), 0.5, bark); g.bar(P(-e - 0.4, 6.1), P(e + 0.4, 6.5), 0.45, bark); g.ball(...P(-e, 6.6), 1.5, th.leaf || '#4f8a45', { sy: 0.7, n: 6 }); g.ball(...P(e, 6.4), 1.3, th.leaf || '#5c9a4c', { sy: 0.7, n: 6 });
    } else if (t === 'city') { post('#2c2c4c', 6.5); g.bar(P(-e, 6.3), P(e, 6.3), 0.3, entry ? '#ff2e93' : '#2ee6ff', 1.6); g.bar(P(-e, 5.6), P(e * 0.1, 5.6), 0.16, '#ff2e93', 0.7); }
    else if (['canyon', 'volcano', 'stormpeak', 'quarry', 'geyser'].includes(t)) { const c = { canyon: '#c2623a', volcano: '#3a2c34', stormpeak: '#4b515c', quarry: '#efe6da', geyser: '#c9a877' }[t]; for (const s of [-1, 1]) { let y = -1; for (let i = 0; i < 4; i++) { const p = P(s * (e + 0.6 - i * 0.12), y), r = 1.5 - i * 0.26; g.cyl(p[0], p[1], p[2], r, r * 0.9, 1.5, 6, i % 2 ? c : mixHex(c, '#ffffff', 0.14), { jit: 0.25 }); y += 1.45; } } }
    else { post('#f7f0e4', 4.6, 0.26); for (const s of [-1, 1]) { const p = P(s * e, 4.4); g.ball(p[0], p[1], p[2], 0.5, acc, { glow: gl, jit: 0.02, n: 7, rows: 5 }); } }
    for (const s of [-1, 1]) { const p = P(s * (e - 0.4), 0.9, -2); g.bar([p[0], p[1] - 2, p[2]], p, 0.14, '#4a4450'); g.box(p[0], p[1], p[2], 0.3, 0.34, 0.3, acc, { glow: 0.6 + gl, ry }); } // two small lamps: the hint
  }
  add(cg, cutM, 'cuts'); add(deco, mats.prop, 'cutgates', true);
  return { group, own };
}
