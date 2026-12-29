// Guidance in Valmora: floating signs over activities, light curtains around goals, waiting passengers, brass hares and the route painted on the road.
import * as THREE from 'three';
import { Geo, TAU, clamp } from './util.js';
import { roamMaterial } from './roam-env.js';

const G = (v = 0) => { const g = new Geo(4); g.vary = v; return g; };
// flat sign made of bars, seen from both sides
const line = (g, pts, w, col, glow = 0.9) => { for (let i = 0; i < pts.length - 1; i++) g.bar([pts[i][0], pts[i][1], 0], [pts[i + 1][0], pts[i + 1][1], 0], w, col, glow); return g; };
const diamond = (g, col, r = 1.5) => { for (const s of [1, -1]) { const p = [[0, r, 0], [-r, 0, 0], [0, -r, 0], [r, 0, 0]].map((q) => [q[0] * s, q[1], s * 0.05]); g.quad(p[0], p[1], p[2], p[3], '#141a3a', 0.25); } line(g, [[0, r], [-r, 0], [0, -r], [r, 0], [0, r]], 0.2, col, 1); return g; };
const SIGN = {
  speedtrap: ['#4fd8ff', (g, c) => { for (const x of [-0.5, 0.05, 0.6]) line(g, [[x - 0.3, 0.55], [x + 0.1, 0], [x - 0.3, -0.55]], 0.2, c); }],
  driftzone: ['#ff8a3a', (g, c) => line(g, [[-0.75, -0.45], [-0.35, 0.35], [0, 0], [0.35, -0.35], [0.75, 0.45]], 0.22, c)],
  jump: ['#ffd23f', (g, c) => { line(g, [[-0.7, -0.5], [0.1, -0.35], [0.6, 0.15]], 0.22, c); line(g, [[-0.35, 0.2], [0, 0.65], [0.35, 0.45]], 0.2, c); }],
  race: ['#ff4f8a', (g, c) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) g.box(-0.55 + i * 0.55, -0.75 + j * 0.5, 0, 0.5, 0.46, 0.4, c, { glow: 1, bottom: true }); }],
  football: ['#8fe388', (g, c) => { g.ball(0, 0, 0, 0.62, c, { jit: 0, n: 6, rows: 4, glow: 0.8 }); }],
  garage: ['#ff6a3a', (g, c) => { const p = []; for (let i = 0; i <= 6; i++) p.push([Math.cos((i / 6) * TAU) * 0.62, Math.sin((i / 6) * TAU) * 0.62]); line(g, p, 0.26, c); }],
  viewpoint: ['#b9a4ff', (g, c) => { line(g, [[-0.8, -0.45], [-0.25, 0.45], [0.1, -0.05], [0.35, 0.25], [0.8, -0.45], [-0.8, -0.45]], 0.18, c); }],
  police: ['#4fe0d0', (g, c) => { for (const y of [0.3, -0.25]) line(g, [[-0.65, y - 0.35], [0, y + 0.15], [0.65, y - 0.35]], 0.22, c); }],
  hideout: ['#c9a0ff', (g, c) => { line(g, [[-0.8, -0.15], [-0.2, 0.3], [0.45, 0.25], [0.85, 0.05]], 0.24, c); line(g, [[-0.2, 0.25], [0.05, -0.55]], 0.16, c); line(g, [[-0.3, 0.2], [-0.45, 0.65], [0.1, 0.3]], 0.18, c); }],
  suspect: ['#ffb52e', (g, c) => line(g, [[-0.5, 0.35], [0, -0.45], [0.5, 0.35], [-0.5, 0.35]], 0.24, c)], warden: ['#ff5a5a', (g, c) => line(g, [[-0.5, 0.35], [0, -0.45], [0.5, 0.35], [-0.5, 0.35]], 0.24, c)],
  landmark: ['#fff0c0', (g, c) => { for (let i = 0; i < 4; i++) { const a = (i * TAU) / 8; g.bar([Math.cos(a) * 0.75, Math.sin(a) * 0.75, 0], [-Math.cos(a) * 0.75, -Math.sin(a) * 0.75, 0], 0.17, c, 1); } }],
};
const GOAL = { waypoint: ['#4fd8ff', 4, 90], taxi_drop: ['#ffd23f', 9, 60], checkpoint: ['#ff4f8a', 9, 34], finish: ['#ffffff', 9, 60], taxi_waiting: ['#6fc0ff', 4.2, 12], hidearea: ['#ff8a4a', 90, 16] }, SPOT = { football: 8, race: 6, garage: 4, police: 7, hideout: 7 };

