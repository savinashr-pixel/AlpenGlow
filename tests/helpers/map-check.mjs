// Checks the open world's data in Node, independently of its owner's tests: node tests/helpers/map-check.mjs
import * as map from '../../shared/roam/map.js';

const { ROAM, heightAt, normalAt, surfaceAt, collidersNear } = map;
let fails = 0;
const report = (name, bad, note = '') => { if (bad.length) fails++; console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name}${note ? ` (${note})` : ''}${bad.length ? `: ${bad.length} problems\n       ${bad.slice(0, 8).join('\n       ')}` : ''}`); };
const at = (p) => `(${p.x.toFixed(0)}, ${p.z.toFixed(0)})`;
const SURF = ['asphalt', 'dirt', 'grass', 'snow', 'ice', 'sand', 'rock', 'water'];

/** Points every `step` metres along a road, with direction. */
function* along(road, step = 5) {
  for (let i = 0; i + 1 < road.points.length; i++) {
    const a = road.points[i], b = road.points[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z) || 1e-6, dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
    for (let s = 0; s < L; s += step) yield { x: a.x + dx * s, z: a.z + dz * s, y: a.y + ((b.y - a.y) * s) / L, dx, dz, i };
  }
}
const inside = (c, x, z, r) => {
  if (c.kind === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r + r;
  const dx = x - c.x, dz = z - c.z, k = Math.cos(c.rot || 0), s = Math.sin(c.rot || 0);
  // The sign convention of `rot` is not in the contract, so only a hit under both conventions counts.
  const hit = (sg) => Math.abs(dx * k - sg * dz * s) < c.hx + r && Math.abs(sg * dx * s + dz * k) < c.hz + r;
  return hit(1) && hit(-1);
};
const blocked = (x, z, r) => { const out = [], l = collidersNear(x, z, r + 15, out); return (Array.isArray(l) ? l : out).find((c) => inside(c, x, z, r)); };

// ---------- roads
{
  const h = [], grade = [], surf = [], hit = [], step = []; let km = 0;
  for (const r of ROAM.roads) {
    let prev = null;
    for (const p of along(r)) {
      const y = heightAt(p.x, p.z);
      if (Math.abs(y - p.y) > 0.35) h.push(`${r.id} ${at(p)} road ${p.y.toFixed(2)}, ground ${y.toFixed(2)}`);
      if (prev) { const d = Math.hypot(p.x - prev.x, p.z - prev.z); km += d / 1000; const g = Math.abs(y - prev.g) / Math.max(1, d); if (g > (r.kind === 'dirt' ? 0.3 : 0.2)) grade.push(`${r.id} ${at(p)} ${(g * 100).toFixed(0)}%`); }
      for (const f of [-0.4, 0.4]) { const q = { x: p.x - p.dz * f * r.width, z: p.z + p.dx * f * r.width }, dy = heightAt(q.x, q.z) - y; if (Math.abs(dy) > r.width * 0.15) step.push(`${r.id} ${at(q)} ${dy.toFixed(1)} m across the road`); }
      const s = surfaceAt(p.x, p.z);
      if (s === 'water' || (r.kind !== 'dirt' && !['asphalt', 'snow', 'ice'].includes(s))) surf.push(`${r.id} (${r.kind}) ${at(p)} is ${s}`);
      for (const f of [-0.35, 0, 0.35]) { const q = { x: p.x - p.dz * f * r.width, z: p.z + p.dx * f * r.width }, c = blocked(q.x, q.z, 1); if (c) hit.push(`${r.id} ${at(q)} ${c.kind} at ${at(c)}`); }
      prev = { ...p, g: y };
    }
  }
  report('road height equals the ground', h, `${km.toFixed(1)} km of road`); report('road grade', grade); report('road level across its width', step); report('road surface', surf); report('nothing solid on a road', hit);
}
// ---------- graph
{
  const ids = new Set(ROAM.nodes.map((n) => n.id)), roads = new Map(ROAM.roads.map((r) => [r.id, r])), bad = [], out = new Map([...ids].map((i) => [i, []])), back = new Map([...ids].map((i) => [i, []]));
  for (const e of ROAM.edges) {
    const r = roads.get(e.roadId);
    if (!ids.has(e.a) || !ids.has(e.b) || !r) { bad.push(`edge ${e.a}-${e.b} names something that does not exist`); continue; }
    let len = 0;
    for (let i = Math.min(e.from, e.to); i < Math.max(e.from, e.to); i++) { const p = r.points[i], q = r.points[i + 1]; len += p && q ? Math.hypot(q.x - p.x, q.z - p.z) : NaN; }
    if (!(Math.abs(len - e.length) < Math.max(3, len * 0.03))) bad.push(`${e.roadId} ${e.a}-${e.b} says ${e.length?.toFixed?.(0)} m, points give ${len.toFixed(0)} m`);
    out.get(e.a).push(e.b); back.get(e.b).push(e.a);
    if (!r.oneWay) { out.get(e.b).push(e.a); back.get(e.a).push(e.b); }
  }
  const reach = (g) => { const seen = new Set([ROAM.nodes[0].id]), q = [...seen]; while (q.length) for (const n of g.get(q.pop())) if (!seen.has(n)) { seen.add(n); q.push(n); } return seen; };
  const f = reach(out), b = reach(back);
  for (const i of ids) if (!f.has(i) || !b.has(i)) bad.push(`node ${i} cannot be ${f.has(i) ? 'left' : 'reached'}`);
  report('road graph is connected both ways', bad, `${ids.size} nodes, ${ROAM.edges.length} edges`);
}
// ---------- places
{
  const roadPts = ROAM.roads.flatMap((r) => [...along(r, 8)].map((p) => ({ x: p.x, z: p.z, w: r.width })));
  const roadDist = (x, z) => { let best = Infinity, w = 0; for (const p of roadPts) { const d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; w = p.w; } } return [best, w]; };
  const bad = [];
  if (ROAM.taxiStops.length < 40) bad.push(`only ${ROAM.taxiStops.length} taxi stops`);
  for (const [k, l, max] of [['stop', ROAM.taxiStops, 12], ['spawn', [{ id: 'spawn', ...ROAM.spawn }], 10], ['site', ROAM.sites, Infinity], ['place', ROAM.places, Infinity]]) for (const p of l) {
    if (![p.x, p.z].every(Number.isFinite)) { bad.push(`${k} ${p.id} has no position`); continue; }
    const c = blocked(p.x, p.z, 1.2), [d, w] = roadDist(p.x, p.z);
    if (c && k !== 'place') bad.push(`${k} ${p.id} ${at(p)} is inside a ${c.kind}`);
    if (surfaceAt(p.x, p.z) === 'water') bad.push(`${k} ${p.id} ${at(p)} is in the water`);
    if (d > max + w / 2) bad.push(`${k} ${p.id} ${at(p)} is ${d.toFixed(0)} m from a road`);
  }
  const ids = [...ROAM.taxiStops, ...ROAM.sites, ...ROAM.places].map((p) => p.id);
  for (const i of new Set(ids)) if (ids.filter((x) => x === i).length > 1) bad.push(`id ${i} is used more than once`);
  const types = {}; for (const s of ROAM.sites) types[s.type] = (types[s.type] || 0) + 1;
  report('stops, sites and places are free and near roads', bad, `${ROAM.taxiStops.length} stops, ${ROAM.places.length} places, sites ${JSON.stringify(types)}`);
  report('regions', ROAM.regions.length < 8 ? [`${ROAM.regions.length} regions, 8 areas required`] : [], ROAM.regions.map((r) => r.name).join(', '));
}
// ---------- ground everywhere
{
  const bad = [], count = {}, H = ROAM.size / 2; let lo = Infinity, hi = -Infinity, n = 0;
  for (let x = -H + 5; x < H; x += 23) for (let z = -H + 5; z < H; z += 23) {
    const y = heightAt(x, z), m = normalAt(x, z), s = surfaceAt(x, z); n++;
    if (!Number.isFinite(y)) bad.push(`height at ${at({ x, z })} is ${y}`);
    if (!m || Math.abs(Math.hypot(m.x, m.y, m.z) - 1) > 0.01 || m.y <= 0) bad.push(`normal at ${at({ x, z })} is ${JSON.stringify(m)}`);
    if (!SURF.includes(s)) bad.push(`surface at ${at({ x, z })} is ${s}`);
    if (s !== 'water' && y < ROAM.waterLevel - 0.5) bad.push(`${at({ x, z })} is ${(ROAM.waterLevel - y).toFixed(1)} m under water but is ${s}`);
    count[s] = (count[s] || 0) + 1; lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  report('ground, normals and surfaces are valid everywhere', bad, `${n} points, height ${lo.toFixed(0)} to ${hi.toFixed(0)} m, ${Object.entries(count).map(([k, v]) => `${k} ${Math.round((100 * v) / n)}%`).join(', ')}`);
}
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
