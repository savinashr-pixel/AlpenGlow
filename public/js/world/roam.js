// Valmora on screen: createRoamWorld builds the open world around the player and mirrors the free-roam state into it.
import * as THREE from 'three';
import { clamp } from './util.js';
import { createEnv, createDome, roamMaterial } from './roam-env.js';
import { createTerrain } from './roam-terrain.js';
import { buildRoads, padMaterial } from './roam-road.js';
import { createRoamCamera, LIMIT } from './roam-camera.js';
import { createCars } from './roam-cars.js';
import { createFx } from './roam-fx.js';
import { createScenery } from './roam-scenery.js';
import { createMarks } from './roam-marks.js';
import { createArena } from './roam-arena.js';
import { createPeople } from './roam-people.js';
import { levelOf, slim } from './roam-quality.js';
import { createCockpit } from './roam-cockpit.js';
import { CARS } from '/shared/catalog.js';

/** Cameras this world offers, in the order the camera key steps through them. */
export const CAMERAS = ['chase', 'close', 'hood', 'cockpit', 'cinematic'];

export function createRoamWorld({ renderer, map, roamState, quality = 'high' }) {
  const t0 = performance.now(), scene = new THREE.Scene(), env = createEnv(), L = levelOf(quality), U = env.U, D = THREE.DoubleSide, shadows = L.shadow > 0, lap = {};
  const mark = (k) => { lap[k] = Math.round(performance.now() - t0); };
  const mats = {
    road: roamMaterial(U, { road: true, wet: 0.6, offset: -5, name: 'road' }), loose: roamMaterial(U, { road: true, offset: -2.5, name: 'loose' }), // tarmac wins over dirt where they meet
    shoulder: roamMaterial(U, { sky: L.topLit, ground: L.grain, flat: true, offset: -1, name: 'shoulder' }), prop2: roamMaterial(U, { side: D, name: 'prop2' }), ice: roamMaterial(U, { gloss: 0.45, steady: true, side: D, name: 'ice' }), far: roamMaterial(U, { flat: true, name: 'far' }), pad: padMaterial(U),
  };
  const dome = createDome(env, L); scene.add(dome);
  const terrain = createTerrain({ map, U, scene, level: L, mat: () => roamMaterial(U, { morph: true, ground: L.grain, flat: true, vein: 'crevasse', name: 'ground' }) }); mark('terrain');
  const far = new THREE.Mesh(terrain.far, mats.far); far.name = 'far'; far.frustumCulled = false; scene.add(far);
  const roads = buildRoads({ map, paint: terrain.paint, mats, scene, L }); mark('roads');
  const scenery = createScenery({ map, U, scene, quality, shadows }); mark('scenery');
  const marks = createMarks({ map, U, scene, shadows }), arena = createArena({ map, U, scene, shadows, L }); mark('marks');

  // ---- light
  const half = L.box, sun = new THREE.DirectionalLight('#ffffff', 1), hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1); scene.add(sun, sun.target, hemi);
  if (shadows) { sun.castShadow = true; sun.shadow.mapSize.setScalar(L.shadow); Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 10, far: 720 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.3; }

  const fx = createFx({ scene, U, L }), rig = createRoamCamera(map), people = createPeople({ scene, map, U, shadows, L }), cars = createCars({ scene, U, shadows, fx, crew: people, L }), cabin = createCockpit({ scene, renderer, lights: [sun, hemi], U });
  let time = 0, frame = 0, height = 800, jump = true, pursuit = null, region = map.regionAt(roamState.player.pos.x, roamState.player.pos.z).id;

  const topOf = (p) => p.topSpeed || CARS.find((c) => c.id === p.carId)?.stats.topSpeed || 75;
  // under the ice, out of the weather
  const covered = (x, z) => { for (const c of map.caves) { const P = c.points; if (Math.abs(P[0].x - x) + Math.abs(P[0].z - z) > 700) continue; for (let i = 0; i < P.length; i++) if ((P[i].x - x) ** 2 + (P[i].z - z) ** 2 < (c.width / 2 + 3) ** 2) return true; } return false; };
  function handle(e, p) {
    const v = e.intensity ?? 0.5;
    if (e.type === 'collision') { rig.kick(clamp(v * 0.7, 0.12, 0.7)); fx.burst(p.pos, 8, '#ffcf8a', 9, 0.1); } else if (e.type === 'land') rig.kick(clamp(v * 0.8, 0.1, 0.8)); else if (e.type === 'nitro') rig.kick(0.22);
    else if (e.type === 'driftBoost') fx.burst(p.pos, 9, '#ff9a4a', 7); else if (e.type === 'stunt' && e.clean) fx.burst(p.pos, 18, '#7af0ff', 9); else if (e.type === 'water') fx.burst(p.pos, 26, '#d8f2ff', 11, 0.3); else if (e.type === 'reset') { rig.snap(); jump = true; }
  }
  const world = {
    scene, camera: rig.camera, quality, buildMs: 0, laps: lap, onLightning: null, env, scenery,
    get time() { return env.hour; }, get weather() { return env.kind; }, get mode() { return rig.mode; },
    setCamera(m) { rig.setMode(m); if (m === 'cockpit') cabin.load(); }, setPhotoCamera(p) { rig.setPhoto(p); },
    setTimeOfDay(h, run) { env.set(h); if (run !== undefined) env.running = run; }, setWeather(w) { env.mode = w || 'auto'; env.snap(region, roamState.player.pos.y); },
    setMarkers(l) { marks.setMarkers(l); people.setMarkers(l); }, setTaxi(t) { people.setTaxi(t); }, setPursuit(p) { const cop = p && p.side === 'cop' && p.phase !== 'done'; people.body = cop ? 'patrol' : null; pursuit = p; }, setRoute(p) { marks.setRoute(p); }, setFootball(f) { arena.setFootball(f); },
    update(state, dt) {
      dt = Math.min(dt, 0.1); time += dt; frame++; U.uTime.value = time; const p = state.player; if (!p?.pos) return;
      if (state.events) for (let i = 0; i < state.events.length; i++) if (state.events[i].isPlayer !== false) handle(state.events[i], p);
      if (jump || frame % 20 === 1) region = map.regionAt(p.pos.x, p.pos.z).id; if (jump) env.snap(region, p.pos.y); env.update(dt, region, p.pos.y);
      rig.update(p, dt); const cp = rig.camera.position; U.uFocus.value.copy(cp);
      const hop = jump; if (jump) { for (let i = 0, n = -1; i < 60 && terrain.built !== n; i++) { n = terrain.built; terrain.update(cp.x, cp.z, 1e9); } scenery.update(cp.x, cp.z, time, true); jump = false; } else { terrain.update(cp.x, cp.z, 1); scenery.update(cp.x, cp.z, time); }
      marks.setVisible(rig.mode !== 'photo'); marks.update(time, cp); people.update(time, dt, cp, p.pos); if (people.body) p.siren = pursuit.phase === 'running'; else if (p.siren) p.siren = false; arena.update(time, dt, cp);
      if (L.roads < 1e8 && (hop || frame % 15 === 1)) for (const m of roads.children) { const b = m.geometry.boundingSphere; if (m.frustumCulled && b) m.visible = Math.hypot(b.center.x - cp.x, b.center.z - cp.z) - b.radius < L.roads; }
      const night = U.uNight.value, under = covered(cp.x, cp.z); const inside = rig.mode === 'cockpit';
      const custom = cabin.update(inside, people.body || p.carId || p.body, p.color, p, rig.frame, topOf(p), dt); people.arms = !custom; cars.update(p, state.traffic, dt, time, cp, night, rig.mode === 'hood', inside ? rig.frame : null, !custom);
      if (inside) { const q = cabin.eye, st = cars.seat; const guest = people.riding; if (q) rig.setEye(q, guest); else if (st) rig.setEye({ x: st.x, y: st.y + 0.73 * (st.scale || 1), z: st.z + 0.09 }, guest); }
      { const s = Math.sin(p.heading), c = Math.cos(p.heading), k = Math.cos(p.pitch || 0); U.uHead.value.set(p.pos.x + s * 1.6, p.pos.y + 0.85, p.pos.z + c * 1.6); U.uHeadDir.value.set(s * k, Math.sin(p.pitch || 0) - 0.05, c * k).normalize(); U.uHeadI.value = clamp((night - 0.25) / 0.4) * 1.5; }
      fx.car(p, dt, env.w); if (state.traffic) for (let i = 0; i < state.traffic.length; i++) { const c = state.traffic[i]; if (c.kind !== 'traffic' && Math.abs(c.pos.x - cp.x) + Math.abs(c.pos.z - cp.z) < 120) fx.car(c, dt, env.w); }
      fx.update(dt, rig.camera, env.w, rig.mode === 'cinematic' || rig.mode === 'photo' ? 0 : clamp((p.speed / LIMIT - 0.55) / 0.4) * 0.4 + (p.nitroActive ? 0.65 : 0) + (p.slipstream || 0) * 0.2, under ? 0 : 1); fx.setPx(height / (2 * Math.tan((rig.camera.fov * Math.PI) / 360)));
      sun.color.copy(U.uSunCol.value); sun.intensity = env.sunI * 0.88; hemi.color.copy(env.hemi.sky); hemi.groundColor.copy(env.hemi.ground); hemi.intensity = env.hemi.I * 1.4 * (arena.playing ? 1 + night * 0.9 : 1);
      if (shadows) { // the shadow box sits ahead of the camera and moves in whole texels
        const el = rig.camera.matrixWorld.elements, l = Math.hypot(el[8], el[10]) || 1, k = half * 0.72, step = ((2 * half) / sun.shadow.mapSize.x) * 8, d = U.uSunDir.value, tx = Math.round((cp.x - (el[8] / l) * k) / step) * step, tz = Math.round((cp.z - (el[10] / l) * k) / step) * step, ty = Math.round(p.pos.y);
        sun.target.position.set(tx, ty, tz); sun.position.set(tx + d.x * 360, ty + d.y * 360, tz + d.z * 360);
      }
    },
    render() { renderer.setRenderTarget(null); renderer.autoClear = true; renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.render(scene, rig.camera); if (rig.mode === 'cockpit') cabin.render(rig.camera); },
    resize(w, h) { rig.resize(w, h); fx.resize(w, h); height = h * renderer.getPixelRatio(); },
    dispose() {
      const seen = new Set(); scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry) seen.add(o.geometry); if (o.material) seen.add(o.material); }); for (const k in mats) seen.add(mats[k]);
      terrain.dispose(); scenery.dispose(); marks.dispose(); arena.dispose(); people.dispose(); cabin.dispose(); cars.dispose(); fx.dispose(); for (const o of seen) o.dispose(); sun.dispose(); hemi.dispose(); scene.clear();
    },
  };
  // one tiny picture with every material and model in it, so nothing is compiled or uploaded for the first time while driving
  function warm() {
    const hid = [], vp = renderer.getViewport(new THREE.Vector4()), zero = new THREE.Matrix4().makeScale(0, 0, 0); scene.traverse((o) => { if (o === scene || (o.visible && !(o.isInstancedMesh && !o.count))) return; hid.push([o, o.visible, o.count]); o.visible = true; if (o.isInstancedMesh && !o.count) { o.count = 1; o.setMatrixAt(0, zero); o.instanceMatrix.needsUpdate = true; } });
    renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(null); renderer.setViewport(0, 0, 8, 8); renderer.render(scene, rig.camera); renderer.setViewport(vp); for (const [o, v, c] of hid) { o.visible = v; if (o.isInstancedMesh) o.count = c; }
  }
  fx.onLightning = () => world.onLightning?.();
  const size = renderer.getSize(new THREE.Vector2()); world.resize(size.x || 1280, size.y || 720); world.update(roamState, 0); mark('first'); if (L.slim) scene.traverse((o) => { if (o.geometry && !o.isInstancedMesh && !/^(ground|car|driver|water)/.test(o.name) && o.geometry.attributes.position?.count > 2000) slim(o.geometry); }); warm(); mark('warm'); world.buildMs = performance.now() - t0;
  return world;
}
