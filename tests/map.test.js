// Valmora's data and ground: node --test tests/map.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROAM, GRID, heightAt, groundAt, normalAt, surfaceAt, collidersNear, roadAt, regionAt, objectsInCell, OBJECT_CELL } from '../shared/roam/map.js';

const along = function* (r, step = 4) { for (let i = 0; i + 1 < r.points.length; i++) { const a = r.points[i], b = r.points[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / L, dz = (b.z - a.z) / L; for (let s = 0; s < L; s += step) yield { x: a.x + dx * s, z: a.z + dz * s, y: a.y + ((b.y - a.y) * s) / L, dx, dz }; } };
const all = [...ROAM.roads, ...ROAM.secrets];
const hit = (c, x, z, r) => { if (c.kind === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r + r; const s = Math.sin(c.rot), k = Math.cos(c.rot), dx = x - c.x, dz = z - c.z; return Math.abs(dx * k - dz * s) < c.hx + r && Math.abs(dx * s + dz * k) < c.hz + r; };

test('the ground carries every road, also the hidden ones, and never rises above them', () => {
  for (const r of all) for (const p of along(r)) for (const f of [-0.45, 0, 0.45]) {
    const x = p.x - p.dz * f * r.width, z = p.z + p.dx * f * r.width, y = heightAt(x, z);
    if (!f) assert.ok(Math.abs(y - p.y) < 0.4 || roadAt(x, z).roadId !== r.id || r.width < 9.5, `${r.id} ${x.toFixed()},${z.toFixed()}: ${y} vs ${p.y}`);
    assert.ok(groundAt(x, z) < y + 0.02, `${r.id}: bare ground above the road at ${x.toFixed()},${z.toFixed()}`);
  }
});
test('nothing solid stands on a road', () => {
  const out = []; for (const r of all) for (const p of along(r, 5)) for (const f of [-0.35, 0, 0.35]) { const x = p.x - p.dz * f * r.width, z = p.z + p.dx * f * r.width; const c = collidersNear(x, z, 3, out).find((q) => hit(q, x, z, 0.9)); assert.ok(!c, `${r.id} ${x.toFixed()},${z.toFixed()}: ${JSON.stringify(c)}`); }
});
test('objects stand on the ground', () => {
  let n = 0; for (let a = 0; a < (GRID.n - 1) * GRID.cell / OBJECT_CELL; a += 3) for (let b = 0; b < 64; b += 3) for (const o of objectsInCell(a, b)) { n++; if (['parapet', 'rail', 'berg', 'boat', 'lamp', 'townlamp', 'snowpole'].includes(o.type)) continue; assert.ok(Math.abs(o.y - groundAt(o.x, o.z)) < 3.7, `${o.type} ${o.x},${o.z}`); }
  assert.ok(n > 5000);
});
test('the football floor is flat and closed in', () => {
  const s = ROAM.sites.find((q) => q.type === 'football'), A = s.arena, sin = Math.sin(s.heading), cos = Math.cos(s.heading), W = (lx, lz) => [s.x + lx * cos + lz * sin, s.z - lx * sin + lz * cos];
  for (let l = -A.length / 2 - 9; l <= A.length / 2 + 9; l += 3) for (let w = -A.width / 2 - 4; w <= A.width / 2 + 4; w += 3) { const [x, z] = W(w, l); assert.ok(Math.abs(heightAt(x, z) - A.y) < 0.01); }
  const out = []; for (let a = 0; a < 6.28; a += 0.01) { let blocked = false; for (let d = 30; d < 75 && !blocked; d += 0.5) { const [x, z] = W(Math.sin(a) * d, Math.cos(a) * d); blocked = collidersNear(x, z, 4, out).some((c) => c.arena && hit(c, x, z, 0.3)); } assert.ok(blocked, `gap in the wall at angle ${a.toFixed(2)}`); }
});
test('ramps have a clear run-up and landing, pads lie on roads', () => {
  const ramps = ROAM.sites.filter((s) => s.type === 'ramp'), pads = ROAM.sites.filter((s) => s.type === 'pad'), out = [];
  assert.ok(ramps.length >= 18 && ramps.some((r) => r.twist === 1) && ramps.some((r) => r.twist === -1)); assert.ok(pads.length > 80 && new Set(pads.map((p) => p.length)).size >= 3);
  for (const r of ramps) for (let d = -40; d < 90; d += 4) { const x = r.x + Math.sin(r.heading) * d, z = r.z + Math.cos(r.heading) * d, c = collidersNear(x, z, 3, out).find((q) => !q.soft && hit(q, x, z, 1.2)); assert.ok(!c, `${r.id} at ${d} m: ${JSON.stringify(c)}`); assert.notEqual(surfaceAt(x, z), 'water', r.id); }
  for (const p of pads) for (const d of [0, p.length]) assert.ok(roadAt(p.x + Math.sin(p.heading) * d, p.z + Math.cos(p.heading) * d)?.edge < 0, p.id);
});
test('queries are pure, quick and need no allocation by the caller', () => {
  const a = collidersNear(710, 1300, 20, []).length; collidersNear(-900, 300, 20, []); assert.equal(collidersNear(710, 1300, 20, []).length, a);
  const t = performance.now(); let s = 0; for (let i = 0; i < 4e5; i++) s += heightAt((i * 37.7) % 4000 - 2000, (i * 91.3) % 4000 - 2000); assert.ok(performance.now() - t < 800, `${performance.now() - t} ms`); assert.ok(Number.isFinite(s));
  const n = normalAt(0, 0); assert.ok(Math.abs(Math.hypot(n.x, n.y, n.z) - 1) < 1e-6); for (const r of ROAM.regions) assert.equal(regionAt(r.center.x, r.center.z).id, r.id);
});
