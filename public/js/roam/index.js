// Everything there is to do in Valmora, behind one object. State shapes: docs/status/roam.md. No DOM, no three.js.
import { createNetwork } from './network.js';
import { createNavigator, createTracker } from './navigation.js';
import { buildLanes, createTraffic } from './traffic.js';
import { createSites } from './sites.js';
import { createStreetRace, racePlan } from './streetrace.js';
import { createTaxi } from './taxi.js';
import { createFootball } from './football.js';
import { createPursuit } from './pursuit.js';
import { CARS, RULES } from '../../../shared/catalog.js';
import { hash } from './util.js';

const RESULT_GAP = 1.2;                                                     // seconds between small result cards
const shared = new WeakMap();                                               // the road graph is the same for every visit
function roadsOf(map) {
  let r = shared.get(map.ROAM);
  if (!r) { const net = createNetwork(map); r = { net, nav: createNavigator(net), lanes: buildLanes(net) }; shared.set(map.ROAM, r); }
  return r;
}

/** The player's car as it drives now, upgrades included. */
const liveStats = (c) => (c && c.top && c.accel ? { topSpeed: c.top, accel: c.accel / 0.8, handling: c.handling, grip: c.gripS, nitro: c.nitroDur } : null);

export function createActivities({ map, roam, profile, seed = 1, difficulty = 'normal', traffic: trafficMax } = {}) {
  const { net, nav, lanes } = roadsOf(map), { ROAM } = map, sites = createSites({ map, net }), byId = new Map(ROAM.sites.map((s) => [s.id, s]));
  const traffic = createTraffic({ net, map, seed, lanes, ...(trafficMax != null ? { max: trafficMax } : {}) }), plans = new Map();
  const pitch = ROAM.sites.find((s) => s.type === 'football' && s.arena) || null;
  const state = { time: 0, events: [], prompts: [], active: null, markers: [], route: [], routeVersion: 0, routeLength: 0, waypoint: null, taxi: null, football: null, pursuit: null };
  const queue = [], small = [], none = [], all = [], prompt = {}; let race = null, taxi = null, match = null, chase = null, serial = 0, smallT = 0, path = null, goal = null, reroute = 0, lookT = 0, markT = 0, showing = '';
  sites.setProfile(profile);

  const emit = {
    event: (e) => state.events.push(e), message: (text, kind = 'info') => state.events.push({ type: 'message', text, kind }), sound: (name) => state.events.push({ type: 'sound', name }),
    result(result, title, lines, markerType) {
      result.rules = RULES;                                                 // driven under the speed limit
      result.resultId = `${result.type}-${(hash(`${seed}:${ROAM.id}`) + Math.floor(state.time * 1000)).toString(36)}-${++serial}-${nonce}`;
      const e = { type: 'result', result, title, lines, ...(markerType ? { markerType } : {}) };
      if (result.type === 'discover' || result.type === 'collectible') small.push(e); else state.events.push(e);
    },
    route(to) { goal = to; reroute = 0; if (!to) clearRoute(); },
    left: () => (path ? path.t.left : null),
  };
  // Result ids must differ between visits that share a seed; the simulation itself never reads this.
  const nonce = Math.floor((globalThis.performance?.timeOrigin ?? 0) + (globalThis.performance?.now?.() ?? 0)).toString(36);

  function clearRoute() { if (path || state.route.length) { path = null; state.route = []; state.routeLength = 0; state.routeVersion++; } }
  function setPath(r) { path = { r, t: createTracker(r) }; state.route = r.points; state.routeLength = r.length; state.routeVersion++; }
  /** Keeps the guide line leading to the goal; finds a new way when the player has left it. */
  function guide(dt, P) {
    if (race) { state.routeLength = race.state.distanceLeft; return; }
    const to = match || chase ? null : goal || state.waypoint;
    if (!to) { if (path) clearRoute(); return; }
    reroute -= dt;
    if (path) { path.t.update(P.pos.x, P.pos.z); state.routeLength = path.t.left; }
    if ((!path || path.to !== to || path.t.off > 28) && reroute <= 0) {
      reroute = 1; const r = nav.route(P.pos, to, { heading: P.heading });
      if (r) { setPath(r); path.to = to; } else clearRoute();
    }
    if (!goal && state.waypoint && Math.hypot(P.pos.x - to.x, P.pos.z - to.z) < 22) { state.waypoint = null; clearRoute(); emit.sound('ok'); emit.message('You have arrived', 'good'); }
  }

  function planFor(site) { let p = plans.get(site.id); if (p === undefined) { p = racePlan({ net, nav, map, site }); plans.set(site.id, p); } return p; }

  function start(id, opts = {}) {
    if (race || match || taxi || chase) return { ok: false, error: 'busy' };
    const P = roam.state.player, me = { carId: P.carId, stats: liveStats(roam.vehicle?.c) ?? CARS.find((c) => c.id === P.carId)?.stats, color: P.color }, level = opts.difficulty || difficulty;
    sites.cancel(); state.active = null;
    if (id === 'taxi') { goal = null; clearRoute(); taxi = createTaxi({ map, nav, profile, difficulty: level, seed: seed + ++serial }); state.taxi = taxi.state; emit2(() => emit.message('Meter on. Find a passenger.', 'big')); showing = ''; return { ok: true }; }
    if (id === 'pursuit' || byId.get(id)?.type === 'pursuit') {
      const at = byId.get(opts.siteId) || byId.get(id), side = opts.side || at?.side || 'robber', far = (s) => Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
      const spot = at?.side === side ? at : ROAM.sites.filter((s) => s.type === 'pursuit' && s.side === side).sort((a, b) => far(a) - far(b))[0] || null;
      goal = null; clearRoute(); traffic.clear(); traffic.setDensity(0.55);
      chase = createPursuit({ map, net, nav, roam, traffic, site: spot, side, count: opts.count, difficulty: level, player: me, seed: seed + ++serial }); state.pursuit = chase.state; showing = ''; return { ok: true };
    }
    const site = id === 'football' ? pitch : byId.get(id);
    if (!site) return { ok: false, error: 'unknown' };
    if (site.type === 'football') {
      match = createFootball({ map, roam, site, size: opts.size, difficulty: level, team: opts.team, player: me, seed: seed + ++serial }); state.football = match.state; clearRoute(); showing = ''; return { ok: true };
    }
    if (site.type !== 'race') return { ok: false, error: 'not_startable' };
    const plan = planFor(site); if (!plan) return { ok: false, error: 'no_route' };
    traffic.clear(); traffic.setDensity(0);                                 // the road is closed for the event
    race = createStreetRace({ map, roam, site, plan, player: me, difficulty: level, seed: seed + ++serial }); state.active = race.state; setPath(plan.route); showing = '';
    return { ok: true };
  }
  /** Runs fn so that what it emits shows up in the next step, not in the list the caller is reading now. */
  function emit2(fn) { const keep = state.events; state.events = queue; try { fn(); } finally { state.events = keep; } }
  function endRace() { race = null; state.active = null; clearRoute(); traffic.setDensity(1); showing = ''; }
  function endChase() { chase?.dispose(); chase = null; state.pursuit = null; traffic.setDensity(1); showing = ''; }
  function endMatch() { match?.dispose(); match = null; state.football = null; showing = ''; }
  function cancel() {
    if (race) { endRace(); emit2(() => emit.message('Race left', 'info')); }
    else if (match) endMatch();
    else if (chase) endChase();
    else if (taxi) { if (taxi.state.phase === 'summary') { taxi = null; state.taxi = null; goal = null; showing = ''; } else emit2(() => taxi.end(emit)); }
    else sites.cancel();
  }

  function prompts(P) {
    state.prompts.length = 0; if (race || match || taxi || chase || state.active || Math.abs(P.speed) > 14) return;
    const put = (id, type, title, text, stars) => { prompt.id = id; prompt.type = type; prompt.title = title; prompt.text = text; prompt.stars = stars; state.prompts.push(prompt); };
    const within = (o, r) => Math.abs(o.x - P.pos.x) < r && Math.abs(o.z - P.pos.z) < r;
    if (pitch && (within(pitch.gate || pitch, 26))) return put('football', 'football', pitch.name, 'Car football, 1v1 to 3v3', sites.stars.get(pitch.id) || 0);
    for (const s of ROAM.sites) if (s.type === 'pursuit' && within(s, 24)) return put(s.id, s.side === 'cop' ? 'police' : 'hideout', s.name, s.side === 'cop' ? 'Cops and Robbers: chase the Magpies' : 'Cops and Robbers: outrun the Wardens', sites.stars.get(`pursuit-${s.side}`) || sites.stars.get(s.id) || 0);
    for (const s of ROAM.sites) if (s.type === 'race' && within(s, 24)) { const p = planFor(s); if (p) return put(s.id, 'race', s.name, `${s.format === 'circuit' ? (p.laps > 1 ? `Circuit, ${p.laps} laps` : 'Circuit') : 'Sprint'}, ${(p.finish / 1000).toFixed(1)} km, 5 rivals`, sites.stars.get(s.id) || 0); }
    if (Math.abs(P.speed) < 4) for (const s of ROAM.taxiStops) if (within(s, 12)) return put('taxi', 'taxi', 'Marmot Cabs', `Start a shift at ${s.name}`);
  }
  function markers() {
    const out = []; markT = 0.5;
    if (race) race.markers(out);
    else if (chase) { chase.markers(out); markT = 0.1; }
    else if (taxi) { taxi.markers(out); showing = taxi.state.phase + taxi.state.fares + taxi.state.lost; }
    if (!race && !match && !taxi && !chase) {
      for (const s of ROAM.sites) {
        if (s.type === 'collectible') { if (!sites.got.has(s.id)) out.push({ id: s.id, type: 'collectible', x: s.x, z: s.z, name: s.name, discovered: false }); continue; }
        if (s.type === 'pad' || s.type === 'ramp') continue;
        const at = s.gate || s; out.push({ id: s.id, type: s.type, x: at.x, z: at.z, name: s.name, heading: s.heading, ...(s.side ? { side: s.side } : {}), stars: sites.stars.get(s.id) || 0, ...(s.twist ? { twist: s.twist } : {}) });
      }
      for (const p of ROAM.places) out.push({ id: p.id, type: p.kind, x: p.x, z: p.z, name: p.name, discovered: sites.found.has(`place:${p.id}`) });
    }
    if (state.waypoint && !race && !match) out.push({ id: 'waypoint', type: 'waypoint', x: state.waypoint.x, z: state.waypoint.z, name: 'Waypoint' });
    state.markers = out;
  }

  function step(dt) {
    dt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
    const P = roam.state.player, physics = roam.state.events, ev = state.events; ev.length = 0; if (queue.length) { ev.push(...queue); queue.length = 0; }
    state.time += dt;
    for (const e of physics) if (e.type === 'collision' && e.otherId) { traffic.hit(e, P); race?.hit(e); }
    if (chase) {
      traffic.step(dt, P, chase.cars, ev); chase.step(dt, P, physics, emit); all.length = 0; for (const c of chase.cars) all.push(c); for (const c of traffic.cars) all.push(c); roam.setTraffic(all);
    } else if (match) {
      match.step(dt, P, physics, emit); roam.setTraffic(match.traffic);
    } else {
      const before = ev.length; traffic.step(dt, P, race ? race.cars : none, ev);
      let near = 0; for (let i = before; i < ev.length; i++) if (ev[i].type === 'nearmiss') near++;
      if (race) {
        all.length = 0; for (const c of race.cars) all.push(c); for (const c of traffic.cars) all.push(c); roam.setTraffic(all);
        const gate = race.state.checkpoint[0], end = race.step(dt, P, emit); if (race.state.checkpoint[0] !== gate) markT = 0;
        if (end) { const site = byId.get(race.state.id); if (end.result) emit.result(end.result, site.name, end.lines); if (end.result) sites.stars.set(site.id, Math.max(sites.stars.get(site.id) || 0, end.result.stars)); endRace(); markT = 0; }
      } else {
        roam.setTraffic(traffic.cars);
        const zone = sites.step(dt, P, physics, taxi ? 'taxi' : 'free', emit, taxi && taxi.state.fare ? taxi.trick : null); state.active = taxi ? null : zone;
        if (taxi) { taxi.step(dt, P, physics, near, emit); if (taxi.state.phase + taxi.state.fares + taxi.state.lost !== showing) markT = 0; }
      }
    }
    // Finds and places are announced one at a time.
    smallT -= dt; if (small.length && smallT <= 0 && !race && !match && !chase) { ev.push(small.shift()); smallT = RESULT_GAP; }
    guide(dt, P);
    if ((lookT -= dt) <= 0) { lookT = 0.1; prompts(P); }
    if ((markT -= dt) <= 0) markers();
    return state;
  }

  return {
    state, step, start, cancel, net, nav, traffic, sites,
    setWaypoint(x, z) { state.waypoint = x == null || !Number.isFinite(x) || !Number.isFinite(z) ? null : { x, z }; reroute = markT = 0; if (!goal && !race) clearRoute(); },
    setProfile(p) { profile = p; sites.setProfile(p); }, setDifficulty(id) { difficulty = id; },
    get race() { return race; }, get taxi() { return taxi; }, get match() { return match; }, get chase() { return chase; },
    dispose() { endMatch(); endChase(); race = null; taxi = null; traffic.clear(); roam.setTraffic([]); },
  };
}
