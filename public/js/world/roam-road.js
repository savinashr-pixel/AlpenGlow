// Valmora's road ribbons, laid exactly on heightAt: tarmac (or dirt, snow, ice) with markings drawn by the shader, and the shoulders that run
// into the land. Also nitro pads, stunt ramps and the walls of ice over the covered ways.
import * as THREE from 'three';
import { Geo, C, clamp, lerp, smooth, noise2 } from './util.js';

const HALF = 2048, TILE = 512, T = (HALF * 2) / TILE;
const SURF = { asphalt: ['#4b4a58', '#565464'], dirt: ['#a47a55', '#b58a62'], sand: ['#dcbc86', '#e6cb98'], snow: ['#dbe6f6', '#e8f0fb'], ice: ['#a9dcf2', '#c4e9f8'] };
const KIND = (r) => (r.surface === 'asphalt' ? (r.kind === 'highway' ? 1 : r.kind === 'mountain' ? 3 : 2) : r.surface === 'snow' ? 5 : r.surface === 'ice' ? 6 : 4);

export function buildRoads({ map, paint, mats, scene, L }) {
  const { ROAM, heightAt, roadAt } = map, tiles = new Map(), group = new THREE.Group(), q = {}; group.name = 'roads';
  const tile = (x, z) => { const k = Math.floor((x + HALF) / TILE) + T * Math.floor((z + HALF) / TILE); let t = tiles.get(k); if (!t) tiles.set(k, (t = { road: { p: [], c: [], r: [] }, loose: { p: [], c: [], r: [] }, side: { p: [], c: [] } })); return t; };
  const push = (b, pts, cols, rds) => { for (const i of [0, 1, 2, 1, 3, 2]) { b.p.push(...pts[i]); b.c.push(...cols[i]); if (rds) b.r.push(...rds[i]); } };
  // where a dirt track runs into tarmac it dips just under it, so the tarmac's edge stays clean
  const hard = ROAM.roads.filter((r) => r.surface === 'asphalt'), under = (x, z) => { for (const r of hard) { const h = r.width / 2 + 0.45; for (let i = 0; i < r.points.length - 1; i++) { const a = r.points[i], b = r.points[i + 1]; if (Math.abs(a.x - x) + Math.abs(a.z - z) > h * 2 + 24) continue; const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)), ex = a.x + dx * t - x, ez = a.z + dz * t - z; if (ex * ex + ez * ez < h * h) return true; } } return false; };
  const fine = (Q) => Q.flatMap((a, i) => { const b = Q[i + 1]; if (!b || !(under(a.x, a.z) || under(b.x, b.z))) return [a]; return [0, 1, 2, 3, 4].map((k) => ({ x: lerp(a.x, b.x, k / 5), y: lerp(a.y, b.y, k / 5), z: lerp(a.z, b.z, k / 5) })); }); // short rows there
  const all = [...ROAM.roads, ...ROAM.secrets.map((s) => ({ ...s, kind: 'dirt' }))].sort((a, b) => (KIND(a) > 3) - (KIND(b) > 3));
  for (const r of all) {
    const hw = r.width / 2, loose = KIND(r) > 3, P = loose ? fine(r.points) : r.points, col = SURF[r.surface].map(C), kind = KIND(r); let along = 0; const rows = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / l, tz = (b.z - a.z) / l, p = P[i]; if (i) along += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z);
      
      let plain = false; for (const o of [-hw - 1, -hw * 0.5, hw * 0.5, hw + 1]) { const w = roadAt(p.x - tz * o, p.z + tx * o, q); if (w && q.roadId !== r.id && q.edge < 1) plain = true; }
      const dip = plain && kind > 3, memo = new Map(), at = (o) => { let v = memo.get(o); if (!v) { const x = p.x - tz * o, z = p.z + tx * o; memo.set(o, (v = [x, heightAt(x, z) - (dip && Math.abs(o) <= hw && under(x, z) ? 0.3 : 0), z])); } return [v[0], v[1], v[2]]; }, // each row is used by two strips
        dyes = new Map(), dye = (o, w) => { const k = o + w[1] * 1e4; let v = dyes.get(k); if (!v) { paint(w[0], w[2], w[1], (v = []), 0, 8); dyes.set(k, v); } return [v[0], v[1], v[2]]; };
      const bridge = roadAt(p.x, p.z, q)?.bridge && q.roadId === r.id, off = bridge ? [hw, hw + 0.9, hw + 1.9, hw + 1.9] : [hw, hw + 1.5, hw + 3.6, hw + 6.2, hw + 9.6];
      rows.push({ at, dye, along, plain, bridge, off, n: noise2(p.x * 0.03, p.z * 0.03), x: p.x, z: p.z });
    }
    const lanes = (loose && L.lanes > 4 ? [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1] : [-1, -0.5, 0, 0.5, 1]).map((v) => v * hw);
    for (let i = 0; i < rows.length - 1; i++) {
      const A = rows[i], B = rows[i + 1], t = tile((A.x + B.x) / 2, (A.z + B.z) / 2), k = A.plain || B.plain ? (kind < 4 ? 0 : kind) : kind, shade = (R) => { const c = col[0].clone().lerp(col[1], R.n); return [c.r, c.g, c.b]; }, ca = shade(A), cb = shade(B);
      for (let j = 0; j < lanes.length - 1; j++) push(kind > 3 ? t.loose : t.road, [A.at(lanes[j]), A.at(lanes[j + 1]), B.at(lanes[j]), B.at(lanes[j + 1])], [ca, ca, cb, cb], [[lanes[j], A.along, hw, k], [lanes[j + 1], A.along, hw, k], [lanes[j], B.along, hw, k], [lanes[j + 1], B.along, hw, k]]);
      const br = A.bridge && B.bridge, off = br ? A.off : [hw, hw + 1.5, hw + 3.6, hw + 6.2, hw + 9.6];
      for (const s of [1, -1]) for (let j = 0; j < off.length - 1; j++) {
        const pts = [A.at(s * off[j]), A.at(s * off[j + 1]), B.at(s * off[j]), B.at(s * off[j + 1])], mx = (pts[0][0] + pts[3][0]) / 2, mz = (pts[0][2] + pts[3][2]) / 2; let hide = false;
        if (br && j === 2) for (const m of [1, 3]) pts[m][1] = Math.max(-14, pts[m - 1][1] - 3.2); // the bridge's side
        else { if (roadAt(mx, mz, q) && q.edge < -0.25) hide = true; for (const w of pts) if (!hide && roadAt(w[0], w[2], q) && q.roadId !== r.id && q.edge < -0.6) hide = true; if (j === off.length - 2) for (const m of [1, 3]) pts[m][1] -= 0.12; }
        if (hide) continue;
        const cols = pts.map((w, m) => { let o; if (br) { const g = j === 2 ? 0.3 : 0.42; o = [g, g * 0.96, g * 1.02]; } else { o = (m < 2 ? A : B).dye(s * off[j + (m % 2)], w); if (j === 0 && kind < 4) { const e = m % 2 ? 0.3 : 0.75; o[0] = lerp(o[0], 0.3, e); o[1] = lerp(o[1], 0.27, e); o[2] = lerp(o[2], 0.28, e); } } return o; });
        push(t.side, s > 0 ? pts : [pts[1], pts[0], pts[3], pts[2]], s > 0 ? cols : [cols[1], cols[0], cols[3], cols[2]]);
      }
      if (br) { // underside and piers
        const l = [A.at(-hw - 1.9), A.at(hw + 1.9), B.at(-hw - 1.9), B.at(hw + 1.9)].map((w) => [w[0], w[1] - 3.2, w[2]]), g = [0.2, 0.2, 0.23]; for (const w of l) w[1] = Math.max(-14, w[1] + 0); push(t.side, [l[1], l[0], l[3], l[2]], [g, g, g, g]);
        if (i % 6 === 3) { const gy = map.groundAt(A.x, A.z), y = rows[i].at(0)[1] - 3; if (y - gy > 3) { const h = Math.atan2(B.x - A.x, B.z - A.z), geo = new Geo(1); geo.at(A.x, gy - 4, A.z, h).box(0, 0, 0, r.width * 0.72, y - gy + 4.4, 2.2, '#b9b2b4', { tx: 1.25 }); t.side.p.push(...geo.p); t.side.c.push(...geo.c); } }
      }
    }
  }
  for (const [, t] of tiles) for (const [name, b, m] of [['road', t.road, mats.road], ['loose', t.loose, mats.loose], ['shoulder', t.side, mats.shoulder]]) {
    if (!b.p.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(b.p.length / 3), 1)); if (b.r) g.setAttribute('rd', new THREE.Float32BufferAttribute(b.r, 4)); g.computeVertexNormals(); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m); mesh.name = name; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = name === 'road' ? 2 : name === 'loose' ? 1 : 0; group.add(mesh);
  }
  scene.add(group);

  // ---- nitro pads: one mesh, the flow is in the shader
  {
    const p = [], uv = []; for (const s of ROAM.sites) if (s.type === 'pad') { const f = [Math.sin(s.heading), Math.cos(s.heading)], n = Math.ceil(s.length / 3.5), W = s.width / 2, V = (d, o) => { const x = s.x + f[0] * d - f[1] * o, z = s.z + f[1] * d + f[0] * o; return [x, heightAt(x, z) + 0.07, z]; }; for (let i = 0; i < n; i++) { const a = (i / n) * s.length, b = ((i + 1) / n) * s.length; for (const [d, o] of [[a, -W], [a, W], [b, -W], [a, W], [b, W], [b, -W]]) { p.push(...V(d, o)); uv.push(o / W, d, s.length, s.width); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('pd', new THREE.Float32BufferAttribute(uv, 4)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats.pad); m.name = 'pads'; m.renderOrder = 3; m.frustumCulled = false; group.add(m);
  }
  // ---- stunt ramps: deck height * u^1.5 over the ground, as physics has it
  {
    const g = new Geo(3); for (const s of ROAM.sites) if (s.type === 'ramp') {
      const f = [Math.sin(s.heading), Math.cos(s.heading)], N = 10, W = s.width / 2, V = (u, o, up = 0) => { const d = u * s.length, x = s.x + f[0] * d - f[1] * o, z = s.z + f[1] * d + f[0] * o; return [x, heightAt(x, z) + up, z]; }, Y = (u) => s.height * Math.pow(u, 1.5), a = s.twist ? '#7b3ff2' : '#ff5a2e', b = '#fff3e2', d = s.twist ? '#b39af0' : '#ffb48a';
      for (let i = 0; i < N; i++) { const u = i / N, v = (i + 1) / N; for (let j = 0; j < 4; j++) { const o = -W + (j / 4) * s.width, q = o + s.width / 4, band = s.twist ? (i + (s.twist > 0 ? j : 4 - j)) % 4 < 2 : (i % 3 === 2); g.quad(V(u, o, Y(u) + 0.03), V(u, q, Y(u) + 0.03), V(v, q, Y(v) + 0.03), V(v, o, Y(v) + 0.03), band ? b : a, band ? 0.5 : 0.35); }
        for (const k of [1, -1]) { const e = (w) => Math.max(0, Y(w) - 0.28); g.quad(V(u, k * (W + 0.02), e(u)), V(v, k * (W + 0.02), e(v)), V(v, k * (W + 0.02), Y(v) + 0.04), V(u, k * (W + 0.02), Y(u) + 0.04), b, 0.3); const q = [V(u, k * W, -0.6), V(v, k * W, -0.6), V(v, k * W, Y(v) + 0.03), V(u, k * W, Y(u) + 0.03)]; k > 0 ? g.quad(q[0], q[1], q[2], q[3], d) : g.quad(q[1], q[0], q[3], q[2], d); } }
      g.quad(V(1, W, -0.6), V(1, -W, -0.6), V(1, -W, s.height + 0.03), V(1, W, s.height + 0.03), d); for (const k of [1, -1]) { const e = V(1, k * (W + 0.5), -0.5), t = V(1, k * (W + 0.5), s.height + 2.6); g.bar(e, t, 0.22, '#e8e6ee'); const h = V(0.86, k * (W + 0.5), s.height + 1.9); g.tri(t, h, [t[0], t[1] - 1.4, t[2]], a, 0.8).tri(h, t, [t[0], t[1] - 1.4, t[2]], a, 0.8); }
    }
    const m = new THREE.Mesh(g.build(), mats.prop2); m.name = 'ramps'; m.castShadow = m.receiveShadow = true; group.add(m);
  }
  // ---- covered ways: a faceted vault of ice, open at both ends, with light wells
  for (const cave of map.caves) {
    const g = new Geo(9), hw = cave.width / 2, big = cave.id === 'cathedral', N = 12, R = big ? 14 : 7.5, H = big ? 19 : 8.2, P = cave.points; g.vary = 0.12;
    const ring = (i, out) => { const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), rx = -(b.z - a.z) / l, rz = (b.x - a.x) / l, W = [], end = i === 0 || i === P.length - 1, sw = big ? 0.85 + 0.3 * Math.sin(i * 0.9) : 0.95 + 0.12 * Math.sin(i * 1.7); for (let k = 0; k <= N; k++) { const t = (k / N) * Math.PI, j = noise2(k * 3.1 + 5, i * 1.7), w = (hw + 1.9 + Math.sin(t) * (big ? 3.4 : 0.6) + j * 0.8) + (out ? R * 0.55 + (end ? 1 : 0) : 0), h = (H * sw + j * 1.6) + (out ? R * 0.5 : 0), c = -Math.cos(t), y = Math.sin(t); W.push([p.x + rx * w * Math.sign(c) * Math.pow(Math.abs(c), 0.7), p.y - 1.2 + h * Math.pow(y, 0.75), p.z + rz * w * Math.sign(c) * Math.pow(Math.abs(c), 0.7)]); } return W; };
    const I = P.map((_, i) => ring(i, false)), O = P.map((_, i) => ring(i, true)), tone = (i, k) => { const h = 1 - Math.abs(k + 0.5 - N / 2) / (N / 2), v = noise2(i * 0.45 + 3, k * 0.5) * 0.7 + noise2(i * 1.9, k * 1.7 + 8) * 0.3; return C('#1f6fb4').clone().lerp(C('#8fdcf7'), clamp(h * 0.75 + (v - 0.35) * 0.9)); }, frost = (i, k) => C('#b4dcf3').clone().lerp(C('#ffffff'), clamp(0.25 + (1 - Math.abs(k + 0.5 - N / 2) / (N / 2)) * 0.8 + (noise2(i * 0.5, k * 0.6 + 4) - 0.5) * 0.5));
    for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < N; k++) { const well = big && i % 5 === 2 && (k === 5 || k === 6); if (!well) { g.quad(I[i][k], I[i + 1][k], I[i + 1][k + 1], I[i][k + 1], tone(i, k), 0.34); g.quad(O[i][k + 1], O[i + 1][k + 1], O[i + 1][k], O[i][k], frost(i, k)); } }
    for (const [i, s] of [[0, 1], [P.length - 1, -1]]) for (let k = 0; k < N; k++) { const q = [I[i][k], I[i][k + 1], O[i][k + 1], O[i][k]]; s > 0 ? g.quad(q[0], q[1], q[2], q[3], '#9fdcf6', 0.2) : g.quad(q[1], q[0], q[3], q[2], '#9fdcf6', 0.2); }
    const m = new THREE.Mesh(g.build(), mats.ice); m.name = `cave:${cave.id}`; m.castShadow = true; group.add(m);
  }
  return group;
}

