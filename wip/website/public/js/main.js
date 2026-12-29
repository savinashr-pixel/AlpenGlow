// App shell: renderer, frame loop, race lifecycle, backdrops. Screens live in ui/, sound in audio/.
import * as THREE from 'three';
import { TRACKS } from '/shared/tracks.js';
import { buildTrack } from '/shared/track.js';
import { CARS, MODES, CUPS, RELAY_LOANERS, effectiveStats } from '/shared/catalog.js';
import { createRace } from './physics/race.js';
import { createWorld } from './world/index.js';
import * as RACE_WORLD from './world/index.js';
import { Input } from './input.js';
import { Api } from './api.js';
import { WebApi } from './api-web.js';
import { UI } from './ui/ui.js';
import { Hud } from './ui/hud.js';
import { AudioEngine } from './audio/audio.js';

export const DEFAULT_SETTINGS = {
  master: 0.8, music: 0.6, sfx: 0.85, quality: 'high', camera: 'chase', units: 'kmh',
  difficulty: 'normal', autoThrottle: false, keys: null, radio: 'auto', relayCars: '',
};
// The website build marks its page with this tag: then there is no server and saves stay in the browser.
export const WEB = document.querySelector('meta[name="agp-build"]')?.content === 'web';
const CAMERAS = ['chase', 'close', 'hood', 'cockpit', 'cinematic'];
// The view from the driver's seat is offered only where the world module says it can draw it.
const OLD_VIEWS = CAMERAS.filter((c) => c !== 'cockpit'), viewsOf = (mod) => (Array.isArray(mod.CAMERAS) ? CAMERAS.filter((c) => mod.CAMERAS.includes(c)) : OLD_VIEWS);
export const cameraFor = (want, views) => (views.includes(want) ? want : want === 'cockpit' ? 'hood' : 'chase');
const DPR = { low: 1, medium: 1.5, high: 2 };
const GHOST_DT = 0.1;
const nextFrame = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 120); });

