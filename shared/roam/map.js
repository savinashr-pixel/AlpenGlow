// VALMORA, the open world: roads and graph, ground height, surfaces, objects and colliders. Pure and deterministic:
// runs in Node and the browser with no DOM and no three.js. Heights in metres, +x east, +z south, Y up.
//
// Ground = a base grid (GRID.cell metres) carved to fit the roads, plus an exact road profile near each road. The renderer
// uses the same grid and triangulation, and samples heightAt for its road strips, so physics and picture agree.
import { HALF, WATER, REGIONS, LAKE, CITY, TOWN, NODES, ROADS, PLACES, STOPS, SITES, FOOTBALL, SECRETS, RAMPS } from './layout.js';
import { clamp, lerp, smooth, noise, fbm, ridged, rng } from './noise.js';
import { createObjects } from './objects.js';

const GRADE = { highway: 0.07, street: 0.09, mountain: 0.118, dirt: 0.125 }, REACH = { highway: 60, street: 45, mountain: 75, dirt: 55 };
const FILL = { highway: 9, street: 11, mountain: 30, dirt: 16 };
const STEP = 7, HASH = 32, HN = Math.ceil((HALF * 2) / HASH), SHOULDER = 1.5, BLEND = 8, INFLUENCE = SHOULDER + BLEND;

