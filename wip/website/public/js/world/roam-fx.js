// Valmora's moving air: snow, rain and motes around the camera, dust, spray, sparks, speed lines, contact shadows, headlight pools, lightning.
import * as THREE from 'three';
import { Geo, C, clamp, lerp } from './util.js';

const DUST = { dirt: '#b89468', sand: '#ecd3a0', grass: '#b7b07c', snow: '#ffffff', ice: '#dff4ff', rock: '#a39c98', asphalt: '#e4e4ea', water: '#d8f2ff' };

export function createFx({ scene, U, quality }) {
  const own = [], keep = (o) => { own.push(o); return o; }, dens = quality === 'low' ? 0.35 : quality === 'medium' ? 0.7 : 1, shared = { uPx: { value: 700 } }, tmp = new THREE.Color();
  // ---- three boxes of particles that wrap round the camera on the GPU: snow, rain, and motes for clear air
  const box = (n, rain, B, size, vel, hex) => {
    n = Math.round(n * dens); const k = rain ? 2 : 1, g = keep(new THREE.BufferGeometry()), p = new Float32Array(n * 3 * k), e = new Float32Array(n * k), uA = { value: 0 };
    for (let i = 0; i < n; i++) { const a = Math.random() * B, b = Math.random() * B, c = Math.random() * B; for (let j = 0; j < k; j++) { p.set([a, b, c], (i * k + j) * 3); e[i * k + j] = j; } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('end', new THREE.BufferAttribute(e, 1));
    const m = keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...U, ...shared, uVel: { value: new THREE.Vector3(...vel) }, uCol: { value: C(hex).clone() }, uA },
      vertexShader: `attribute float end; uniform float uTime, uPx; uniform vec3 uVel; varying float vA; void main(){ vec3 p = position + uVel * uTime${rain ? '' : ' + vec3(sin(uTime * 0.9 + position.y * 3.0), 0.0, cos(uTime * 0.7 + position.x * 2.0)) * 0.7'};
        p = mod(p - cameraPosition, ${B.toFixed(1)}) - ${(B / 2).toFixed(1)} + cameraPosition; float r = fract(position.x * 7.3); ${rain ? 'p -= normalize(uVel) * end * 1.15;' : ''} vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; float d = -q.z;
        vA = smoothstep(${(B / 2).toFixed(1)}, ${(B / 4).toFixed(1)}, length(q.xyz)) * smoothstep(0.6, 2.4, d) * (1.0 - end * 0.9); ${rain ? '' : `gl_PointSize = min(uPx * ${size.toFixed(3)} * (0.6 + r) * 2.0 / max(d, 0.1), 26.0);`} }`,
      fragmentShader: `uniform vec3 uCol; uniform float uA, uNight; varying float vA; void main(){ float a = vA * uA; ${rain ? '' : 'a *= smoothstep(0.5, 0.28, length(gl_PointCoord - 0.5));'} if (a < 0.01) discard; gl_FragColor = vec4(uCol * mix(1.0, 0.55, uNight), a);
        #include <colorspace_fragment>
      }`,
    })), o = rain ? new THREE.LineSegments(g, m) : new THREE.Points(g, m); o.name = 'fx:weather'; o.frustumCulled = false; o.renderOrder = 20; o.visible = false; scene.add(o); return { o, uA };
  };
  const snow = box(1700, false, 46, 0.11, [-3.2, -3.2, 1.5], '#ffffff'), rain = box(1500, true, 34, 0, [-4, -27, 2], '#d5e2f4'), motes = box(130, false, 46, 0.055, [0.8, 0.12, 0.5], '#fff6da');

  // ---- pooled puffs and sparks
  const N = quality === 'low' ? 140 : 340, pos = new Float32Array(N * 3), dat = new Float32Array(N * 4), col = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N).fill(1), vel = new Float32Array(N * 3), grow = new Float32Array(N), grav = new Float32Array(N); let head = 0;
  const pg = keep(new THREE.BufferGeometry()); for (const [k, a, s] of [['position', pos, 3], ['dat', dat, 4], ['col', col, 3]]) { const b = new THREE.BufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); pg.setAttribute(k, b); }
  const pm = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...shared, uNight: U.uNight },
    vertexShader: 'attribute vec4 dat; attribute vec3 col; uniform float uPx; varying vec4 vD; varying vec3 vC; void main(){ vD = dat; vC = col; vec4 q = viewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * q; gl_PointSize = dat.y > 0.0 ? min(uPx * dat.x / max(-q.z, 0.3), 260.0) : 0.0; vD.y *= smoothstep(1.0, 3.5, -q.z); }',
    fragmentShader: `uniform float uNight; varying vec4 vD; varying vec3 vC; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5 || vD.y <= 0.0) discard; float a = mix(smoothstep(0.5, 0.18, d), 1.0, vD.z); vec3 k = vC * mix((0.86 + 0.28 * smoothstep(0.2, -0.3, c.y)) * mix(1.0, 0.35, uNight), 1.7, vD.z); gl_FragColor = vec4(k, a * vD.y);
      #include <colorspace_fragment>
    }` })), puffs = new THREE.Points(pg, pm); puffs.name = 'fx:puffs'; puffs.frustumCulled = false; puffs.renderOrder = 15; scene.add(puffs);
  const spawn = (x, y, z, vx, vy, vz, size, gr, a, t, c, spark, g) => { const i = head, j = i * 3, q = i * 4; head = (head + 1) % N; pos[j] = x; pos[j + 1] = y; pos[j + 2] = z; vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz; dat[q] = size; dat[q + 1] = a; dat[q + 2] = spark; dat[q + 3] = a; grow[i] = gr; life[i] = max[i] = t; grav[i] = g; col[j] = c.r; col[j + 1] = c.g; col[j + 2] = c.b; };
  const behind = (c, back, carry, vy, size, gr, a, t, k3, g) => { const s = Math.sin(c.heading), k = Math.cos(c.heading), e = Math.random() < 0.5 ? 0.87 : -0.87; spawn(c.pos.x - s * back + k * e, c.pos.y + 0.28, c.pos.z - k * back - s * e, s * c.speed * carry + (Math.random() - 0.5) * 2, vy * (0.6 + Math.random() * 0.8), k * c.speed * carry + (Math.random() - 0.5) * 2, size, gr, a, t, k3, 0, g); };

  // ---- speed lines
  const uAmt = { value: 0 }, uAsp = { value: 1.6 }, lines = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), keep(new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { ...U, uAmt, uAsp }, vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uTime, uAmt, uAsp; float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
      void main(){ vec2 p = vP - vec2(0.0, 0.08); float a = atan(p.y, p.x * uAsp) * 28.0, i = floor(a), r = length(p), k = h(i), ph = fract(k * 9.0 + uTime * (1.6 + k)) * 1.5, s = step(0.62, k) * smoothstep(0.5, 0.0, abs(fract(a) - 0.5) * (3.0 + 5.0 * h(i + 3.0)));
        float al = s * smoothstep(ph, ph + 0.15, r) * smoothstep(ph + 0.6, ph + 0.2, r) * smoothstep(0.62, 1.15, r) * uAmt * 0.34; if (al < 0.004) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, al); }` }))); lines.name = 'fx:speedlines'; lines.frustumCulled = false; lines.renderOrder = 50; lines.visible = false; scene.add(lines);

  // ---- contact shadows and headlight pools, instanced by roam-cars.js
  const quad = (z0, z1, w0, w1) => { const g = keep(new THREE.BufferGeometry()), nx = 4, nz = 6, v = [], uv = [], P = (a, b) => { const t = b / nz; v.push((a / nx - 0.5) * lerp(w0, w1, t), 0, lerp(z0, z1, t)); uv.push(a / nx, t); }; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { P(i, j); P(i, j + 1); P(i + 1, j); P(i + 1, j); P(i, j + 1); P(i + 1, j + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; };
  const decal = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -32, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position,1.0); }' };
  const shadowM = keep(new THREE.ShaderMaterial({ ...decal, fragmentShader: 'varying vec2 vU; void main(){ vec2 q = abs(vU - 0.5) * 2.0; float a = (1.0 - smoothstep(0.55, 1.0, q.x)) * (1.0 - smoothstep(0.7, 1.0, q.y)); gl_FragColor = vec4(0.03, 0.02, 0.08, a * 0.5); }' }));
  const lightM = keep(new THREE.ShaderMaterial({ ...decal, uniforms: { uNight: U.uNight }, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, // the brighter of the two, so a queue of cars does not burn out
    fragmentShader: 'uniform float uNight; varying vec2 vU; void main(){ float x = abs(vU.x - 0.5) * 2.0, a = smoothstep(1.0, 0.15, x) * smoothstep(0.0, 0.08, vU.y) * (1.0 - vU.y) * smoothstep(0.35, 0.8, uNight); gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * a * 0.62, 1.0); }' }));
  const shadowG = quad(-2.7, 2.7, 2.6, 2.6), lightG = quad(1.6, 40, 2.6, 18);

  // ---- lightning: one soft pulse with a bolt far off, never a strobe
  const bg = new Geo(3); { let x = 0, y = 620, z = 0; while (y > -20) { const nx = x + (Math.random() - 0.5) * 60, ny = y - 24 - Math.random() * 30, nz = z + (Math.random() - 0.5) * 40; bg.bar([x, y, z], [nx, ny, nz], 3.4, '#e8e4ff', 3); if (Math.random() < 0.3) bg.bar([nx, ny, nz], [nx + (Math.random() - 0.5) * 110, ny - 60, nz], 1.7, '#cfc8ff', 2.4); x = nx; y = ny; z = nz; } }
  const bolt = new THREE.Mesh(keep(bg.build()), keep(new THREE.MeshBasicMaterial({ color: '#e6e2ff' }))); bolt.name = 'sky:bolt'; bolt.visible = false; bolt.frustumCulled = false; scene.add(bolt); let flash = 0, next = 6;

  const api = {
    shadowG, shadowM, lightG, lightM, onLightning: null,
    car(c, dt, w) { // dust, spray and tyre smoke behind one car
      if (c.airborne || dt <= 0) return; const v = Math.abs(c.speed), a = Math.abs(c.drift || 0), k = tmp.set(DUST[c.surface] || DUST.asphalt), loose = c.surface && c.surface !== 'asphalt';
      if (a > 0.3 && v > 12 && Math.random() < a * dt * 46) behind(c, 1.5, 0.25, 1.3, 0.8, 3.2, loose ? 0.42 : 0.32, 0.8, k, 0);
      if (c.handbrake && v > 5) for (let n = 0; n < 2; n++) if (Math.random() < clamp(v / 22, 0.35, 1) * dt * 55) behind(c, 1.45, 0.12, 1.1, 0.7, 3.6, loose ? 0.45 : 0.4, 0.95, k, 0); // locked rear wheels
      if (loose && v > 6 && Math.random() < clamp(v / 40) * dt * 46) behind(c, 1.6, 0.3, 2.1, 0.8, 3.4, c.surface === 'grass' ? 0.2 : 0.4, 0.8, k, 2);
      if (w[3] > 0.4 && Math.random() < clamp((v - 16) / 38) * dt * 34) behind(c, 2.4, 0.4, 1.7, 0.5, 2.6, 0.17, 0.5, tmp.set('#cfdcf0'), 3);
    },
    burst(p, n, hex, speed = 6, size = 0.16) { const c = new THREE.Color(hex); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (0.4 + Math.random() * 0.6); spawn(p.x, p.y + 0.8, p.z, Math.cos(a) * v, 2 + Math.random() * speed * 0.8, Math.sin(a) * v, size, 0, 1, 0.45 + Math.random() * 0.3, c, 1, 14); } },
    update(dt, camera, w, fast, shelter) {
      const set = (b, v) => { b.uA.value += (v * shelter - b.uA.value) * Math.min(1, dt * 5 + (dt === 0 ? 1 : 0)); b.o.visible = b.uA.value > 0.02; }; set(snow, w[2] * 0.9); set(rain, w[3] * (0.5 + 0.2 * w[4])); set(motes, (1 - w[2]) * (1 - w[3]) * 0.5 * (1 - U.uNight.value));
      const dr = Math.exp(-2.2 * dt); for (let i = 0; i < N; i++) { if (life[i] <= 0) continue; life[i] -= dt; const t = clamp(life[i] / max[i]), j = i * 3, q = i * 4; if (life[i] <= 0) { dat[q + 1] = 0; continue; } vel[j + 1] -= grav[i] * dt; pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt; vel[j] *= dr; vel[j + 2] *= dr; dat[q] += grow[i] * dt; dat[q + 1] = dat[q + 3] * (dat[q + 2] ? t : t * (2 - t)); }
      pg.attributes.position.needsUpdate = pg.attributes.dat.needsUpdate = pg.attributes.col.needsUpdate = true; uAmt.value += (fast - uAmt.value) * Math.min(1, dt * 5); lines.visible = uAmt.value > 0.03;
      if (w[4] > 0.5 && dt > 0) { next -= dt; if (next <= 0) { next = 8 + Math.random() * 10; flash = 0.6; const el = camera.matrixWorld.elements, a = Math.atan2(-el[10], -el[8]) + (Math.random() - 0.5) * 1.3; bolt.position.set(camera.position.x + Math.cos(a) * 1500, 0, camera.position.z + Math.sin(a) * 1500); api.onLightning?.(); } }
      flash = Math.max(0, flash - dt); U.uFlash.value = Math.pow(flash / 0.6, 2) * 0.4; bolt.visible = flash > 0.38;
    },
    resize(w, h) { uAsp.value = w / h; }, setPx(v) { shared.uPx.value = v; }, dispose() { for (const o of own) o.dispose(); },
  };
  return api;
}
