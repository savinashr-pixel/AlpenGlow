// Weather, smoke and spray, sparks, speed lines, pickups, headlight pools, lightning.
import * as THREE from 'three';
import { Geo, C, clamp, lerp } from './util.js';

const WEATHER = {
  glacier: { n: 1500, size: 0.11, vel: [-3.5, -3.2, 1.5], col: '#ffffff', a: 0.85 }, aurora: { n: 1300, size: 0.1, vel: [-1.0, -2.0, 0.6], col: '#dfefff', a: 0.8 },
  alps: { n: 120, size: 0.06, vel: [0.6, 0.15, 0.4], col: '#ffd9b0', a: 0.6 }, meadow: { n: 160, size: 0.06, vel: [0.8, 0.2, 0.5], col: '#fffbe0', a: 0.6 }, fjord: { n: 240, size: 0.05, vel: [0.7, -0.3, 0.3], col: '#ffffff', a: 0.35 },
  volcano: { n: 900, size: 0.1, vel: [-1.8, -1.4, 0.7], col: '#ff9a4a', a: 0.9, ash: 1 }, canyon: { n: 200, size: 0.07, vel: [5, 0.1, 1.5], col: '#f4cf9a', a: 0.45 }, blossom: { n: 900, size: 0.15, vel: [-1.9, -1.2, 0.9], col: '#ffb4cd', a: 0.95 },
  city: { rain: 1, n: 1300, len: 1.0, vel: [-2, -26, 1], col: '#b8c8ff', a: 0.32 }, jungle: { rain: 1, n: 1700, len: 1.2, vel: [-5, -28, 2], col: '#d8f0e4', a: 0.34 }, salt: { n: 140, size: 0.05, vel: [1.4, 0.05, 0.6], col: '#fff0e0', a: 0.5 },
  summit: { n: 520, size: 0.07, vel: [7, -0.4, 2.5], col: '#ffffff', a: 0.6 }, icefall: { n: 1100, size: 0.09, vel: [-0.8, -1.5, 0.5], col: '#f0dcff', a: 0.85 }, floe: { n: 600, size: 0.09, vel: [-2.2, -1.4, 1], col: '#ffffff', a: 0.6 }, dam: { n: 420, size: 0.13, vel: [1.6, -1.1, 0.8], col: '#ffb83a', a: 0.95 },
  stormpeak: { rain: 1, n: 1700, len: 1.3, vel: [-13, -26, 5], col: '#cfdce0', a: 0.34 }, geyser: { n: 260, size: 0.12, vel: [0.6, 0.9, 0.4], col: '#ffffff', a: 0.4 }, polder: { n: 260, size: 0.09, vel: [1.6, -0.25, 0.7], col: '#ffc0dc', a: 0.8 }, glow: { n: 700, size: 0.08, vel: [0.25, 0.35, 0.2], col: '#b8ff9a', a: 0.95 },
  quarry: { n: 220, size: 0.06, vel: [1.8, 0.05, 0.6], col: '#ffffff', a: 0.5 }, dunes: { n: 320, size: 0.06, vel: [3.6, 0.05, 1.2], col: '#cdd2ff', a: 0.5 }, keys: { n: 90, size: 0.06, vel: [1, 0.1, 0.4], col: '#ffffff', a: 0.4 }, savanna: { n: 300, size: 0.07, vel: [1.6, 0.2, 0.5], col: '#ffe08a', a: 0.7 },
};
const SMOKE = { volcano: '#5a4a50', canyon: '#e8b488', jungle: '#cfe0d0', city: '#8f8fd0', stormpeak: '#c4d0d4', dunes: '#a4a8dc', savanna: '#e8c080', glow: '#7ab8b0' };
const SPRAY = { city: '#7f8fd8', jungle: '#d4e8dc', salt: '#ffe0dc', aurora: '#cfe0ff', icefall: '#e0d0ff', stormpeak: '#c8d4d8' };
const DUST = { alps: '#b89a80', meadow: '#c8b888', canyon: '#eab07a', volcano: '#5a4850', coast: '#e6d6ae', blossom: '#d8c0a8', glacier: '#ffffff', aurora: '#d8e6ff', fjord: '#a8a498', jungle: '#8a8058', summit: '#ffffff', icefall: '#ece0ff', floe: '#ffffff', dam: '#c8a060', stormpeak: '#7a8078', geyser: '#e8d0a0', polder: '#c8b484', glow: '#4a7a70', quarry: '#fff8ec', dunes: '#a0a4d8', keys: '#fff0c8', savanna: '#e0b060' };

