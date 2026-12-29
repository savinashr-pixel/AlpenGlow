// Quickest way over the road graph, and a tracker that follows progress along a route.
import { PACE } from './network.js';
import { clamp } from './util.js';

const TOP = Math.max(...Object.values(PACE));
const UTURN = 6;                         // seconds a turn-round is worth

export function createNavigator(net) {
  const list = [...net.nodes.values()], N = list.length;
  list.forEach((n, i) => { n.i = i; });
  const g = new Float64Array(N), f = new Float64Array(N), mark = new Int32Array(N), shut = new Int32Array(N), via = new Array(N);
  const heap = []; let run = 0;
  const up = (i) => { while (i) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const down = () => {
    let i = 0;
    for (;;) {
      let m = i; const l = 2 * i + 1, r = l + 1;
      if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l;
      if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r;
      if (m === i) return;
      [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
    }
  };
  let shun = null;                         // edges to avoid if there is any other sensible way
  const cost = (e, len) => (len / PACE[e.kind]) * (shun?.has(e) ? 4 : 1);

  const A = {}, B = {};
  /**
   * route({x,z}, {x,z}, {heading, via:[nodeId]}) -> {points, length, time, legs} or null when there is no way.
   * `time` is seconds at PACE. A heading makes turning round cost a little, so the line does not flip behind the car.
   */
  function route(from, to, { heading, avoid } = {}) {
    shun = avoid || null;
    if (!net.nearest(from.x, from.z, 1500, A) || !net.nearest(to.x, to.z, 1500, B)) return null;
    const ea = A.edge, eb = B.edge, sa = A.s, sb = B.s;
    const face = heading === undefined ? 0 : Math.sin(heading) * A.tx + Math.cos(heading) * A.tz;
    const turn = (dir) => (face * dir < -0.3 ? UTURN : 0);
    let bestT = Infinity, direct = false, endNode = -1, endDir = 0;
    if (ea === eb && (sb >= sa || !ea.oneWay)) { bestT = cost(ea, Math.abs(sb - sa)) + turn(sb >= sa ? 1 : -1); direct = true; }
    run++; heap.length = 0;
    const h = (n) => Math.hypot(n.x - B.x, n.z - B.z) / TOP;
    const open = (n, t, from2) => {
      if (shut[n.i] === run || (mark[n.i] === run && g[n.i] <= t)) return;
      g[n.i] = t; f[n.i] = t + h(n); mark[n.i] = run; via[n.i] = from2;
      heap.push(n.i); up(heap.length - 1);
    };
    open(ea.b, cost(ea, ea.len - sa) + turn(1), null);
    if (!ea.oneWay) open(ea.a, cost(ea, sa) + turn(-1), null);
    const startB = ea.b.i;
    while (heap.length) {
      const i = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; down(); }
      if (shut[i] === run) continue;
      shut[i] = run;
      if (f[i] >= bestT) break;
      const n = list[i];
      const back = (via[i] ? via[i].o.edge : ea) === eb ? UTURN : 0;
      if (n === eb.a) { const t = g[i] + cost(eb, sb) + back; if (t < bestT) { bestT = t; endNode = i; endDir = 1; direct = false; } }
      if (n === eb.b && !eb.oneWay) { const t = g[i] + cost(eb, eb.len - sb) + back; if (t < bestT) { bestT = t; endNode = i; endDir = -1; direct = false; } }
      const came = via[i] ? via[i].o.edge : ea;                              // turning round at a junction costs as much as anywhere
      for (const o of n.out) open(o.to, g[i] + cost(o.edge, o.edge.len) + (o.edge === came ? UTURN : 0), { o, n });
    }
    if (bestT === Infinity) return null;
    const pts = [];
    const used = [], far = (e, a, b) => { if (Math.abs(a - b) > 40) used.push(e); };           // short stubs do not count as used
    if (direct) far(ea, sa, sb);
    if (direct) net.trace(ea, sa, sb, pts);
    else {
      const hops = []; let i = endNode;
      while (via[i]) { hops.push(via[i]); i = via[i].n.i; }
      const out = i === startB && list[i] === ea.b ? ea.len : 0; net.trace(ea, sa, out, pts); far(ea, sa, out);
      for (let k = hops.length - 1; k >= 0; k--) { const { edge, dir } = hops[k].o; used.push(edge); net.trace(edge, dir > 0 ? 0 : edge.len, dir > 0 ? edge.len : 0, pts); }
      net.trace(eb, endDir > 0 ? 0 : eb.len, sb, pts); far(eb, endDir > 0 ? 0 : eb.len, sb);
    }
    const r = finishRoute(pts, bestT); r.used = used;
    return r;
  }

  /** A route through several positions in order. fresh: prefer roads that earlier legs have not used. */
  function routeVia(stops, opts = {}) {
    const pts = [], marks = [0], avoid = opts.fresh ? new Set() : null; let time = 0, heading = opts.heading;
    for (let k = 0; k < stops.length - 1; k++) {
      const r = route(stops[k], stops[k + 1], { heading, avoid });
      if (!r) return null;
      if (avoid) for (const e of r.used) avoid.add(e);
      for (const p of r.points) { const l = pts[pts.length - 1]; if (!l || Math.hypot(l.x - p.x, l.z - p.z) > 0.5) pts.push(p); }
      time += r.time; marks.push(pts.length - 1);
      const n = pts.length; if (n > 1) heading = Math.atan2(pts[n - 1].x - pts[n - 2].x, pts[n - 1].z - pts[n - 2].z);
    }
    const out = finishRoute(pts, time); out.marks = marks.map((i) => out.cum[i]);
    return out;
  }
  return { route, routeVia };
}

export function finishRoute(points, time = 0) {
  if (points.length === 1) points.push({ x: points[0].x + 0.6, y: points[0].y, z: points[0].z });
  const cum = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++) cum[i] = cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return { points, cum, length: cum[points.length - 1], time };
}

