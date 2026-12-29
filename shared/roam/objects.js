// Things that stand on Valmora: trees, rocks, houses, lamps, rails, landmarks, and the colliders that go with them.
// Built cell by cell on demand from a per-cell seed, so the same place always looks the same whatever order it is visited in.
// Object: {type, x, y, z, rot, s, w, d, h, seed, c}. rot is a yaw like heading (local +z points to (sin rot, cos rot)); w along local x, d along local z.
import { clamp, smooth, noise, fbm, rng } from './noise.js';
import { FOOTBALL } from './layout.js';

const CELL = 64, HALF = 2048, N = (HALF * 2) / CELL;

// Real sizes of the building models (width, depth, height). The renderer draws each one to exactly this footprint.
export const BUILDINGS = {
  tower1: { w: 24, d: 24, h: 74 }, tower2: { w: 22, d: 30, h: 58 }, tower3: { w: 28, d: 22, h: 46 }, tower4: { w: 20, d: 20, h: 92 },
  block1: { w: 26, d: 16, h: 22 }, block2: { w: 20, d: 16, h: 17 }, block3: { w: 30, d: 18, h: 28 }, shop1: { w: 16, d: 13, h: 9 }, shop2: { w: 20, d: 13, h: 11 },
  gabled1: { w: 9, d: 11, h: 12 }, gabled2: { w: 11, d: 11, h: 14 }, gabled3: { w: 8, d: 11, h: 11 },
  chalet: { w: 9.5, d: 10.5, h: 9 }, church: { w: 9, d: 22, h: 26 }, cabin: { w: 7, d: 9, h: 7 }, villa: { w: 15, d: 9, h: 8 }, farm: { w: 12, d: 18, h: 10 }, adobe: { w: 12, d: 10, h: 5 },
  warehouse: { w: 34, d: 20, h: 11 }, garage: { w: 18, d: 12, h: 6 }, lodge: { w: 24, d: 14, h: 13 }, icehut: { w: 12, d: 9, h: 5 }, post: { w: 20, d: 12, h: 9 }, hideout: { w: 15, d: 12, h: 8 },
};
// Round and small things: r = collider radius at scale 1 (0 = none), h = height a car can fly over, soft = knocked over instead of stopping you.
export const PROPS = {
  pine: { r: 0.45, h: 9 }, pineS: { r: 0.45, h: 9 }, larch: { r: 0.45, h: 9 }, tree: { r: 0.5, h: 6 }, palm: { r: 0.4, h: 8 }, cypress: { r: 0.5, h: 8 }, orchard: { r: 0.4, h: 5 }, cactus: { r: 0.45, h: 4.5 }, birch: { r: 0.35, h: 8 },
  rock: { r: 1.5, h: 1.6 }, rockS: { r: 1.5, h: 1.6 }, redrock: { r: 1.5, h: 1.6 }, hoodoo: { r: 2, h: 11 }, serac: { r: 2.4, h: 10 }, boulder: { r: 3.6, h: 4 }, stump: { r: 0.5, h: 0.7 }, log: { r: 0, h: 1 }, fern: { r: 0, h: 1 }, bush: { r: 0, h: 1 }, tuft: { r: 0, h: 0.5 },
  bale: { r: 0.9, h: 1.3, soft: true }, cow: { r: 0.7, h: 1.6 }, lamp: { r: 0.2, h: 8, soft: true }, townlamp: { r: 0.2, h: 5, soft: true }, snowpole: { r: 0.15, h: 2, soft: true }, sign: { r: 0.3, h: 2.4, soft: true }, bench: { r: 0.7, h: 1, soft: true }, buoy: { r: 0.8, h: 2 }, berg: { r: 6, h: 9 }, boat: { r: 1.6, h: 9 },
  windmill: { r: 3.2, h: 20 }, container: { r: 4.4, h: 8 }, crane: { r: 0, h: 38 }, tent: { r: 1.8, h: 2.7, soft: true }, haystack: { r: 1.8, h: 3 }, pumpkin: { r: 0, h: 0.6 }, planter: { r: 0.8, h: 1, soft: true },
};

