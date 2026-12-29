// Places props with instancing. Nothing is ever put closer to any part of the road than half its width + CLEAR + own radius.
import * as THREE from 'three';
import { rng, hashStr, TAU, lerp, fbm } from './util.js';
import { P } from './props.js';
import { DRESS } from './scenery2.js';

const CLEAR = 9.5, CHUNK = 430;

export class Scatter {
  constructor(track, ground, th, mats, density = 1, reach = 0) {
    this.reach = reach; // phones: nothing is drawn further away than this (metres), 0 = no limit
    Object.assign(this, { track, ground, th, mats, density });
    this.group = new THREE.Group(); this.rand = rng(hashStr(track.def.id) + 77); this.chunks = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.taken = [];
    this.box = { x0: ground.x0 + 130, z0: ground.z0 + 130, x1: ground.x0 + (ground.nx - 1) * 11 - 130, z1: ground.z0 + (ground.nz - 1) * 11 - 130 };
  }
  ok(x, z, r) { if (this.ground.roadDist(x, z) < this.ground.hw + CLEAR + r) return false; for (const t of this.taken) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < (t[2] + r) ** 2) return false; return true; }
  reserve(x, z, r) { this.taken.push([x, z, r]); }
  wet(x, z) { const W = this.th.water; return W && !W.lava && this.ground.at(x, z) < W.y + 0.5; }
  // Turns a list of [x, y, z, yaw, scale] into chunked instanced meshes.
  emit(name, geo, list, { mat = this.mats.prop, cast = true, range = 1e9 } = {}) {
    if (this.reach) range = Math.min(range * 0.7, this.reach);
    const g = geo.build ? geo.build() : geo; if (!list.length) { g.dispose(); return; }
    const cells = new Map(), split = list.length > (this.reach ? 14 : 70) || (range < 1e8 && !this.reach), size = this.reach ? 260 : range < 1e8 ? Math.min(CHUNK, range) : CHUNK;
    for (const t of list) { const k = split ? `${Math.floor(t[0] / size)},${Math.floor(t[2] / size)}` : 'all'; (cells.get(k) || cells.set(k, []).get(k)).push(t); }
    const Y = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const L of cells.values()) {
      const im = new THREE.InstancedMesh(g, mat, L.length); im.name = `prop:${name}`; im.castShadow = cast; im.receiveShadow = cast; im.matrixAutoUpdate = false;
      L.forEach((t, i) => { this.q.setFromAxisAngle(Y, t[3]); im.setMatrixAt(i, this.m.compose(pos.set(t[0], t[1], t[2]), this.q, sc.setScalar(t[4]))); });
      im.computeBoundingSphere(); this.chunks.push({ mesh: im, c: im.boundingSphere.center, r: im.boundingSphere.radius, range }); this.group.add(im);
    }
  }
  // Random placement over the land. o: count, d:[min,max] from road centre, r radius, s:[min,max] scale, slope max, y:[min,max], clump
  scatter(name, geo, o) {
    const { count, d = [20, 200], r = 1.5, s = [0.8, 1.3], slope = 0.7, y = [-1e9, 1e9], clump = 0, sink = 0, water = false, where = null } = o, R = this.rand, g = this.ground, out = [];
    const want = Math.round(count * this.density); let tries = want * 14;
    while (out.length < want && tries-- > 0) {
      const i = Math.floor(R() * this.track.samples.length), sm = this.track.samples[i], side = R() < 0.5 ? -1 : 1, dd = lerp(d[0], d[1], R() ** 1.6), a = (R() - 0.5) * 24;
      const x = sm.pos.x + sm.right.x * side * dd + sm.tangent.x * a, z = sm.pos.z + sm.right.z * side * dd + sm.tangent.z * a;
      if (clump && fbm(x * 0.018 + clump, z * 0.018, 2) < 0.5) continue;
      if (where && !where(x, z, side, i)) continue;
      const k = lerp(s[0], s[1], R()); if (!this.ok(x, z, r * k)) continue;
      const h = g.at(x, z); if (h < y[0] || h > y[1] || (!water && this.wet(x, z)) || g.slope(x, z) > slope) continue;
      const cell = g.cell(x, z); if ((g.lava && g.lava[cell] > 0.12) || (g.crev && g.crev[cell] > 0.12)) continue;
      out.push([x, h - sink, z, R() * TAU, k]);
    }
    this.emit(name, geo, out, o); return out;
  }
  // Regular placement along the lap. every (m), off = distance beyond the road edge, face: turn the prop's +z to the road
  line(name, geo, o) {
    const { every, off = 10, sides = [-1, 1], from = 0, to = 1, r = 0.5, s = 1, face = true, jitter = 0, slope = 9, features = false, alternate = false, water = false } = o, out = [], g = this.ground, R = this.rand, T = this.track, n = Math.floor((T.length * (to - from)) / every); let c = 0;
    for (let i = 0; i < n; i++) for (const side of alternate ? [sides[c++ % sides.length]] : sides) {
      const at = from * T.length + (i + 0.5) * every + (R() - 0.5) * jitter, sm = T.sampleAt(at), dd = side * (g.hw + off + R() * jitter * 0.2), x = sm.pos.x + sm.right.x * dd, z = sm.pos.z + sm.right.z * dd;
      if (!features && g.feat[Math.round((at / T.length) * T.samples.length) % T.samples.length]) continue;
      if (g.roadDist(x, z) < g.hw + Math.min(off, CLEAR) - 0.6 + r || g.slope(x, z) > slope || (!water && this.wet(x, z))) continue;
      const yaw = face ? Math.atan2(-side * sm.right.x, -side * sm.right.z) : R() * TAU;
      out.push([x, off < 13 ? Math.max(g.at(x, z), sm.pos.y - 2.5) : g.at(x, z), z, yaw, s]); if (r > 2) this.reserve(x, z, r);
    }
    this.emit(name, geo, out, o); return out;
  }
  // Buildings in rows beside a stretch of road
  village(name, geos, o) {
    const { at, len, side, off = 22, rows = 2, gap = 17, r = 8, s = [0.85, 1.1], slope = 0.55 } = o, lists = geos.map(() => []), T = this.track, g = this.ground, R = this.rand;
    for (let q = 0; q < rows; q++) for (let k = 0; k * gap < len; k++) {
      const sm = T.sampleAt(at * T.length + k * gap + (q % 2) * gap * 0.5 + (R() - 0.5) * 4), dd = side * (g.hw + off + q * gap * 1.1 + R() * 4), x = sm.pos.x + sm.right.x * dd, z = sm.pos.z + sm.right.z * dd;
      if (!this.ok(x, z, r * 0.8) || this.wet(x, z) || g.slope(x, z) > slope) continue; this.reserve(x, z, r * 0.8);
      lists[Math.floor(R() * geos.length)].push([x, g.at(x, z) + 0.2, z, Math.atan2(-side * sm.right.x, -side * sm.right.z) + (R() - 0.5) * 0.3, lerp(s[0], s[1], R())]);
    }
    geos.forEach((G, i) => this.emit(name, G, lists[i], o));
  }
  update(cam) { const p = cam.position; for (const c of this.chunks) if (c.range < 1e8) c.mesh.visible = p.distanceTo(c.c) - c.r < c.range; }
}

