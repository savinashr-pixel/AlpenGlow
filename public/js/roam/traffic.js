// Everyday traffic: cars that keep to the right-hand lane, follow each other, take turns at junctions and live only near the player.
import { clamp, mulberry, pick, wrap } from './util.js';

const CRUISE = { highway: 27, street: 13, mountain: 16, dirt: 9 };        // m/s
const BUSY = { highway: 1, street: 1.25, mountain: 0.7, dirt: 0.25 };     // relative density per metre of lane
const TURN_PULL = { highway: 2.4, street: 1, mountain: 1.2, dirt: 0.35 }; // how readily drivers turn into each kind
const LAT_G = 3.6, DECEL = 3.4;
const LEN = 4.4, HALF = LEN / 2;
const RING = { near: 170, far: 430, front: 300, drop: 560 };
const PAINT = ['#d9e2ec', '#8ea3b8', '#334e68', '#b8433f', '#e0a458', '#4f7d6b', '#7a6f9b', '#c9c2b3', '#2f6690', '#a8b545', '#e07a5f', '#5b5f66'];
const BODIES = ['hatch', 'hatch', 'suv', 'suv', 'pickup', 'van', 'coupe', 'roadster'];

function makePath(x, y, z, extra) {
  const n = x.length, s = new Float64Array(n), v = new Float64Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  return { x, y, z, s, v, n, len: s[n - 1], cars: [], ...extra };
}
/** Speed limit at each point: slow for bends, with braking worked in from the far end. */
function limits(p, cruise, end) {
  for (let i = 0; i < p.n; i++) {
    let k = 0;
    if (i > 0 && i < p.n - 1) {
      const a = Math.atan2(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]), b = Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]);
      k = Math.abs(wrap(b - a)) / Math.max(1, (p.s[i + 1] - p.s[i - 1]) / 2);
    }
    p.v[i] = clamp(Math.sqrt(LAT_G / Math.max(k, 1e-5)), 4, cruise);
  }
  p.v[p.n - 1] = Math.min(p.v[p.n - 1], end);
  for (let i = p.n - 2; i >= 0; i--) p.v[i] = Math.min(p.v[i], Math.sqrt(p.v[i + 1] ** 2 + 2 * DECEL * (p.s[i + 1] - p.s[i])));
}