function coinGeo() {
  const g = new Geo(1), n = 10, R = 0.78;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, P = (t, r, z) => [Math.cos(t) * r, 1.15 + Math.sin(t) * r, z];
    for (const s of [1, -1]) {
      const f = (p, q, r, t, c, gl) => (s > 0 ? g.quad(p, q, r, t, c, gl) : g.quad(q, p, t, r, c, gl));
      f(P(a, R, 0.1 * s), P(b, R, 0.1 * s), P(b, R * 0.72, 0.1 * s), P(a, R * 0.72, 0.1 * s), '#ffe27a', 0.55); f(P(a, R * 0.72, 0.05 * s), P(b, R * 0.72, 0.05 * s), [0, 1.15, 0.05 * s], [0, 1.15, 0.05 * s], '#ffc21a', 0.45);
    }
    g.quad(P(b, R, 0.1), P(a, R, 0.1), P(a, R, -0.1), P(b, R, -0.1), '#e8960c', 0.4);
  }
  return g.tri([-0.3, 0.92, 0.09], [0.3, 0.92, 0.09], [0, 1.5, 0.09], '#fff6cc', 0.8).tri([0.3, 0.92, -0.09], [-0.3, 0.92, -0.09], [0, 1.5, -0.09], '#fff6cc', 0.8);
}
function fuelGeo() { const g = new Geo(1); g.box(0, 0.5, 0, 1.1, 1.35, 0.55, '#e8323f', { glow: 0.45, bottom: true }); g.box(-0.2, 1.85, 0, 0.6, 0.14, 0.3, '#e8323f', { glow: 0.45 }); g.box(0.4, 1.85, 0, 0.24, 0.3, 0.28, '#ffd23f', { glow: 0.6 }); for (const s of [1, -1]) g.box(0, 0.85, s * 0.28, 0.5, 0.6, 0.04, '#ffffff', { glow: 0.6, bottom: true }); return g; }
function nitroGeo() { const g = new Geo(1); g.cyl(0, 0.45, 0, 0.36, 0.36, 1.15, 8, '#2e9bff', { glow: 0.7 }); g.cyl(0, 1.6, 0, 0.36, 0.14, 0.26, 8, '#8fe2ff', { glow: 0.9 }); g.cyl(0, 1.86, 0, 0.16, 0.16, 0.18, 8, '#ffffff', { glow: 0.7 }); g.cyl(0, 0.85, 0, 0.375, 0.375, 0.3, 8, '#ffffff', { glow: 1, cap: false }); return g; }