export function padMaterial(U) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -40, uniforms: U,
    vertexShader: 'attribute vec4 pd; varying vec4 vQ; varying float vF; void main(){ vQ = pd; vec4 m = viewMatrix * vec4(position, 1.0); vF = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec4 vQ; varying float vF; uniform float uTime, uNight; void main(){ float x = abs(vQ.x), s = vQ.y, L = vQ.z, ex = fwidth(vQ.x), far = smoothstep(420.0, 260.0, vF);
      float ch = fract((s - (1.0 - x) * 1.5) / 3.0 - uTime * 1.6), arrow = smoothstep(0.0, 0.08, ch) * smoothstep(0.5, 0.36, ch) * smoothstep(0.9, 0.86, x);
      float rim = smoothstep(0.88 - ex, 0.88, x) + smoothstep(0.34, 0.30, s) + smoothstep(L - 0.34, L - 0.30, s), pulse = 0.5 + 0.5 * sin(uTime * 5.0 - s * 0.35);
      vec3 base = vec3(0.02, 0.10, 0.26), hot = mix(vec3(0.05, 0.75, 1.0), vec3(0.55, 1.0, 0.95), pulse); vec3 c = mix(base, hot, arrow) + vec3(0.6, 1.0, 1.0) * clamp(rim, 0.0, 1.0) * 0.8; float a = mix(0.72, 1.0, max(arrow, clamp(rim, 0.0, 1.0)));
      gl_FragColor = vec4(c, a * far);
      #include <colorspace_fragment>
    }` });
}
