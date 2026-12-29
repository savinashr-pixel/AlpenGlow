// One stay in Valmora: owns physics, activities, world and HUD, and passes everything between them.
import * as map from '/shared/roam/map.js';
import { createRoam } from '../../physics/roam.js';
import { createActivities } from '../../roam/index.js';
import { createRoamWorld } from '../../world/roam.js';
import * as ROAM_WORLD from '../../world/roam.js';
import { CARS, TAXI_CAR } from '/shared/catalog.js';
import { RoamHud } from './hud.js';
import { buildChart } from './chart.js';
import { STATIONS, stationMood } from './radio.js';

const SAVE_EVERY = 20;
const near = (a, b, r) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < r * r;
let chart = null;   // the land never changes, so the chart is drawn once per visit to the page

export class RoamSession {
  constructor(g, o = {}) {
    this.g = g; this.views = g.viewsOf(ROAM_WORLD); this.map = map; this.R = map.ROAM;
    const carId = o.carId || g.profile?.selectedCar || CARS[0].id, seed = o.seed ?? (Math.random() * 1e9) | 0;
    this.carId = carId; this.topSpeed = g.carStats(carId).topSpeed;
    this.roam = createRoam({ map, player: this.#carSpec(carId), seed });
    this.act = createActivities({ map, roam: this.roam, profile: g.profile, seed, difficulty: g.settings.difficulty });
    const sp = o.x != null ? { heading: 0, ...o } : (o.fresh ? null : g.profile?.roam?.lastPos) || null;
    if (sp) this.roam.teleport(sp.x, sp.z, sp.heading || 0);
    this.world = createRoamWorld({ renderer: g.renderer, map, roamState: this.roam.state, quality: g.settings.quality });
    try {
      this.world.resize(innerWidth, innerHeight);
      this.world.setCamera(this.views.includes(g.settings.camera) ? g.settings.camera : g.settings.camera === 'cockpit' ? 'hood' : 'chase');
      if (o.hour != null) this.world.setTimeOfDay?.(o.hour);
      if (o.weather) this.world.setWeather?.(o.weather);
      this.world.onLightning = () => { if (!this.paused) g.audio.thunder(); };
      chart ||= buildChart(map);
    } catch (e) { this.world.dispose(); throw e; }
    this.chart = chart;
    this.paused = false; this.ownCar = null; this.waypointName = null; this.nearMarkers = []; this.goal = null; this.prompt = null;
    this.saveT = SAVE_EVERY; this.slow = 0;
    this.station = STATIONS.some((s) => s.id === g.settings.radio) ? g.settings.radio : 'auto';
    this.#where();
    this.hud = new RoamHud(this);
    this.roam.step(0, { throttle: 0, brake: 0, steer: 0, nitro: false }); this.act.step(0);
    this.world.update(this.roam.state, 0.016, {});
  }
  #carSpec(id) { const g = this.g; return { carId: id, stats: g.carStats(id), color: g.carColor(id), name: g.profile?.name || 'You' }; }
  get player() { return this.roam.state.player; }
  get mood() { return stationMood(this.station, this.R.regions.find((r) => r.id === this.regionId)); }

  // ---------- frame ----------
  frame(dt) {
    if (!this.paused) this.step(dt);
    if (this.g.stage?.session !== this) return;
    this.world.update(this.roam.state, this.paused ? 0 : dt, {});
    this.world.render();
    if (!this.paused && this.g.ui.name === 'roam') this.hud.update(dt);
  }
  step(dt) {
    const g = this.g, o = g.override;
    this.roam.step(dt, o ? { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false, ...o } : g.input.read());
    const P = this.player;
    for (const e of this.roam.state.events) this.#physics(e, P);
    this.act.step(dt);
    const A = this.act.state;
    for (const e of A.events) {
      if (e.type === 'message') this.hud.message(e.text, e.kind);
      else if (e.type === 'sound') g.audio.roamSound(e.name);
      else if (e.type === 'result') this.#result(e);
      else if (e.type === 'goal') this.hud.goal(e, A.football);
    }
    if ((this.slow -= dt) <= 0) { this.slow = 0.2; this.#slowPass(A, P); }
    if (A.routeVersion !== this.routeV) { this.routeV = A.routeVersion; this.world.setRoute?.(A.route?.length > 1 ? A.route : null); }
    this.world.setFootball?.(A.football || null);
    this.world.setTaxi?.(A.taxi || null);
    this.world.setPursuit?.(A.pursuit || null);
    g.audio.siren(this.#sirenLevel(A.pursuit, P));
    this.routeLeft = A.routeLength ?? 0;
    this.prompt = A.prompts[0] || this.garagePrompt || null;
    const sum = A.taxi?.summary;
    if (sum && !this.summaryShown) { this.summaryShown = true; this.#hold('taxisummary', { summary: { ...sum }, reward: this.taxiReward }); }
    if ((this.saveT -= dt) <= 0) { this.saveT = SAVE_EVERY; this.savePos(); }
  }
  // How loud the nearest Warden siren is, 0..1, and on which side.
  #sirenLevel(q, P) {
    if (!q || q.phase !== 'running') return null;
    let best = null, bd = 260;
    for (const c of q.units) { if (!c.siren) continue; const d = c.isPlayer ? 40 : Math.hypot(c.x - P.pos.x, c.z - P.pos.z); if (d < bd) { bd = d; best = c; } }
    if (!best) return null;
    const side = best.isPlayer ? 0 : (-(best.x - P.pos.x) * Math.cos(P.heading) + (best.z - P.pos.z) * Math.sin(P.heading)) / Math.max(8, bd);
    return { gain: (1 - bd / 260) ** 1.6, pan: Math.max(-0.8, Math.min(0.8, side)) };
  }
  #physics(e, P) {
    this.g.audio.event(e, this.roam.state, { ...P, id: e.isPlayer ? e.carId : null });
    if (!e.isPlayer) return;
    if (e.type === 'stunt') this.hud.stunt(e);
    else if (e.type === 'shieldUsed') this.hud.message('Shield took the hit', 'good');
    if (e.type === 'driftBoost') this.hud.message(e.quality > 0.8 ? 'Perfect drift' : 'Drift boost', 'good');
    else if (e.type === 'water') { this.hud.message('Too deep. Back to the road.', 'bad'); this.g.audio.roamSound('splash'); }
  }
  // Things that need not run every frame.
  #slowPass(A, P) {
    this.world.setMarkers?.(A.markers);
    this.nearMarkers = A.markers.filter((m) => !['waypoint', 'taxi_drop', 'finish', 'checkpoint', 'suspect', 'warden', 'hidearea'].includes(m.type) && m.discovered !== false && near(m, P.pos, 700));
    this.goal = A.markers.find((m) => m.type === 'taxi_drop' || m.type === 'checkpoint') || A.markers.find((m) => m.type === 'finish') || (A.waypoint && { ...A.waypoint, type: 'waypoint' }) || null;
    if (!A.waypoint) this.waypointName = null;
    this.waypoint = A.waypoint ? { ...A.waypoint, name: this.waypointName } : null;
    const gar = !A.active && !A.taxi && !A.football && !A.pursuit && Math.abs(P.speed) < 14 && this.R.places.find((p) => p.kind === 'garage' && near(p, P.pos, 26));
    this.garagePrompt = gar ? { id: `garage:${gar.id}`, type: 'garage', title: gar.name, text: 'Change car' } : null;
    this.#where();
  }
  #where() {
    const p = this.player.pos, named = this.map.regionAt?.(p.x, p.z);
    let best = named || null, bd = Infinity;
    if (!named) for (const r of this.R.regions) { const d = Math.hypot(p.x - r.center.x, p.z - r.center.z) / r.radius; if (d < bd) { bd = d; best = r; } }
    if (best && best.id !== this.regionId) { this.regionId = best.id; this.regionName = best.name; if (this.station === 'auto' && this.g.stage?.session === this) this.g.audio.radio(this.mood); }
  }

  // ---------- results ----------
  #result(e) {
    const g = this.g, r = e.result;
    const reward = g.api.submitRoam(g.profile, r).then((a) => { if (a?.profile) { g.profile = a.profile; this.act.setProfile?.(a.profile); } return a; });
    if (r.type === 'taxi') { this.taxiReward = reward; return; }
    g.audio.ui(r.stars >= 1 || r.stars == null ? 'star' : 'ok');
    if (r.type === 'pursuit') this.#hold('pursuitresult', { event: { ...e }, reward, summary: this.act.state.pursuit?.summary && { ...this.act.state.pursuit.summary } });
    else if (r.type === 'football') this.#hold('footballresult', { event: { ...e }, reward, match: this.act.state.football && { teams: this.act.state.football.teams } });
    else if (r.type === 'race') this.#hold('roamresult', { event: { ...e }, reward });
    else this.hud.card({ title: e.title, heading: r.type === 'discover' ? 'Discovered' : null, type: r.type === 'discover' ? e.markerType || 'landmark' : r.type, stars: ['speedtrap', 'driftzone', 'jump'].includes(r.type) ? r.stars : null, lines: r.type === 'discover' ? [] : e.lines, reward });
    reward.then((a) => { for (const u of a?.rewards?.unlocks || []) this.hud.unlock(u); });
  }
  #hold(screen, params) { this.pause(null); this.g.ui.show(screen, params); }