/** Lanes and junction curves for a network. Built once. */
export function buildLanes(net) {
  const lanes = [], into = new Map(), outOf = new Map(), reach = new Map(), touch = new Map();
  for (const n of net.nodes.values()) touch.set(n, []);
  for (const e of net.edges) { touch.get(e.a).push(e); touch.get(e.b).push(e); }
  for (const n of net.nodes.values()) {
    into.set(n, []); outOf.set(n, []);
    reach.set(n, touch.get(n).length <= 2 ? 3 : Math.max(...touch.get(n).map((e) => e.width)) / 2 + 3);
  }
  // Where two roads leave a junction side by side, the junction reaches out until their lanes are a car's width apart.
  const point = (e, n, r) => net.trace(e, e.a === n ? r : e.len - r, e.a === n ? r : e.len - r, [])[0];
  function reachOf(n, e) {
    let r = reach.get(n);
    for (const o of touch.get(n)) if (o !== e) {
      const most = Math.min(60, e.len * 0.4, o.len * 0.4), need = (e.oneWay ? 0 : e.width / 4) + (o.oneWay ? 0 : o.width / 4) + 3.2;
      while (r < most) { const p = point(e, n, r), q = point(o, n, r); if (Math.hypot(p.x - q.x, p.z - q.z) >= need) break; r += 2; }
    }
    return r;
  }
  for (const e of net.edges) {
    const both = [];
    for (const dir of e.oneWay ? [1] : [1, -1]) {
      const off = e.oneWay ? 0 : e.width / 4, from = dir > 0 ? e.a : e.b, to = dir > 0 ? e.b : e.a;
      const r0 = Math.min(reachOf(from, e), e.len * 0.4), r1 = Math.min(reachOf(to, e), e.len * 0.4);
      const mid = net.trace(e, dir > 0 ? r0 : e.len - r0, dir > 0 ? e.len - r1 : r1, []), n = mid.length;
      if (n < 2) continue;
      const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const p = mid[Math.max(0, i - 1)], q = mid[Math.min(n - 1, i + 1)], l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        x[i] = mid[i].x - ((q.z - p.z) / l) * off; z[i] = mid[i].z + ((q.x - p.x) / l) * off; y[i] = mid[i].y;
      }
      const lane = makePath(x, y, z, { edge: e, dir, from, to, turns: [], pair: null });
      limits(lane, CRUISE[e.kind], reach.get(to) > 3 ? 8 : CRUISE[e.kind]);
      lanes.push(lane); both.push(lane); into.get(to).push(lane); outOf.get(from).push(lane);
    }
    if (both.length === 2) { both[0].pair = both[1]; both[1].pair = both[0]; }
  }

  const junctions = new Map();
  for (const n of net.nodes.values()) {
    const turns = [];
    for (const a of into.get(n)) {
      let outs = outOf.get(n).filter((b) => b !== a.pair);
      if (!outs.length) outs = outOf.get(n);                                // dead end: turn round
      for (const b of outs) {
        const i = a.n - 1, x0 = a.x[i], z0 = a.z[i], x1 = b.x[0], z1 = b.z[0], d = Math.hypot(x1 - x0, z1 - z0);
        const la = Math.hypot(x0 - a.x[i - 1], z0 - a.z[i - 1]), lb = Math.hypot(b.x[1] - x1, b.z[1] - z1);
        const ax = (x0 - a.x[i - 1]) / la, az = (z0 - a.z[i - 1]) / la, bx = (b.x[1] - x1) / lb, bz = (b.z[1] - z1) / lb;
        const bend = ax * bx + az * bz, h = bend < -0.7 ? Math.max(4, d * 1.1) : d * 1.05, m = Math.max(11, Math.ceil(d / 2.2));
        const x = new Float64Array(m), y = new Float64Array(m), z = new Float64Array(m);
        for (let k = 0; k < m; k++) {
          const t = k / (m - 1), t2 = t * t, t3 = t2 * t, p = 2 * t3 - 3 * t2 + 1, q = t3 - 2 * t2 + t, u = -2 * t3 + 3 * t2, w = t3 - t2;
          x[k] = p * x0 + q * h * ax + u * x1 + w * h * bx; z[k] = p * z0 + q * h * az + u * z1 + w * h * bz;
          y[k] = a.y[i] + (b.y[0] - a.y[i]) * t;
        }
        const turn = makePath(x, y, z, { from: a, to: b, node: n, clash: [], pull: TURN_PULL[b.edge.kind] * (1.3 + bend) + 0.1 });
        limits(turn, Math.min(CRUISE[a.edge.kind], CRUISE[b.edge.kind], reach.get(n) > 3 ? 10 : 99), 99);
        a.turns.push(turn); turns.push(turn);
      }
    }
    for (let i = 0; i < turns.length; i++) for (let j = i + 1; j < turns.length; j++) {
      const a = turns[i], b = turns[j];
      if (a.from === b.from) continue;                                       // one lane cannot be in two places
      let near = Infinity;
      for (let k = 0; k < a.n; k++) for (let q = 0; q < b.n; q++) near = Math.min(near, (a.x[k] - b.x[q]) ** 2 + (a.z[k] - b.z[q]) ** 2);
      if (near < 2.9 * 2.9) { a.clash.push(b); b.clash.push(a); }
    }
    junctions.set(n, { locks: [], claim: null });
  }
  const chunks = [];
  for (const l of lanes) {
    if (l.len < 26) continue;
    const m = Math.ceil((l.len - 20) / 60), w = (l.len - 20) / m;
    for (let k = 0; k < m; k++) {
      const s0 = 10 + k * w; let i = 0; while (i < l.n - 2 && l.s[i + 1] < s0 + w / 2) i++;
      chunks.push({ lane: l, s0, w, x: l.x[i], z: l.z[i], busy: w * BUSY[l.edge.kind] });
    }
  }
  return { lanes, junctions, chunks };
}