function hare() { // brass hare, sitting up on a small stone
  const g = G(0.05), b = '#e8a93a', h = '#ffd27a', o = { glow: 0.25 }; g.cyl(0, -0.8, 0, 0.8, 0.62, 1.2, 7, '#8f8a90', { jit: 0.15 }); g.ball(0, 0.85, -0.12, 0.46, b, { sy: 1.1, jit: 0.04, n: 8, rows: 5, ...o }); g.ball(0, 1.3, 0.12, 0.33, b, { sy: 1.25, jit: 0.04, n: 7, rows: 5, ...o }); g.ball(0, 1.78, 0.26, 0.25, h, { sz: 1.25, jit: 0.03, n: 7, rows: 5, ...o });
  for (const s of [1, -1]) { g.bar([s * 0.1, 1.95, 0.18], [s * 0.2, 2.62, -0.02], 0.13, h, 0.25); g.bar([s * 0.17, 1.2, 0.3], [s * 0.15, 0.6, 0.45], 0.12, b, 0.25); g.ball(s * 0.3, 0.6, 0.12, 0.27, b, { jit: 0.03, n: 6, rows: 4, ...o }); } g.ball(0, 0.66, -0.62, 0.16, h, { n: 6, rows: 4, ...o }); return g;
}

export function createMarks({ map, U, scene, shadows }) {
  const MAX = 48, mat = roamMaterial(U, { steady: true, side: THREE.DoubleSide, name: 'marks' }), root = new THREE.Group(); root.name = 'marks'; scene.add(root);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), col = new THREE.Color(), white = new THREE.Color('#ffffff'), own = [];
  const inst = (geo, m, n, name, order = 0) => { const im = new THREE.InstancedMesh(geo, m, n); im.name = name; im.frustumCulled = false; im.count = 0; im.visible = false; im.renderOrder = order; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); root.add(im); own.push(im); return im; };
  const put = (im, x, y, z, ry, sx, sy, sz, c = white) => { if (im.count >= im.instanceMatrix.count) return; im.setMatrixAt(im.count, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), S.set(sx, sy, sz))); im.setColorAt(im.count, c); im.count++; };
  const signs = {}; for (const [k, [c, draw]] of Object.entries(SIGN)) { const g = G(); diamond(g, c); draw(g, c); signs[k] = inst(g.build(), mat, k === 'jump' ? 64 : MAX, `sign:${k}`); }
  const hares = inst(hare().build(), mat, 24, 'hares'); hares.castShadow = shadows;

  // light curtains: open cylinders that reach into the ground, so they fit any slope
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true); cyl.translate(0, 0.5, 0);
  const glowM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: U, vertexShader: 'varying vec2 vU; varying vec3 vC; varying float vH, vD; void main(){ vU = uv; vC = instanceColor; vec4 w = instanceMatrix * vec4(position, 1.0); vH = length(instanceMatrix[1].xyz) * uv.y; vec4 q = viewMatrix * w; vD = -q.z; gl_Position = projectionMatrix * q; }',
    fragmentShader: `uniform float uTime, uNight; varying vec2 vU; varying vec3 vC; varying float vH, vD; void main(){ float a = pow(1.0 - vU.y, 2.2) * 0.55 + 0.05 * (1.0 - vU.y), band = smoothstep(0.35, 0.0, abs(fract(vH * 0.16 - uTime * 0.45) - 0.5)) * 0.22 * (1.0 - vU.y); gl_FragColor = vec4(vC * (1.0 + 0.6 * (1.0 - uNight)), (a + band) * smoothstep(2.0, 12.0, vD));
      #include <colorspace_fragment>
    }` }), curtains = inst(cyl, glowM, 96, 'curtains', 14);

  // ---- route: chevrons on the road, brighter ahead of the car, gone behind it
  const routeM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -36, side: THREE.DoubleSide, uniforms: { ...U, uCol: { value: new THREE.Color('#37e0ff') } }, vertexShader: 'attribute vec2 rt; varying vec2 vR; varying float vD; void main(){ vR = rt; vec4 q = viewMatrix * vec4(position, 1.0); vD = length(q.xyz); gl_Position = projectionMatrix * q; }',
    fragmentShader: `uniform float uTime; uniform vec3 uCol; varying vec2 vR; varying float vD; void main(){ float x = abs(vR.x), k = fract((vR.y + x * 1.7) / 6.0 - uTime * 0.9), ar = smoothstep(0.0, 0.05, k) * smoothstep(0.42, 0.36, k), edge = smoothstep(1.0, 0.86, x), far = smoothstep(420.0, 180.0, vD) * smoothstep(5.0, 11.0, vD); float a = (ar * 0.85 + 0.13) * edge * far; if (a < 0.01) discard; gl_FragColor = vec4(uCol * (0.75 + ar * 0.5), a);
      #include <colorspace_fragment>
    }` }); const route = new THREE.Mesh(new THREE.BufferGeometry(), routeM); route.name = 'route'; route.frustumCulled = false; route.visible = false; route.renderOrder = 5; root.add(route);
  function setRoute(P) {
    if (!P || P.length < 2) { route.visible = false; return; } const pos = [], rt = [], ix = []; let s = 0, n = 0;
    for (let i = 0; i < P.length && s < 1400; i++) { // rows no more than 4 m apart, so the ribbon follows the ground
      const a = P[i], b = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)], L = Math.hypot(b.x - a.x, b.z - a.z), k = Math.max(1, Math.ceil(L / 4)); if (L < 0.05 && i < P.length - 1) continue; const c = P[Math.min(P.length - 1, i + 2)];
      const dir = (p, q) => { const x = q.x - p.x, z = q.z - p.z, l = Math.hypot(x, z) || 1; return [x / l, z / l]; }, d0 = dir(o, b), d1 = dir(a, i + 2 < P.length ? c : b), last = i === P.length - 1;
      for (let j = 0; j < (last ? 1 : k); j++) { const f = j / k, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f, tx = d0[0] + (d1[0] - d0[0]) * f, tz = d0[1] + (d1[1] - d0[1]) * f; for (const w of [-1.25, 0, 1.25]) { const u = x - tz * w, v = z + tx * w; pos.push(u, map.heightAt(u, v) + 0.06, v); rt.push(w / 1.25, s + f * L); } if (n) for (const q of [0, 1]) { const e = (n - 1) * 3 + q; ix.push(e, e + 1, e + 3, e + 1, e + 4, e + 3); } n++; }
      s += L;
    }
    route.geometry.dispose(); const g = (route.geometry = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('rt', new THREE.Float32BufferAttribute(rt, 2)); g.setIndex(ix); route.visible = n > 1;
  }

  let marks = []; const spot = new Map(), ground = (m) => { const k = `${m.type}:${m.x}:${m.z}`; let y = spot.get(k); if (y === undefined || m.type === 'suspect' || m.type === 'warden') { if (spot.size > 1200) spot.clear(); spot.set(k, (y = map.heightAt(m.x, m.z))); } return y; };
  return {
    root, setRoute, setMarkers(l) { marks = l || []; }, setVisible(v) { root.visible = v; },
    update(time, cam) {
      for (const im of own) im.count = 0;
      for (const m0 of marks) { const m = m0.type === 'pursuit' ? { ...m0, type: (m0.side || (m0.id.startsWith('ps') ? 'cop' : '')) === 'cop' ? 'police' : 'hideout' } : m0;
        const d = Math.hypot(m.x - cam.x, m.z - cam.z), goal = GOAL[m.type]; if (d > (goal && m.type !== 'taxi_waiting' ? 9000 : m.type === 'collectible' ? 260 : 460)) continue; const y = ground(m), fade = goal ? 1 : clamp((460 - d) / 90);
        if (m.type === 'collectible') { put(hares, m.x, y + 0.35, m.z, time * 0.5 + m.x, 1.15, 1.15, 1.15); continue; }
        if (goal) {
          col.set(m.color || goal[0]); const r = goal[1] * (m.type === 'waypoint' ? clamp(d / 260, 1, 7) : 1) * (m.type === 'hidearea' && m.r ? m.r / 90 : 1); put(curtains, m.x, y - 2, m.z, 0, r, goal[2] * (m.type === 'taxi_waiting' || m.type === 'hidearea' ? 1 : clamp(d / 160, 1, 6)), r, col);
          continue;
        }
        const s = signs[m.type]; if (!s) continue; const car = m.type === 'suspect' || m.type === 'warden', k = 1.15 * fade * clamp((d - 9) / 16) * (m.stars === 3 ? 0.85 : 1); put(s, m.x, y + (car ? 4.2 : 6.6) + Math.sin(time * 1.6 + m.x) * 0.25, m.z, Math.atan2(cam.x - m.x, cam.z - m.z) + Math.sin(time * 0.9 + m.z) * 0.25, k, k, k);
        if (SPOT[m.type]) put(curtains, m.x, y - 2, m.z, 0, SPOT[m.type], 6 * fade, SPOT[m.type], col.set(SIGN[m.type][0]));
      }
      for (const im of own) { im.visible = im.count > 0; if (im.count) im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true; }
    },
    dispose() { for (const im of own) { im.geometry.dispose(); im.dispose(); } route.geometry.dispose(); routeM.dispose(); glowM.dispose(); mat.dispose(); },
  };
}