export class Game {
  constructor() {
    this.canvas = document.getElementById('gl');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x120c34, 1);
    this.web = WEB; this.api = WEB ? new WebApi() : new Api();
    if (WEB) this.api.onTrouble = () => this.ui?.toast('This browser keeps no saves. Export your save before you leave.');
    this.api.onSync = (p) => { if (p && this.profile) this.profile = p; if (!WEB) this.ui.toast('Back online: progress saved'); };
    this.api.onStatus = (off) => { document.body.classList.toggle('offline', off); };
    this.input = new Input();
    this.audio = new AudioEngine();
    this.defaults = DEFAULT_SETTINGS; this.settings = { ...DEFAULT_SETTINGS };
    this.profile = null;
    this.stage = null;        // live 3D: { kind:'race'|'attract'|'garage'|'roam'|'spent', race?, world?, garage?, track?, session? }
    this.paused = false;
    this.cup = null;          // running cup: { id, index, results: [] }
    this.override = null;     // test hook input
    this.trackCache = new Map();
    this.token = 0;
    this.last = performance.now();
    this.ui = new UI(this, document.getElementById('ui'));
    this.hud = new Hud(this, document.getElementById('hud'));
    this.input.onAction = (a) => this.#action(a);
    this.input.onGesture = () => this.audio.unlock();
    addEventListener('resize', () => this.resize());
    const blur = () => { if (this.ui.name === 'race' && !this.override && !this.finishing) this.pause(); else if (this.ui.name === 'roam' && !this.override) this.session?.action('pause'); };
    addEventListener('blur', blur);
    document.addEventListener('visibilitychange', () => { this.audio.setHidden(document.hidden); if (document.hidden) blur(); });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ui.toast('Graphics were reset. Reload the page to continue.'); });
  }

  async boot() {
    this.resize();
    this.profile = await this.api.load();
    const q = new URLSearchParams(location.search);
    const auto = q.get('autostart');
    if (auto && !this.profile) this.profile = await this.api.create('Guest');
    this.applySettings({ ...DEFAULT_SETTINGS, ...(this.profile?.settings || {}) });
    requestAnimationFrame((t) => this.#frame(t));
    if (auto) {
      const id = TRACKS.some((t) => t.id === auto) ? auto : TRACKS[0].id;
      await this.startRace({ trackId: id, mode: q.get('mode') || 'quickrace', difficulty: q.get('difficulty') || undefined, carId: q.get('car') || undefined, laps: +q.get('laps') || undefined });
    } else if (q.has('roam')) {
      if (!this.profile) this.profile = await this.api.create('Guest');
      await this.startRoam({ carId: q.get('car') || undefined, hour: q.has('hour') ? +q.get('hour') : undefined, weather: q.get('weather') || undefined, ...(q.has('x') && q.has('z') ? { x: +q.get('x'), z: +q.get('z') } : {}) }).catch(() => {});
    } else await this.ui.show('title');
    document.getElementById('loading').classList.add('gone');
  }

  // ---------- settings ----------
  applySettings(patch, save = false) {
    Object.assign(this.settings, patch);
    const s = this.settings;
    this.input.setKeys(s.keys);
    this.input.autoThrottle = !!s.autoThrottle;
    this.audio.setVolumes(s);
    if (!CAMERAS.includes(s.camera)) s.camera = 'chase';
    if ('camera' in patch) { const v = cameraFor(s.camera, this.views); if (this.stage?.kind === 'race') this.stage.world.setCamera(v); else this.session?.world.setCamera(v); this.#markView(); }
    if ('quality' in patch) this.resize();
    if (save) this.saveSettings();
  }
  saveSettings() {
    clearTimeout(this.saveT);
    this.saveT = setTimeout(async () => { const p = await this.api.saveSettings(this.profile, { settings: { ...this.settings } }); if (p) this.profile = p; }, 350);
  }
  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, DPR[this.settings.quality] || 1.5) * (this.scale || 1));
    this.renderer.setSize(w, h, false);
    this.stage?.world?.resize(w, h);
    this.session?.world.resize(w, h);
    this.stage?.garage?.resize(w, h);
  }

  // ---------- helpers ----------
  get views() { return this.session ? this.session.views : viewsOf(RACE_WORLD); }
  viewsOf(mod) { return viewsOf(mod); }
  #markView() { document.body.dataset.view = cameraFor(this.settings.camera, this.views); }
  get session() { return this.stage?.session || null; }
  car(id) { return CARS.find((c) => c.id === id) || CARS[0]; }
  carColor(id) { return this.profile?.colors?.[id] || this.car(id).colors[0]; }
  carStats(id) { return effectiveStats(this.car(id), this.profile?.upgrades?.[id] || {}); }
  lapsFor(def, mode) { const r = MODES.find((m) => m.id === mode)?.rules || {}; return r.laps || Math.max(1, Math.round(def.laps * (r.lapsMul || 1))); }
  // The duel rival is the boss of the first cup that visits the track.
  boss(trackId) {
    const cup = CUPS.find((c) => c.trackIds.includes(trackId)) || CUPS[0];
    const car = this.car(cup.boss.carId), mine = this.carStats(this.profile?.selectedCar || CARS[0].id);
    const stats = { ...car.stats };
    // Bosses drive their own car but are tuned to be a match for yours, never a walkover or a wall.
    stats.topSpeed = Math.min(Math.max(stats.topSpeed, mine.topSpeed * 0.99), mine.topSpeed * 1.04);
    stats.accel = Math.min(Math.max(stats.accel, mine.accel * 0.97), mine.accel * 1.08);
    return { carId: car.id, stats, color: car.colors[1], name: cup.boss.name };
  }
  track(id) {
    if (!this.trackCache.has(id)) this.trackCache.set(id, buildTrack(TRACKS.find((t) => t.id === id) || TRACKS[0]));
    return this.trackCache.get(id);
  }

  // ---------- stage ----------
  clearStage() {
    const s = this.stage;
    this.stage = null;
    if (!s) return;
    s.world?.dispose();
    s.session?.dispose();
    s.garage?.dispose();
    this.renderer.renderLists?.dispose();
  }
  async garage() {
    if (this.stage?.kind === 'garage') return this.stage.garage;
    const my = ++this.token;
    const { createGarage } = await import('./world/garage.js');
    if (my !== this.token) return null;
    this.clearStage();
    const garage = createGarage({ renderer: this.renderer });
    garage.resize(innerWidth, innerHeight);
    this.stage = { kind: 'garage', garage };
    return garage;
  }
  // Rolling demo race behind the menus.
  async attract(trackId) {
    const id = trackId || this.attractId || TRACKS[0].id;
    if (this.stage?.kind === 'attract' && this.stage.track.def.id === id) return;
    const my = ++this.token;
    await nextFrame();
    if (my !== this.token) return;
    this.attractId = id;
    const carId = this.profile?.selectedCar || CARS[0].id;
    this.#mount('attract', { trackId: id, mode: 'quickrace', difficulty: 'normal', carId, laps: 99, seed: 7 });
    for (let i = 0; i < 40; i++) this.stage.race.step(0.1, this.#autopilot(this.stage));
    document.getElementById('veil').classList.add('flash');
    setTimeout(() => document.getElementById('veil').classList.remove('flash'), 30);
  }
  #mount(kind, o) {
    const track = this.track(o.trackId);
    const race = createRace({
      track, mode: o.mode, laps: o.laps, difficulty: o.difficulty, opponents: o.opponents, seed: o.seed,
      player: { ...this.#spec(o.carId, o.mode), name: this.profile?.name || 'You', ...(o.legs ? { legs: o.legs.map((id) => this.#spec(id, o.mode)) } : {}) },
    });
    this.clearStage();
    const quality = kind === 'attract' && this.settings.quality === 'high' ? 'medium' : this.settings.quality;
    const world = createWorld({ renderer: this.renderer, track, raceState: race.state, quality });
    world.resize(innerWidth, innerHeight);
    world.setCamera(kind === 'attract' ? 'cinematic' : cameraFor(this.settings.camera, viewsOf(RACE_WORLD)));
    this.stage = { kind, race, world, track, opts: o };
    return this.stage;
  }
  // What physics needs to know about one car. Skills are off in time trials, where only driving should count.
  #spec(id, mode) { const c = this.car(id), k = mode === 'timetrial' ? null : c.skill; return { carId: c.id, stats: this.carStats(c.id), color: this.carColor(c.id), skill: k?.id || (typeof k === 'string' ? k : null) }; }
  // Relay line-up: the driver's own choice, topped up with company loaners.
  relayCars() {
    const own = this.profile?.ownedCars || [CARS[0].id], ok = (id) => own.includes(id) || RELAY_LOANERS.includes(id), pick = [];
    for (const id of [...String(this.settings.relayCars || '').split(','), this.profile?.selectedCar, ...own, ...RELAY_LOANERS]) if (id && pick.length < 3 && !pick.includes(id) && ok(id) && CARS.some((c) => c.id === id)) pick.push(id);
    while (pick.length < 3) pick.push(pick[0]);
    return pick;
  }
  get relayLoaners() { return RELAY_LOANERS; }
  #autopilot(stage) {
    const me = stage.race.state.cars.find((c) => c.isPlayer);
    const a = stage.track.sampleAt(me.s + 18);
    const steer = Math.max(-1, Math.min(1, a.curvature * 45 - me.d * 0.1));
    return { throttle: Math.abs(a.curvature) > 0.02 && me.speed > 50 ? 0.4 : 1, brake: 0, steer, nitro: false };
  }

  // ---------- race lifecycle ----------
  startCup(id, carId) {
    const saved = this.profile?.cup;
    this.cup = { id, results: saved?.cupId === id ? [...saved.results] : [] };
    return this.nextCupRace(carId);
  }
  nextCupRace(carId) {
    const def = CUPS.find((c) => c.id === this.cup.id);
    // One seed per cup run, so the same rivals bring the same cars to every round, even after a reload.
    const seed = [...def.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 17 + (this.profile?.cupResults?.[def.id]?.completed || 0));
    const i = Math.min(this.cup.results.length, def.trackIds.length - 1);
    return this.startRace({ trackId: def.trackIds[i], mode: def.modes?.[i] || 'championship', cup: true, carId, seed });
  }
  async startRace(opts = {}) {
    const def = TRACKS.find((t) => t.id === opts.trackId) || TRACKS[0];
    const mode = MODES.some((m) => m.id === opts.mode) ? opts.mode : 'quickrace';
    const o = {
      ...opts, trackId: def.id, mode,
      difficulty: opts.difficulty || this.settings.difficulty,
      carId: opts.carId || this.profile?.selectedCar || CARS[0].id,
      laps: opts.laps || this.lapsFor(def, mode),
      seed: opts.seed ?? (Math.random() * 1e9) | 0,
    };
    if (mode === 'duel' && !o.opponents) o.opponents = [this.boss(def.id)];
    if (mode === 'relay' && !o.legs) o.legs = this.relayCars();
    if (o.legs) o.carId = o.legs[0];
    if (!o.cup) this.cup = null;
    const my = ++this.token;
    this.finishing = null;
    this.paused = false;
    this.input.setMode('race');
    await this.ui.show('loading', { track: def, mode: o.mode });
    await nextFrame(); await nextFrame();
    if (my !== this.token) return null;
    let ghost = null;
    if (mode === 'timetrial') { ghost = await this.api.getGhost(def.id).catch(() => null); if (my !== this.token) return null; }
    let stage;
    try { stage = this.#mount('race', o); } catch (e) {
      console.error('race failed to start', e);
      this.cup = null; await this.ui.show('menu'); this.ui.toast('That race could not start');
      throw e;
    }
    stage.ghost = ghost?.frames?.length > 2 ? ghost : null;
    stage.traceLap = 1; stage.lapStart = 0;
    stage.trace = [];
    stage.world.onLightning = () => { if (!this.paused) this.audio.thunder(); };
    stage.world.update(stage.race.state, 0.016, {});
    stage.world.render();
    this.hud.begin(stage); this.#markView();
    this.audio.startRace(def, stage.race.state);
    await this.ui.show('race');
    this.last = performance.now();
    return stage.race;
  }
  restartRace() { return this.startRace({ ...this.stage.opts, seed: this.cup ? this.stage.opts.seed : undefined }); }
  pause() {
    if (this.ui.name !== 'race' || this.finishing) return;
    this.paused = true;
    this.audio.setPaused(true);
    this.ui.show('pause');
  }
  resume() {
    if (this.stage?.kind !== 'race') return;
    this.paused = false;
    this.audio.setPaused(false);
    this.last = performance.now();
    this.ui.show('race');
  }
  quitRace() {
    this.paused = false; this.finishing = null;
    this.audio.stopRace();
    this.hud.end();
    const cup = this.cup?.id || this.stage?.opts?.fromCup;
    this.cup = null;
    if (this.stage) this.stage.kind = 'spent';
    this.ui.show(cup ? 'career' : 'menu', cup ? { cupId: cup } : undefined);
  }
  cycleCamera() {
    const v = this.views, c = v[(v.indexOf(cameraFor(this.settings.camera, v)) + 1) % v.length];
    this.applySettings({ camera: c }, true);
    (this.session?.hud || this.hud).message(`${c[0].toUpperCase()}${c.slice(1)} camera`, 'small');
  }

  // ---------- free roam ----------
  async startRoam(opts = {}) {
    const my = ++this.token;
    this.cup = null; this.finishing = null; this.paused = false;
    this.input.setMode('race');
    await this.ui.show('loading', { roam: true });
    await nextFrame(); await nextFrame();
    if (my !== this.token) return null;
    let session;
    try {
      const { RoamSession } = await import('./ui/roam/session.js');
      if (my !== this.token) return null;
      this.clearStage();
      session = new RoamSession(this, opts);
    } catch (e) {
      console.error('free roam failed to start', e);
      if (my === this.token) { await this.ui.show('menu'); this.ui.toast('Valmora could not be opened'); }
      throw e;
    }
    this.stage = { kind: 'roam', session };
    this.audio.startRoam(session.mood); this.#markView();
    await this.ui.show('roam');
    this.last = performance.now();
    return session;
  }
  quitRoam() {
    this.session?.quit();
    if (this.stage) this.stage.kind = 'spent';
    this.audio.stopRace();
    this.ui.show('menu');
  }

  #stepRace(stage, dt) {
    const st = stage.race.state;
    const input = this.finishing ? this.#autopilot(stage) : this.override ? { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false, ...this.override } : this.input.read();
    stage.race.step(dt, input);
    const me = st.cars.find((c) => c.isPlayer);
    for (const e of st.events) { this.hud.event(e, st, me); this.audio.event(e, st, me); }
    if (!this.finishing && st.phase === 'racing' && stage.opts.mode === 'timetrial') this.#ghost(stage, st, me);
    if (!this.finishing && (st.phase === 'finished' || me.finished || me.eliminated)) this.#finish(stage, me);
  }
  // Records this lap as [s, d, heading] frames and plays the stored best lap back.
  #ghost(stage, st, me) {
    if (me.lap !== stage.traceLap) {
      this.#keepTrace(stage, me.lapTimes[stage.traceLap - 1]);
      stage.trace = []; stage.traceLap = me.lap; stage.lapStart = st.time;
    }
    const t = st.time - stage.lapStart;
    while (stage.trace.length * GHOST_DT <= t && stage.trace.length < 6000) stage.trace.push([+me.s.toFixed(2), +me.d.toFixed(2), +me.heading.toFixed(3)]);
    const g = stage.ghost;
    if (!g || !stage.world.setGhost) return;
    const u = t / (g.dt || GHOST_DT), i = Math.floor(u);
    if (i >= g.frames.length - 1) { stage.world.setGhost(null); return; }
    const a = g.frames[i], b = g.frames[i + 1], k = u - i, L = stage.track.length;
    let ds = b[0] - a[0]; if (ds < -L / 2) ds += L; else if (ds > L / 2) ds -= L;
    let dh = b[2] - a[2]; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    stage.world.setGhost({ pos: stage.track.toWorld(a[0] + ds * k, a[1] + (b[1] - a[1]) * k), heading: a[2] + dh * k, carId: g.carId, color: g.color });
  }
  #keepTrace(stage, lapTime) {
    if (lapTime && stage.trace.length > 5 && (!stage.bestTrace || lapTime < stage.bestTrace.lapTime)) stage.bestTrace = { lapTime, frames: stage.trace };
  }
  #finish(stage, me) {
    this.finishing = { t: 0, eliminated: me.eliminated };
    this.hud.finish(me, stage);
    this.audio.finish(me);
    stage.world.setGhost?.(null);
    stage.world.setCamera('cinematic');
    const result = { ...stage.race.result() };
    if (this.cup) result.cupId = this.cup.id;
    if (stage.opts.legs && !result.legs) result.legs = stage.opts.legs;
    this.finishing.result = result;
    if (stage.opts.mode === 'timetrial') {
      this.#keepTrace(stage, me.lapTimes[stage.traceLap - 1]);
      const t = stage.bestTrace;
      if (t && (!stage.ghost || t.lapTime < stage.ghost.lapTime)) this.api.saveGhost(stage.track.def.id, { profileId: this.profile?.id, carId: me.carId, color: me.color, lapTime: t.lapTime, dt: GHOST_DT, frames: t.frames });
    }
    result.standings = (result.standings || []).map((c) => ({ name: c.name, carId: c.carId, isPlayer: !!c.isPlayer, place: c.place }));
    const before = this.profile;
    this.finishing.saved = this.api.submitResult(this.profile, result).then((r) => { if (r?.profile) this.profile = r.profile; return { ...r, before }; });
  }
  #order(stage) { return [...stage.race.state.cars].sort((a, b) => a.place - b.place); }
  async #showResults(stage) {
    const f = this.finishing;
    f.shown = true;
    const saved = await f.saved;
    if (this.finishing !== f || this.stage !== stage) return;
    const est = new Map((stage.race.result().standings || []).map((x) => [x.id, x]));
    const rows = this.#order(stage).map((c) => ({
      id: c.id, name: c.name, place: c.place, carId: c.carId, color: c.color, isPlayer: c.isPlayer, eliminated: c.eliminated, totalTime: est.get(c.id)?.totalTime ?? c.totalTime, estimated: est.get(c.id)?.estimated,
      team: c.team || est.get(c.id)?.team, score: c.score, cleanTime: c.cleanTime, infected: c.infected, bestLap: c.bestLap,
    }));
    if (this.cup) this.cup.results.push({ ...f.result });
    this.hud.end();
    this.audio.stopRace(true);
    this.ui.show('results', { result: f.result, rows, rewards: saved?.rewards, before: saved?.before, opts: stage.opts, track: stage.track.def, error: saved?.error });
  }

  #action(a) {
    if (this.ui.name === 'roam') { this.session?.action(a); return; }
    if (a === 'pause') { if (this.ui.name === 'race') { if (this.finishing) this.finishing.t = 99; else this.pause(); } return; }
    if (a === 'camera') { if (this.ui.name === 'race' && !this.finishing) this.cycleCamera(); return; }
    this.ui.action(a);
  }

  // ---------- loop ----------
  #frame(now) {
    requestAnimationFrame((t) => this.#frame(t));
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.input.poll(dt);
    const s = this.stage;
    if (s) {
      if (s.session) s.session.frame(dt);
      else if (s.garage) { s.garage.update(dt); s.garage.render(); }
      else if (s.world) {
        const live = s.kind === 'attract' || s.kind === 'spent' || (s.kind === 'race' && !this.paused && this.ui.name !== 'loading');
        if (live) {
          if (s.kind === 'race') this.#advance(s, dt); else s.race.step(dt, this.#autopilot(s));
          if (this.stage === s) s.world.update(s.race.state, dt, {});
        }
        if (this.stage === s) s.world.render();
      }
    }
    if (this.stage?.kind === 'race' && this.ui.name === 'race') this.hud.update(this.stage, dt);
    if (this.stage?.kind === 'roam') this.audio.update(this.stage.session.audioState, dt, this.stage.session.paused);
    else if (this.stage?.race) this.audio.update(this.stage.kind === 'race' ? this.stage.race.state : null, dt, this.paused);
    this.ui.tick(dt);
    this.#adapt(dt);
  }
  // Trades resolution for frame rate when the GPU falls behind.
  #adapt(dt) {
    if (document.hidden || !this.stage || dt <= 0) return;
    this.fps = (this.fps || 1 / 60) + (dt - (this.fps || 1 / 60)) * 0.04;
    this.adaptT = (this.adaptT || 0) + dt;
    if (this.adaptT < 2.5) return;
    const s = this.scale || 1;
    const next = this.fps > 1 / 45 ? Math.max(0.55, s * 0.84) : this.fps < 1 / 57 && s < 1 && this.adaptT > 12 ? Math.min(1, s * 1.1) : s;
    if (next !== s) { this.scale = next; this.adaptT = 0; this.resize(); }
  }
  #advance(s, dt) {
    this.#stepRace(s, dt);
    if (this.finishing && !this.finishing.shown) { this.finishing.t += dt; if (this.finishing.t > 4.2) this.#showResults(s); }
  }
  // Test hook: run the live race forward without rendering.
  fastForward(seconds) {
    const s = this.stage;
    if (s?.kind === 'roam') { for (let t = 0; t < seconds && this.stage === s && !s.session.paused; t += 1 / 30) s.session.step(1 / 30); return s.session.roam.state; }
    if (s?.kind !== 'race') return null;
    for (let t = 0; t < seconds && this.stage === s && !this.finishing?.shown; t += 1 / 30) this.#advance(s, 1 / 30);
    return s.race.state;
  }
}

const game = new Game();
window.__game = {
  app: game,
  renderer: game.renderer,
  tracks: TRACKS, cups: CUPS,
  get screen() { return game.ui.name; },
  get race() { return game.stage?.race || null; },
  get world() { return game.stage?.world || game.session?.world || null; },
  get profile() { return game.profile; },
  get roam() { return game.session?.roam || null; },
  get activities() { return game.session?.act || null; },
  get session() { return game.session; },
  startRoam: (o) => game.startRoam(o),
  startRace: (o) => game.startRace(o),
  setInput: (i) => { game.override = i; },
  fastForward: (s) => game.fastForward(s),
  go: (name, params) => game.ui.show(name, params),
};
game.boot().catch((e) => {
  console.error(e);
  document.getElementById('load-text').textContent = 'Could not start: ' + e.message;
});
