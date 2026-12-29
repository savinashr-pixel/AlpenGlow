// Small stand-in map with the same interface as shared/roam/map.js: hills, a lake, ice, trees, one house, a road loop.
// Used by tests that need known geometry.
export const ROAM = {
  id: 'fake', name: 'Test Meadow', size: 1200, waterLevel: 0, spawn: { x: 300, z: 0, heading: 0 }, regions: [{ id: 'meadow', name: 'Meadow', center: { x: 0, z: 0 }, radius: 700 }],
  roads: [], nodes: [], edges: [], places: [], taxiStops: [], sites: [],
};
export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  if (r > 288 && r < 312) return 6;
  const w = Math.min(1, Math.max(0, r < 300 ? (288 - r) / 40 : (r - 312) / 40));
  return 6 + w * (r < 300 ? -13 * Math.exp(-(r * r) / 9000) : 9 * Math.sin(x * 0.02) * Math.cos(z * 0.017) + 4);
}
export function normalAt(x, z) {
  const e = 0.5, a = (heightAt(x - e, z) - heightAt(x + e, z)) / (2 * e), b = (heightAt(x, z - e) - heightAt(x, z + e)) / (2 * e), l = Math.hypot(a, 1, b);
  return { x: a / l, y: 1 / l, z: b / l };
}
export function surfaceAt(x, z) {
  const r = Math.hypot(x, z);
  if (Math.abs(r - 300) < 6) return 'asphalt';
  if (heightAt(x, z) < 0) return 'water';
  return x > 330 ? 'ice' : x < -330 ? 'snow' : z > 330 ? 'dirt' : 'grass';
}
const items = [{ kind: 'box', x: 330, z: 60, hx: 6, hz: 9, rot: 0.4, h: 8 }];
for (let i = 0; i < 160; i++) { const a = i * 2.4, r = 322 + (i * 37) % 250; items.push({ kind: 'circle', x: r * Math.cos(a), z: r * Math.sin(a), r: 0.45, h: 9 }); }
export function collidersNear(x, z, r, out) {
  out.length = 0;
  for (const c of items) if (Math.hypot(c.x - x, c.z - z) < r + (c.r ?? Math.hypot(c.hx, c.hz))) out.push(c);
  return out;
}
{
  const N = 96, points = Array.from({ length: N + 1 }, (_, i) => ({ x: 300 * Math.cos((i / N) * 2 * Math.PI), y: 6, z: 300 * Math.sin((i / N) * 2 * Math.PI) }));
  ROAM.roads.push({ id: 'ring', name: 'Ring Road', kind: 'highway', width: 12, points });
  ROAM.nodes.push({ id: 'n0', x: 300, z: 0 }, { id: 'n1', x: -300, z: 0 });
  ROAM.edges.push({ a: 'n0', b: 'n1', roadId: 'ring', length: 942, from: 0, to: 48 }, { a: 'n1', b: 'n0', roadId: 'ring', length: 942, from: 48, to: 96 });
}
