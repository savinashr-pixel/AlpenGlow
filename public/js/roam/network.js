// The road graph as geometry: one polyline per edge, plus a grid for "which road am I on".
import { clamp } from './util.js';

const CELL = 64;
/** Rough speeds (m/s) a keen driver keeps up on each kind of road: used to choose routes and to set fare times. */
export const PACE = { highway: 46, street: 27, mountain: 31, dirt: 24 };

export function createNetwork(map) {
  const { ROAM, heightAt } = map, roads = new Map(ROAM.roads.map((r) => [r.id, r]));
  const nodes = new Map(ROAM.nodes.map((n) => [n.id, { id: n.id, x: n.x, z: n.z, out: [] }]));
  const edges = [], grid = new Map();

  ROAM.edges.forEach((e, i) => {
    const road = roads.get(e.roadId), a = nodes.get(e.a), b = nodes.get(e.b), P = road.points;
    let raw = [];
    if (e.from <= e.to) raw = P.slice(e.from, e.to + 1);
    else {
      // Either listed backwards, or an edge across the seam of a closed road.
      const back = P.slice(e.to, e.from + 1).reverse(), over = [...P.slice(e.from), ...P.slice(0, e.to + 1)];
      const len = (q) => q.reduce((s, p, k) => (k ? s + Math.hypot(p.x - q[k - 1].x, p.z - q[k - 1].z) : 0), 0);
      raw = Math.abs(len(back) - e.length) <= Math.abs(len(over) - e.length) ? back : over;
    }
    if (raw.length && Math.hypot(raw[0].x - a.x, raw[0].z - a.z) > Math.hypot(raw[raw.length - 1].x - a.x, raw[raw.length - 1].z - a.z)
      && e.a !== e.b) raw = raw.slice().reverse();
    // Drop doubled points so every segment has a direction.
    const pts = raw.filter((p, k) => !k || Math.hypot(p.x - raw[k - 1].x, p.z - raw[k - 1].z) > 0.05);
    if (pts.length < 2) return;
    const n = pts.length, x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n);
    pts.forEach((p, k) => {
      x[k] = p.x; y[k] = p.y ?? heightAt(p.x, p.z); z[k] = p.z;
      s[k] = k ? s[k - 1] + Math.hypot(p.x - x[k - 1], p.z - z[k - 1]) : 0;
    });
    const edge = { i: edges.length, src: i, a, b, road, roadId: e.roadId, kind: road.kind, width: road.width, oneWay: !!road.oneWay, n, x, y, z, s, len: s[n - 1] };
    edges.push(edge);
    a.out.push({ edge, dir: 1, to: b });
    if (!edge.oneWay) b.out.push({ edge, dir: -1, to: a });
    for (let k = 0; k < n - 1; k++) {
      const x0 = Math.floor(Math.min(x[k], x[k + 1]) / CELL), x1 = Math.floor(Math.max(x[k], x[k + 1]) / CELL);
      const z0 = Math.floor(Math.min(z[k], z[k + 1]) / CELL), z1 = Math.floor(Math.max(z[k], z[k + 1]) / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const key = cx * 4096 + cz;
        let c = grid.get(key); if (!c) grid.set(key, (c = []));
        c.push(edge, k);
      }
    }
  });

  /**
   * Nearest point on any road within maxR metres. Fills and returns `out`, or null.
   * out = {edge, s, d (+ is right of the edge direction), dist, x, y, z, tx, tz}
   */
  function nearest(px, pz, maxR, out = {}) {
    let best = maxR * maxR, bE = null, bK = 0, bT = 0;
    const x0 = Math.floor((px - maxR) / CELL), x1 = Math.floor((px + maxR) / CELL);
    const z0 = Math.floor((pz - maxR) / CELL), z1 = Math.floor((pz + maxR) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const c = grid.get(cx * 4096 + cz);
      if (!c) continue;
      for (let i = 0; i < c.length; i += 2) {
        const e = c[i], k = c[i + 1], ax = e.x[k], az = e.z[k], dx = e.x[k + 1] - ax, dz = e.z[k + 1] - az;
        const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
        const qx = px - ax - dx * t, qz = pz - az - dz * t, q = qx * qx + qz * qz;
        if (q < best) { best = q; bE = e; bK = k; bT = t; }
      }
    }
    if (!bE) return null;
    const dx = bE.x[bK + 1] - bE.x[bK], dz = bE.z[bK + 1] - bE.z[bK], l = Math.hypot(dx, dz);
    out.edge = bE; out.s = bE.s[bK] + l * bT; out.tx = dx / l; out.tz = dz / l;
    out.x = bE.x[bK] + dx * bT; out.z = bE.z[bK] + dz * bT; out.y = bE.y[bK] + (bE.y[bK + 1] - bE.y[bK]) * bT;
    out.dist = Math.sqrt(best); out.d = (px - out.x) * -out.tz + (pz - out.z) * out.tx;
    return out;
  }

  /** Copies the part of an edge from sa to sb (either order) into list as {x,y,z}, joining cleanly to what is there. */
  function trace(edge, sa, sb, list) {
    const add = (x, y, z) => {
      const l = list[list.length - 1];
      if (!l || Math.hypot(l.x - x, l.z - z) > 0.5) list.push({ x, y, z });
    };
    const at = (s) => {
      let k = 0; while (k < edge.n - 2 && edge.s[k + 1] < s) k++;
      const t = clamp((s - edge.s[k]) / (edge.s[k + 1] - edge.s[k]), 0, 1);
      add(edge.x[k] + (edge.x[k + 1] - edge.x[k]) * t, edge.y[k] + (edge.y[k + 1] - edge.y[k]) * t, edge.z[k] + (edge.z[k + 1] - edge.z[k]) * t);
    };
    at(sa);
    if (sa <= sb) { for (let k = 0; k < edge.n; k++) if (edge.s[k] > sa && edge.s[k] < sb) add(edge.x[k], edge.y[k], edge.z[k]); }
    else for (let k = edge.n - 1; k >= 0; k--) if (edge.s[k] < sa && edge.s[k] > sb) add(edge.x[k], edge.y[k], edge.z[k]);
    at(sb);
    return list;
  }

  return { map, nodes, edges, roads, nearest, trace };
}