  // ---------- controls ----------
  action(a) {
    const g = this.g;
    if (a === 'pause') this.pause('roampause');
    else if (a === 'camera') g.cycleCamera();
    else if (a === 'interact') this.accept();
    else if (a === 'map') this.pause('roammap');
    else if (a === 'photo') this.pause('roamphoto');
    else if (a === 'recover') { this.roam.recover(); this.hud.message('Back on the road'); }
    else if (a === 'radio') this.nextStation(1);
    else if (a === 'horn') g.audio.roamSound('horn');
    else if (a === 'taxi') { if (this.act.state.taxi) this.act.cancel(); else this.startTaxi(); }
  }
  accept() {
    const p = this.prompt;
    const A = this.act.state;
    if (!p || A.active || A.football || A.pursuit) return;
    if (['pursuit', 'police', 'hideout'].includes(p.type)) { this.chaseSide = p.side || (p.type === 'hideout' ? 'robber' : 'cop'); this.pause('pursuitsetup'); return; }
    if (p.type === 'football') { this.pause('footballsetup'); return; }
    if (p.id.startsWith('garage:')) { this.pause('roamcars'); return; }
    if (p.type === 'taxi') { this.startTaxi(); return; }
    this.begin(p.id);
  }
  begin(id) {
    const r = this.act.start(id);
    if (r?.ok === false) { this.hud.message('That cannot start right now', 'bad'); this.g.audio.ui('deny'); } else this.g.audio.ui('ok');
  }
  startFootball(o) {
    const r = this.act.start('football', { ...o });
    if (r?.ok === false) { this.hud.message('The match could not start', 'bad'); this.g.audio.ui('deny'); } else this.g.audio.ui('ok');
  }
  startPursuit(o) {
    const r = this.act.start('pursuit', { ...o });
    if (r?.ok === false) { this.hud.message('The chase could not start', 'bad'); this.g.audio.ui('deny'); return false; }
    this.g.audio.ui('ok'); return true;
  }
  // Ends whatever is running. A shift still pays: its result comes with the next step.
  stopActivity() { this.act.cancel(); if (!this.act.state.taxi) this.returnCar(); }
  // Hidden ways the driver has found, in Valmora.
  drawFound(cx, px) {
    const got = new Set(this.g.profile?.roam?.discovered || []);
    for (const q of this.R.secrets || []) { if (!got.has(q.id) && !got.has(`secret:${q.id}`)) continue; cx.beginPath(); q.points.forEach((p, i) => (i ? cx.lineTo(p.x, p.z) : cx.moveTo(p.x, p.z))); cx.setLineDash([5 * px, 5 * px]); cx.lineWidth = 3 * px; cx.strokeStyle = '#8fe388'; cx.stroke(); cx.setLineDash([]); }
  }
  // Marmot Cabs lends a cab for the shift; your own car comes back afterwards.
  startTaxi() {
    if (this.act.state.active || this.act.state.football || this.act.state.pursuit) { this.hud.message('Finish this first', 'bad'); return false; }
    this.summaryShown = false; this.taxiReward = null;
    if (this.g.car(this.carId).body !== 'cab') { this.ownCar = this.carId; this.setCar(TAXI_CAR); }
    const r = this.act.start('taxi');
    if (r?.ok === false) { this.returnCar(); this.hud.message('The shift could not start', 'bad'); return false; }
    this.g.audio.ui('ok');
    return true;
  }
  // Clears the summary and hands the cab back.
  endTaxi() { if (this.act.state.taxi) this.act.cancel(); this.returnCar(); }
  returnCar() { if (this.ownCar) { this.setCar(this.ownCar); this.ownCar = null; } }
  setCar(id) { this.carId = id; this.topSpeed = this.g.carStats(id).topSpeed; this.roam.setCar(this.#carSpec(id)); }
  setWaypoint(x, z, name) {
    if (x == null) this.act.setWaypoint(null); else this.act.setWaypoint(x, z);
    this.waypointName = name || null; this.slow = 0;
  }
  travel(place) {
    if (this.act.state.active || this.act.state.taxi || this.act.state.football || this.act.state.pursuit) return false;
    const n = this.#nearestRoad(place.x, place.z);
    this.roam.teleport(n.x, n.z, n.heading); this.slow = 0;
    return true;
  }
  #nearestRoad(x, z) {
    let b = null, bd = Infinity;
    for (const r of this.R.roads) for (let i = 0; i < r.points.length; i++) {
      const p = r.points[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d >= bd) continue;
      bd = d; const a = r.points[i + 1] ? p : r.points[i - 1], q = r.points[i + 1] || p, h = Math.atan2(q.x - a.x, q.z - a.z), side = r.oneWay ? 0 : r.width * 0.22;
      b = { x: p.x - Math.cos(h) * side, z: p.z + Math.sin(h) * side, heading: h };   // right-hand lane
    }
    return b || { x, z, heading: 0 };
  }
  nextStation(d) { const i = STATIONS.findIndex((s) => s.id === this.station); this.setStation(STATIONS[(i + d + STATIONS.length) % STATIONS.length].id); }
  setStation(id) { this.station = id; this.g.applySettings({ radio: id }, true); this.g.audio.radio(this.mood); this.hud.radio(STATIONS.find((x) => x.id === id).name); }

  // ---------- life ----------
  pause(screen) { this.paused = true; this.g.audio.setPaused(true); if (screen) return this.g.ui.show(screen); }
  resume() { this.paused = false; this.g.audio.setPaused(false); this.g.last = performance.now(); return this.g.ui.show('roam'); }
  savePos() {
    const P = this.player; if (P.airborne || P.inWater) return;
    const r = (v, k) => Math.round(v * k) / k, lastPos = { x: r(P.pos.x, 10), z: r(P.pos.z, 10), heading: r(P.heading, 1000) };
    this.g.api.saveSettings(this.g.profile, { roam: { lastPos } }).then((p) => { if (p) this.g.profile = p; }).catch(() => {});
  }
  quit() {
    // Leaving mid-shift still pays what was earned: cancel() reports the shift on the next step.
    if (this.act.state.taxi && !this.act.state.taxi.summary) { this.act.cancel(); this.act.step(0); for (const e of this.act.state.events) if (e.type === 'result') this.#result(e); }
    this.savePos(); this.paused = true;
  }
  // The shape the race audio engine understands.
  get audioState() { return { phase: 'racing', cars: [this.player, ...(this.roam.state.traffic || [])] }; }
  dispose() { this.act.dispose?.(); this.world.dispose(); this.hud.root.remove(); }
}
