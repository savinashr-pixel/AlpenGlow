// One-off set pieces and moving things for each place.
import * as THREE from 'three';
import { Geo, C, SKY_GLSL, TAU, lerp, worldMaterial } from './util.js';
import { P } from './props.js';
import { MARKS } from './landmarks2.js';

export function buildLandmarks(sc, U, sky) {
  const { track, ground, th, mats } = sc, def = track.def, t = def.theme, group = new THREE.Group(), anim = [], hw = ground.hw, acc = def.palette.accent;
  const put = (geo, name, mat = mats.prop, cast = true) => { const m = new THREE.Mesh(geo.build ? geo.build() : geo, mat); m.name = name; m.castShadow = cast; group.add(m); return m; };
  const spot = (u, d) => { const s = track.sampleAt(u * track.length), x = s.pos.x + s.right.x * d, z = s.pos.z + s.right.z * d; return { x, z, y: ground.at(x, z), yaw: Math.atan2(-Math.sign(d) * s.right.x, -Math.sign(d) * s.right.z), s }; };
  // looks along the lap for a place that is clear of every leg, dry (or wet) and gentle enough
  const find = (u0, u1, dMin, dMax, r, o = {}) => {
    let best = null;
    for (let i = 0; i < 260; i++) {
      const side = o.side || (sc.rand() < 0.5 ? -1 : 1), q = spot(lerp(u0, u1, sc.rand()), side * lerp(dMin, dMax, sc.rand()));
      if (ground.roadDist(q.x, q.z) < hw + 9 + r || !!o.wet !== !!sc.wet(q.x, q.z)) continue;
      const v = ground.slope(q.x, q.z) + sc.rand() * 0.1 - (o.high ? q.y * 0.02 : 0); if (!best || v < best.v) { q.v = v; best = q; }
    }
    if (best) sc.reserve(best.x, best.z, r); return best;
  };
  const inSide = ground.rightInside ? 1 : -1, W = th.water;

  // waterfalls (or lava falls) run down the steepest line of the terrain itself
  const falls = (count, dMin, dMax, colA, colB, glow, minDrop) => {
    const pos = [], uv = [], cand = [], used = [];
    for (let i = 0; i < 900; i++) { const q = spot(sc.rand(), (sc.rand() < 0.5 ? -1 : 1) * lerp(dMin, dMax, sc.rand())); if (ground.roadDist(q.x, q.z) < hw + 26) continue; const g = ground.slope(q.x, q.z); if (g > 0.6 && q.y > minDrop) cand.push([g + q.y * 0.012, q]); }
    cand.sort((a, b) => b[0] - a[0]);
    for (const [, q] of cand) {
      if (used.length >= count) break; if (used.some((v) => Math.hypot(v.x - q.x, v.z - q.z) < 130)) continue;
      const path = [[q.x, q.y, q.z]]; let x = q.x, z = q.z;
      for (let k = 0; k < 40; k++) { const gx = ground.at(x + 4, z) - ground.at(x - 4, z), gz = ground.at(x, z + 4) - ground.at(x, z - 4), l = Math.hypot(gx, gz); if (l < 0.5) break; x -= (gx / l) * 5; z -= (gz / l) * 5; if (ground.roadDist(x, z) < hw + 14) break; const y = ground.at(x, z); path.push([x, y, z]); if (W && !W.lava && y < W.y) break; }
      if (path[0][1] - path[path.length - 1][1] < minDrop) continue; used.push(q);
      let v = 0;
      for (let k = 0; k < path.length - 1; k++) {
        const a = path[k], b = path[k + 1], p = path[Math.max(0, k - 1)], n = path[Math.min(path.length - 1, k + 2)], w0 = 2.6 + k * 0.28, w1 = w0 + 0.28, up = 1.3;
        const na = [-(b[2] - p[2]), b[0] - p[0]], nb = [-(n[2] - a[2]), n[0] - a[0]], la = Math.hypot(...na) || 1, lb = Math.hypot(...nb) || 1, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const e = (q2, m, l, w) => [q2[0] + (m[0] / l) * w, q2[1] + up, q2[2] + (m[1] / l) * w], A = e(a, na, la, w0), B = e(a, na, la, -w0), D = e(b, nb, lb, w1), E = e(b, nb, lb, -w1);
        pos.push(...A, ...D, ...B, ...B, ...D, ...E); uv.push(0, v, 0, v + L, 1, v, 1, v, 0, v + L, 1, v + L); v += L;
      }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...U, cA: { value: C(colA).clone() }, cB: { value: C(colB).clone() } },
      vertexShader: 'varying vec2 vU; varying vec3 vP; void main(){ vU = uv; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec2 vU; varying vec3 vP; uniform float uTime, uFogMax; uniform vec2 uFogNF; uniform vec3 cA, cB; ${SKY_GLSL}
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){ float edge = abs(vU.x - 0.5) * 2.0; float lane = floor(vU.x * 9.0);
        float n = h(vec2(lane, floor((vU.y - uTime * ${glow ? '3.0' : '16.0'}) / 5.0 + h(vec2(lane, 1.0)) * 4.0)));
        if (edge > 0.82 + 0.3 * h(vec2(floor(vU.y / 3.0), 4.0))) discard;
        vec3 col = mix(cA, cB, step(0.45, n) * 0.7 + 0.3 * n) * ${glow ? '1.35' : '1.0'};
        vec3 d = vP - cameraPosition; float l = length(d); d /= l; col = mix(col, skyBase(vec3(d.x, 0.02, d.z)), smoothstep(uFogNF.x, uFogNF.y, l) * uFogMax);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }` });
    const mesh = new THREE.Mesh(g, m); mesh.name = 'waterfall'; group.add(mesh);
  };
  const boats = (n, list) => {
    for (let i = 0; i < n; i++) {
      const q = find(0, 1, 60, 230, 7, { wet: true, side: W.mode === 'outside' ? -inSide : inSide }); if (!q) continue;
      const m = put(P.boat(list[i % list.length]), 'boat', mats.prop2, false), y = W.y, a0 = sc.rand() * TAU, r = 6;
      anim.push((tm) => { const a = a0 + tm * 0.05; m.position.set(q.x + Math.cos(a) * r, y + Math.sin(tm * 1.1 + a0) * 0.18, q.z + Math.sin(a) * r); m.rotation.set(Math.sin(tm * 0.9 + a0) * 0.05, -a, Math.sin(tm * 0.7 + a0) * 0.07); });
    }
  };

  const wetMat = () => { const m = worldMaterial(U, { wet: 0.7, name: 'pool' }); own.push(m); return m; }, own = [];
  if (MARKS[t]) MARKS[t]({ put, spot, find, falls, boats, anim, group, acc, hw, inSide, W, track, ground, sc, mats, U, wetMat });
  else if (t === 'alps') {
    const q = find(0.08, 0.15, 30, 52, 11, { side: 1 }) || find(0.05, 0.2, 30, 70, 11); if (q) { const m = put(P.church(), 'church'); m.position.set(q.x, q.y + 0.3, q.z); m.rotation.y = q.yaw; }
    const top = find(0.5, 0.75, 40, 150, 4, { high: true }); if (top) { const g = new Geo(1); g.bar([0, -1, 0], [0, 9, 0], 0.7, '#4a3038'); g.bar([-2.4, 6.4, 0], [2.4, 6.4, 0], 0.7, '#4a3038'); const m = put(g, 'summitcross'); m.position.set(top.x, top.y, top.z); }
    falls(3, 40, 210, '#ffd9d0', '#b48fc4', 0, 26);
  } else if (t === 'glacier') falls(3, 34, 200, '#c8f2ff', '#5cc0ee', 0, 14);
  else if (t === 'fjord') { falls(6, 34, 210, '#ffffff', '#a9c8d8', 0, 24); boats(5, [{ sail: null, hull: '#2f6f9a' }, { sail: null, hull: '#ffffff' }, { hull: '#7a4030', sail: '#f4e6d4' }]); }
  else if (t === 'meadow') { // a cable car right across the lake
    boats(6, [{}, { sail: '#ffd23f' }, { sail: '#ff8fb8' }]);
    const a = spot(0.2, -inSide * 60), b = spot(0.72, -inSide * 60), H = 44, g = new Geo(3), A = [a.x, a.y + H, a.z], B = [b.x, b.y + H, b.z];
    for (const q of [a, b]) { g.box(q.x, q.y - 4, q.z, 9, 12, 9, '#e8e4de', { ry: q.yaw }); g.gable(q.x, q.y + 8, q.z, 9, 3, 9, '#a4493c', '#e8e4de', { ry: q.yaw, over: 0.8 }); for (const s of [-1, 1]) g.bar([q.x + s * 3, q.y, q.z], [q.x + s * 0.9, q.y + H, q.z], 0.9, '#c9ccd6'); g.box(q.x, q.y + H, q.z, 5, 1, 1.4, '#e8413a', { bottom: true }); sc.reserve(q.x, q.z, 10); }
    const nx = -(B[2] - A[2]), nz = B[0] - A[0], l = Math.hypot(nx, nz), Yc = (u) => lerp(A[1], B[1], u) - Math.sin(Math.PI * u) * 13, X = (u, o) => lerp(A[0], B[0], u) + (nx / l) * o, Z = (u, o) => lerp(A[2], B[2], u) + (nz / l) * o;
    for (const o of [-2, 2]) for (let i = 0; i < 24; i++) g.bar([X(i / 24, o), Yc(i / 24), Z(i / 24, o)], [X((i + 1) / 24, o), Yc((i + 1) / 24), Z((i + 1) / 24, o)], 0.22, '#3d4152'); put(g, 'over:cablecar', mats.prop2, false);
    const c = new Geo(4); c.bar([0, 0, 0], [0, -2.6, 0], 0.2, '#3d4152'); c.box(0, -5.6, 0, 3, 3, 4.4, '#e8413a', { bottom: true }); for (const s of [1, -1]) { c.box(s * 1.52, -4.3, 0, 0.06, 1.2, 3.8, '#cfeaff', { glow: 0.3 }); c.box(0, -4.3, s * 2.22, 2.4, 1.2, 0.06, '#cfeaff', { glow: 0.3 }); }
    const geo = c.build(), yaw = Math.atan2(B[0] - A[0], B[2] - A[2]);
    for (let i = 0; i < 6; i++) { const m = put(geo, 'over:gondola', mats.prop, false), o = i % 2 ? 2 : -2; m.rotation.y = yaw; anim.push((tm) => { let u = (tm * 0.012 + i / 6) % 1; if (i % 2) u = 1 - u; m.position.set(X(u, o), Yc(u), Z(u, o)); m.rotation.z = Math.sin(tm * 0.8 + i) * 0.03; }); }
  } else if (t === 'aurora') {
    const g = new Geo(5); for (let i = 0; i < 7; i++) { const q = find(0, 1, 70, 200, 6, { wet: true, side: inSide }); if (!q) continue; g.at(q.x, W.y, q.z, sc.rand() * 6); g.cyl(0, 0, 0, 2.4, 0, 3, 6, ['#ff8a3a', '#ffd23f', '#ff5a7a'][i % 3], { glow: 0.9 }); g.cyl(3.4, 0.02, 0, 0.8, 0.8, 0.05, 8, '#0a2038'); g.box(3.4, 0, 1.6, 0.5, 1.1, 0.5, '#d8404a'); g.m = null; } if (g.tris) put(g, 'icefishing');
    const s = new Geo(6); for (const u of [0.02, 0.98]) for (const d of [-1, 1]) { const q = spot(u, d * (hw + 13)); s.at(q.x, q.y, q.z, q.yaw); s.ball(0, 0.9, 0, 1.3, '#eef5ff', { jit: 0.03 }); s.ball(0, 2.7, 0, 0.95, '#eef5ff', { jit: 0.03 }); s.ball(0, 4.1, 0, 0.66, '#eef5ff', { jit: 0.03 }); s.box(0, 4.0, 0.7, 0.2, 0.2, 0.7, '#ff8a3a'); s.box(0, 3.3, 0, 1.5, 0.3, 1.5, acc, { glow: 0.5 }); s.cyl(0, 4.6, 0, 0.6, 0.5, 0.9, 8, '#22264f'); } put(s, 'snowman');
  } else if (t === 'volcano') {
    falls(5, 36, 210, '#ff5a14', '#ffd04a', 1, 16);
    const c = ground.centre, pk = th.mtn.peaks[0], cx = c.x + Math.cos(pk.a) * pk.r, cz = c.z + Math.sin(pk.a) * pk.r, top = th.mtn.base + pk.h * 0.83, N = 220;
    const geo = new THREE.BufferGeometry(), sd = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) sd[i] = sc.rand(); geo.setAttribute('position', new THREE.BufferAttribute(sd, 3)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const smokeV = `float l = fract(position.x + uTime * 0.022); vL = l; vR = position.y; float a = position.y * 6.28; float r = 30.0 + l * 190.0 * position.z; vec3 p = uO + vec3(cos(a) * r - l * l * 420.0, l * 560.0 - 20.0, sin(a) * r); float sz = 70.0 + 190.0 * l;`;
    const emberV = `float l = fract(position.x * 7.0 + uTime * (0.12 + 0.07 * position.y)); vL = l; vR = position.z; float a = position.y * 6.28, v = 40.0 + 90.0 * position.z; vec3 p = uO + vec3(cos(a) * v * l, 330.0 * (0.5 + 0.5 * position.x) * l - 430.0 * l * l + 10.0, sin(a) * v * l); float sz = (9.0 + 12.0 * position.x) * (1.0 - 0.6 * l);`;
    const smokeF = `vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; float lit = smoothstep(-0.3, 0.3, c.y); vec3 col = mix(vec3(0.95, 0.24, 0.05), mix(vec3(0.05, 0.03, 0.05), vec3(0.2, 0.09, 0.1), lit * vR), smoothstep(0.0, 0.2, vL)); gl_FragColor = vec4(col + uFlash * 0.2, smoothstep(0.5, 0.36, d) * 0.62 * smoothstep(1.0, 0.55, vL) * smoothstep(0.0, 0.03, vL));`;
    const emberF = `float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(mix(vec3(1.0, 0.75, 0.25), vec3(1.0, 0.16, 0.02), vL) * 1.3, (1.0 - vL * vL) * smoothstep(0.5, 0.2, d));`;
    for (const smoke of [1, 0]) {
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending, uniforms: { ...U, uO: { value: new THREE.Vector3(cx, top, cz) }, uPx: { value: 700 } },
        vertexShader: `uniform vec3 uO; uniform float uTime, uPx; varying float vL, vR; void main(){ ${smoke ? smokeV : emberV} vec4 q = viewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * q; gl_PointSize = uPx * sz / max(-q.z, 1.0); }`,
        fragmentShader: `varying float vL, vR; uniform float uFlash; void main(){ ${smoke ? smokeF : emberF}\n#include <colorspace_fragment>\n }` });
      const p = new THREE.Points(geo, m); p.name = smoke ? 'sky:plume' : 'sky:eruption'; p.frustumCulled = false; p.renderOrder = smoke ? -40 : -39; group.add(p);
    }
  } else if (t === 'canyon') {
    const ag = P.arch().build();
    for (const [u, k] of [[0.85, 1.28], [0.885, 1.46]]) { const q = track.sampleAt(u * track.length), m = put(ag, 'over:arch', mats.prop2); m.position.set(q.pos.x, q.pos.y, q.pos.z); m.rotation.y = Math.atan2(q.tangent.x, q.tangent.z); m.scale.setScalar(k); for (const s of [-1, 1]) sc.reserve(q.pos.x + q.right.x * 24 * s, q.pos.z + q.right.z * 24 * s, 9); }
    const g = new Geo(5); for (let i = 0; i < 5; i++) { const q = find(0, 1, 30, 90, 4); if (!q) continue; g.at(q.x, q.y, q.z, sc.rand() * 6); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.bar([x * 1.6, -1, z * 1.6], [x, 8, z], 0.24, '#7d5a48'); g.cyl(0, 8, 0, 2, 2, 3, 9, '#a8704e'); g.cyl(0, 11, 0, 2.3, 0, 1.3, 9, '#7d4a3a'); g.m = null; } if (g.tris) put(g, 'watertower');
  } else if (t === 'coast') {
    boats(9, [{}, { sail: '#ff7a4a' }, { sail: '#ffffff', hull: '#1f6fc4' }]);
    let q = null; for (let i = 0; i < 300 && !q; i++) { const c = spot(lerp(0.12, 0.27, i / 300), -inSide * lerp(26, 40, sc.rand())); if (c.y > 6 && ground.roadDist(c.x, c.z) > hw + 15) q = c; } q = q || spot(0.2, -inSide * 28);
    const g = new Geo(3); g.cyl(0, -14, 0, 9, 6.5, 14.5, 9, '#efe4cc', { jit: 0.2 }); for (let i = 0; i < 6; i++) g.cyl(0, 0.4 + i * 4, 0, 3.4 - i * 0.24, 3.16 - i * 0.24, 4, 12, i % 2 ? '#e8503a' : '#ffffff', { cap: false }); g.cyl(0, 24.4, 0, 2.9, 2.9, 0.6, 12, '#2f3a56'); g.cyl(0, 25, 0, 1.6, 1.6, 2.6, 10, '#fff2b0', { glow: 1.4 }); g.cyl(0, 27.6, 0, 2.2, 0, 2.2, 10, '#e8503a');
    const m = put(g, 'lighthouse'); m.position.set(q.x, Math.max(q.y, 3), q.z); m.rotation.y = q.yaw; sc.reserve(q.x, q.z, 12);
  } else if (t === 'blossom') {
    const tg = P.torii({ w: 2 * hw + 17, h: 11.5 }).build();
    for (const u of [0.115, 0.13, 0.145, 0.68, 0.9]) { const q = track.sampleAt(u * track.length), m = put(tg, 'over:torii'); m.position.set(q.pos.x, q.pos.y, q.pos.z); m.rotation.y = Math.atan2(q.tangent.x, q.tangent.z); for (const s of [-1, 1]) sc.reserve(q.pos.x + q.right.x * (hw + 8.5) * s, q.pos.z + q.right.z * (hw + 8.5) * s, 3); }
    const q = find(0.02, 0.1, 34, 60, 11) || find(0, 0.3, 34, 90, 11);
    if (q) {
      const g = new Geo(4); g.box(0, -5, 0, 17, 6, 17, '#a9a39c'); let y = 1;
      for (let i = 0; i < 5; i++) { const w = 11 - i * 1.45; g.box(0, y, 0, w, 3.4, w, '#f2e6d2'); for (const s of [1, -1]) { g.box(0, y + 0.4, (s * w) / 2, w * 0.5, 2.2, 0.12, '#ffce7a', { glow: 0.9 }); g.box((s * w) / 2, y + 0.4, 0, 0.12, 2.2, w * 0.5, '#ffce7a', { glow: 0.9 }); for (const k of [1, -1]) g.box((s * w) / 2, y, (k * w) / 2, 0.45, 3.4, 0.45, '#d8433a'); } g.box(0, y + 3.3, 0, w + 5, 0.35, w + 5, '#d8433a', { bottom: true }); g.box(0, y + 3.6, 0, w + 5.4, 1.7, w + 5.4, '#46506e', { tx: 0.5, tz: 0.5 }); y += 5; }
      g.bar([0, y, 0], [0, y + 6, 0], 0.4, '#ffcf6a', 0.6); const m = put(g, 'pagoda'); m.position.set(q.x, q.y + 0.4, q.z); m.rotation.y = q.yaw; m.scale.setScalar(1.25);
    }
  } else if (t === 'city') {
    const q = spot(0.42, -inSide * 90), g = new Geo(9); g.vary = 0.03; g.cyl(0, -2, 0, 17, 11, 70, 12, '#1a1a40'); g.cyl(0, 68, 0, 11, 14, 60, 12, '#20204c'); g.cyl(0, 128, 0, 14, 5, 34, 12, '#1a1a40'); g.bar([0, 160, 0], [0, 205, 0], 1.2, '#3a3b66'); g.vary = 0;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, c = Math.cos(a), s = Math.sin(a); g.bar([c * 17.2, 0, s * 17.2], [c * 11.2, 68, s * 11.2], 0.5, i % 2 ? '#2ee6ff' : '#8a5bff', 1.3); g.bar([c * 11.2, 68, s * 11.2], [c * 14.2, 128, s * 14.2], 0.5, i % 2 ? '#ff2e93' : '#8a5bff', 1.3); }
    const m = put(g, 'halotower', mats.prop, false); m.position.set(q.x, q.y, q.z); sc.reserve(q.x, q.z, 30);
    [[34, 1.7, '#ff2e93', 96], [27, 1.2, '#2ee6ff', 112], [21, 1, '#ffc23c', 146]].forEach(([r, w, c, y], i) => {
      const k = new Geo(2); for (let j = 0; j < 40; j++) { if (j % 10 === 9) continue; const a = (j / 40) * TAU, b = ((j + 1) / 40) * TAU; k.bar([Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(b) * r, 0, Math.sin(b) * r], w, c, 1.7); }
      const h = put(k, 'halo', mats.prop, false); h.position.set(q.x, q.y + y, q.z); anim.push((tm) => { h.rotation.set(Math.sin(tm * 0.2 + i) * 0.16, tm * (i % 2 ? -0.2 : 0.16), Math.cos(tm * 0.17 + i) * 0.16); });
    });
    const cg = P.crane().build(); for (const u of [0.03, 0.09, 0.15]) { const c = track.sampleAt(u * track.length), n = put(cg, 'crane', mats.prop, false); n.position.set(c.pos.x, 2, -33); n.rotation.y = Math.PI / 2; sc.reserve(c.pos.x, -33, 9); }
  } else if (t === 'jungle') {
    falls(5, 34, 170, '#e8fff4', '#8fc8b0', 0, 14);
    const q = find(0.02, 0.12, 48, 80, 22) || find(0, 0.5, 48, 110, 20);
    if (q) {
      const g = new Geo(8); g.vary = 0.14; for (let i = 0; i < 6; i++) { const w = 38 - i * 5.6; g.box(0, i * 3.6 - (i ? 0 : 6), 0, w, 3.6 + (i ? 0 : 6), w, i % 2 ? '#8a8f78' : '#7a806a', { tx: 0.95, tz: 0.95, top: '#6f8f55' }); }
      for (let k = 0; k < 18; k++) g.box(0, k * 1.2 - 0.4, 20.4 - k * 0.92, 6.4, 1.3, 1.4, '#a3a78e'); g.box(0, 21.4, 0, 9, 6.4, 9, '#8a8f78'); g.box(0, 27.8, 0, 11.5, 1.6, 11.5, '#a3a78e', { bottom: true }); g.box(0, 21.4, 4.55, 3, 4.4, 0.1, '#ffb347', { glow: 1.2 }); for (const s of [-1, 1]) g.box(s * 5.6, 0, 20.4, 1.6, 3, 1.6, '#ffc02e', { glow: 0.5 });
      const m = put(g, 'temple'); m.position.set(q.x, q.y, q.z); m.rotation.y = q.yaw;
    }
  } else if (t === 'salt') {
    const ys = [-0.98, -0.75, -0.4, 0, 0.4, 0.72, 0.93, 1], n = 12, R = (y) => 8 * Math.sqrt(Math.max(0, 1 - y * y)) * (y < 0 ? 1 + y * 0.32 : 1);
    const geos = [['#ff5a4f', '#ffd23f'], ['#5b3df5', '#ffffff'], ['#1fb5a8', '#ffe08a'], ['#ff8fb8', '#ffffff'], ['#ff8a3a', '#22264f']].map(([a, b]) => {
      const g = new Geo(3), q = (k, y) => [Math.cos((k / n) * TAU) * R(y), 16 + y * 9, Math.sin((k / n) * TAU) * R(y)];
      for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < n; i++) g.quad(q(i + 1, ys[j]), q(i, ys[j]), q(i, ys[j + 1]), q(i + 1, ys[j + 1]), (i + (j > 2 ? 1 : 0)) % 2 ? a : b, 0.14);
      g.box(0, 0, 0, 2.6, 2, 2.6, '#8a5a3a', { bottom: true }); for (const x of [-1, 1]) for (const z of [-1, 1]) g.bar([x * 1.2, 2, z * 1.2], [x * 1.9, 8, z * 1.9], 0.09, '#5a4038'); g.box(0, 3.4, 0, 0.5, 1.4, 0.5, '#ffd070', { glow: 2, bottom: true }); return g.build();
    });
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * TAU + 0.3, r = 90 + ((i * 97) % 480), c = ground.centre, x = c.x + Math.cos(a) * (r + 160), z = c.z + Math.sin(a) * (r * 0.8 + 60), y = 24 + ((i * 53) % 90), s = 1.1 + ((i * 31) % 10) / 9;
      const m = put(geos[i % geos.length], 'over:balloon', mats.prop, false), k = new THREE.Mesh(m.geometry, mats.mirror); k.name = 'mirror:balloon'; group.add(k); m.scale.setScalar(s); k.scale.set(s, -s, s);
      anim.push((tm) => { const yy = y + Math.sin(tm * 0.13 + i) * 5; m.position.set(x + Math.sin(tm * 0.03 + i) * 22, yy, z + Math.cos(tm * 0.026 + i) * 22); m.rotation.y = i + tm * 0.03; k.position.set(m.position.x, 2 * W.y - yy, m.position.z); k.rotation.y = m.rotation.y; });
    }
    if (sky.mountains) { const k = new THREE.Mesh(sky.mountains.geometry, sky.mountains.material); k.name = 'mirror:mountains'; k.scale.y = -1; k.position.copy(sky.mountains.position); k.position.y = 2 * W.y; k.frustumCulled = false; k.renderOrder = -45; group.add(k); }
  }
  return { group, update(time) { for (let i = 0; i < anim.length; i++) anim[i](time); } };
}
