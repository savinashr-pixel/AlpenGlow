// A small made-up region with the same exports as shared/roam/map.js. Only for tests and early development.
export function createFakeMap() {
  const nodes = [], roads = [], edges = [];
  const heightAt = (x, z) => 12 + 9 * Math.sin(x / 260) * Math.cos(z / 310) + (x > 500 ? (x - 500) ** 2 / 9000 : 0);
  const node = (id, x, z) => { nodes.push({ id, x, z }); return nodes[nodes.length - 1]; };
  /** ids: nodes the road passes through; bend adds curves between them. */
  function road(id, name, kind, width, ids, { bend = 0, oneWay } = {}) {
    const points = [], idx = [];
    ids.forEach((nid, i) => {
      const a = nodes.find((n) => n.id === nid);
      if (i) {
        const p = nodes.find((n) => n.id === ids[i - 1]), L = Math.hypot(a.x - p.x, a.z - p.z), m = Math.max(2, Math.ceil(L / 14));
        const nx = -(a.z - p.z) / L, nz = (a.x - p.x) / L;
        for (let k = 1; k < m; k++) {
          const t = k / m, w = bend * Math.sin(t * Math.PI * 2 * Math.max(1, Math.round(L / 420))) * Math.sin(t * Math.PI);
          const x = p.x + (a.x - p.x) * t + nx * w, z = p.z + (a.z - p.z) * t + nz * w;
          points.push({ x, y: heightAt(x, z), z });
        }
      }
      idx.push(points.length); points.push({ x: a.x, y: heightAt(a.x, a.z), z: a.z });
    });
    roads.push({ id, name, kind, width, ...(oneWay ? { oneWay } : {}), points });
    for (let i = 1; i < ids.length; i++) {
      let length = 0;
      for (let k = idx[i - 1] + 1; k <= idx[i]; k++) length += Math.hypot(points[k].x - points[k - 1].x, points[k].z - points[k - 1].z);
      edges.push({ a: ids[i - 1], b: ids[i], roadId: id, length, from: idx[i - 1], to: idx[i] });
    }
  }
  const G = 5;
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) node(`c${i}${j}`, -260 + i * 130, -260 + j * 130);
  for (let i = 0; i < G; i++) road(`ns${i}`, `Quay Row ${i}`, 'street', 12, Array.from({ length: G }, (_, j) => `c${i}${j}`));
  for (let j = 0; j < G; j++) road(`ew${j}`, `Lantern Lane ${j}`, 'street', 12, Array.from({ length: G }, (_, i) => `c${i}${j}`), { oneWay: j === 2 });
  node('h1', 760, -300); node('h2', 1150, 420); node('h3', 500, 1050); node('h4', -500, 900); node('h5', -900, 100); node('d1', 160, 640);
  road('ring', 'Fake Highway', 'highway', 18, ['c40', 'h1', 'h2', 'h3', 'h4', 'h5', 'c02'], { bend: 45 });
  road('pass', 'Fake Pass', 'mountain', 10, ['c44', 'h2'], { bend: 60 });
  road('track', 'Fake Track', 'dirt', 7, ['c24', 'd1', 'h3'], { bend: 30 });
  road('spur', 'Fake Spur', 'dirt', 7, ['d1', 'h4'], { bend: 20 });

  const along = (roadId, f, off = 0) => {
    const r = roads.find((q) => q.id === roadId), i = Math.min(r.points.length - 2, Math.floor(f * (r.points.length - 1)));
    const a = r.points[i], b = r.points[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
    return { x: a.x - tz * off, z: a.z + tx * off, heading: Math.atan2(tx, tz) };
  };
  const taxiStops = [];
  for (const r of roads) {
    const n = r.kind === 'highway' ? 9 : r.kind === 'street' ? 3 : 3;
    for (let k = 0; k < n; k++) taxiStops.push({ id: `stop-${r.id}-${k}`, name: `${r.name} ${k + 1}`, ...along(r.id, (k + 0.5) / n, r.width / 2 + 1), region: 'fake' });
  }
  const sites = [
    { id: 'trap1', type: 'speedtrap', name: 'Trap One', ...along('ring', 0.3) }, { id: 'trap2', type: 'speedtrap', name: 'Trap Two', ...along('ns2', 0.4) },
    { id: 'drift1', type: 'driftzone', name: 'Drift One', length: 400, ...along('pass', 0.2) },
    { id: 'jump1', type: 'jump', name: 'Jump One', ...along('ring', 0.6) },
    { id: 'race1', type: 'race', name: 'Fake Sprint', format: 'sprint', via: ['h1', 'h2', 'c44'], ...along('ring', 0.05) },
    { id: 'race2', type: 'race', name: 'Fake Circuit', format: 'circuit', laps: 2, via: ['c40', 'c44', 'c04', 'c00'], ...along('ew0', 0.4) },
    ...Array.from({ length: 6 }, (_, i) => ({ id: `gem${i}`, type: 'collectible', name: `Gem ${i}`, ...along('ring', 0.1 + i * 0.14, 14) })),
  ];
  const places = [{ id: 'old-crane', name: 'Old Crane', kind: 'landmark', x: 260, z: 300 }, { id: 'yard', name: 'The Yard', kind: 'garage', x: -300, z: -240 },
    { id: 'lookout', name: 'Lookout', kind: 'viewpoint', x: 1160, z: 440 }];
  const ROAM = { id: 'fake', name: 'Fake', size: 2600, waterLevel: -50, spawn: { x: 0, z: -260, heading: Math.PI / 2 },
    regions: [{ id: 'fake', name: 'Fake', center: { x: 0, z: 0 }, radius: 2000 }], roads, nodes, edges, places, taxiStops, sites };
  return { ROAM, heightAt, normalAt: () => ({ x: 0, y: 1, z: 0 }), surfaceAt: () => 'asphalt', collidersNear: (x, z, r, out) => { out.length = 0; return out; } };
}