// ---------------------------------------------------------------- natural land, before any road is cut
export function coastZ(x) {
  if (x > 230 && x < 1140) return 1500;
  if (x >= 1140) return lerp(1500, 1330, smooth(1140, 1500, x)) + (noise(x * 0.006, 3) - 0.5) * 70 * smooth(1140, 1250, x);
  return lerp(1500, 1530, smooth(230, 0, x)) + (noise(x * 0.004, 8) - 0.5) * 130 * smooth(230, 60, x) - smooth(-1150, -1500, x) * 130;
}
const boxDist = (x, z, x0, x1, z0, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
const FLOOR = FOOTBALL.arena.y;
/** Metres outside the football pitch rectangle (0 on it). */
export const arenaDist = (x, z) => boxDist(x, z, FOOTBALL.x - FOOTBALL.arena.length / 2, FOOTBALL.x + FOOTBALL.arena.length / 2, FOOTBALL.z - FOOTBALL.arena.width / 2, FOOTBALL.z + FOOTBALL.arena.width / 2);
export const lakeE = (x, z) => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + (noise(x * 0.006 + 3, z * 0.006) - 0.5) * 0.16;
const gulch = (x, z) => 1 - smooth(400, 640, Math.hypot(x - 1390, (z + 80) * 1.05) + (noise(x * 0.004, z * 0.004 + 5) - 0.5) * 130);
export const icy = (x, z) => smooth(330, 760, x + (noise(x * 0.004 + 9, z * 0.004) - 0.5) * 150) * smooth(-640, -960, z + (noise(x * 0.004, z * 0.004) - 0.5) * 120);

export function natural(x, z) {
  let h = 10 + fbm(x * 0.0022 + 4, z * 0.0022, 3) * 30;
  const fw = smooth(-950, -1250, x) * smooth(-700, -300, z) * (1 - smooth(350, 650, z)); if (fw > 0) h += fw * (fbm(x * 0.0048, z * 0.0048 + 7, 3) * 62 - 14);
  const vw = smooth(300, 0, x) * smooth(600, 800, z) * smooth(1450, 1250, z); if (vw > 0) h += vw * (noise(x * 0.0042 + 2, z * 0.0042) * 46 + noise(x * 0.011, z * 0.011) * 9 - 8);
  const al = smooth(-560, -1180, z + (noise(x * 0.003, z * 0.003) - 0.5) * 200) * smooth(980, 420, x);
  if (al > 0) h += al * (52 + 430 * Math.pow(ridged(x * 0.00165 + 1.3, z * 0.00165 + 2.1, 5), 1.75));
  const ic = icy(x, z); if (ic > 0) h = lerp(h, 158 + 46 * fbm(x * 0.0026, z * 0.0026 + 11, 2) + smooth(-1350, -1950, z) * 150 + 7 * noise(x * 0.018, z * 0.018), ic);
  const cw = gulch(x, z); if (cw > 0) { const m = fbm(x * 0.0044 + 6, z * 0.0044 + 1, 3); h = lerp(h, 24 + 12 * noise(x * 0.008, z * 0.008) + 92 * (smooth(0.47, 0.52, m) * 0.55 + smooth(0.585, 0.625, m) * 0.45), cw); }
  // rim of high ground on the three land sides
  const rim = Math.max(-x, x, -z); if (rim > 1790) h += smooth(1790, 2048, rim + (noise(x * 0.01, z * 0.01) - 0.5) * 60) * (110 + 120 * ridged(x * 0.004, z * 0.004, 3)) * smooth(1500, 1250, z);
  const cd = boxDist(x, z, 290, 1130, 850, 1560); if (cd < 190) h = lerp(7, h, smooth(10, 190, cd));
  const td = boxDist(x, z, -1040, -640, 245, 505); if (td < 110) h = lerp(9, h, smooth(8, 110, td));
  const sd = arenaDist(x, z); if (sd < 90) h = lerp(FLOOR, h, smooth(20, 90, sd));
  const e = lakeE(x, z); if (e < 1.9) { h = lerp(lerp(5, h, 0.18), h, smooth(1.06, 1.9, e)); h = lerp(-11, h, smooth(0.8, 1.06, e)); }
  const c = z - coastZ(x); if (c > -160) { const bluff = smooth(-900, -1400, x) * 20 + smooth(1250, 1500, x) * 26; h = lerp(h, Math.min(h, 7 + bluff), smooth(-160, -20, c)); h = lerp(h, -13, smooth(-14, bluff > 4 ? 26 : 70, c)); }
  return h;
}

const BY = Object.fromEntries(REGIONS.map((r) => [r.id, r]));
export function regionAt(x, z) {
  if (lakeE(x, z) < 1.35 || boxDist(x, z, TOWN.xs[0] - 60, TOWN.xs[2] + 110, 240, 510) < 1) return BY.lake;
  if (boxDist(x, z, 280, 1140, 850, 1600) < 1) return BY.city;
  if (icy(x, z) > 0.5) return BY.glacier;
  if (gulch(x, z) > 0.45) return BY.canyon;
  let best = BY.vale, bd = 1e9;
  for (const r of REGIONS) { if (r === BY.lake || r === BY.city || r === BY.glacier || r === BY.canyon) continue; const d = Math.hypot(x - r.center.x, z - r.center.z) / r.radius; if (d < bd) { bd = d; best = r; } }
  return best;
}

// ---------------------------------------------------------------- roads and graph
function spline(ctrl) { // centripetal Catmull-Rom through every handle, about STEP metres apart; h marks points that sit on a handle
  const out = [], n = ctrl.length;
  const P = (i) => (i < 0 ? [2 * ctrl[0][0] - ctrl[1][0], 2 * ctrl[0][1] - ctrl[1][1]] : i >= n ? [2 * ctrl[n - 1][0] - ctrl[n - 2][0], 2 * ctrl[n - 1][1] - ctrl[n - 2][1]] : ctrl[i]);
  const k = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])));
  for (let i = 0; i < n - 1; i++) {
    const p = [P(i - 1), P(i), P(i + 1), P(i + 2)], t1 = k(p[0], p[1]), t2 = t1 + k(p[1], p[2]), t3 = t2 + k(p[2], p[3]);
    const at = (u) => {
      const t = t1 + (t2 - t1) * u, m = (a, b, ta, tb) => [(a[0] * (tb - t) + b[0] * (t - ta)) / (tb - ta), (a[1] * (tb - t) + b[1] * (t - ta)) / (tb - ta)];
      const a1 = m(p[0], p[1], 0, t1), a2 = m(p[1], p[2], t1, t2), a3 = m(p[2], p[3], t2, t3); return m(m(a1, a2, 0, t2), m(a2, a3, t1, t3), t1, t2);
    };
    const fine = [], cum = [0]; for (let q = 0; q <= 60; q++) fine.push(at(q / 60)); for (let q = 0; q < 60; q++) cum.push(cum[q] + Math.hypot(fine[q + 1][0] - fine[q][0], fine[q + 1][1] - fine[q][1]));
    const L = cum[60], c = Math.max(1, Math.round(L / STEP));
    for (let q = 0, j = 0; q < c; q++) { const s = (q / c) * L; while (cum[j + 1] < s) j++; const f = (s - cum[j]) / (cum[j + 1] - cum[j]); out.push({ x: lerp(fine[j][0], fine[j + 1][0], f), z: lerp(fine[j][1], fine[j + 1][1], f), h: q === 0 ? i : -1 }); }
  }
  out.push({ x: ctrl[n - 1][0], z: ctrl[n - 1][1], h: n - 1 }); return out;
}