export function createEffects({ scene, track, U, th, quality, mats }) {
  const def = track.def, own = [], keep = (o) => { own.push(o); return o; }, dens = quality === 'phone' ? 0.2 : quality === 'low' ? 0.35 : quality === 'medium' ? 0.7 : 1;
  const shared = { uPx: { value: 700 }, uShelter: { value: 1 }, uNear: { value: 0 } }, tmpC = new THREE.Color();

  // ---- weather: a box of particles that wraps around the camera, entirely on the GPU
  const w = WEATHER[def.theme];
  if (w) {
    const n = Math.round(w.n * dens), rain = !!w.rain, B = rain ? 34 : 46, k = rain ? 2 : 1, g = keep(new THREE.BufferGeometry()), p = new Float32Array(n * 3 * k), e = new Float32Array(n * k);
    for (let i = 0; i < n; i++) { const a = Math.random() * B, b = Math.random() * B, c = Math.random() * B; for (let j = 0; j < k; j++) { const q = i * k + j; p[q * 3] = a; p[q * 3 + 1] = b; p[q * 3 + 2] = c; e[q] = j; } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('end', new THREE.BufferAttribute(e, 1));
    const m = keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...U, ...shared, uVel: { value: new THREE.Vector3(...w.vel) }, uCol: { value: C(w.col).clone() }, uA: { value: w.a } },
      vertexShader: `attribute float end; uniform float uTime, uPx, uNear; uniform vec3 uVel; varying float vA, vR;
        void main(){ vec3 p = position + uVel * uTime${rain ? '' : ' + vec3(sin(uTime * 0.9 + position.y * 3.0), 0.0, cos(uTime * 0.7 + position.x * 2.0)) * 0.7'};
          p = mod(p - cameraPosition, ${B.toFixed(1)}) - ${(B / 2).toFixed(1)} + cameraPosition; vR = fract(position.x * 7.3);
          ${rain ? `p -= normalize(uVel) * end * ${w.len.toFixed(2)};` : ''}
          vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; float d = -q.z;
          vA = smoothstep(${(B / 2).toFixed(1)}, ${(B / 4).toFixed(1)}, length(q.xyz)) * smoothstep(0.6 + uNear * 0.9, 2.4 + uNear, d) * (1.0 - end * 0.9);
          ${rain ? '' : `gl_PointSize = min(uPx * ${w.size.toFixed(3)} * (0.6 + vR) * 2.0 / max(d, 0.1), 26.0);`} }`,
      fragmentShader: `uniform vec3 uCol; uniform float uA, uShelter; varying float vA, vR;
        void main(){ float a = vA * uA * uShelter; vec3 c = uCol; ${rain ? '' : 'a *= smoothstep(0.5, 0.28, length(gl_PointCoord - 0.5));'} ${w.ash ? 'c = vR > 0.3 ? vec3(0.09, 0.07, 0.08) : c * 1.6;' : ''}
          if (a < 0.01) discard; gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
    }));
    const o = rain ? new THREE.LineSegments(g, m) : new THREE.Points(g, m); o.name = 'fx:weather'; o.frustumCulled = false; o.renderOrder = 20; scene.add(o);
  }

  // ---- pooled puffs and sparks
  const N = quality === 'phone' ? 70 : quality === 'low' ? 140 : 320, pos = new Float32Array(N * 3), dat = new Float32Array(N * 4), col = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N).fill(1), vel = new Float32Array(N * 3), grow = new Float32Array(N), grav = new Float32Array(N); let head = 0;
  const pg = keep(new THREE.BufferGeometry()); for (const [k, a, s] of [['position', pos, 3], ['dat', dat, 4], ['col', col, 3]]) { const b = new THREE.BufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); pg.setAttribute(k, b); }
  const pm = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: shared,
    vertexShader: 'attribute vec4 dat; attribute vec3 col; uniform float uPx; varying vec4 vD; varying vec3 vC; void main(){ vD = dat; vC = col; vec4 q = viewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * q; gl_PointSize = dat.y > 0.0 ? min(uPx * dat.x / max(-q.z, 0.3), 260.0) : 0.0; vD.y *= smoothstep(1.0, 3.5, -q.z); }',
    fragmentShader: `varying vec4 vD; varying vec3 vC; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5 || vD.y <= 0.0) discard; float a = mix(smoothstep(0.5, 0.18, d), 1.0, vD.z); vec3 k = vC * mix(0.86 + 0.28 * smoothstep(0.2, -0.3, c.y), 1.7, vD.z); gl_FragColor = vec4(k, a * vD.y);
      #include <colorspace_fragment>
    }`,
  }));
  const puffs = new THREE.Points(pg, pm); puffs.name = 'fx:puffs'; puffs.frustumCulled = false; puffs.renderOrder = 15; scene.add(puffs);
  const cSmoke = C(SMOKE[def.theme] || '#ffffff'), cSpray = C(SPRAY[def.theme] || '#ffffff'), cDust = C(DUST[def.theme] || '#dddddd');
  const spawn = (x, y, z, vx, vy, vz, size, gr, a, t, c, spark, g) => {
    const i = head, j = i * 3, q = i * 4; head = (head + 1) % N; pos[j] = x; pos[j + 1] = y; pos[j + 2] = z; vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz;
    dat[q] = size; dat[q + 1] = a; dat[q + 2] = spark; dat[q + 3] = a; grow[i] = gr; life[i] = max[i] = t; grav[i] = g; col[j] = c.r; col[j + 1] = c.g; col[j + 2] = c.b;
  };
  const wetRoad = def.weather === 'rain' || (def.weather === 'storm' && def.theme !== 'volcano') || def.theme === 'salt', snowy = def.weather === 'snow';
  // a puff behind one of the car's rear wheels
  const behind = (c, back, carry, vy, size, gr, a, t, col3, g) => { const s = Math.sin(c.heading), k = Math.cos(c.heading), e = Math.random() < 0.5 ? 0.87 : -0.87; spawn(c.pos.x - s * back + k * e, c.pos.y + 0.28, c.pos.z - k * back - s * e, s * c.speed * carry + (Math.random() - 0.5) * 2, vy * (0.6 + Math.random() * 0.8), k * c.speed * carry + (Math.random() - 0.5) * 2, size, gr, a, t, col3, 0, g); };

  // ---- speed lines: faint radial streaks near the screen edge
  const uAmt = { value: 0 }, uAsp = { value: 1.6 }, lines = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), keep(new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { ...U, uAmt, uAsp }, vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uTime, uAmt, uAsp; float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
      void main(){ vec2 p = vP - vec2(0.0, 0.08); float a = atan(p.y, p.x * uAsp) * 28.0, i = floor(a), r = length(p), k = h(i), ph = fract(k * 9.0 + uTime * (1.6 + k)) * 1.5;
        float s = step(0.62, k) * smoothstep(0.5, 0.0, abs(fract(a) - 0.5) * (3.0 + 5.0 * h(i + 3.0)));
        float al = s * smoothstep(ph, ph + 0.15, r) * smoothstep(ph + 0.6, ph + 0.2, r) * smoothstep(0.62, 1.15, r) * uAmt * 0.34;
        if (al < 0.004) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, al); }`,
  })));
  lines.name = 'fx:speedlines'; lines.frustumCulled = false; lines.renderOrder = 50; lines.visible = false; scene.add(lines);

  // ---- pickups
  const kinds = [], pk = [], list = track.pickups || [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Vp = new THREE.Vector3(), Vs = new THREE.Vector3();
  for (const [type, make] of [['coin', coinGeo], ['fuel', fuelGeo], ['nitro', nitroGeo]]) {
    const idx = []; list.forEach((p, i) => { if (p.type === type) idx.push(i); }); if (!idx.length) continue;
    const im = new THREE.InstancedMesh(keep(make().build()), mats.prop, idx.length); im.name = `pickup:${type}`; im.frustumCulled = false; scene.add(im); kinds.push(im);
    idx.forEach((i, j) => { const p = list[i], q = track.toWorld(p.s, p.d, 0); pk.push({ im, j, i, x: q.x, y: q.y, z: q.z, s: type === 'coin' ? 1 : 1.25, vis: 1 }); });
  }

  // ---- contact shadows, and pools of headlight on the road at night: one instanced quad per car
  const quad = (z0, z1, w0, w1) => { const g = keep(new THREE.BufferGeometry()), nx = 4, nz = 6, v = [], uv = [], P = (a, b) => { const t = b / nz; v.push((a / nx - 0.5) * lerp(w0, w1, t), 0, lerp(z0, z1, t)); uv.push(a / nx, t); }; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { P(i, j); P(i, j + 1); P(i + 1, j); P(i + 1, j); P(i, j + 1); P(i + 1, j + 1); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); return g; };
  const decal = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position,1.0); }' };
  const shadowM = keep(new THREE.ShaderMaterial({ ...decal, fragmentShader: 'varying vec2 vU; void main(){ vec2 q = abs(vU - 0.5) * 2.0; float a = (1.0 - smoothstep(0.55, 1.0, q.x)) * (1.0 - smoothstep(0.7, 1.0, q.y)); gl_FragColor = vec4(0.03, 0.02, 0.08, a * 0.5); }' }));
  const lightM = th.night ? keep(new THREE.ShaderMaterial({ ...decal, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, /* max, so a pack of cars does not burn out */ fragmentShader: 'varying vec2 vU; void main(){ float x = abs(vU.x - 0.5) * 2.0; float a = smoothstep(1.0, 0.2, x) * smoothstep(0.0, 0.3, vU.y) * (1.0 - vU.y); gl_FragColor = vec4(vec3(1.0, 0.8, 0.5) * a * 0.5, 1.0); }' })) : null;
  const shadowG = quad(-2.7, 2.7, 2.6, 2.6), lightG = lightM ? quad(2.0, 50, 3.4, 26) : null;

  // ---- lightning
  let flashT = 0, nextFlash = 5 + Math.random() * 6, bolt = null;
  if (def.weather === 'storm') {
    const g = new Geo(3); let x = 0, y = 380, z = 0;
    while (y > -20) { const nx = x + (Math.random() - 0.5) * 60, ny = y - 24 - Math.random() * 30, nz = z + (Math.random() - 0.5) * 40; g.bar([x, y, z], [nx, ny, nz], 3.4, '#e8e4ff', 3); if (Math.random() < 0.3) g.bar([nx, ny, nz], [nx + (Math.random() - 0.5) * 110, ny - 60, nz], 1.7, '#cfc8ff', 2.4); x = nx; y = ny; z = nz; }
    bolt = new THREE.Mesh(keep(g.build()), keep(new THREE.MeshBasicMaterial({ color: '#e6e2ff' }))); bolt.name = 'sky:bolt'; bolt.visible = false; bolt.frustumCulled = false; scene.add(bolt);
  }

  return {
    shadowG, shadowM, lightG, lightM, onLightning: null,
    drift(c, amt, dt) { if (Math.random() < amt * dt * 46) behind(c, 1.5, 0.25, 1.3, 0.8, 3.2, 0.34, 0.8, snowy ? cSpray : cSmoke, 0); },
    spray(c, dt) { if ((wetRoad || snowy) && Math.random() < clamp((c.speed - 22) / 45) * dt * 34) behind(c, 2.4, 0.4, 1.7, 0.5, 2.6, 0.17, 0.5, cSpray, 3); },
    dust(c, dt) { if (Math.random() < clamp(c.speed / 40) * dt * 46) behind(c, 1.6, 0.3, 2.3, 0.8, 3.4, 0.42, 0.8, cDust, 2); },
    pad(c, dt) { if (Math.random() < dt * 60) { const s = Math.sin(c.heading), k = Math.cos(c.heading), e = (Math.random() - 0.5) * 2.2, v = c.speed * 0.55; tmpC.set(Math.random() < 0.3 ? '#ffffff' : '#4fe0ff'); spawn(c.pos.x + k * e - s, c.pos.y + 0.15, c.pos.z - s * e - k, s * v, 1.5 + Math.random() * 3.5, k * v, 0.13, 0, 1, 0.4, tmpC, 1, 6); } },
    burst(p, n, hex, speed = 6, size = 0.16) { tmpC.set(hex); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (0.4 + Math.random() * 0.6); spawn(p.x, p.y + 0.8, p.z, Math.cos(a) * v, 2 + Math.random() * speed * 0.8, Math.sin(a) * v, size, 0, 1, 0.45 + Math.random() * 0.3, tmpC, 1, 14); } },
    update(dt, time, camera, state, speedAmt, shelter) {
      shared.uShelter.value += (shelter - shared.uShelter.value) * Math.min(1, dt * 8);
      const dr = Math.exp(-2.2 * dt);
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue; life[i] -= dt; const t = clamp(life[i] / max[i]), j = i * 3, q = i * 4; if (life[i] <= 0) { dat[q + 1] = 0; continue; }
        vel[j + 1] -= grav[i] * dt; pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt; vel[j] *= dr; vel[j + 2] *= dr; dat[q] += grow[i] * dt; dat[q + 1] = dat[q + 3] * (dat[q + 2] ? t : t * (2 - t));
      }
      pg.attributes.position.needsUpdate = pg.attributes.dat.needsUpdate = pg.attributes.col.needsUpdate = true;
      uAmt.value += (speedAmt - uAmt.value) * Math.min(1, dt * 5); lines.visible = uAmt.value > 0.03 && quality !== 'phone'; // a full-screen blend costs a phone too much
      Q.setFromAxisAngle(Y, time * 2.6); const act = state.pickups;
      for (let i = 0; i < pk.length; i++) { const p = pk[i], on = !act || !act[p.i] || act[p.i].active !== false; p.vis += ((on ? 1 : 0) - p.vis) * Math.min(1, dt * 14); p.im.setMatrixAt(p.j, M.compose(Vp.set(p.x, p.y + Math.sin(time * 2.2 + p.i) * 0.12, p.z), Q, Vs.setScalar(p.vis < 0.02 ? 0 : p.s * p.vis))); }
      for (let i = 0; i < kinds.length; i++) kinds[i].instanceMatrix.needsUpdate = true;
      if (bolt) { // one soft pulse, never a strobe
        nextFlash -= dt;
        if (nextFlash <= 0) { nextFlash = 7 + Math.random() * 9; flashT = 0.6; const el = camera.matrixWorld.elements, a = Math.atan2(-el[10], -el[8]) + (Math.random() - 0.5) * 1.3; bolt.position.set(camera.position.x + Math.cos(a) * 1050, 0, camera.position.z + Math.sin(a) * 1050); this.onLightning?.(); }
        flashT = Math.max(0, flashT - dt); U.uFlash.value = Math.pow(flashT / 0.6, 2) * 0.4; bolt.visible = flashT > 0.38;
      }
    },
    resize(w2, h) { uAsp.value = w2 / h; }, setPx(v) { shared.uPx.value = v; }, setNear(v) { shared.uNear.value = v; }, // in the cockpit no rain or snow falls inside the car
    dispose() { for (const o of own) o.dispose(); for (const k of kinds) k.dispose(); },
  };
}
