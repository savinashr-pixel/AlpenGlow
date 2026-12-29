// Things you do while just driving: speed traps, drift zones, jumps, barrel rolls, collectibles and discoveries.
import { finishRoute, createTracker } from './navigation.js';
import { speedProfile, driverSpec } from './pace.js';
import { CARS, RULES } from '../../../shared/catalog.js';
import { clamp, starsFor } from './util.js';

/** A sound, ordinary car: the middle of the second tier. */
const REF = (() => { const l = CARS.filter((c) => c.tier === 2 && !c.special), mean = (k) => l.reduce((s, c) => s + c.stats[k], 0) / l.length; return { topSpeed: mean('topSpeed'), accel: mean('accel'), grip: mean('grip') }; })();
// Places where the road does not allow the usual distances.
const SHORT = { 'jp-press': [12, 16, 20], 'jr-stn': [16, 26, 35], 'jr-ice3': [13, 22, 30], 'jr-dust': [12, 17, 22] };
const round5 = (x) => Math.round(x / 5) * 5;
const kmh = (v) => `${Math.round(v * 3.6)} km/h`, metres = (v) => `${(+v).toFixed(1)} m`, points = (v) => String(Math.round(v));

/** Part of a road as a route: from the site, `before` metres back and `after` metres on, in the site's direction. */
export function stretch(net, site, before, after) {
  const q = net.nearest(site.x, site.z, 60, {}); if (!q) return null;
  const road = net.roads.get(site.roadId) || q.edge.road, P = road.points; let k = 0, bd = Infinity;
  P.forEach((p, i) => { const d = (p.x - site.x) ** 2 + (p.z - site.z) ** 2; if (d < bd) { bd = d; k = i; } });
  const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], step = Math.sin(site.heading ?? 0) * (b.x - a.x) + Math.cos(site.heading ?? 0) * (b.z - a.z) >= 0 ? 1 : -1;
  const walk = (dir, len) => { const out = []; let i = k, d = 0; while (d < len && P[i + dir]) { d += Math.hypot(P[i + dir].x - P[i].x, P[i + dir].z - P[i].z); i += dir; out.push(P[i]); } return out; };
  const pts = [...walk(-step, before).reverse(), P[k], ...walk(step, after)];
  if (pts.length < 2) return null;
  const at = pts.indexOf(P[k]), r = finishRoute(pts.map((p) => ({ x: p.x, y: p.y, z: p.z }))); r.at = r.cum[at]; r.width = road.width; r.road = road;
  return r;
}