function buildNetwork() {
  const nodeIds = Object.keys(NODES), roads = [], edges = [], verts = nodeIds.map((id) => ({ x: NODES[id][0], z: NODES[id][1], y: 0, base: 0, nb: [], node: true, lam: 0 })), byId = new Map(nodeIds.map((id, i) => [id, verts[i]]));
  for (const r of ROADS) {
    const raw = spline(r.path.map((p) => (typeof p === 'string' ? NODES[p] : p))), v = [], g = GRADE[r.kind]; let from = 0, a = r.path[0], len = 0;
    raw.forEach((p, i) => {
      if (i) len += Math.hypot(p.x - raw[i - 1].x, p.z - raw[i - 1].z);
      const id = p.h >= 0 && typeof r.path[p.h] === 'string' ? r.path[p.h] : null; let q;
      if (id) { q = byId.get(id); if (i > 0) { edges.push({ a, b: id, roadId: r.id, length: len, from, to: i }); from = i; a = id; len = 0; } } else { q = { x: p.x, z: p.z, y: 0, base: 0, nb: [], node: false, lam: 0 }; verts.push(q); }
      q.lam = Math.max(q.lam, r.kind === 'highway' ? 0.006 : r.kind === 'mountain' ? 0.012 : 0.016); v.push(q);
    });
    for (let i = 0; i < v.length - 1; i++) { const d = Math.hypot(v[i].x - v[i + 1].x, v[i].z - v[i + 1].z); v[i].nb.push([v[i + 1], d, g]); v[i + 1].nb.push([v[i], d, g]); }
    roads.push({ id: r.id, name: r.name, kind: r.kind, width: r.width, surface: r.surface || (r.kind === 'dirt' ? 'dirt' : 'asphalt'), v });
  }
  // road heights: follow the land loosely, stay smooth, respect the grade limit, agree at every junction
  const mean = (v) => { let s = 0; for (const n of v.nb) s += n[0].y; return s / v.nb.length; };
  for (const v of verts) v.y = v.base = Math.max(natural(v.x, v.z), 4.2);
  for (let it = 0; it < 500; it++) for (const v of verts) v.y = lerp(mean(v), v.base, v.lam);
  for (const v of verts) if (v.node && v.nb.length > 2) for (const a of v.nb) { a[2] = 0.012; for (const b of a[0].nb) b[2] = Math.min(b[2], b[0] === v ? 0.012 : 0.03); } // level pad at junctions
  // grade limit: midway between the highest profile that stays below every base and the lowest that stays above, both as steep as allowed at most
  const limit = () => { for (const v of verts) v.lo = v.hi = v.y; for (let go = true, it = 0; go && it < 400; it++) { go = false; for (let i = 0; i < verts.length; i++) { const v = verts[it & 1 ? verts.length - 1 - i : i]; for (const [o, d, g] of v.nb) { const m = d * g * 0.94; if (o.lo + m < v.lo - 1e-3) { v.lo = o.lo + m; go = true; } if (o.hi - m > v.hi + 1e-3) { v.hi = o.hi - m; go = true; } } } } for (const v of verts) v.y = (v.lo + v.hi) / 2; };
  const links = []; for (const v of verts) for (const [o, d, g] of v.nb) links.push(v, o, d * g * 0.93); // each pair, pushed towards its limit until all agree
  const relax = (rounds) => { for (let it = 0, go = true; go && it < rounds; it++) { go = false; for (let i = 0; i < links.length; i += 3) { const v = links[i], o = links[i + 1], e = v.y - o.y - links[i + 2]; if (e > 0) { v.y -= e * 0.8; o.y += e * 0.8; if (e > 0.02) go = true; } } } };
  relax(3000); for (let it = 0; it < 14; it++) for (const v of verts) v.y = lerp(v.y, mean(v), 0.5);
  relax(300); limit(); for (const v of verts) v.y = Math.max(v.y, 4);
  // hidden cuts: pinned to their host roads at both ends, solved on their own
  const open = roads.slice(), nearV = ([x, z]) => { let b = null, bd = 1e18; for (const r of open) for (const v of r.v) { const d = (v.x - x) ** 2 + (v.z - z) ** 2; if (d < bd) { bd = d; b = v; } } return b; };
  for (const c of SECRETS) {
    const A = nearV(c.path[0]), B = nearV(c.path[c.path.length - 1]), v = spline([[A.x, A.z], ...c.path.slice(1, -1), [B.x, B.z]]).map((p) => { const y = Math.max(natural(p.x, p.z), 1.6); return { x: p.x, z: p.z, y, base: y, nb: [], node: false }; }), n = v.length;
    v[0].y = A.y; v[n - 1].y = B.y;
    for (let it = 0; it < 300; it++) for (let i = 1; i < n - 1; i++) v[i].y = lerp((v[i - 1].y + v[i + 1].y) / 2, v[i].base, 0.02);
    for (let it = 0; it < 300; it++) for (let i = 1; i < n; i++) { const a = v[i - 1], b = v[i], m = Math.hypot(a.x - b.x, a.z - b.z) * 0.2, e = b.y - a.y; if (Math.abs(e) > m) { const q = (e - Math.sign(e) * m) / 2; if (i > 1) a.y += i === n - 1 ? 2 * q : q; if (i < n - 1) b.y -= i === 1 ? 2 * q : q; } }
    roads.push({ id: c.id, name: c.name, kind: 'dirt', width: c.width, surface: c.surface, v, secret: true });
  }
  return { nodeIds, roads, edges };
}
const NET = buildNetwork(), roadIx = new Map(NET.roads.map((r, i) => [r.id, i]));