// What grows, stands and lives beside each road.
export function dressTrack(sc) {
  const { track } = sc, def = track.def, t = def.theme, a = def.palette.accent, low = { range: 260, cast: false };
  const crowd = (o = {}) => { sc.line('stand', P.stand({ a }), { every: 27, off: 22, r: 11, from: 0.965, to: 1.0, sides: [1, -1], slope: 0.6, ...o }); sc.line('stand', P.stand({ a, seed: 4 }), { every: 27, off: 22, r: 11, from: 0.004, to: 0.035, sides: [1, -1], slope: 0.6, ...o }); sc.line('flag', P.flag({ a }), { every: 9, off: 9.5, from: 0, to: 0.03 }); sc.line('flag', P.flag({ a, b: '#ffd23f' }), { every: 9, off: 9.5, from: 0.96, to: 1 }); };
  if (DRESS[t]) DRESS[t](sc, { crowd, low, a });
  else if (t === 'alps') {
    crowd();
    sc.village('chalet', [P.chalet({ seed: 1 }), P.chalet({ seed: 2, wall: '#8f5634', roof: '#7d4a3c' }), P.chalet({ seed: 3, wall: '#c98a58', roof: '#5b3a40', base: '#f0e6da' })], { at: 0.045, len: 330, side: 1, rows: 3 });
    sc.village('chalet', [P.chalet({ seed: 4, wall: '#b8774a' })], { at: 0.05, len: 280, side: -1, rows: 2 });
    sc.village('chalet', [P.chalet({ seed: 5, wall: '#8f5634', snow: '#fff0ea' })], { at: 0.36, len: 60, side: -1, rows: 1 }); sc.village('chalet', [P.chalet({ seed: 6 })], { at: 0.82, len: 120, side: 1, rows: 1 });
    sc.scatter('pine', P.pine(), { count: 1000, d: [18, 260], s: [0.8, 1.8], y: [-9, 96], clump: 3, slope: 1.05 }); sc.scatter('pine', P.pine({ leaf: '#27594a', leaf2: '#35704f', seed: 2, h: 11 }), { count: 640, d: [18, 260], s: [0.8, 1.7], y: [-9, 100], slope: 1.05 });
    sc.scatter('pine', P.pine({ snow: '#ffe4da', seed: 3 }), { count: 260, d: [18, 220], s: [0.7, 1.4], y: [58, 140], slope: 1 }); sc.scatter('larch', P.larch(), { count: 300, d: [18, 200], s: [0.7, 1.4], y: [4, 90], clump: 8, slope: 1 });
    sc.scatter('rock', P.rock(), { count: 150, d: [17, 160], s: [0.6, 2.6], slope: 2 }); sc.scatter('tuft', P.tuft({ f: ['#ffffff', '#ff8fb8', '#ffd23f'] }), { count: 420, d: [16, 46], s: [0.8, 1.6], r: 0.4, y: [-9, 66], ...low });
    sc.line('lamp', P.lamp({ pole: '#4a3a44' }), { every: 34, off: 9, from: 0.0, to: 0.13, alternate: true });
  } else if (t === 'glacier') {
    crowd();
    sc.scatter('serac', P.serac(), { count: 130, d: [24, 170], r: 4, s: [0.7, 1.9], slope: 1.2 }); sc.scatter('serac', P.serac({ seed: 9 }), { count: 120, d: [24, 190], r: 4, s: [0.6, 2.4], slope: 1.2, clump: 4 });
    sc.line('serac', P.serac({ seed: 12 }), { every: 46, off: 17, r: 4, s: 1.05, face: false, jitter: 14 }); sc.scatter('snowrock', P.rock({ c: '#5f7d99', top: '#ffffff' }), { count: 130, d: [17, 150], s: [0.6, 2.4], slope: 2 });
    sc.scatter('berg', P.berg(), { count: 14, d: [40, 230], r: 9, s: [0.7, 1.7], y: [-60, -2.5], water: true, slope: 3 });
    sc.village('tent', [P.tent(), P.tent({ c: '#ffd23f' }), P.tent({ c: '#ff5a7a' })], { at: 0.05, len: 60, side: 1, rows: 2, gap: 9, r: 4, off: 14 }); sc.line('flag', P.flag({ a, b: '#ffffff' }), { every: 60, off: 9.5, alternate: true });
  } else if (t === 'meadow') {
    crowd(); sc.village('chalet', [P.chalet({ seed: 1, lit: 0.1 }), P.chalet({ seed: 2, wall: '#c98a58', roof: '#a4493c', lit: 0.1 })], { at: 0.06, len: 180, side: 1, rows: 2 }); sc.village('chalet', [P.chalet({ seed: 7, wall: '#8f5634', roof: '#6b4a3c', lit: 0.1 })], { at: 0.72, len: 150, side: -1, rows: 1 }); sc.village('chalet', [P.chalet({ seed: 8, lit: 0.1, base: '#fff4e4', roof: '#a4493c' })], { at: 0.3, len: 110, side: -1, rows: 2 });
    sc.scatter('tree', P.tree(), { count: 260, d: [18, 210], s: [0.7, 1.4] }); sc.scatter('tree', P.tree({ leaf: '#6aa63a', top: '#a5cf4f', seed: 6 }), { count: 170, d: [18, 160], s: [0.7, 1.3] }); sc.scatter('pine', P.pine({ leaf: '#3a7d4a', leaf2: '#4f9a58' }), { count: 560, d: [36, 250], s: [0.8, 1.6], clump: 5, slope: 0.95 });
    sc.scatter('cow', P.cow(), { count: 70, d: [19, 90], s: [1, 1.15], r: 1.2, slope: 0.3 }); sc.scatter('bale', P.bale(), { count: 60, d: [20, 100], s: [1, 1.3], slope: 0.3 }); sc.scatter('tuft', P.tuft({ c: '#5fa63c', f: ['#ff5a7a', '#ffffff', '#ffd23f', '#b07aff'] }), { count: 900, d: [16, 60], s: [0.8, 1.7], r: 0.4, ...low }); sc.scatter('rock', P.rock({ c: '#8f918f', top: '#b2b5a8' }), { count: 80, d: [18, 160], s: [0.5, 1.8], slope: 2 });
  } else if (t === 'fjord') {
    crowd(); const cab = [P.cabin(), P.cabin({ wall: '#e2a53a', seed: 5 }), P.cabin({ wall: '#f2efe8', seed: 6 })]; sc.village('cabin', cab, { at: 0.05, len: 240, side: -1, rows: 2, gap: 15, r: 7, off: 16 }); sc.village('cabin', [P.cabin({ seed: 8 })], { at: 0.52, len: 150, side: -1, rows: 1, gap: 16, r: 7 });
    sc.line('boathouse', P.cabin({ stilts: 1, seed: 9, roof: '#6b5a50' }), { every: 26, off: 30, sides: [sc.ground.rightInside ? 1 : -1], from: 0.02, to: 0.2, r: 6, water: true, s: 0.85 });
    sc.scatter('pine', P.pine({ leaf: '#25564a', leaf2: '#30695a' }), { count: 820, d: [18, 240], s: [0.8, 1.7], y: [1, 100], slope: 1.05 }); sc.scatter('birch', P.tree({ leaf: '#c9a040', top: '#e8c45a', seed: 8 }), { count: 150, d: [18, 110], s: [0.6, 1.1], y: [1, 60] }); sc.scatter('rock', P.rock({ c: '#6b7180', top: '#8f98a0' }), { count: 170, d: [17, 170], s: [0.6, 2.8], slope: 2 }); sc.line('lamp', P.lamp({ bulb: '#ffe2b0' }), { every: 40, off: 9, from: 0, to: 0.2, alternate: true });
  } else if (t === 'aurora') {
    crowd(); const cab = [P.cabin({ lit: 1.7, roof: '#dfeaff' }), P.cabin({ lit: 1.7, wall: '#a8683e', roof: '#dfeaff', seed: 5 })]; sc.village('cabin', cab, { at: 0.05, len: 260, side: -1, rows: 2, gap: 16, r: 7, off: 15 }); sc.village('cabin', [P.cabin({ lit: 1.7, wall: '#3f6fa8', roof: '#dfeaff', seed: 6 })], { at: 0.42, len: 160, side: -1, rows: 2, gap: 18, r: 7 }); sc.village('igloo', [P.igloo()], { at: 0.7, len: 130, side: 1, rows: 2, gap: 12, r: 4, off: 15 }); sc.village('igloo', [P.igloo()], { at: 0.7, len: 130, side: -1, rows: 1, gap: 14, r: 4, off: 15 });
    sc.scatter('pine', P.pine({ leaf: '#1f4a5c', leaf2: '#28596a', snow: '#dce9ff' }), { count: 760, d: [18, 230], s: [0.8, 1.7], slope: 1 }); sc.scatter('pine', P.pine({ leaf: '#1b4052', leaf2: '#234f62', snow: '#c6d8f8', seed: 6, h: 12 }), { count: 260, d: [22, 200], s: [0.9, 1.6], clump: 4, slope: 1 }); sc.scatter('snowrock', P.rock({ c: '#4a5f8f', top: '#dfeaff' }), { count: 90, d: [17, 130], s: [0.6, 1.8], slope: 2 }); sc.line('lamp', P.lamp({ bulb: '#ffc070', pole: '#3a4468' }), { every: 42, off: 9, alternate: true });
  } else if (t === 'volcano') {
    crowd(); sc.scatter('burnt', P.burnt(), { count: 240, d: [18, 190], s: [0.8, 1.7] }); sc.scatter('lavarock', P.rock({ c: '#2c232b', top: '#4a3a44', glow: 1 }), { count: 210, d: [17, 180], s: [0.7, 2.8], slope: 2 }); sc.scatter('rock', P.rock({ c: '#362b33', top: '#594550', seed: 8 }), { count: 200, d: [17, 200], s: [0.6, 3.2], slope: 2 }); sc.line('lamp', P.lamp({ bulb: '#ff9a4a', pole: '#2b242b' }), { every: 60, off: 9, alternate: true });
  } else if (t === 'canyon') {
    crowd(); sc.scatter('cactus', P.cactus(), { count: 260, d: [18, 170], s: [0.7, 1.5], slope: 0.5 }); sc.scatter('redrock', P.rock({ c: '#b85a3a', top: '#e09a62' }), { count: 230, d: [17, 180], s: [0.6, 3], slope: 2 }); sc.scatter('hoodoo', P.hoodoo(), { count: 60, d: [28, 170], r: 3, s: [0.8, 2], slope: 0.7 }); sc.scatter('tuft', P.tuft({ c: '#b8a050', f: ['#ffd23f'] }), { count: 420, d: [16, 70], s: [0.9, 1.8], r: 0.4, ...low });
  } else if (t === 'coast') {
    crowd(); const v = [P.villa({ seed: 4 }), P.villa({ seed: 7, wall: '#ffe9c8', trim: '#3f9a8a' }), P.villa({ seed: 9, wall: '#ffd8c0', trim: '#2f7fc4' })], S = sc.ground.rightInside ? 1 : -1; sc.village('villa', v, { at: 0.04, len: 300, side: S, rows: 3, gap: 17, r: 9, off: 19, slope: 0.8 }); sc.village('villa', v.map((_, i) => P.villa({ seed: 20 + i })), { at: 0.55, len: 260, side: S, rows: 3, gap: 17, r: 9, off: 19, slope: 0.8 }); sc.village('villa', [P.villa({ seed: 31 })], { at: 0.36, len: 120, side: S, rows: 2, gap: 18, r: 9, off: 20, slope: 0.8 });
    sc.scatter('cypress', P.cypress(), { count: 260, d: [18, 200], s: [0.8, 1.5], slope: 0.9 }); sc.scatter('lemon', P.lemon(), { count: 230, d: [18, 160], s: [0.55, 0.9], slope: 0.7 }); sc.line('palm', P.palm(), { every: 26, off: 10.5, alternate: true, r: 0.6 }); sc.scatter('tuft', P.tuft({ c: '#8f9c48', f: ['#b07aff', '#ffffff'] }), { count: 420, d: [16, 60], s: [0.9, 1.7], r: 0.4, ...low }); sc.scatter('rock', P.rock({ c: '#d8c8ae', top: '#f2e8d4' }), { count: 90, d: [17, 90], s: [0.6, 2.4], slope: 2 });
  } else if (t === 'blossom') {
    crowd(); sc.scatter('blossom', P.blossom(), { count: 420, d: [18, 190], s: [0.8, 1.5], slope: 0.9 }); sc.scatter('blossom', P.blossom({ leaf: '#f7b4cb', top: '#fff0f4', seed: 7 }), { count: 260, d: [18, 160], s: [0.8, 1.4], slope: 0.9 }); sc.line('blossom', P.blossom({ seed: 11 }), { every: 21, off: 11.5, r: 1.4, s: 1.15, jitter: 7, face: false }); sc.scatter('bamboo', P.bamboo(), { count: 150, d: [22, 130], s: [0.8, 1.3], clump: 6 }); sc.line('lantern', P.lantern(), { every: 38, off: 9, alternate: true, sides: [1, -1] }); sc.line('paperlamp', P.paperLamp(), { every: 27, off: 9, alternate: true, sides: [-1, 1] }); sc.village('teahouse', [P.cabin({ wall: '#f4ead8', roof: '#4a5570', seed: 3, lit: 0.9 })], { at: 0.05, len: 170, side: 1, rows: 1, r: 7 }); sc.village('teahouse', [P.cabin({ wall: '#f4ead8', roof: '#4a5570', seed: 8, lit: 0.9 })], { at: 0.6, len: 140, side: -1, rows: 2, r: 7 }); sc.scatter('tuft', P.tuft({ c: '#7db25a', f: ['#ffffff', '#ff9ac0'] }), { count: 460, d: [16, 50], s: [0.8, 1.5], r: 0.4, ...low });
  } else if (t === 'city') {
    crowd({ sides: [1] }); const north = (x, z) => z > -34, T = (seed, w, h, body, sign, lit) => P.tower({ seed, w, d: w, h, body, sign, lit });
    sc.scatter('tower', T(1, 18, 62, '#1b1c40', '#ff2e93', 0.4), { count: 46, d: [36, 220], r: 14, s: [0.8, 1.35], where: north }); sc.scatter('tower', T(2, 22, 92, '#15163a', '#2ee6ff', 0.34), { count: 40, d: [46, 260], r: 17, s: [0.8, 1.3], where: north }); sc.scatter('tower', T(3, 15, 40, '#231b48', '#ffc23c', 0.5), { count: 60, d: [32, 160], r: 12, s: [0.8, 1.3], where: north }); sc.scatter('tower', T(5, 26, 122, '#121331', '#8a5bff', 0.3), { count: 16, d: [80, 260], r: 20, s: [0.8, 1.2], where: north });
    sc.line('sign', P.signV(), { every: 34, off: 11, r: 0.8, sides: [1, -1], alternate: true }); sc.line('sign', P.signV({ seed: 3, a: '#ffc23c', b: '#ff5a7a' }), { every: 57, off: 11.5, r: 0.8, sides: [-1, 1], alternate: true }); sc.line('lamp', P.lamp({ pole: '#3a3b66', bulb: '#c8e8ff' }), { every: 30, off: 8.6, alternate: true }); sc.scatter('container', P.container(), { count: 60, d: [22, 60], r: 5, s: [0.9, 1.1], where: (x, z) => z < -14 && z > -34 && (x < -130 || x > 330) }); sc.scatter('container', P.container({ seed: 5 }), { count: 40, d: [22, 60], r: 5, s: [0.9, 1.1], where: (x, z) => z < -14 && z > -34 && (x < -130 || x > 330) });
  } else if (t === 'jungle') {
    crowd(); sc.scatter('giant', P.giant(), { count: 380, d: [26, 210], r: 4, s: [0.8, 1.6], slope: 1 }); sc.line('giant', P.giant(), { every: 58, off: 16, r: 3.4, s: 1.15, jitter: 20, face: false, alternate: true }); sc.scatter('palm', P.palm(), { count: 260, d: [18, 150], s: [0.8, 1.4], slope: 1 }); sc.scatter('jtree', P.tree({ leaf: '#2f7a3c', top: '#4f9f45', seed: 12 }), { count: 700, d: [18, 190], s: [0.8, 2.1], slope: 1 }); sc.scatter('fern', P.fern(), { count: 900, d: [16, 80], s: [0.8, 1.9], r: 0.8, slope: 1.2, range: 300, cast: false }); sc.scatter('rock', P.rock({ c: '#4f5d4a', top: '#6f8f55' }), { count: 120, d: [17, 130], s: [0.7, 2.6], slope: 2 }); sc.line('statue', P.statue(), { every: 170, off: 12, r: 2.4, alternate: true });
  } else if (t === 'salt') {
    crowd({ slope: 9 }); sc.line('flag', P.flag({ a, b: '#ffd23f' }), { every: 90, off: 10, alternate: true, water: true }); sc.scatter('saltpile', P.saltpile(), { count: 170, d: [22, 150], s: [0.8, 2], water: true, slope: 9 });
  }
}