export function createObjects(M) {
  const { ROAM, NET, S, HW, groundAt, heightAt, surfaceAt, roadProbe, regionAt, arenaDist, CITY, TOWN } = M;
  const statics = Array.from({ length: N * N }, () => null), solids = Array.from({ length: N * N }, () => null), objs = new Array(N * N).fill(null), cols = new Array(N * N).fill(null);
  const ix = (v) => clamp(Math.floor((v + HALF) / CELL), 0, N - 1), cellOf = (x, z) => ix(z) * N + ix(x);
  const landmarks = [], foot = new Map(); // foot: 32 m hash of building footprints {x, z, r}
  const FK = (x, z) => Math.floor((x + HALF) / 32) * 1000 + Math.floor((z + HALF) / 32);

  // ---- places that must stay free: stops, sites, ramp run-ups, garages
  const keep = new Map(), keepOut = (x, z, r) => { for (let a = Math.floor((x - r) / 32); a <= Math.floor((x + r) / 32); a++) for (let b = Math.floor((z - r) / 32); b <= Math.floor((z + r) / 32); b++) { const k = a * 1000 + b; let l = keep.get(k); if (!l) keep.set(k, (l = [])); l.push({ x, z, r }); } };
  const kept = (x, z, r) => { const l = keep.get(Math.floor(x / 32) * 1000 + Math.floor(z / 32)); if (l) for (const k of l) if ((k.x - x) ** 2 + (k.z - z) ** 2 < (k.r + r) ** 2) return true; return false; };
  for (const t of ROAM.taxiStops) keepOut(t.x, t.z, 5);
  for (const s of ROAM.sites) {
    if (s.type === 'pad') continue;
    keepOut(s.x, s.z, s.type === 'collectible' ? 4 : 5);
    if (s.type === 'ramp') { const a = Math.sin(s.heading), b = Math.cos(s.heading); for (let d = -55; d <= 130; d += 6) keepOut(s.x + a * d, s.z + b * d, d < 0 ? 6 : 8); }
  }
  for (const p of ROAM.places) keepOut(p.x, p.z, p.kind === 'landmark' ? 2 : 8);

  // ---- placing
  const put = (type, x, z, rot = 0, o = {}) => { const k = cellOf(x, z), b = { type, x, y: o.y ?? groundAt(x, z), z, rot, s: o.s ?? 1, w: o.w ?? 0, d: o.d ?? 0, h: o.h ?? 0, seed: o.seed ?? 0, c: o.c ?? 0 }; (statics[k] ||= []).push(b); return b; };
  const wall = (x, z, hx, hz, rot, h, extra) => { const k = cellOf(x, z); (solids[k] ||= []).push({ kind: 'box', x, z, hx, hz, rot, h, ...extra }); };
  const clear = (x, z, w, d, rot, gap) => { // footprint free of roads, kept places, water, steep ground and other buildings
    const s = Math.sin(rot), c = Math.cos(rot), R = Math.hypot(w, d) / 2; let lo = 1e9, hi = -1e9;
    if (Math.abs(x) > HALF - 60 || Math.abs(z) > HALF - 60 || arenaDist(x, z) < 26 + R) return null;
    const a = Math.floor((x + HALF) / 32), b = Math.floor((z + HALF) / 32);
    for (let i = a - 2; i <= a + 2; i++) for (let j = b - 2; j <= b + 2; j++) { const l = foot.get(i * 1000 + j); if (l) for (const f of l) if (overlap(f, x, z, w / 2 + 0.8, d / 2 + 0.8, s, c)) return null; }
    const nx = Math.ceil(w / 5), nz = Math.ceil(d / 5);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const lx = (i / nx - 0.5) * w, lz = (j / nz - 0.5) * d, px = x + lx * c + lz * s, pz = z - lx * s + lz * c; if (roadProbe(px, pz).edge < gap || kept(px, pz, 0.5)) return null; const y = groundAt(px, pz); if (y < lo) lo = y; if (y > hi) hi = y; }
    return lo < 1.6 || hi - lo > 3.6 ? null : hi - 0.1;
  };
  function overlap(f, x, z, hx, hz, s, c) { // separating axes of two yawed boxes
    const dx = f.x - x, dz = f.z - z; if (dx * dx + dz * dz > (Math.hypot(f.hx, f.hz) + Math.hypot(hx, hz)) ** 2) return false;
    for (const [ax, az] of [[c, -s], [s, c], [f.c, -f.s], [f.s, f.c]]) { const r1 = hx * Math.abs(c * ax - s * az) + hz * Math.abs(s * ax + c * az), r2 = f.hx * Math.abs(f.c * ax - f.s * az) + f.hz * Math.abs(f.s * ax + f.c * az); if (Math.abs(dx * ax + dz * az) > r1 + r2) return false; }
    return true;
  }
  const build = (type, x, z, rot, o = {}) => {
    const B = BUILDINGS[type], y = clear(x, z, B.w, B.d, rot, o.gap ?? 2.4); if (y === null) return null;
    const k = FK(x, z); let l = foot.get(k); if (!l) foot.set(k, (l = [])); l.push({ x, z, hx: B.w / 2, hz: B.d / 2, s: Math.sin(rot), c: Math.cos(rot) });
    wall(x, z, B.w / 2, B.d / 2, rot, B.h + 2); return put(type, x, z, rot, { y, w: B.w, d: B.d, h: B.h, ...o });
  };

  // ---- landmarks and garages first, so nothing takes their ground
  const near = (type, x, z, rot, o) => { for (let r = 0; r < 70; r += 4) for (let a = 0; a < 12; a++) { const q = build(type, x + Math.cos(a * 0.524 + 0.7) * r, z + Math.sin(a * 0.524 + 0.7) * r, rot ?? 0, o); if (q) return q; if (!r) break; } return null; };
  const spot = (x, z, rad, from = 0) => { for (let r = from; r < 90; r += 4) for (let a = 0; a < 16; a++) { const px = x + Math.cos(a * 0.3927 + 0.4) * r, pz = z + Math.sin(a * 0.3927 + 0.4) * r; if (clear(px, pz, rad * 2, rad * 2, 0, 2.5) !== null) return { x: px, z: pz }; } return null; };
  const facing = (p, x, z) => Math.atan2(x - p.x, z - p.z);
  for (const p of ROAM.places) {
    if (p.kind === 'garage') {
      const q = spot(p.x, p.z, 9, 12) || spot(p.x, p.z, 7, 10); if (!q) continue; const rot = Math.round(facing(q, p.x, p.z) / 0.3927) * 0.3927, b = build('garage', q.x, q.z, rot, { gap: 1.6 }); if (b) landmarks.push({ id: p.id, type: 'garage', x: b.x, y: b.y, z: b.z, rot });
    } else if (p.id === 'lm-lodge') { const b = near('lodge', p.x + 22, p.z + 18, 0.5); if (b) landmarks.push({ id: p.id, type: 'lodge', x: b.x, y: b.y, z: b.z, rot: 0.5 }); }
    else if (p.id === 'lm-hochalm') { const b = near('church', p.x + 26, p.z + 26, 0.4); if (b) landmarks.push({ id: p.id, type: 'church', x: b.x, y: b.y, z: b.z, rot: 0.4 }); }
    else if (p.id === 'lm-mills') for (let i = 0; i < 4; i++) { const q = spot(p.x - 70 + i * 46, p.z - 40 + (i % 2) * 30, 4, 4); if (q) { const y = groundAt(q.x, q.z); solid(q.x, q.z, 3.2, 20); landmarks.push({ id: p.id, type: 'windmill', x: q.x, y, z: q.z, rot: 0.6 }); claim(q.x, q.z, 4); } }
    else if (['lm-clock', 'lm-beacon', 'lm-light', 'lm-elm'].includes(p.id)) { const R = { 'lm-clock': 4, 'lm-beacon': 9, 'lm-light': 5, 'lm-elm': 2.4 }[p.id], q = spot(p.x, p.z, R, 8); if (q) { solid(q.x, q.z, R, 60); claim(q.x, q.z, R + 2); landmarks.push({ id: p.id, type: p.id.slice(3), x: q.x, y: groundAt(q.x, q.z), z: q.z, rot: 0, r: R }); } }
    else if (p.id === 'view-pass' || p.id === 'view-rim') { const q = spot(p.x, p.z, 3.2, 10), t = roadTo(p); if (q) { solid(q.x, q.z, 2.6, 12); claim(q.x, q.z, 5); landmarks.push({ id: p.id, type: p.id === 'view-pass' ? 'summit' : 'balcony', x: q.x, y: groundAt(q.x, q.z), z: q.z, rot: facing(q, t.x, t.z) }); } }
    else if (p.id === 'lm-harbour') for (const x of [560, 740, 1020]) landmarks.push({ id: p.id, type: 'crane', x, y: Math.max(1.5, groundAt(x, 1486)), z: 1486, rot: Math.PI / 2 });
    else if (p.id === 'lm-arch' || p.id === 'lm-cathedral') { const q = roadTo(p); landmarks.push({ id: p.id, type: p.id.slice(3), x: q.x, y: q.y, z: q.z, rot: q.rot, hw: q.hw }); if (p.id === 'lm-arch') for (const s of [1, -1]) { const o = s * (q.hw + 5.5); wall(q.x + Math.cos(q.rot) * o, q.z - Math.sin(q.rot) * o, 2.8, 5, q.rot, 30); } }
  }
  for (const t of ROAM.sites) if (t.type === 'pursuit') { const q = spot(t.x, t.z, 11, 14) || spot(t.x, t.z, 8, 10); if (!q) continue; const rot = Math.round(facing(q, t.x, t.z) / 0.3927) * 0.3927, b = build(t.side === 'cop' ? 'post' : 'hideout', q.x, q.z, rot, { gap: 2 }); if (b) landmarks.push({ id: t.id, type: t.side === 'cop' ? 'post' : 'hideout', x: b.x, y: b.y, z: b.z, rot }); }
  function solid(x, z, r, h) { const k = cellOf(x, z); (solids[k] ||= []).push({ kind: 'circle', x, z, r, h }); }
  function claim(x, z, r) { const k = FK(x, z); let l = foot.get(k); if (!l) foot.set(k, (l = [])); l.push({ x, z, hx: r, hz: r, s: 0, c: 1 }); }
  function roadTo(p) { let b = null, bd = 1e18; for (const r of NET.roads) if (!r.secret) for (let i = 1; i < r.v.length - 1; i++) { const v = r.v[i], d = (v.x - p.x) ** 2 + (v.z - p.z) ** 2; if (d < bd) { bd = d; b = { x: v.x, y: v.y, z: v.z, hw: r.width / 2, rot: Math.atan2(r.v[i + 1].x - r.v[i - 1].x, r.v[i + 1].z - r.v[i - 1].z), road: r, i }; } } return b; }

  // ---- covered ways: the Blue Cathedral on the glacier and the hidden ice tunnel. Walls stand 1.6 m outside the road edge.
  const caves = [], cover = (id, r, i0, i1) => {
    const hw = r.width / 2, pts = r.v.slice(i0, i1 + 1).map((v) => ({ x: v.x, y: v.y, z: v.z }));
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), h = Math.atan2(b.x - a.x, b.z - a.z); for (const s of [1, -1]) { const x = (a.x + b.x) / 2 - Math.cos(h) * s * (hw + 3.1), z = (a.z + b.z) / 2 + Math.sin(h) * s * (hw + 3.1); if (elsewhere(x, z, r) > 0.8) wall(x, z, 1.5, L / 2 + 0.8, h, 40); } }
    caves.push({ id, width: r.width, points: pts });
  };
  function elsewhere(x, z, r) { const q = roadProbe(x, z); return q.road >= 0 && NET.roads[q.road] !== r ? q.edge : 99; }
  { const c = roadTo(ROAM.places.find((p) => p.id === 'lm-cathedral')); cover('cathedral', c.road, Math.max(1, c.i - 8), Math.min(c.road.v.length - 2, c.i + 8));
    for (const s of ROAM.secrets) if (s.cave) { const r = NET.roads.find((q) => q.id === s.id), n = r.v.length; cover(s.id, r, Math.round(n * s.cave[0]), Math.round(n * s.cave[1])); } }

  // ---- football ground: straight walls, 45 degree corners, goal boxes
  {
    const { x, z, heading, arena: A } = FOOTBALL, s = Math.sin(heading), c = Math.cos(heading), T = 1, HL = A.length / 2, HWd = A.width / 2, gw = A.goalW / 2, h = A.wallH + 3;
    const w = (lx, lz, hx, hz, r = 0) => wall(x + lx * c + lz * s, z - lx * s + lz * c, hx, hz, heading + r, h, { arena: true });
    for (const k of [1, -1]) {
      w(k * (HWd + T), 0, T, HL - A.corner + 0.6);
      const side = (HWd - A.corner - gw) / 2; for (const q of [1, -1]) { w(q * (gw + side + 0.3), k * (HL + T), side + 0.9, T); w(q * (HWd - A.corner / 2 + 0.71), k * (HL - A.corner / 2 + 0.71), T, A.corner * 0.7071 + 0.6, q * k * -Math.PI / 4); w(q * (gw + T), k * (HL + A.goalDepth / 2 + 0.5), T, A.goalDepth / 2 + 0.5); }
      w(0, k * (HL + A.goalDepth + T), gw + 2, T);
    }
  }

  // ---- Port Calder: buildings line every block, towers in the middle avenues, one park, quays with containers
  const rc = rng(77);
  for (let i = 0; i < CITY.xs.length - 1; i++) for (let j = 0; j < CITY.zs.length - 1; j++) {
    const x0 = CITY.xs[i], x1 = CITY.xs[i + 1], z0 = CITY.zs[j], z1 = CITY.zs[j + 1], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, park = i === 2 && j === 2, core = Math.abs(i - 1.5) + Math.abs(j - 1.5) < 2;
    if (park) { for (let k = 0; k < 46; k++) { const x = x0 + 18 + rc() * (x1 - x0 - 36), z = z0 + 18 + rc() * (z1 - z0 - 36); if (!kept(x, z, 2)) put(rc() < 0.7 ? 'tree' : 'birch', x, z, rc() * 6, { s: 0.8 + rc() * 0.5 }); } continue; }
    const kinds = core ? ['tower1', 'block3', 'tower2', 'block1', 'tower3', 'tower4', 'shop2'] : ['block1', 'block2', 'shop1', 'block3', 'shop2', 'block2'];
    for (const [ax, az, dx, dz, rot] of [[x0, z0, 1, 0, Math.PI], [x0, z1, 1, 0, 0], [x0, z0, 0, 1, -Math.PI / 2], [x1, z0, 0, 1, Math.PI / 2]]) {
      const len = dx ? x1 - x0 : z1 - z0;
      for (let t = 12; t < len - 12;) {
        let type = kinds[Math.floor(rc() * kinds.length)], B = BUILDINGS[type], done = false;
        for (let tries = 0; tries < 3 && !done; tries++) { const set = 11.5 + B.d / 2, px = ax + dx * (t + B.w / 2) - Math.sin(rot) * set, pz = az + dz * (t + B.w / 2) - Math.cos(rot) * set; if (build(type, px, pz, rot, { seed: Math.floor(rc() * 1e6), c: rc(), gap: 2.2 })) { t += B.w + 1.8; done = true; } else { type = ['shop1', 'block2', 'shop1'][tries]; B = BUILDINGS[type]; } }
        if (!done) t += 7;
      }
    }
    if (core) near('tower' + (1 + ((i * 2 + j) % 4)), cx, cz, 0, { seed: i * 7 + j });
  }
  for (let x = 330; x < 1120; x += 17) { const z = 1478; if ([560, 740, 1020].some((q) => Math.abs(q - x) < 14) || rc() < 0.4) continue; if (clear(x, z, 9, 9, 0, 3) !== null) { put('container', x, z, rc() < 0.5 ? 0 : Math.PI / 2, { seed: Math.floor(rc() * 4) }); solid(x, z, 4.4, 8); claim(x, z, 4.5); } }
  for (const x of [300, 1125]) for (let z = 900; z < 1440; z += 40) build('warehouse', x + (x < 700 ? -14 : 24), z, Math.PI / 2, { seed: z, c: rc() });

  // ---- houses along the roads, by region
  const rh = rng(991), HOUSE = { lake: ['chalet', 'gabled1', 'villa'], alps: ['chalet', 'chalet', 'cabin'], vineyard: ['villa', 'farm', 'villa'], coast: ['villa', 'cabin', 'villa'], vale: ['farm', 'chalet', 'gabled2'], canyon: ['adobe', 'adobe', 'shop1'], glacier: ['icehut'], forest: ['cabin'] };
  const TOWNS = [['lindgate', 210, 0.75], ['hochalm', 190, 0.85], ['solana', 200, 0.8], ['cove', 190, 0.7], ['drygate', 200, 0.75], ['station', 150, 0.7], ['townwest', 150, 0.8], ['northshore', 130, 0.6], ['point', 150, 0.5], ['bluff', 160, 0.55], ['southcross', 120, 0.5], ['mesaeast', 110, 0.5], ['elmcross', 120, 0.45], ['tannsouth', 100, 0.5], ['icefoot', 100, 0.5], ['vineeast', 130, 0.5], ['lodge', 90, 0.6]].map(([id, r, p]) => { const n = ROAM.nodes.find((q) => q.id === id); return { x: n.x, z: n.z, r, p }; });
  for (const r of NET.roads) {
    if (r.secret) continue; const town = /^(lane|alley)-/.test(r.id), city = /^(street|avenue)-/.test(r.id); if (city) continue; let acc = 0;
    for (let i = 1; i < r.v.length - 1; i++) {
      const v = r.v[i], q = r.v[i + 1], h = Math.atan2(q.x - r.v[i - 1].x, q.z - r.v[i - 1].z); acc += Math.hypot(q.x - v.x, q.z - v.z); if (acc < (town ? 6 : 21)) continue; acc = 0;
      const T = TOWNS.find((t) => Math.hypot(t.x - v.x, t.z - v.z) < t.r), p = town ? 1 : T ? T.p : 0.035;
      for (const side of [1, -1]) if (rh() < p) {
        const reg = regionAt(v.x, v.z).id, set = HOUSE[reg]; if (!town && !set) continue;
        const type = town ? ['gabled1', 'gabled2', 'gabled3'][Math.floor(rh() * 3)] : set[Math.floor(rh() * set.length)], B = BUILDINGS[type], o = r.width / 2 + B.d / 2 + (town ? 2.6 : 6 + rh() * 7), x = v.x - Math.cos(h) * o * side, z = v.z + Math.sin(h) * o * side;
        build(type, x, z, facing({ x, z }, v.x, v.z), { seed: Math.floor(rh() * 1e6), c: rh() });
      }
    }
  }

  // ---- along the roads: lamps, snow poles, bridge walls, guard rails on drops, signs
  let seg = 0;
  NET.roads.forEach((r, ri) => {
    const lit = !r.secret && (/^(lane|alley|street|avenue)-/.test(r.id) ? 30 : r.id === 'arena-way' ? 36 : 0), town = /^(lane|alley)-/.test(r.id); let la = 12, side = 1;
    for (let i = 0; i < r.v.length - 1; i++, seg++) {
      const a = r.v[i], b = r.v[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), h = Math.atan2(b.x - a.x, b.z - a.z), rx = -Math.cos(h), rz = Math.sin(h), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2, slope = Math.atan2(b.y - a.y, L); la += L;
      const at = (o) => [mx + rx * o, mz + rz * o], free = (x, z, g) => elsewhere(x, z, r) > g && roadProbe(x, z).edge > 0.8, ends = (x, z) => [-1, 1].every((q) => roadProbe(x + (b.x - a.x) * 0.5 * q, z + (b.z - a.z) * 0.5 * q).edge > 0.75);
      if (S.bridge[seg]) { for (const s of [1, -1]) { const [x, z] = at(s * (HW[ri] + 1.35)); if (free(x, z, 4.5) && ends(x, z)) { const high = my - groundAt(x + rx * s * 6, z + rz * s * 6) > 12; wall(x, z, 0.3, L / 2 + 0.15, h, high ? 2 : 1.1); put('parapet', x, z, h, { y: my, d: L + 0.3, c: slope, s: high ? 1.12 : 1 }); } } continue; }
      if (r.kind === 'mountain') for (const s of [1, -1]) { const [ox, oz] = at(s * (HW[ri] + 11)), fall = my - groundAt(ox, oz); if (fall > 4.2 && (fall > 8 || noise(mx * 0.02 + 7, mz * 0.02) > 0.3)) { const [x, z] = at(s * (HW[ri] + 1.2)); if (free(x, z, 1.5) && ends(x, z) && !kept(x, z, 2)) { wall(x, z, 0.25, L / 2 + 0.1, h, 1); put('rail', x, z, h, { y: my, d: L + 0.2, c: slope }); } } }
      if (lit && la >= lit) { const [x, z] = at(side * (HW[ri] + 1.6)); if (free(x, z, 1.2) && !kept(x, z, 1)) { la = 0; put(town ? 'townlamp' : 'lamp', x, z, h + (side > 0 ? 1 : -1) * Math.PI / 2, { y: my }); } side = -side; }
      else if (!lit && r.kind !== 'street' && i % 5 === 2 && surfaceAt(...at(HW[ri] + 4)) === 'snow') for (const s of [1, -1]) { const [x, z] = at(s * (HW[ri] + 1.6)); if (free(x, z, 1) && !kept(x, z, 1)) put('snowpole', x, z, h, { y: my }); }
    }
  });
  for (const n of ROAM.nodes) { if (/^[ct]\d\d$/.test(n.id)) continue; for (let a = 0.6; a < 6.8; a += 0.5) { const x = n.x + Math.cos(a) * 15, z = n.z + Math.sin(a) * 15, e = roadProbe(x, z).edge; if (e > 1.4 && e < 6 && !kept(x, z, 1.5) && clear(x, z, 1.4, 1.4, 0, 1.3) !== null) { put('sign', x, z, facing({ x, z }, n.x, n.z)); break; } } }
  for (const [x, z] of [[-250, 60], [-520, -260], [-640, -80], [-180, -120], [-400, 160], [420, 1640], [820, 1590], [-300, 1610], [-900, 1640], [1100, 1660]]) if (groundAt(x, z) < -2) { put('boat', x, z, x * 0.7, { y: 0, s: 1.4 }); solid(x, z, 1.8, 9); }

  { const v = NET.roads.find((r) => r.id === 'sc-stair').v, a = v[2], b = v[4], h = Math.atan2(b.x - a.x, b.z - a.z); for (const o of [6, -6]) { const x = v[3].x - Math.cos(h) * o, z = v[3].z + Math.sin(h) * o; if (roadProbe(x, z).edge > 1.5) { put('larch', x, z, 1, { s: 1.35, c: 0.5 }); claim(x, z, 3); } } } // the two larches of the Marmot's Stair hint

  // ---- scatter, made when a cell is first asked for
  const hitBuilding = (x, z, r) => { const a = Math.floor((x + HALF) / 32), b = Math.floor((z + HALF) / 32); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const l = foot.get(i * 1000 + j); if (l) for (const f of l) { const dx = x - f.x, dz = z - f.z; if (Math.abs(dx * f.c - dz * f.s) < f.hx + r && Math.abs(dx * f.s + dz * f.c) < f.hz + r) return true; } } return false; };
  const SPACE = 8, PER = CELL / SPACE;
  function scatter(cx, cz) {
    const R = rng(cz * N + cx + 90210), out = [];
    for (let i = 0; i < PER; i++) for (let j = 0; j < PER; j++) {
      const x = cx * CELL - HALF + (i + 0.12 + R() * 0.76) * SPACE, z = cz * CELL - HALF + (j + 0.12 + R() * 0.76) * SPACE, p = R(), q = R(), rot = R() * 6.283, s = 0.75 + R() * 0.6;
      if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30 || arenaDist(x, z) < 24) continue;
      const reg = regionAt(x, z).id, y = groundAt(x, z), sf = surfaceAt(x, z), clump = fbm(x * 0.009, z * 0.009 + 50, 2); let t = null, k = s;
      if (sf === 'water') { if (reg === 'glacier' && p < 0.04) t = 'berg'; else continue; }
      else if (reg === 'city') continue;
      else if (reg === 'glacier') { const c = smooth(0.5, 0.72, clump); if (p < c * 0.16) { t = 'serac'; k = s * (0.6 + q * 0.8) * (q > 0.85 ? 1.5 : 1); } else if (p < 0.02 + c * 0.16) t = 'rockS'; }
      else if (sf === 'rock') { if (p < 0.12) { t = reg === 'canyon' ? 'redrock' : y > 170 ? 'rockS' : 'rock'; k = s * 1.2; } else if (reg === 'canyon' && p < 0.16) t = 'hoodoo'; else if (reg !== 'canyon' && y < 250 && p < 0.34) t = y > 150 ? 'pineS' : 'pine'; }
      else if (sf === 'snow') { const c = smooth(0.4, 0.62, clump) * smooth(330, 210, y); if (p < c * 0.62) t = 'pineS'; else if (p > 0.982) t = q < 0.3 ? 'boulder' : 'rockS'; }
      else if (sf === 'ice') { if (p < 0.012) t = 'serac'; }
      else if (reg === 'canyon') { if (p < 0.05) t = 'cactus'; else if (p < 0.075) t = 'hoodoo'; else if (p < 0.13) t = 'redrock'; else if (p < 0.3) t = 'tuft'; }
      else if (reg === 'forest') { const c = smooth(0.3, 0.5, clump); if (p < 0.2 + 0.5 * c) { t = q < 0.1 ? 'larch' : q < 0.16 ? 'birch' : 'pine'; k = s * 1.2; } else if (p < 0.8) t = 'fern'; else if (p < 0.83) t = 'stump'; else if (p < 0.85) t = 'boulder'; }
      else if (reg === 'alps') { const c = smooth(0.38, 0.6, clump); if (p < c * 0.6) t = q < 0.14 ? 'larch' : y > 120 ? 'pineS' : 'pine'; else if (p > 0.97) t = 'rock'; else if (p > 0.955) t = 'cow'; else if (p > 0.6) t = 'tuft'; }
      else if (reg === 'vineyard') { if (vines(x, z)) continue; const c = smooth(0.55, 0.7, clump); if (p < c * 0.4) t = q < 0.5 ? 'cypress' : 'orchard'; else if (p < 0.02) t = 'cypress'; else if (p > 0.6) t = 'tuft'; }
      else if (reg === 'coast') { if (sf === 'sand') { if (p < 0.07) t = 'palm'; } else { const c = smooth(0.45, 0.7, clump); if (p < 0.05 + c * 0.22) t = q < 0.6 ? 'palm' : 'cypress'; else if (p > 0.7) t = q < 0.5 ? 'bush' : 'tuft'; } }
      else { const c = smooth(0.5, 0.68, clump); if (p < c * 0.45 + 0.008) t = q < 0.7 ? 'tree' : 'birch'; else if (reg === 'vale' && p > 0.985) t = q < 0.5 ? 'bale' : 'cow'; else if (p > 0.66) t = q < 0.3 ? 'bush' : 'tuft'; }
      if (!t) continue;
      const D = PROPS[t], rad = D.r * k, e = roadProbe(x, z).edge; if (e < (D.r ? 2.4 + rad : 1.7) || kept(x, z, rad + 0.5) || hitBuilding(x, z, rad + (D.r ? 1.6 : 0.4))) continue;
      out.push({ type: t, x, y: t === 'berg' ? 0 : y, z, rot, s: k, w: 0, d: 0, h: 0, seed: Math.floor(q * 4), c: R() });
    }
    // vine rows: 7 m pieces, all rows run the same way within a field
    const mx = (cx + 0.5) * CELL - HALF, mz = (cz + 0.5) * CELL - HALF; if (mx > -1200 && mx < 120 && mz > 660 && mz < 1420) for (let a = 0; a < 9; a++) for (let b = 0; b < 10; b++) { const x = cx * CELL - HALF + a * 7.11 + 3.5, z = cz * CELL - HALF + b * 6.4 + 3.2; if (!vines(x, z) || surfaceAt(x, z) !== 'grass' || regionAt(x, z).id !== 'vineyard' || roadProbe(x, z).edge < 6 || kept(x, z, 5) || hitBuilding(x, z, 5)) continue; out.push({ type: 'vine', x, y: groundAt(x, z), z, rot: Math.PI / 2, s: 1, w: 0, d: 7, h: 1.6, seed: a % 3, c: R() }); }
    return out;
  }
  const vines = (x, z) => noise(x * 0.0085 + 3, z * 0.0085 + 60) > 0.42;

  // ---- queries
  const EMPTY = [];
  function cell(cx, cz) { if (cx < 0 || cz < 0 || cx >= N || cz >= N) return EMPTY; const k = cz * N + cx; return objs[k] || (objs[k] = (statics[k] || EMPTY).concat(scatter(cx, cz))); }
  function colliders(cx, cz) {
    const k = cz * N + cx; if (cols[k]) return cols[k]; const out = solids[k] ? solids[k].slice() : [];
    for (const o of cell(cx, cz)) { if (o.type === 'vine') { out.push({ kind: 'box', x: o.x, z: o.z, hx: 0.3, hz: 3.4, rot: o.rot, h: 1.5, soft: true, y: o.y }); continue; } const D = PROPS[o.type]; if (D && D.r && o.type !== 'container' && o.type !== 'boat') out.push({ kind: 'circle', x: o.x, z: o.z, r: D.r * o.s, h: D.h * o.s, soft: !!D.soft, y: o.y }); }
    for (const c of out) c.R = c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r;
    return (cols[k] = out);
  }
  const REACH = 32; // no collider reaches further than this from its centre, except the arena's long walls (below)
  const long = []; for (const l of solids) if (l) for (const c of l) if (c.kind === 'box' && Math.hypot(c.hx, c.hz) > REACH) { c.long = true; c.R = Math.hypot(c.hx, c.hz); long.push(c); }
  function collidersNear(x, z, r, out = []) {
    out.length = 0; const a0 = ix(x - r - REACH), a1 = ix(x + r + REACH), b0 = ix(z - r - REACH), b1 = ix(z + r + REACH);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const l = colliders(a, b); for (let i = 0; i < l.length; i++) { const c = l[i], dx = c.x - x, dz = c.z - z, m = c.R + r; if (!c.long && dx * dx + dz * dz < m * m) out.push(c); } }
    for (let i = 0; i < long.length; i++) { const c = long[i], dx = c.x - x, dz = c.z - z, m = c.R + r; if (dx * dx + dz * dz < m * m) out.push(c); }
    return out;
  }
  return { CELL, N, cell, fixed: (cx, cz) => statics[cz * N + cx] || EMPTY, landmarks, caves, collidersNear };
}