const snapTo = (x, z, filter) => {
  let best = null, bd = 1e18;
  for (const road of NET.roads) { if (road.secret || (filter && !filter(road))) continue; for (let i = 0; i < road.v.length; i++) { const v = road.v[i], d = (v.x - x) ** 2 + (v.z - z) ** 2; if (d < bd) { bd = d; best = { i, road, v }; } } }
  return best;
};
// marked jumps: a short crest in the road, good for take-off both ways
const jumpAt = new Map();
for (const s of SITES) if (s[0] === 'jump') {
  const q = snapTo(s[3], s[4], (r) => r.kind === 'dirt'), v = q.road.v, lift = (p, t) => { if (!p.node) p.y += 3.3 * Math.exp(-((t / 15) ** 2)); }; jumpAt.set(s[1], q); lift(v[q.i], 0);
  for (const dir of [1, -1]) { let d = 0; for (let i = q.i; v[i + dir] && d < 50; i += dir) { d += Math.hypot(v[i + dir].x - v[i].x, v[i + dir].z - v[i].z); lift(v[i + dir], d); } }
}

// ---------------------------------------------------------------- road segments in a hash grid
let NS = 0; for (const r of NET.roads) NS += r.v.length - 1;
const f64 = () => new Float64Array(NS), S = { ax: f64(), az: f64(), ay: f64(), dx: f64(), dz: f64(), dy: f64(), il: f64(), road: new Int16Array(NS), pt: new Int32Array(NS), bridge: new Uint8Array(NS) };
const HW = Float64Array.from(NET.roads, (r) => r.width / 2), HASHED = [];
{
  const cells = Array.from({ length: HN * HN }, () => []), c = (v) => clamp(Math.floor((v + HALF) / HASH), 0, HN - 1); let k = 0;
  NET.roads.forEach((r, ri) => {
    for (let i = 0; i < r.v.length - 1; i++, k++) {
      const a = r.v[i], b = r.v[i + 1], m = HW[ri] + INFLUENCE + 1;
      S.ax[k] = a.x; S.az[k] = a.z; S.ay[k] = a.y; S.dx[k] = b.x - a.x; S.dz[k] = b.z - a.z; S.dy[k] = b.y - a.y; S.il[k] = 1 / (S.dx[k] ** 2 + S.dz[k] ** 2); S.road[k] = ri; S.pt[k] = i;
      S.bridge[k] = (a.y + b.y) / 2 - natural((a.x + b.x) / 2, (a.z + b.z) / 2) > FILL[r.kind] ? 1 : 0; // lower gaps are filled, deeper ones get a bridge
      for (let z = c(Math.min(a.z, b.z) - m); z <= c(Math.max(a.z, b.z) + m); z++) for (let x = c(Math.min(a.x, b.x) - m); x <= c(Math.max(a.x, b.x) + m); x++) cells[z * HN + x].push(k);
    }
  });
  for (const l of cells) HASHED.push(l.length ? Int32Array.from(l) : null);
}

// Shared scratch result of roadProbe: nearest road, distance beyond its edge (negative = on it), blended road height y and weight k.
const Q = { road: -1, seg: -1, t: 0, edge: 1e9, y: 0, k: 0 };
function roadProbe(x, z) {
  Q.road = -1; Q.edge = 1e9; Q.k = 0;
  const cx = Math.floor((x + HALF) / HASH), cz = Math.floor((z + HALF) / HASH); if (cx < 0 || cz < 0 || cx >= HN || cz >= HN) return Q;
  const list = HASHED[cz * HN + cx]; if (!list) return Q;
  let sw = 0, sy = 0, cur = -1, bd = 1e18, by = 0, bs = 0, bt = 0;
  for (let i = 0; i <= list.length; i++) { // segments are grouped by road: only the nearest one of each road counts
    const s = i < list.length ? list[i] : -1, r = s >= 0 ? S.road[s] : -2;
    if (r !== cur) {
      if (cur >= 0) {
        const e = Math.sqrt(bd) - HW[cur], br = S.bridge[bs], sh = br ? 1.9 : SHOULDER, bl = br ? 0.7 : BLEND;
        if (e < sh + bl) { const u = e <= sh ? 1 : 1 - smooth(sh, sh + bl, e), f = 1 - clamp((e + HW[cur]) / (HW[cur] + INFLUENCE)), w = f * f * f * f; sw += w; sy += w * by; if (u > Q.k) Q.k = u; }
        if (e < Q.edge) { Q.edge = e; Q.road = cur; Q.seg = bs; Q.t = bt; }
      }
      cur = r; bd = 1e18; if (s < 0) break;
    }
    let t = ((x - S.ax[s]) * S.dx[s] + (z - S.az[s]) * S.dz[s]) * S.il[s]; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = S.ax[s] + S.dx[s] * t - x, ez = S.az[s] + S.dz[s] * t - z, d = ex * ex + ez * ez; if (d < bd) { bd = d; by = S.ay[s] + S.dy[s] * t; bs = s; bt = t; }
  }
  if (sw > 0) Q.y = sy / sw; return Q;
}

