// Streams the things that stand on Valmora: instanced per kind, filled cell by cell around the camera. Two detail levels swap in the shader at a
// fixed distance, and everything shrinks away at the end of its range. All buildings also stand in one merged far mesh, so towns show across the map.
import * as THREE from 'three';
import { Geo } from './util.js';
import { BUILD, farBuilding } from './roam-buildings.js';
import { PROP, LANDMARK } from './roam-models.js';
import { roamMaterial } from './roam-env.js';
import { levelOf } from './roam-quality.js';
import { BUILDINGS } from '/shared/roam/objects.js';

const HALF = 2048, GREEN = new Set(['pine', 'pineS', 'tree', 'birch', 'palm', 'cypress', 'orchard', 'larch', 'bush', 'fern', 'tuft', 'vine']);
const WALLS = ['#ffffff', '#fff0dc', '#e4ecf4', '#ffe0d2', '#e8f0dc', '#f4e6f0'].map((c) => new THREE.Color(c));

export function createScenery({ map, U, scene, quality, shadows }) {
  const LV = levelOf(quality), NEAR_B = LV.homes;
  const CELL = map.OBJECT_CELL, N = (HALF * 2) / CELL, reach = LV.reach, root = new THREE.Group(); root.name = 'scenery'; scene.add(root);
  const mats = new Map(), mat = (o) => { const k = JSON.stringify(o); let m = mats.get(k); if (!m) mats.set(k, (m = roamMaterial(U, { name: 'scenery', ...o }))); return m; }, kinds = new Map();
  const mesh = (kind, geo, m, cast) => ({ kind, geo, m, cast, im: null, cap: 0 });
  function room(b, n) { // an instanced mesh with space for n
    if (b.cap >= n) return; const cap = Math.max(16, Math.ceil(n * 1.4)); if (b.im) { root.remove(b.im); b.im.dispose(); }
    const im = (b.im = new THREE.InstancedMesh(b.geo, b.m, cap)); b.cap = cap; im.name = `prop:${b.kind}`; im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); for (const a of [im.instanceMatrix, im.instanceColor]) a.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = b.cast; im.receiveShadow = true; if (b.m === poolMat) im.renderOrder = 4; im.matrixAutoUpdate = false; root.add(im);
  }
  // pools of lamplight on the ground, seen only at night
  const LAMPS = { lamp: [2.8, 9.5, '#ffcf8a'], townlamp: [0, 6, '#ffb05c'] }, pool = (z, r, hex) => { const g = new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2); g.translate(0, 0.14, z); const c = new THREE.Color(hex), n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); return g; };
  const poolMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -28, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight }, vertexShader: 'attribute vec3 color; varying vec2 vU; varying vec3 vC; varying float vD; void main(){ vU = uv * 2.0 - 1.0; vC = color; vec4 q = viewMatrix * instanceMatrix * vec4(position, 1.0); vD = length(q.xyz); gl_Position = projectionMatrix * q; }', fragmentShader: 'uniform float uNight; varying vec2 vU; varying vec3 vC; varying float vD; void main(){ float r = length(vU), a = pow(max(1.0 - r, 0.0), 1.6) * smoothstep(0.35, 0.9, uNight) * smoothstep(340.0, 200.0, vD); if (a < 0.004) discard; gl_FragColor = vec4(vC, a * 0.42); }' });
  function kindOf(type) {
    let k = kinds.get(type); if (k !== undefined) return k; const B = BUILD[type], D = PROP[type]; k = null;
    if (B) k = { type, building: true, range: NEAR_B, near: mesh(type, B().build(), mat({ cutOut: NEAR_B }), shadows), far: null, cut: 0 };
    else if (D) {
      const range = Math.round(D.range * (D.range > 200 ? reach : LV.small)), cut = D.far ? Math.min(D.cut * LV.detail, range * 0.6) : 0, extra = { ...(GREEN.has(type) && D.range > 100 ? { leafy: true } : {}), ...(D.sway ? { sway: D.sway } : {}), ...(D.ice ? { gloss: 0.4, steady: true } : {}) };
      k = { type, range, cut, near: mesh(type, D.near().build(), mat({ range, cutOut: cut, ...extra }), shadows && range > 100), far: D.far ? mesh(`${type}:far`, D.far().build(), mat({ range, cutIn: cut, ...extra }), false) : null };
    }
    kinds.set(type, k); if (k && LAMPS[type]) k.pool = mesh(`${type}:pool`, pool(...LAMPS[type]), poolMat, false); return k;
  }

  for (const t of [...Object.keys(PROP), ...Object.keys(BUILD)]) { const k = kindOf(t); for (const b of [k.near, k.far, k.pool]) if (b) { room(b, k.building ? 24 : 160); b.im.count = 0; b.im.visible = false; } } // all made up front, so nothing is built while driving

  // ---- cells: matrices and tints per kind, made once
  const cells = new Map(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), S = new THREE.Vector3(), col = new THREE.Color();
  function pack(list) { // [object...] -> Map(type -> {n, m, c})
    const by = new Map(); for (const o of list) { if (!kindOf(o.type)) continue; const l = by.get(o.type); if (l) l.push(o); else by.set(o.type, [o]); }
    for (const [type, l] of by) {
      const m = new Float32Array(l.length * 16), c = new Float32Array(l.length * 3), long = type === 'rail' || type === 'parapet', green = GREEN.has(type);
      l.forEach((o, i) => {
        const t = o.c || 0; M.compose(V.set(o.x, o.y, o.z), Q.setFromEuler(E.set(long ? -o.c : 0, o.rot, 0)), S.set(o.s, green ? o.s * (0.9 + ((o.seed * 0.37 + t) % 1) * 0.25) : o.s, long ? o.d / Math.cos(o.c) : o.s)); M.toArray(m, i * 16);
        if (BUILD[type]) col.copy(WALLS[(o.seed || 0) % WALLS.length]).multiplyScalar(0.92 + t * 0.12); else if (green) col.setRGB(0.86 + t * 0.3, 0.88 + ((t * 7.3) % 1) * 0.22, 0.84 + ((t * 3.1) % 1) * 0.2); else col.setScalar(long || type === 'lamp' ? 1 : 0.9 + t * 0.2); col.toArray(c, i * 3);
      });
      by.set(type, { n: l.length, m, c });
    }
    return by;
  }
  const centre = (a) => (a + 0.5) * CELL - HALF;
  function cell(cx, cz) { const k = cz * N + cx; let c = cells.get(k); if (!c) cells.set(k, (c = { x: centre(cx), z: centre(cz), by: pack(map.objectsInCell(cx, cz).filter((o) => !BUILD[o.type])) })); return c; }

  // ---- buildings: cells of their own, and the merged far mesh
  const homes = []; {
    const g = new Geo(5), ctr = []; g.vary = 0.04;
    for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
      const l = map.fixedInCell(cx, cz).filter((o) => BUILD[o.type]); if (!l.length) continue; homes.push({ x: centre(cx), z: centre(cz), by: pack(l) });
      for (const o of l) { const n0 = g.p.length / 3; g.at(o.x, o.y, o.z, o.rot, 1); farBuilding(g, o.type, BUILDINGS[o.type]); for (let i = n0; i < g.p.length / 3; i++) ctr.push(o.x, o.z); }
    }
    const geo = g.build(); geo.setAttribute('ctr', new THREE.Float32BufferAttribute(ctr, 2)); const m = new THREE.Mesh(geo, mat({ cutIn: NEAR_B, centre: true })); m.name = 'skyline'; m.frustumCulled = false; m.matrixAutoUpdate = false; root.add(m);
  }

  // ---- landmarks
  const spin = [], lm = (type, l, arg) => { const m = new THREE.Mesh(LANDMARK[type](arg).build(), mat({})); m.name = `landmark:${type}`; m.position.set(l.x, l.y, l.z); m.rotation.y = l.rot || 0; m.castShadow = m.receiveShadow = shadows; root.add(m); return m; };
  let beam = null; for (const l of map.landmarks) {
    if (l.type === 'garage') { const s = Math.sin(l.rot), c = Math.cos(l.rot), x = l.x + c * 10.4 + s * 5, z = l.z - s * 10.4 + c * 5; if ((map.roadAt(x, z)?.edge ?? 9) > 1.2) lm('garageSign', { x, y: map.groundAt(x, z), z, rot: l.rot }); }
    else if (l.type === 'windmill') { lm('windmill', l); spin.push(lm('rotor', { ...l, y: l.y + 12.6, x: l.x + Math.sin(l.rot) * 3.5, z: l.z + Math.cos(l.rot) * 3.5 })); }
    else if (LANDMARK[l.type]) lm(l.type, l, l.hw);
    if (l.type === 'light') { // two slow beams at night
      const g = new Geo(1); for (const s of [1, -1]) g.quad([0, -0.4, 0], [s * 150, -9, -14], [s * 150, 9, 14], [0, 0.4, 0], '#fff2c0');
      beam = new THREE.Mesh(g.build(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight }, vertexShader: 'varying float vX; void main(){ vX = abs(position.x) / 150.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uNight; varying float vX; void main(){ gl_FragColor = vec4(1.0, 0.92, 0.65, (1.0 - vX) * 0.3 * smoothstep(0.5, 1.0, uNight)); }' })); beam.name = 'light:beam'; beam.position.set(l.x, l.y + 30, l.z); beam.renderOrder = 12; root.add(beam);
    }
  }

  // ---- filling: one kind at a time, so no frame does much
  let list = [], lx = 1e9, lz = 1e9, queue = []; const PAD = CELL * 0.71 + 24;
  function fill(k, x, z) {
    const src = k.building ? homes : list, R = k.range + PAD, sets = [[k.near, -1, k.far ? k.cut + PAD : R]]; if (k.far) sets.push([k.far, k.cut - PAD, R]); if (k.pool) sets.push([k.pool, -1, R]);
    for (const [q, lo, hi] of sets) {
      const use = []; let n = 0; for (const c of src) { const p = c.by.get(k.type); if (!p) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < hi && d > lo) { use.push(p); n += p.n; } }
      if (n) room(q, n); if (!q.im) continue; let i = 0; if (LV.slim && k.cut && q === k.near) { // phones: only the plants that can really show their near model
        const far2 = (k.cut + 45) ** 2, M4 = q.im.instanceMatrix.array, C3 = q.im.instanceColor.array; for (const p of use) for (let j = 0; j < p.n; j++) { const dx = p.m[j * 16 + 12] - x, dz = p.m[j * 16 + 14] - z; if (dx * dx + dz * dz > far2) continue; for (let e = 0; e < 16; e++) M4[i * 16 + e] = p.m[j * 16 + e]; for (let e = 0; e < 3; e++) C3[i * 3 + e] = p.c[j * 3 + e]; i++; } n = i;
      } else for (const p of use) { q.im.instanceMatrix.array.set(p.m, i * 16); q.im.instanceColor.array.set(p.c, i * 3); i += p.n; }
      q.im.count = n; q.im.visible = n > 0; if (n) for (const [t, w] of [[q.im.instanceMatrix, 16], [q.im.instanceColor, 3]]) { t.clearUpdateRanges(); t.addUpdateRange(0, n * w); t.needsUpdate = true; }
    }
  }
  let fx0 = 0, fz0 = 0; // where the last complete refill was made for
  function plan(x, z, all) { // which cells are wanted from here; missing ones are made a few per frame, then every kind is refilled in turn
    lx = x; lz = z; list = []; const R = 700 * reach + CELL + 40, i0 = (v) => Math.max(0, Math.floor((v - R + HALF) / CELL)), i1 = (v) => Math.min(N - 1, Math.floor((v + R + HALF) / CELL)), to = list;
    for (let b = i0(z); b <= i1(z); b++) for (let a = i0(x); a <= i1(x); a++) { if (Math.hypot(centre(a) - x, centre(b) - z) > R) continue; if (all || cells.has(b * N + a)) to.push(cell(a, b)); else queue.push(() => to.push(cell(a, b))); }
    queue.push(() => { for (const k of kinds.values()) if (k) queue.push(() => fill(k, x, z)); queue.push(() => { fx0 = x; fz0 = z; }); });
  }
  function update(x, z, time, all = false) {
    for (const r of spin) r.rotation.z = time * 0.7 + r.position.x; if (beam) { beam.rotation.y = time * 0.5; beam.visible = U.uNight.value > 0.5; }
    if (all) queue = []; if (all || (!queue.length && Math.hypot(x - lx, z - lz) > 20)) plan(x, z, all);
    const end = all ? Infinity : performance.now() + 1.6; for (let n = 0; queue.length && (n < 1 || performance.now() < end); n++) queue.shift()();
    if (cells.size > 1400 && !queue.length) for (const [k, c] of cells) if (Math.hypot(c.x - x, c.z - z) > 1100) cells.delete(k);
  }
  return { root, update, get cells() { return cells.size; }, get waiting() { return queue.length; }, get filled() { return [fx0, fz0]; }, dispose() { for (const k of kinds.values()) if (k) for (const b of [k.near, k.far, k.pool]) if (b) { b.im?.dispose(); b.geo.dispose(); } for (const m of mats.values()) m.dispose(); poolMat.dispose(); } };
}