/** Position on a route at distance s: fills out {x,y,z,tx,tz,k}. `hint` is the last segment used. */
export function pointAt(r, s, out, hint = 0) {
  const c = r.cum, n = c.length; s = clamp(s, 0, r.length);
  let k = clamp(hint, 0, n - 2);
  while (k < n - 2 && c[k + 1] <= s) k++;
  while (k > 0 && c[k] > s) k--;
  const a = r.points[k], b = r.points[k + 1], l = c[k + 1] - c[k] || 1, t = (s - c[k]) / l;
  out.x = a.x + (b.x - a.x) * t; out.y = a.y + (b.y - a.y) * t; out.z = a.z + (b.z - a.z) * t;
  out.tx = (b.x - a.x) / l; out.tz = (b.z - a.z) / l; out.k = k;
  return out;
}

/** Follows a position along a route: {s, off, left}. Looks a little back and further ahead, so it cannot skip to another leg. */
export function createTracker(r) {
  const t = { route: r, s: 0, off: 0, left: r.length, k: 0, update };
  function update(x, z, back = 60, ahead = 160) {
    const c = r.cum, n = c.length, lo = t.s - back, hi = t.s + ahead;
    let k = t.k; while (k > 0 && c[k] > lo) k--;
    let best = Infinity;
    for (; k < n - 1 && c[k] <= hi; k++) {
      const a = r.points[k], b = r.points[k + 1], dx = b.x - a.x, dz = b.z - a.z;
      const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const q = (x - a.x - dx * u) ** 2 + (z - a.z - dz * u) ** 2;
      if (q < best - 1e-6) { best = q; t.k = k; t.s = c[k] + (c[k + 1] - c[k]) * u; }
    }
    t.off = Math.sqrt(best); t.left = r.length - t.s;
    return t;
  }
  return t;
}