// ---------------------------------------------------------------- base grid
export const GRID = { cell: 8, n: (HALF * 2) / 8 + 1, min: -HALF, h: null, road: null };
{
  const { cell, n } = GRID, N = n * n, H = new Float32Array(N), ws = new Float32Array(N), wy = new Float32Array(N), near = new Float32Array(N).fill(1e9), cap = new Float32Array(N).fill(1e9), reach = new Float32Array(N), hill = new Float32Array(N).fill(-1e9);
  for (let s = 0; s < NS; s++) {
    const r = S.road[s], hw = HW[r], R2 = hw + REACH[NET.roads[r].kind], br = S.bridge[s], x = S.ax[s] + S.dx[s] / 2, z = S.az[s] + S.dz[s] / 2, y = S.ay[s] + S.dy[s] / 2, low = Math.min(S.ay[s], S.ay[s] + S.dy[s]) - (br ? 2.6 : 0.3);
    if (br) { // no bridge stands more than about 24 m clear: a saddle of land rises under the higher ones
      const w = 90, i0 = Math.max(0, Math.ceil((x - w + HALF) / cell)), i1 = Math.min(n - 1, Math.floor((x + w + HALF) / cell)), j0 = Math.max(0, Math.ceil((z - w + HALF) / cell)), j1 = Math.min(n - 1, Math.floor((z + w + HALF) / cell));
      for (let b = j0; b <= j1; b++) for (let a = i0; a <= i1; a++) { const gx = a * cell - HALF, gz = b * cell - HALF, d = Math.hypot(gx - x, gz - z), v = y - 24 - Math.max(0, d - 14) * 0.62 + (noise(gx * 0.03, gz * 0.03) - 0.5) * 9, k = b * n + a; if (v > hill[k]) hill[k] = v; }
    }
    const hard = hw + SHOULDER + cell * 1.4143 + STEP / 2, m = Math.max(R2, hard), a0 = Math.max(0, Math.ceil((x - m + HALF) / cell)), a1 = Math.min(n - 1, Math.floor((x + m + HALF) / cell)), b0 = Math.max(0, Math.ceil((z - m + HALF) / cell)), b1 = Math.min(n - 1, Math.floor((z + m + HALF) / cell));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const dx = a * cell - HALF - x, dz = b * cell - HALF - z, d = Math.sqrt(dx * dx + dz * dz), k = b * n + a; if (d < hard && low < cap[k]) cap[k] = low; if (d > R2 || br) continue;
      const w = 1 / (d * d * d * 0.02 + d + 3); ws[k] += w; wy[k] += w * y; if (d - hw < near[k]) { near[k] = d - hw; reach[k] = R2 - hw; }
    }
  }
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * n + a; let h = Math.max(natural(a * cell - HALF, b * cell - HALF), hill[k]); if (ws[k] > 0) h = lerp(wy[k] / ws[k] - 0.3, h, smooth(7, reach[k], near[k])); const sd = arenaDist(a * cell - HALF, b * cell - HALF); if (sd < 34) h = lerp(FLOOR, h, smooth(20, 34, sd)); H[k] = h < cap[k] ? h : cap[k]; }
  GRID.h = H; GRID.road = Uint8Array.from(cap, (v) => (v < 1e8 ? 1 : 0)); // grid points held below a road (the renderer keeps coarse ground levels under roads with it)
}

// the base ground, exactly as triangulated on screen
export function groundAt(x, z) {
  const { cell, n, h } = GRID; let u = (x + HALF) / cell, v = (z + HALF) / cell; u = u < 0 ? 0 : u > n - 1.001 ? n - 1.001 : u; v = v < 0 ? 0 : v > n - 1.001 ? n - 1.001 : v;
  const a = u | 0, b = v | 0, f = u - a, g = v - b, k = b * n + a, A = h[k], B = h[k + 1], C = h[k + n], D = h[k + n + 1];
  if ((a + b) & 1) return f + g < 1 ? A + (B - A) * f + (C - A) * g : D + (C - D) * (1 - f) + (B - D) * (1 - g);
  return f > g ? A + (B - A) * f + (D - B) * g : A + (C - A) * g + (D - C) * f;
}
export function heightAt(x, z) { const q = roadProbe(x, z), k = q.k; if (k >= 1) return q.y; const g = groundAt(x, z); return k > 0 ? g + (q.y - g) * k : g; }
export function normalAt(x, z, out = { x: 0, y: 1, z: 0 }) { const e = 0.7, a = (heightAt(x - e, z) - heightAt(x + e, z)) / (2 * e), b = (heightAt(x, z - e) - heightAt(x, z + e)) / (2 * e), l = 1 / Math.sqrt(a * a + b * b + 1); out.x = a * l; out.y = l; out.z = b * l; return out; }