export function createSites({ map, net }) {
  const { ROAM } = map, traps = [], zones = [], jumps = [], finds = [], defs = new Map();
  for (const s of ROAM.sites) {
    if (s.type === 'speedtrap') {
      // Target: what the reference car reaches here, coming from the better side.
      let ref = 0;
      for (const h of [s.heading, s.heading + Math.PI]) {
        const r = stretch(net, { ...s, heading: h }, 700, 60); if (!r) continue;
        const p = speedProfile(r, driverSpec(REF), { surfaceAt: map.surfaceAt, v0: 15 }); let i = 0; while (i < r.cum.length - 1 && r.cum[i] < r.at) i++;
        ref = Math.max(ref, p.v[i]);
      }
      const targets = s.targets || [0.65, 0.84, 1.02].map((k) => round5((ref || 45) * k * 3.6) / 3.6), road = net.roads.get(s.roadId) || net.nearest(s.x, s.z, 60, {})?.edge.road;
      traps.push({ s, targets, w: (road?.width ?? 12) / 2 + 4, side: 0, near: false, fx: Math.sin(s.heading), fz: Math.cos(s.heading) }); defs.set(s.id, { targets, unit: 'm/s' });
    } else if (s.type === 'driftzone') {
      const r = stretch(net, s, 0, s.length || 400); if (!r) continue;
      // How much of the zone can sensibly be driven sideways depends on how much it bends.
      let bend = 0; for (let i = 1; i < r.points.length - 1; i++) { const a = r.points[i - 1], b = r.points[i], c = r.points[i + 1]; bend += Math.abs(Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z))); }
      const full = r.length * 10 * clamp(0.1 + bend * 13 / r.length, 0.1, 0.75), targets = s.targets || [0.6, 2, 4.5].map((k) => Math.max(50, Math.round(full * k / 50) * 50));
      zones.push({ s, r, targets, back: Object.assign(finishRoute([...r.points].reverse()), { width: r.width }) }); defs.set(s.id, { targets, unit: 'pts' });
    } else if (s.type === 'jump') {
      const targets = s.targets || SHORT[s.id] || (s.twist ? [14, 26, 36] : s.rampId ? [18, 29, 39] : [14, 25, 33]);
      jumps.push({ s, targets, fx: Math.sin(s.heading), fz: Math.cos(s.heading) }); defs.set(s.id, { targets, unit: 'm' });
    } else if (s.type === 'collectible') finds.push(s);
  }
  const got = new Set(), found = new Set(), best = new Map(), stars = new Map();
  function setProfile(p) {
    const r = p?.roam; if (!r) return;
    for (const id of r.collectibles || []) got.add(id);
    for (const id of r.discovered || []) found.add(id);
    for (const [id, v] of Object.entries(r.sites || {})) { if ((v.rules ?? 1) >= RULES) best.set(id, v.best);        // older bests are kept by the server but not compared with
      stars.set(id, Math.max(stars.get(id) || 0, v.stars || 0)); }
  }

  let zone = null, flight = null, roll = null, onRoad = null, onRoadT = 0, slow = 0, lastX = null, lastZ = 0;
  const q = {}, regionAt = map.regionAt;
  /** One finished try at a site. Only a new best is reported as a result, so repeating a site earns nothing. fmt shows a score. */
  function score(def, type, value, targets, fmt, label, lines, emit, cap = 3, details = {}) {
    const n = Math.min(cap, starsFor(value + 1e-6, targets)), old = best.get(def.id), was = stars.get(def.id) || 0;
    if (old == null || value > old * 1.01 + 0.01 || n > was) {
      best.set(def.id, Math.max(value, old ?? 0)); stars.set(def.id, Math.max(n, was));
      const next = targets.find((t) => value < t);
      emit.result({ type, id: def.id, score: Math.round(value * 100) / 100, stars: n, details }, def.name, [[label, fmt(value)], ...lines, ...(old != null ? [['Best before', fmt(old)]] : []), ...(next ? [['Next star', fmt(next)]] : [])]);
    } else emit.message(`${def.name}: ${fmt(value)}`, 'info');
    return n;
  }

  /** Drift zone in progress, in the shape the HUD reads. */
  const live = { id: '', type: 'driftzone', title: '', phase: 'running', score: 0, unit: 'pts', distanceLeft: 0, targets: null, stars: 0, combo: 0 };

  /** mode: 'free' (all counts), 'taxi' (tricks go to the fare instead), 'off'. Returns the running drift zone or null. */
  function step(dt, P, physics, mode, emit, trick) {
    const x = P.pos.x, z = P.pos.z, dir = P.course ?? P.heading, fx = Math.sin(dir), fz = Math.cos(dir), sp = Math.abs(P.speed);
    if (lastX != null && (x - lastX) ** 2 + (z - lastZ) ** 2 > 900) { flight = roll = zone = null; for (const t of traps) t.near = false; }   // teleport
    lastX = x; lastZ = z;
    if (mode === 'off') { zone = flight = null; return null; }

    for (const t of traps) {
      const dx = x - t.s.x, dz = z - t.s.z;
      if (dx * dx + dz * dz > 6400) { t.near = false; continue; }
      const side = dx * t.fx + dz * t.fz >= 0 ? 1 : -1, off = Math.abs(-dx * t.fz + dz * t.fx);
      if (t.near && side !== t.side && off < t.w && sp > 8) {
        emit.sound('speedtrap');
        if (mode === 'free') score(t.s, 'speedtrap', sp, t.targets, kmh, 'Speed', [], emit); else trick?.('trap', sp);
      }
      t.near = true; t.side = side;
    }

    // Jumps. A flight belongs to the ramp it left from.
    for (const e of physics) {
      if (e.type === 'reset') flight = roll = zone = null;
      else if (e.type === 'ramp') { const j = jumps.find((o) => o.s.id === e.siteId || (o.s.rampId && o.s.rampId === e.siteId)); if (j) flight = { j, t: 0 }; }
      else if (e.type === 'stunt' && e.kind === 'roll') roll = { clean: e.clean !== false, t: 0.6 };
    }
    if (P.airborne && !flight) {
      flight = { j: null, t: 0 };
      for (const j of jumps) {
        const dx = x - j.s.x, dz = z - j.s.z, along = dx * j.fx + dz * j.fz, face = fx * j.fx + fz * j.fz;
        if (dx * dx + dz * dz < 45 * 45 && Math.abs(-dx * j.fz + dz * j.fx) < 11 && (j.s.twist ? face > 0.5 : Math.abs(face) > 0.5) && along * Math.sign(face) > -8) flight.j = j;
      }
    }
    let landed = false;
    for (const e of physics) {
      if (e.type !== 'land') continue;
      landed = true; const j = flight?.j;
      if (j && mode === 'free' && e.distance > 5) {
        const d = Math.round(e.distance * 10) / 10;
        if (!j.s.twist) score(j.s, 'jump', d, j.targets, metres, 'Distance', [['Air time', `${e.airTime.toFixed(1)} s`]], emit);
        else if (roll) score(j.s, 'jump', d, j.targets, metres, 'Distance', [['Barrel roll', roll.clean ? 'Clean' : 'Rough landing']], emit, roll.clean ? 3 : 0, { roll: true, clean: roll.clean });
        else emit.message(`${j.s.name}: no roll`, 'info');
      }
      if (e.airTime > 0.45) trick?.(roll ? 'roll' : 'jump', e.airTime);
    }
    if (landed) flight = roll = null;
    else if (flight && !P.airborne && (flight.t += dt) > 0.6) flight = null;
    if (roll && (roll.t -= dt) < 0) roll = null;

    // Drift zones run from either end. Points come only from road not covered yet, so circling earns nothing.
    if (mode !== 'free') zone = null;
    else if (!zone) {
      for (const o of zones) for (const r of [o.r, o.back]) {
        const p = r.points[0]; if (zone || (x - p.x) ** 2 + (z - p.z) ** 2 > 900) continue;
        const p1 = r.points[Math.min(r.points.length - 1, 2)], l = Math.hypot(p1.x - p.x, p1.z - p.z), dx = (p1.x - p.x) / l, dz = (p1.z - p.z) / l;
        const a = (x - p.x) * dx + (z - p.z) * dz, b = Math.abs(-(x - p.x) * dz + (z - p.z) * dx);
        if (a > 0 && a < 14 && b < r.width / 2 + 3 && sp > 9 && fx * dx + fz * dz > 0.4) { zone = { o, r, t: createTracker(r), far: 0, pts: 0, away: 0, hold: 0, grace: 0 }; emit.message(`${o.s.name}: slide!`, 'info'); }
      }
    } else {
      const Z = zone; Z.t.update(x, z, 60, 90);
      const fresh = Math.min(sp * dt * 1.6, Math.max(0, Z.t.s - Z.far)); Z.far = Math.max(Z.far, Z.t.s);
      if (P.drifting && Z.t.off < Z.r.width / 2 + 2) { Z.hold += dt; Z.grace = 0.7; Z.pts += fresh * 10 * (1 + Math.min(2, Z.hold * 0.6)); } else if ((Z.grace -= dt) <= 0) Z.hold = 0;
      Z.away = Z.t.off > Z.r.width / 2 + 8 || sp < 2 ? Z.away + dt : 0;
      if (Z.t.left < 3) {
        if (Z.pts >= Z.o.targets[0] * 0.25) score(Z.o.s, 'driftzone', Math.round(Z.pts), Z.o.targets, points, 'Points', [], emit); else emit.message('Slide more: brake while you turn', 'info');
        zone = null;
      } else if (Z.away > 3 || (Z.t.s < 2 && Z.far > 25)) { emit.message('Left the drift zone', 'bad'); zone = null; }
    }

    // Finds and discoveries do not need checking every frame.
    if ((slow -= dt) <= 0) {
      slow = 0.1;
      for (const f of finds) if (!got.has(f.id) && Math.abs(f.x - x) < 7 && Math.abs(f.z - z) < 7 && P.pos.y - map.heightAt(f.x, f.z) < 6) {
        got.add(f.id); emit.sound('collect');
        emit.result({ type: 'collectible', id: f.id, score: 1, stars: 0, details: {} }, f.name, [['Found', `${finds.filter((o) => got.has(o.id)).length} of ${finds.length}`]], 'collectible');
      }
      const see = (id, name, kind, what) => { if (found.has(id)) return; found.add(id); emit.sound('discover'); emit.result({ type: 'discover', id, score: 1, stars: 0, details: {} }, name, [[what, 'Discovered']], kind); };
      for (const p of ROAM.places) if ((p.x - x) ** 2 + (p.z - z) ** 2 < 45 * 45) see(`place:${p.id}`, p.name, p.kind, 'Place');
      for (const o of ROAM.secrets || []) { if (found.has(`secret:${o.id}`)) continue; const P1 = o.points, n = P1.length; for (let i = Math.floor(n * 0.35); i < n * 0.65; i++) if (Math.abs(P1[i].x - x) < 7 && Math.abs(P1[i].z - z) < 7) { see(`secret:${o.id}`, o.name, 'landmark', 'Secret way'); break; } }
      let reg = regionAt ? regionAt(x, z) : null;
      if (!regionAt) { let bd = 1; for (const r of ROAM.regions) { const d = Math.hypot(x - r.center.x, z - r.center.z) / r.radius; if (d < bd) { bd = d; reg = r; } } }
      if (reg) see(`region:${reg.id}`, reg.name, 'landmark', 'Region');
      const near = net.nearest(x, z, 12, q), rid = near && near.dist < near.edge.width / 2 + 1 ? near.edge.roadId : null;
      if (rid && rid === onRoad) { if ((onRoadT += 0.1) > 1.5) see(`road:${rid}`, net.roads.get(rid).name, 'landmark', 'Road'); } else { onRoad = rid; onRoadT = 0; }
    }
    if (!zone) return null;
    live.id = zone.o.s.id; live.title = zone.o.s.name; live.score = Math.round(zone.pts); live.distanceLeft = zone.t.left; live.targets = zone.o.targets; live.stars = starsFor(zone.pts, zone.o.targets); live.combo = zone.hold > 0 ? 1 + Math.floor(Math.min(2, zone.hold * 0.6)) : 0;
    return live;
  }
  return { step, setProfile, defs, got, found, stars, best, traps, zones, jumps, finds, cancel() { zone = null; } };
}