/** The same roads with nobody on them. Geometry is shared; who is where belongs to one visit only. */
function emptyLanes({ lanes, junctions, chunks }) {
  const copy = new Map(), of = (p) => { let c = copy.get(p); if (!c) copy.set(p, (c = { ...p, cars: [] })); return c; };
  for (const l of lanes) {
    const c = of(l); c.pair = l.pair && of(l.pair);
    c.turns = l.turns.map((t) => { const n = of(t); n.from = c; n.to = of(t.to); n.clash = t.clash.map(of); return n; });
  }
  return { junctions: new Map([...junctions.keys()].map((n) => [n, { locks: [], claim: null }])), chunks: chunks.map((c) => ({ ...c, lane: of(c.lane) })) };
}

/**
 * createTraffic({net, map, seed, max}) -> {cars, step(dt, player, rivals, events), hit(event, player), setDensity(k), clear()}
 * `cars` is a live list. Entries: {id, kind, carId, body, color, pos, heading, pitch, roll, speed, vx, vz, len, wid, braking, horn}
 */
export function createTraffic({ net, map, seed = 1, max = 34, lanes: prebuilt } = {}) {
  const rng = mulberry(seed ^ 0x51ed), { junctions, chunks } = emptyLanes(prebuilt || buildLanes(net));
  const cars = [], pool = [], near = [];
  let serial = 0, tick = 0, target = 0, density = 1, first = true, nearBusy = 0;

  const speedAt = (p, c) => { let k = c.k; const s = c.s; while (k < p.n - 2 && p.s[k + 1] <= s) k++; while (k > 0 && p.s[k] > s) k--; c.k = k;
    return p.v[k] + (p.v[k + 1] - p.v[k]) * clamp((s - p.s[k]) / (p.s[k + 1] - p.s[k] || 1), 0, 1); };
  function chooseTurn(lane) {
    const t = lane.turns; if (t.length < 2) return t[0] || null;
    let sum = 0; for (const o of t) sum += o.pull;
    let r = rng() * sum; for (const o of t) if ((r -= o.pull) <= 0) return o;
    return t[t.length - 1];
  }
  /** Keeps each path's list ordered front to back. */
  function join(path, c) { const l = path.cars; let i = l.length; while (i > 0 && l[i - 1].s < c.s) i--; l.splice(i, 0, c); }
  function leave(path, c) { const i = path.cars.indexOf(c); if (i >= 0) path.cars.splice(i, 1); }
  function unlock(c) {
    if (!c.lock) return;
    const l = junctions.get(c.lock.node).locks, i = l.indexOf(c); if (i >= 0) l.splice(i, 1);
    c.lock = null;
  }

  function spawn(px, pz, fx, fz, initial) {
    if (!near.length) return false;
    let r = rng() * nearBusy, ch = near[near.length - 1];
    for (const o of near) if ((r -= o.busy) <= 0) { ch = o; break; }
    const lane = ch.lane, s = ch.s0 + rng() * ch.w;
    for (const o of lane.cars) if (Math.abs(o.s - s) < 16) return false;
    let k = 0; while (k < lane.n - 2 && lane.s[k + 1] < s) k++;
    const t = (s - lane.s[k]) / (lane.s[k + 1] - lane.s[k]), x = lane.x[k] + (lane.x[k + 1] - lane.x[k]) * t, z = lane.z[k] + (lane.z[k + 1] - lane.z[k]) * t;
    const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
    if (initial ? d < 45 : d < (dx * fx + dz * fz > -0.25 * d ? RING.front : RING.near)) return false;
    for (const o of cars) if (Math.abs(o.pos.x - x) < 9 && Math.abs(o.pos.z - z) < 9) return false;
    const c = pool.pop() || { kind: 'traffic', carId: null, pos: { x: 0, y: 0, z: 0 }, roll: 0, len: LEN, wid: 2 };
    c.id = 't' + (++serial); c.body = pick(rng, BODIES); c.color = pick(rng, PAINT);
    c.path = lane; c.s = s; c.k = k; c.temper = 0.88 + rng() * 0.24; c.turn = chooseTurn(lane); c.lock = null; c.gone = false;
    c.speed = speedAt(lane, c) * 0.85 * c.temper; c.braking = false; c.horn = 0; c.blocked = 0; c.wait = 0;
    c.lat = 0; c.latGoal = 0; c.ox = c.oz = c.ovx = c.ovz = c.oyaw = c.ow = 0; c.hit = 0; c.age = 0; c.lastYaw = 0;
    c.vx = c.vz = 0; c.passAt = 0; c.lastRel = 0; c.passed = -9; c.pitch = 0;
    c.pos.x = x; c.pos.z = z; c.pos.y = map.heightAt(x, z);
    c.heading = Math.atan2(lane.x[k + 1] - lane.x[k], lane.z[k + 1] - lane.z[k]);
    join(lane, c); cars.push(c);
    return true;
  }
  function remove(i) { const c = cars[i]; c.gone = true; unlock(c); leave(c.path, c); cars[i] = cars[cars.length - 1]; cars.pop(); pool.push(c); }

  function survey(px, pz) {
    // Widen the search in empty country so there is always somebody about.
    for (let far = RING.far; far <= 760; far += 110) {
      near.length = 0; nearBusy = 0;
      for (const c of chunks) if ((c.x - px) ** 2 + (c.z - pz) ** 2 < far * far) { near.push(c); nearBusy += c.busy; }
      if (nearBusy > 2600) break;
    }
    // 20 in the wilds, up to `max` in town.
    target = near.length ? Math.round(clamp(12 + nearBusy / 200, 20, max) * density) : 0;
  }

  /** Free distance ahead and the speed of whatever is there, along the car's own path. */
  const seen = { gap: 0, v: 0, player: false, side: 0 };
  function check(o, me, c, range, fx, fz) {
    const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, a = dx * fx + dz * fz;
    if (a < 0.5 || a > range || Math.abs((o.pos.y ?? c.pos.y) - c.pos.y) > 4) return;
    const b = -dx * fz + dz * fx; if (Math.abs(b) > 2.15 + a * 0.004) return;
    const g = a - LEN - 0.4;
    if (g < seen.gap) { seen.gap = g; seen.v = Math.max(0, o.speed * Math.cos(o.heading - c.heading)); seen.player = me; if (me) seen.side = b; }
  }
  function look(c, range, player, others) {
    let gap = 999, v = 0;
    const p = c.path, L = p.cars, i = L.indexOf(c);
    if (i > 0) { gap = L[i - 1].s - c.s - LEN; v = L[i - 1].speed; }
    else {
      let left = p.len - c.s;
      const turn = p.node ? null : c.turn;
      if (turn && left < range) {
        for (const t of p.turns) for (const o of t.cars) if (t === turn || o.s < 7) { const g = left + o.s - LEN; if (g < gap) { gap = g; v = o.speed; } }
        left += turn.len;
      }
      const lane = p.node ? p.to : turn ? turn.to : null;
      if (lane && left < range && gap > 900 && lane.cars.length) { const o = lane.cars[lane.cars.length - 1]; if (o !== c) { gap = left + o.s - LEN; v = o.speed; } }
      // No right of way yet: stop at the line.
      if (!p.node && turn && c.lock !== turn) { const g = p.len - c.s - HALF - 0.4; if (g < gap) { gap = g; v = 0; } }
    }
    seen.gap = gap; seen.v = v; seen.player = false; seen.side = 0;
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    check(player, true, c, range, fx, fz);
    for (let k = 0; k < others.length; k++) check(others[k], false, c, range, fx, fz);
  }

  function tryLock(c) {
    const turn = c.turn, j = junctions.get(turn.node), locks = j.locks, w = j.claim;
    // Whoever has waited long goes next: the others hold back if they can still stop.
    if (w && (w.gone || w.lock || w.path.node || !w.turn || w.turn.node !== turn.node)) j.claim = null;
    if (!j.claim) { if (c.wait > 6) j.claim = c; }
    else if (j.claim !== c && turn.clash.includes(j.claim.turn) && c.path.len - c.s > HALF + 1 + (c.speed * c.speed) / 8) return;
    for (const o of locks) if (turn.clash.includes(o.lock)) return;
    const tail = turn.to.cars[turn.to.cars.length - 1];
    if (tail && tail.s < LEN + 5 && tail.speed < 3) return;                  // never stop inside the junction
    unlock(c); c.lock = turn; locks.push(c);
  }

  function step(dt, player, rivals = [], events = null) {
    dt = clamp(dt, 0, 0.05); if (dt <= 0) return cars;
    const px = player.pos.x, pz = player.pos.z, fx = Math.sin(player.heading), fz = Math.cos(player.heading);
    if (tick++ % 24 === 0 || first) {
      survey(px, pz);
      for (let i = cars.length - 1; i >= 0; i--) {
        const c = cars[i], dx = c.pos.x - px, dz = c.pos.z - pz, d = Math.hypot(dx, dz), hidden = d > (dx * fx + dz * fz > -0.25 * d ? RING.front : RING.near);
        if (d > (near.length < 30 ? 820 : RING.drop) || (hidden && (c.wait > 14 || cars.length > target + 2))) remove(i);
      }
      if (first) { for (let i = 0; i < 400 && cars.length < target; i++) spawn(px, pz, fx, fz, true); first = false; }
    }
    if (cars.length < target) for (let i = 0; i < 3; i++) if (spawn(px, pz, fx, fz, false)) break;

    const pvx = player.vx ?? fx * player.speed, pvz = player.vz ?? fz * player.speed;
    for (const c of cars) {
      const p = c.path; c.age += dt; c.horn = Math.max(0, c.horn - dt);
      const left = p.len - c.s;
      if (!p.node && c.turn && c.lock !== c.turn && left < 8 + c.speed * 1.2 + (c.speed * c.speed) / 6 && p.cars[0] === c) tryLock(c);
      look(c, 14 + c.speed * 3, player, rivals);
      let v0 = Math.max(2, speedAt(p, c) * c.temper);
      if (c.hit > 0) v0 = 0.01;
      if (Math.abs(c.lat) > 0.4 || c.latGoal) v0 = Math.min(v0, 7);
      const g = Math.max(0.05, seen.gap), dv = c.speed - seen.v;
      const want = 1.8 + Math.max(0, c.speed * 1.05 + (c.speed * dv) / (2 * Math.sqrt(2.6 * 4)));
      const a = clamp(2.6 * (1 - (c.speed / v0) ** 4 - (seen.gap < 900 ? (want / g) ** 2 : 0)), -10, 2.6);
      c.braking = a < -1.2 || (c.speed < 0.5 && seen.gap < 6);
      c.speed = Math.max(0, c.speed + a * dt);
      if (seen.gap < 900 && c.speed * dt > seen.gap - 0.25) c.speed = Math.max(0, ((seen.gap - 0.25) / dt) * 0.5);
      c.wait = c.speed < 0.6 && c.hit <= 0 ? c.wait + dt : 0;

      // Someone (the player) is parked in the way: sound the horn, then ease round once the other lane is clear.
      if (seen.player && c.speed < 1.5 && Math.abs(player.speed) < 3) {
        c.blocked += dt;
        if (c.blocked > 1.6 && c.horn <= 0) { c.horn = 5; if (events && (c.pos.x - px) ** 2 + (c.pos.z - pz) ** 2 < 1600) events.push({ type: 'sound', name: 'horn', x: c.pos.x, z: c.pos.z }); }
        if (c.blocked > 3.5 && !p.node && p.len - c.s > 22) {
          const right = seen.side < -0.7, goal = right ? seen.side + 2.7 : seen.side - 2.7;
          const clear = right || !p.pair || !p.pair.cars.some((o) => { const at = p.len - o.s; return at > c.s - 6 && at < c.s + 60; });
          if (clear && Math.abs(goal) < 4.6) { c.latGoal = c.lat + goal; c.passAt = c.s + 16; c.blocked = 0; }
        }
      } else if (c.speed > 2) c.blocked = 0;
      if (c.latGoal && (c.s > c.passAt || p.node)) c.latGoal = 0;
      // While edging out it may creep even though the bumper is close.
      if (c.latGoal && c.lat !== c.latGoal && c.speed < 1.2) c.speed = seen.gap > 0.5 || Math.abs(c.latGoal - c.lat) < 1.4 ? 1.2 : 0;
      c.lat += clamp(c.latGoal - c.lat, -2 * dt, 2 * dt);

      c.s += c.speed * dt;
      if (c.s >= p.len) {
        const next = p.node ? p.to : c.turn;
        if (next && (p.node || c.lock === next)) { leave(p, c); c.s -= p.len; c.k = 0; c.path = next; if (p.node) c.turn = chooseTurn(next); join(next, c); }
        else { c.s = p.len; c.speed = 0; }
      } else if (c.lock && !p.node && c.lock.to === p && c.s > HALF + 1.5) unlock(c);

      // Knocked by the player: slide and spin, stand a moment, then roll back into lane.
      if (c.hit > 0 || c.ox || c.oz || c.oyaw) {
        c.hit -= dt;
        const sp = Math.hypot(c.ovx, c.ovz), f = sp > 0 ? Math.max(0, sp - 11 * dt) / sp : 0;
        c.ovx *= f; c.ovz *= f; c.ow *= Math.exp(-2.4 * dt);
        c.ox += c.ovx * dt; c.oz += c.ovz * dt; c.oyaw += c.ow * dt;
        const o = Math.hypot(c.ox, c.oz); if (o > 5) { c.ox *= 5 / o; c.oz *= 5 / o; }
        if (c.hit <= 0) {
          c.oyaw = wrap(c.oyaw); const m = Math.max(0, o - 2.6 * dt) / (o || 1), q = Math.exp(-2 * dt);
          c.ox *= m; c.oz *= m; c.oyaw *= q; c.speed = Math.min(c.speed, o > 0.4 ? 1.5 : 99);
          if (o < 0.05 && Math.abs(c.oyaw) < 0.03) c.ox = c.oz = c.oyaw = 0;
        }
      }

      // Pose
      const q = c.path; let k = c.k; while (k < q.n - 2 && q.s[k + 1] <= c.s) k++; while (k > 0 && q.s[k] > c.s) k--; c.k = k;
      const l = q.s[k + 1] - q.s[k] || 1, t = clamp((c.s - q.s[k]) / l, 0, 1), tx = (q.x[k + 1] - q.x[k]) / l, tz = (q.z[k + 1] - q.z[k]) / l;
      const nx = q.x[k] + tx * l * t - tz * c.lat + c.ox, nz = q.z[k] + tz * l * t + tx * c.lat + c.oz;
      const face = Math.atan2(tx, tz) - (c.latGoal - c.lat) * 0.12, base = c.heading - c.lastYaw;
      const h = base + wrap(face - base) * Math.min(1, dt * 9);
      c.lastYaw = c.oyaw; c.heading = wrap(h + c.oyaw);
      c.vx = (nx - c.pos.x) / dt; c.vz = (nz - c.pos.z) / dt; c.pos.x = nx; c.pos.z = nz; c.pos.y = map.heightAt(nx, nz);
      const slope = Math.atan2(q.y[k + 1] - q.y[k], l); c.pitch += (slope - c.pitch) * Math.min(1, dt * 6);

      // Near miss: we slid past each other fast and close, without touching.
      const dx = nx - px, dz = nz - pz;
      if (events && dx * dx + dz * dz < 900) {
        const along = dx * fx + dz * fz, side = Math.abs(-dx * fz + dz * fx), rel = Math.hypot(c.vx - pvx, c.vz - pvz);
        if (c.lastRel > 0 && along <= 0 && side < 3.7 && side > 1.2 && rel > 13 && player.speed > 16 && c.hit <= 0 && c.age - c.passed > 4 && Math.abs(c.pos.y - player.pos.y) < 2.5) {
          c.passed = c.age; events.push({ type: 'nearmiss', carId: c.id, gap: Math.max(0, side - 2), rel });
        }
        c.lastRel = along;
      } else c.lastRel = 0;
    }
    return cars;
  }

  /** Reacts to a collision event from the physics: {otherId, intensity, nx, nz}. */
  function hit(e, player) {
    const c = cars.find((o) => o.id === e.otherId); if (!c) return;
    let nx = e.nx, nz = e.nz;
    if (!Number.isFinite(nx) || !Number.isFinite(nz)) { nx = c.pos.x - player.pos.x; nz = c.pos.z - player.pos.z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; }
    const power = clamp(e.intensity ?? 0.4, 0, 1), push = 1.5 + power * 11;
    c.ovx = nx * push; c.ovz = nz * push; c.hit = Math.max(c.hit, 0.8 + power * 1.6);
    c.ow = clamp((nx * Math.cos(c.heading) - nz * Math.sin(c.heading)) * push * 0.35, -4, 4); c.passed = c.age;
  }
  return {
    cars, step, hit, junctions,
    setDensity(k) { density = clamp(k, 0, 1.2); },
    clear() { for (let i = cars.length - 1; i >= 0; i--) remove(i); first = true; },
  };
}