export const SNOWLINE = 172;
export function surfaceAt(x, z) {
  const q = roadProbe(x, z); if (q.edge < 0.6) return NET.roads[q.road].surface;
  const y = groundAt(x, z); if (y < WATER - 0.15 && q.k < 0.5) return 'water';
  const s = Math.abs(groundAt(x + 4, z) - groundAt(x - 4, z)) + Math.abs(groundAt(x, z + 4) - groundAt(x, z - 4)); // rise over 8 m, both ways
  if (icy(x, z) > 0.5) return s > 9 ? 'rock' : noise(x * 0.012 + 40, z * 0.012) > 0.56 ? 'ice' : 'snow';
  if (s > 8.5) return 'rock';
  if (y + (noise(x * 0.02, z * 0.02) - 0.5) * 40 > SNOWLINE) return 'snow';
  if (gulch(x, z) > 0.45) return s > 5 ? 'rock' : 'sand';
  return y < 3.2 && z > 1200 ? 'sand' : 'grass';
}
// nearest road within ~10 m of its edge, or null. Pass `out` to avoid allocating.
export function roadAt(x, z, out = {}) { const q = roadProbe(x, z); if (q.road < 0) return null; const r = NET.roads[q.road], s = q.seg; out.roadId = r.id; out.name = r.name; out.kind = r.kind; out.edge = q.edge; out.index = S.pt[s] + q.t; out.heading = Math.atan2(S.dx[s], S.dz[s]); out.bridge = !!S.bridge[s]; out.secret = !!r.secret; return out; }

// ---------------------------------------------------------------- the ROAM description
const r2 = (v) => Math.round(v * 100) / 100, slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const headingAt = (q, dir = 1) => { const v = q.road.v, a = v[Math.max(0, q.i - 1)], b = v[Math.min(v.length - 1, q.i + 1)]; return Math.atan2((b.x - a.x) * dir, (b.z - a.z) * dir); };

function makeStops() { // on the kerb, facing the way right-hand traffic runs there
  return STOPS.map(([name, x, z]) => {
    const q = snapTo(x, z), h0 = headingAt(q), rx = -Math.cos(h0), rz = Math.sin(h0), side = (x - q.v.x) * rx + (z - q.v.z) * rz >= 0 ? 1 : -1, o = q.road.width / 2 - 1.3;
    return { id: `stop-${slug(name)}`, name, x: r2(q.v.x + rx * o * side), z: r2(q.v.z + rz * o * side), heading: headingAt(q, side), region: regionAt(q.v.x, q.v.z).id, roadId: q.road.id };
  });
}
function raceStart(via) { // a little way along the first leg, facing the second node
  let best = null, bd = 1e18; const [n0, n1] = via, to = NODES[n1];
  for (const d of NET.edges) { if (d.a !== n0 && d.b !== n0) continue; const v = NET.roads[roadIx.get(d.roadId)].v, fwd = d.a === n0, i = (fwd ? d.from : d.to) + (fwd ? 1 : -1) * Math.min(3, d.to - d.from), p = v[i], o = v[i - (fwd ? 1 : -1)], q = Math.hypot(p.x - to[0], p.z - to[1]) - ((fwd ? d.b : d.a) === n1 ? 1e9 : 0); if (q < bd) { bd = q; best = { x: p.x, z: p.z, heading: Math.atan2(p.x - o.x, p.z - o.z) }; } }
  return best;
}
function makeSites() {
  const out = [];
  for (const [type, id, name, x, z, extra = {}] of SITES) {
    if (type === 'race') { const s = raceStart(extra.via); out.push({ id, type, name, x: r2(s.x), z: r2(s.z), heading: s.heading, ...extra }); continue; }
    if (type === 'pursuit') { const q = snapTo(x, z), h = headingAt(q), o = q.road.width / 2 - 1.3; out.push({ id, type, name, x: r2(q.v.x - Math.cos(h) * o), z: r2(q.v.z + Math.sin(h) * o), heading: h, roadId: q.road.id, ...extra }); continue; }
    const q = type === 'jump' ? jumpAt.get(id) : snapTo(x, z); out.push({ id, type, name, x: r2(q.v.x), z: r2(q.v.z), heading: headingAt(q), roadId: q.road.id, ...extra });
  }
  const rnd = rng(4242), want = { alps: 6, glacier: 5, lake: 4, forest: 5, canyon: 5, city: 3, vineyard: 4, coast: 4, vale: 4 }; let n = 0; // forty brass hares, each a short drive off the road
  for (const r of REGIONS) for (let c = 0, tries = 0; c < want[r.id] && tries < 4000; tries++) {
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * r.radius * 0.95, x = r.center.x + Math.cos(a) * d, z = r.center.z + Math.sin(a) * d; if (Math.abs(x) > 1750 || Math.abs(z) > 1750 || regionAt(x, z) !== r) continue;
    if (groundAt(x, z) < 2 || Math.abs(groundAt(x + 5, z) - groundAt(x - 5, z)) + Math.abs(groundAt(x, z + 5) - groundAt(x, z - 5)) > 4) continue;
    const q = snapTo(x, z), e = Math.hypot(q.v.x - x, q.v.z - z) - q.road.width / 2; if (e < (r.id === 'city' ? 12 : 16) || e > 95 || out.some((o) => o.type === 'collectible' && Math.hypot(o.x - x, o.z - z) < 160)) continue;
    n++; c++; out.push({ id: `hare-${String(n).padStart(2, '0')}`, type: 'collectible', name: `Brass Hare ${n}`, x: r2(x), z: r2(z), heading: 0, region: r.id });
  }
  return out;
}
// Nitro pads: every road gets some, on straight stretches clear of junctions; short ones often, a full-bar one now and then.
function makePads(taken) {
  const out = [], LEN = [12, 25, 12, 25, 50]; let n = 0;
  const padOn = (r, i, lane, len) => {
    const v = r.v, h = headingAt({ road: r, i }), s = Math.sin(h), co = Math.cos(h), w = r.width > 12 ? 4 : 3.2, o = lane * (r.width / 2 - w / 2 - 0.7), x = v[i].x - co * o, z = v[i].z + s * o; let seen = 0;
    for (let j = 0; j < v.length; j++) { const dx = v[j].x - v[i].x, dz = v[j].z - v[i].z, a = dx * s + dz * co, b = -dx * co + dz * s; if (v[j].node && Math.hypot(dx, dz) < len / 2 + 22) return false; if (Math.abs(a) <= len / 2 + 5 && Math.hypot(dx, dz) < 40) { if (Math.abs(b) > 0.55) return false; seen++; } }
    // no brow or dip under the pad or just before it, and both ends well inside the road
    const Y = (d) => heightAt(x + s * d, z + co * d), e0 = -len / 2 - 14, e1 = len / 2 + 6; for (let d = e0; d <= e1; d += 4) { const b = Y(d - 7) + Y(d + 7) - 2 * Y(d); if (b < -0.42 || b > 0.8) return false; } for (const d of [-len / 2, len / 2]) for (const q of [-w / 2, w / 2]) if (roadProbe(x + s * d - co * q, z + co * d + s * q).edge > -0.3) return false;
    if (seen < 2 || taken.some((t) => t.type !== 'collectible' && Math.hypot(t.x - x, t.z - z) < len / 2 + 14) || out.some((t) => Math.hypot(t.x - x, t.z - z) < 70)) return false;
    out.push({ id: `pad-${String(out.length + 1).padStart(2, '0')}`, type: 'pad', name: 'Nitro pad', x: r2(x - s * len / 2), z: r2(z - co * len / 2), heading: h, length: len, width: w, roadId: r.id }); return true;
  };
  for (const r of NET.roads) {
    if (r.secret) { for (let k = 0; k < r.v.length / 3; k++) if (padOn(r, (r.v.length >> 1) + (k & 1 ? k : -k), 0, 12)) break; continue; }
    const cum = [0]; for (let i = 1; i < r.v.length; i++) cum.push(cum[i - 1] + Math.hypot(r.v[i].x - r.v[i - 1].x, r.v[i].z - r.v[i - 1].z));
    const L = cum[cum.length - 1], gap = r.kind === 'street' ? 330 : 390, c = Math.max(1, Math.round(L / gap)); if (L < 200) continue;
    for (let q = 0; q < c; q++, n++) {
      const want = ((q + 0.5) / c) * L, order = r.v.map((_, i) => i).filter((i) => Math.abs(cum[i] - want) < gap * 0.42).sort((a, b) => Math.abs(cum[a] - want) - Math.abs(cum[b] - want));
      let done = false; for (let len = LEN[n % 5]; len >= 12 && !done; len = len === 50 ? 25 : len === 25 ? 12 : 0) for (const i of order) if ((done = padOn(r, i, ((n * 2) % 3) - 1, len))) break;
    }
  }
  return out;
}
// Stunt ramps stand on the verge beside a road, where the run-up and the landing are smoothest.
function makeRamps(taken) {
  const out = [];
  for (const [id, name, roadId, x, z, twist, width, length, height] of RAMPS) {
    const v = NET.roads[roadIx.get(roadId)].v, hw = HW[roadIx.get(roadId)]; let best = null, bs = 1e18;
    for (let i = 1; i < v.length - 1; i++) {
      const away = Math.hypot(v[i].x - x, v[i].z - z); if (away > 190) continue;
      for (const dir of [1, -1]) for (const side of [1, -1]) for (const extra of [2.6, 6, 11]) {
        const h = headingAt({ road: { v }, i }, dir), s = Math.sin(h), c = Math.cos(h), o = side * (hw + width / 2 + extra), rx = v[i].x - c * o, rz = v[i].z + s * o; let cost = away * 0.05, ok = true, py = null, ps = null;
        for (let d = -length / 2; d <= length / 2 && ok; d += 2) for (const e of [-1, 1]) if (roadProbe(rx + s * d - c * e * (width / 2 + 2.2), rz + c * d + s * e * (width / 2 + 2.2)).edge < 1.6) { ok = false; break; }
        if (ok) for (let d = -61; d <= 89; d += 5) { const gx = rx + s * d, gz = rz + c * d, y = heightAt(gx, gz); if (y < 1.5 || Math.abs(gx) > HALF - 90 || Math.abs(gz) > HALF - 90 || arenaDist(gx, gz) < 18 || (gx - 1150) ** 2 + (gz + 1200) ** 2 < 5200) { // off the water, the arena and the walls of the Blue Cathedral
          ok = false; break; } if (py !== null) { const sl = (y - py) / 5; cost += Math.max(0, Math.abs(sl) - 0.05) * 30 + Math.max(0, sl) * (d > 10 ? 25 : 4); if (ps !== null) cost += Math.abs(sl - ps) * 40; ps = sl; } py = y; }
        if (!ok || cost >= bs || taken.some((t) => Math.hypot(t.x - rx, t.z - rz) < 24)) continue;
        bs = cost; best = { x: rx, z: rz, h };
      }
    }
    if (best) out.push({ id, type: 'ramp', name, x: r2(best.x - Math.sin(best.h) * length / 2), z: r2(best.z - Math.cos(best.h) * length / 2), heading: best.h, twist, width, length, height, roadId });
  }
  return out;
}
const sq = snapTo(-130, -415), sh = headingAt(sq);
export const ROAM = {
  id: 'valmora', name: 'Valmora', size: HALF * 2, waterLevel: WATER, spawn: { x: r2(sq.v.x - Math.cos(sh) * 3.6), z: r2(sq.v.z + Math.sin(sh) * 3.6), heading: sh }, regions: REGIONS,
  roads: NET.roads.filter((r) => !r.secret).map((r) => ({ id: r.id, name: r.name, kind: r.kind, width: r.width, surface: r.surface, points: r.v.map((v) => ({ x: r2(v.x), y: v.y, z: r2(v.z) })) })),
  nodes: NET.nodeIds.map((id) => ({ id, x: NODES[id][0], z: NODES[id][1] })), edges: NET.edges.map((e) => ({ ...e, length: r2(e.length) })),
  places: PLACES.map(([id, name, kind, x, z]) => ({ id, name, kind, x, z, region: regionAt(x, z).id })), taxiStops: makeStops(), sites: makeSites(),
};

ROAM.secrets = SECRETS.map((c) => { const r = NET.roads[roadIx.get(c.id)]; return { id: c.id, name: c.name, width: c.width, surface: c.surface, hint: c.hint, cave: c.cave, points: r.v.map((v) => ({ x: r2(v.x), y: v.y, z: r2(v.z) })) }; });
ROAM.sites.push(FOOTBALL);
// ramp: x,z is the centre of the foot, the deck rises height * u^1.5 along heading and is NOT part of heightAt (physics adds it, the renderer draws it).
// Each ramp also has a 'jump' site at the same place, which holds the score. pad: x,z is the start centre, it runs along heading.
{ const ramps = makeRamps(ROAM.sites); ROAM.sites.push(...ramps, ...ramps.map((r) => ({ id: r.id.replace('rp-', 'jr-'), type: 'jump', name: r.name, x: r.x, z: r.z, heading: r.heading, rampId: r.id, twist: r.twist, roadId: r.roadId }))); ROAM.sites.push(...makePads(ROAM.sites)); }

// ---------------------------------------------------------------- objects and colliders (objects.js fills the cells on demand)
const OBJ = createObjects({ ROAM, NET, S, HW, groundAt, heightAt, surfaceAt, roadProbe, regionAt, lakeE, coastZ, arenaDist, CITY, TOWN });
export const OBJECT_CELL = OBJ.CELL;
export const objectsInCell = OBJ.cell;            // (cx, cz) -> [{type,x,y,z,rot,s,w,d,h,seed,c}] for the renderer
export const fixedInCell = OBJ.fixed;             // only the placed things (buildings, lamps, rails), without making the scatter
export const landmarks = OBJ.landmarks, caves = OBJ.caves; // caves: [{id, width, points}] covered stretches of road
// Colliders within r of a point. `out` is cleared and filled with shared, read-only records:
// circle {kind,x,z,r,h}; box {kind,x,z,hx,hz,rot,h}: rot is a yaw like heading (local +z points to (sin rot, cos rot)).
export const collidersNear = OBJ.collidersNear;
