// World: builds the scene for a track and mirrors race state into it.
import * as THREE from 'three';
import { Geo, clamp, skyUniforms, worldMaterial } from './util.js';
import { themeOf } from './themes.js';
import { createSky, createMountains } from './sky.js';
import { Ground } from './terrain.js';
import { buildRoad } from './road.js';
import { buildExtras } from './extras.js';
import { Scatter, dressTrack } from './scenery.js';
import { buildLandmarks } from './landmarks.js';
import { createEffects } from './effects.js';
import { createCameraRig } from './camera.js';
import { buildCarGeometry, buildWheelGeometry, buildFlameGeometry } from './cars.js';
import { createInterior } from './interiors.js';
import { driverParts, styleOf, PEOPLE } from './people.js';
import { CARS } from '/shared/catalog.js';

export { createCarMesh } from './cars.js';
export { createGarage } from './garage.js';
export const CAMERAS = ['chase', 'close', 'hood', 'cockpit', 'cinematic']; // what setCamera accepts
const bodyOf = (id) => CARS.find((c) => c.id === id)?.body || 'coupe';

// quality: 'low' | 'medium' | 'high', or 'phone': short view, little scenery, no shadows, few cars in full detail
export function createWorld({ renderer, track, raceState, quality = 'high' }) {
  const phone = quality === 'phone', REACH = 340;
  const t0 = performance.now(), def = track.def, th = themeOf(def), scene = new THREE.Scene(), U = skyUniforms(def, th), wet = phone ? 0 : th.wet || 0, D = THREE.DoubleSide;
  const mats = {
    road: worldMaterial(U, { wet: wet || (th.mirror ? 0.35 : 0), neon: def.theme === 'city' ? 1 : 0, name: 'road' }), ground: worldMaterial(U, { wet: wet * 0.55, name: 'ground' }), land: worldMaterial(U, { wet: wet * 0.55, vein: th.water?.lava ? 'lava' : th.land.crevasse ? 'crevasse' : '', name: 'land' }), prop: worldMaterial(U, { name: 'prop' }),
    prop2: worldMaterial(U, { side: D, name: 'prop2' }), barrier: worldMaterial(U, { side: D, name: 'barrier' }), lining: worldMaterial(U, { side: D, name: 'lining' }), car: worldMaterial(U, { gloss: 0.5, name: 'car' }), mirror: worldMaterial(U, { side: D, name: 'mirror' }),
    faded: worldMaterial(U, { gloss: 0.5, transparent: true, opacity: 0.16, depthWrite: false, name: 'faded' }),
  };
  const sky = { dome: createSky(def, th, U, quality) }; scene.add(sky.dome);
  const ground = new Ground(track, th); sky.mountains = createMountains(def, th, U, ground.centre); if (sky.mountains) scene.add(sky.mountains);
  if (!th.mirror) scene.add(ground.buildMesh(mats.land, phone ? 22 : 0)); // the salt is water all the way, with the sky mirrored beneath it
  const water = ground.buildWater(U); if (water) scene.add(water);
  scene.add(buildRoad(track, ground, th, mats));
  const extras = buildExtras(track, ground, th, U, mats); scene.add(extras.group);
  const sc = new Scatter(track, ground, th, mats, phone ? 0.3 : quality === 'low' ? 0.4 : quality === 'medium' ? 0.7 : 1, phone ? REACH : 0), land = buildLandmarks(sc, U, sky); scene.add(land.group); dressTrack(sc); scene.add(sc.group);

  // ---- light
  const shadows = quality !== 'low' && !phone, sunDir = U.uSunDir.value, half = quality === 'high' ? 85 : 60, sun = new THREE.DirectionalLight(def.palette.sun, th.sunI), hemi = new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.sky * 1.35);
  sun.position.copy(sunDir).multiplyScalar(300);
  if (shadows) { sun.castShadow = true; sun.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024); Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 10, far: 620 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.25; }
  if (phone) { const f = U.uFogNF.value; f.set(Math.min(f.x, 90), Math.min(f.y, REACH * 1.9)); U.uFogMax.value = Math.max(U.uFogMax.value, 0.9); } // the haze closes in before the scenery ends
  scene.add(sun, sun.target, hemi);

  // ---- cars: one mesh per body; wheels, lights, flames and shadows are instanced across the field
  const fx = createEffects({ scene, track, U, th, quality, mats }), rig = createCameraRig(track, ground), cars = [], geos = new Map(), bg = new Geo(1), nC = Math.max(1, raceState.cars.length);
  bg.box(0, -0.05, 0, 0.3, 0.1, 0.03, '#ff2030', { glow: 2.2, bottom: true });
  const inst = (g, m, n, name, order = 0) => { const im = new THREE.InstancedMesh(g, m, n); im.name = name; im.frustumCulled = false; im.renderOrder = order; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); return im; };
  const rims = [0, 1, 2, 3].map(() => null), brakes = inst(bg.build(), mats.car, nC * 2, 'brake'), flames = inst(buildFlameGeometry(), mats.car, nC * 2, 'flame'), blobs = inst(fx.shadowG, fx.shadowM, nC, 'fx:shadow', 3), beams = fx.lightM ? inst(fx.lightG, fx.lightM, nC, 'fx:beam', 4) : null;
  const geoFor = (body, color, lod = 0) => { const k = body + color + lod; if (!geos.has(k)) geos.set(k, buildCarGeometry(body, color, { lod })); return geos.get(k); };
  // virus races: a ring of loose shards circles every infected car
  let shards = null;
  if (raceState.mode === 'virus') { const g = new Geo(9); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.2832, r = 1.75, y = 0.5 + (i % 3) * 0.5, s = 0.16 + (i % 2) * 0.1; g.at(Math.cos(a) * r, y, Math.sin(a) * r * 1.35, a); g.cyl(0, 0, 0, s, 0, s * 2.4, 4, i % 3 ? '#b8ff3c' : '#e04bff', { glow: 1.5 }); g.cyl(0, 0, 0, 0.001, s, 0.001, 4, '#b8ff3c', { glow: 1.5, cap: false }); g.m = null; } shards = inst(g.build(), mats.prop2, nC, 'fx:infected'); }
  // drivers: torso and head per look, instanced over the cars nearby
  const crew = new Map(), relay = raceState.mode === 'relay', PAINT = '#ff5a4f', NONE = new THREE.Matrix4().makeScale(0, 0, 0);
  const crewFor = (id) => { if (!crew.has(id)) { const p = driverParts(id); crew.set(id, { torso: inst(p.torso, mats.car, nC, 'driver'), head: inst(p.head, mats.car, nC, 'driver:head'), neck: p.neck }); } return crew.get(id); };
  const rimFor = (r) => { if (!rims[r]) { rims[r] = inst(buildWheelGeometry(r, { lite: phone }), mats.car, nC * 4, 'wheel'); for (let q = 0; q < nC * 4; q++) rims[r].setMatrixAt(q, NONE); } return rims[r]; };
  // gives slot i the looks of its car as it is now: at the start, and again when a relay team changes cars
  const driverOf = (c, leg) => (c.driver ?? styleOf(c.name || c.id) + leg * 5) % PEOPLE;
  function dress(k, c, i, leg) {
    const near = geoFor(bodyOf(c.carId), c.color || PAINT), far = geoFor(bodyOf(c.carId), c.color || PAINT, 1), wheels = rimFor(near.userData.wheelStyle);
    if (k.wheels && k.wheels !== wheels) for (let q = 0; q < 4; q++) k.wheels.setMatrixAt(i * 4 + q, NONE);
    Object.assign(k, { near, far, u: near.userData, wheels, crew: crewFor(driverOf(c, leg)), carId: c.carId, color: c.color, leg }); k.mesh.geometry = near;
  }
  for (const [i, c] of raceState.cars.entries()) { const m = new THREE.Mesh(undefined, mats.car), k = { mesh: m, spin: 0, last: c.speed || 0, brake: 0, gone: 0, fade: 0, look: 0, pop: 0 }; m.geometry.dispose(); m.name = 'car'; m.castShadow = shadows; m.rotation.order = 'YXZ'; scene.add(m); cars.push(k); dress(k, c, i, 0); }
  if (relay) for (const c of raceState.cars) for (const [q, l] of (c.legs || []).entries()) { const g = geoFor(bodyOf(l.carId), l.color || PAINT); geoFor(bodyOf(l.carId), l.color || PAINT, 1); rimFor(g.userData.wheelStyle); crewFor(driverOf(c, q)); } // every leg's car is ready before the start
  let ghost = null;

  // ---- per-frame scratch, so nothing is allocated while racing
  const A = new THREE.Matrix4(), B = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  let time = 0, frame = 0, height = 800;
  const local = (im, i, base, x, y, z, ry, rx, sx, sy, sz) => { A.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, 0)), Sc.set(sx, sy, sz)); B.multiplyMatrices(base, A); im.setMatrixAt(i, B); };

  const F1 = new THREE.Matrix4(), F0 = new THREE.Matrix4(), flat = (c) => F0.compose(V.set(c.pos.x, c.pos.y, c.pos.z), Q.setFromEuler(E.set(0, c.heading, 0)), Sc.set(1, 1, 1)); // the car's place without its tilt

  function handle(e, focus) {
    if (e.carId !== focus.id) return; const p = focus.pos, v = e.intensity ?? 0.5;
    if (e.type === 'pickup') fx.burst(p, e.kind === 'coin' ? 7 : 16, e.kind === 'coin' ? '#ffd23f' : e.kind === 'fuel' ? '#ff5a5a' : '#5ad0ff');
    else if (e.type === 'collision') { rig.kick(clamp(v * 0.7, 0.12, 0.7)); fx.burst(p, 8, '#ffcf8a', 9, 0.1); } else if (e.type === 'land') rig.kick(clamp(v * 0.8, 0.1, 0.8));
    else if (e.type === 'nitro') rig.kick(0.22); else if (e.type === 'driftBoost') fx.burst(p, 9, '#ff9a4a', 7);
    else if (e.type === 'stunt') { if (e.clean) { fx.burst(p, e.kind === 'roll' ? 30 : 16, e.kind === 'roll' ? '#ff6ac0' : '#ffd23f', 11, 0.2); fx.burst(p, 12, '#7ff0ff', 8, 0.16); rig.kick(0.25); } else rig.kick(0.55); }
    else if (e.type === 'ramp') fx.burst(p, 8, '#ffffff', 5, 0.12); else if (e.type === 'infected') { rig.kick(0.4); fx.burst(p, 26, '#b8ff3c', 9, 0.2); }
  }
  // places a car's mesh. calm: seen from inside, a barrel roll becomes a gentle sway instead of a full turn
  function place(c, m, calm) {
    const spin = c.spin || 0, roll = calm ? ((c.roll || 0) - spin) * 0.7 + Math.sin(spin) * 0.2 : c.roll || 0; m.position.set(c.pos.x, c.pos.y, c.pos.z); m.rotation.set(-(c.pitch || 0) * (calm && c.airborne ? 0.7 : 1), c.heading, roll);
    if (c.airborne || c.spin) { V.set(0, 0.6, 0).applyEuler(m.rotation); m.position.set(c.pos.x - V.x, c.pos.y + 0.6 - V.y, c.pos.z - V.z); } // rolls turn about the middle of the car
  }
  // cockpit view: the inside of the player's car, built when first needed and swapped when a relay team changes cars
  const insides = new Map(); let inside = null, warm = null;
  const insideOf = (carId, color) => { const id = `${carId}|${color}`; if (!insides.has(id)) { const it = createInterior(carId, color || PAINT, { uniforms: U }); it.group.visible = false; it.group.matrixAutoUpdate = false; scene.add(it.group); insides.set(id, it); } return insides.get(id); };
  rig.seat = (c, dt) => {
    const k = cars[raceState.cars.indexOf(c)] || cars[list0.indexOf(c)]; if (!k) return null; const it = insideOf(c.carId, c.color); if (it !== inside) { if (inside) inside.group.visible = false; inside = it; it.group.visible = true; }
    place(c, k.mesh, true); k.mesh.scale.setScalar(1); k.mesh.updateMatrixWorld(); it.group.matrix.copy(k.mesh.matrixWorld); it.group.matrixWorldNeedsUpdate = true;
    it.update({ speed: c.speed, topSpeed: c.topSpeed || topOf(c.carId), nitro: c.nitro ?? 0, nitroActive: !!c.nitroActive, steer: c.steer || 0, dt }); return { matrix: k.mesh.matrixWorld, eye: it.eye };
  };
  const topOf = (id) => CARS.find((c) => c.id === id)?.stats.topSpeed || 80; let list0 = raceState.cars;
  // a rival sitting between the camera and the player's car turns see-through
  function inTheWay(c, focus, grow) {
    if (c === focus || (rig.mode !== 'chase' && rig.mode !== 'close')) return false;
    const cp = rig.camera.position, ax = focus.pos.x - cp.x, az = focus.pos.z - cp.z, l = Math.hypot(ax, az) || 1, bx = c.pos.x - cp.x, bz = c.pos.z - cp.z, along = (bx * ax + bz * az) / l;
    return along > -3 - grow && along < l - 1.8 + grow && Math.abs(bx * az - bz * ax) / l < 2.1 + grow;
  }
  function drawCar(c, k, i, dt, focus) {
    if (c.carId !== k.carId || c.color !== k.color) { dress(k, c, i, k.leg + 1); k.pop = 0.45; if ((c.pos.x - rig.camera.position.x) ** 2 + (c.pos.z - rig.camera.position.z) ** 2 < 14400) { fx.burst(c.pos, 22, '#ffffff', 10, 0.2); fx.burst(c.pos, 16, c.color || PAINT, 7, 0.24); } } // hand-over
    const u = k.u, m = k.mesh, cp = rig.camera.position, d2 = (c.pos.x - cp.x) ** 2 + (c.pos.z - cp.z) ** 2;
    k.gone = c.eliminated ? k.gone + dt : 0; const within = rig.mode === 'cockpit' && c === focus, hide = k.gone > 3 || d2 > 640000 || (rig.mode === 'hood' && c === focus); m.visible = !hide && !within;
    const acc = (c.speed - k.last) / Math.max(dt, 1e-3); k.last = c.speed; k.brake += ((acc < -5 || c.handbrake ? 1 : 0) - k.brake) * Math.min(1, dt * 14);
    if (shards) shards.setMatrixAt(i, ZERO);
    if (hide) { for (let q = 0; q < 4; q++) k.wheels.setMatrixAt(i * 4 + q, ZERO); for (let q = 0; q < 2; q++) { brakes.setMatrixAt(i * 2 + q, ZERO); flames.setMatrixAt(i * 2 + q, ZERO); } blobs.setMatrixAt(i, ZERO); if (beams) beams.setMatrixAt(i, ZERO); return; }
    place(c, m, within); k.pop = Math.max(0, k.pop - dt); const pop = k.pop / 0.45; m.scale.setScalar(k.gone > 1.5 ? Math.max(0.001, 1 - (k.gone - 1.5) / 1.5) : 1 - pop * pop * 0.45 + Math.sin(pop * Math.PI) * 0.07);
    if (within) m.scale.setScalar(1);
    m.updateMatrixWorld(); const wantFar = phone ? c !== focus && d2 > (m.geometry === k.far ? 260 : 400) : d2 > (m.geometry === k.far ? 2900 : 3500); m.geometry = wantFar ? k.far : k.near;
    if (shards && c.infected) { flat(c); local(shards, i, F0, 0, 0.1 + Math.sin(time * 3 + i) * 0.12, 0, time * 2.4 + i, 0, 1, 1, 1); }
    k.fade = inTheWay(c, focus, k.fade > 0 ? 0.6 : 0) ? 0.35 : k.fade - dt; // wider exit than entry, and a 0.35 s hold, so it never blinks
    const faded = (frame === 1 && i === cars.length - 1) || k.fade > 0; m.material = faded ? mats.faded : mats.car; m.castShadow = shadows && !faded; // frame 1 compiles the faded shader early
    const base = m.matrixWorld, W = u.wheels, st = -(c.steer || 0) * 0.42 + (c.drift || 0) * 0.3; k.spin = (k.spin + (c.speed * dt) / W[3]) % 6.283185;
    for (let q = 0; q < 4; q++) { const s = q % 2 ? -1 : 1, front = q < 2, r = front ? W[3] : W[4]; if (faded) k.wheels.setMatrixAt(i * 4 + q, ZERO); else local(k.wheels, i * 4 + q, base, s * (front ? W[2] : W[6]), r, front ? W[0] : W[1], front ? st : 0, k.spin, W[5], r, r); }
    if (!faded && !within && d2 < (phone ? 420 : 3600)) { // the driver leans with the car and looks into the bend, now and then at a rival
      const S = u.seat, w = k.crew, sc2 = S.scale, st2 = clamp(c.steer || 0, -1, 1), glance = Math.max(0, Math.sin(time * 0.37 + i * 2.1) - 0.93) * 9 * (i % 2 ? 1 : -1); k.look += (clamp(-st2 * 0.5 + glance, -0.9, 0.9) - k.look) * Math.min(1, dt * 6);
      A.compose(V.set(S.x, S.y, S.z), Q.setFromEuler(E.set(clamp(-acc * 0.004, -0.08, 0.1), 0, st2 * 0.07)), Sc.set(sc2, sc2, sc2)); B.multiplyMatrices(base, A); w.torso.setMatrixAt(w.torso.count++, B);
      A.compose(V.set(w.neck[0], w.neck[1], w.neck[2]), Q.setFromEuler(E.set(0, k.look, st2 * 0.06)), Sc.set(1, 1, 1)); F1.multiplyMatrices(B, A); w.head.setMatrixAt(w.head.count++, F1);
    }
    for (let q = 0; q < 2; q++) {
      const s = q ? -1 : 1;
      if (k.brake > 0.3 && !faded) local(brakes, i * 2 + q, base, s * u.brake[0], u.brake[1], u.brake[2], 0, 0, 1.15, 1.2, 1); else brakes.setMatrixAt(i * 2 + q, ZERO);
      if (c.nitroActive && !faded) local(flames, i * 2 + q, base, s * u.exhaust[0], u.exhaust[1], u.exhaust[2], 0, 0, 1.35, 1.35, 1.3 + Math.sin(time * 71 + i * 2 + q) * 0.35); else flames.setMatrixAt(i * 2 + q, ZERO);
    }
    const lift = c.height || 0, bs = clamp(1 - lift * 0.12, 0.3, 1), gb = c.spin || c.airborne ? flat(c) : base; local(blobs, i, gb, 0, 0.05 - lift, 0, 0, 0, bs, 1, bs); if (beams) local(beams, i, gb, 0, 0.08 - lift, 0, 0, 0, 1, 1, 1);
    if (d2 < 8100 && c.onPad) fx.pad(c, dt);
    if (d2 < 14400 && !c.airborne) { const a = Math.max(Math.abs(c.drift || 0), c.handbrake || c.drifting ? 0.35 + (c.slip || 0) * 0.65 : 0); if (a > 0.3 && c.speed > (c.handbrake ? 5 : 12)) fx.drift(c, a, dt); fx.spray(c, dt); if (c.offroad && c.speed > 6) fx.dust(c, dt); }
  }

  const world = {
    scene, camera: rig.camera, quality, buildMs: 0, onLightning: null,
    setCamera(m) { rig.setMode(m); },
    setGhost(g) {
      if (!g) { if (ghost) ghost.visible = false; return; }
      if (!ghost) { ghost = new THREE.Mesh(geoFor(bodyOf(g.carId || raceState.cars[0]?.carId), g.color || '#9fe8ff'), worldMaterial(U, { gloss: 0.8, transparent: true, opacity: 0.38, depthWrite: false, name: 'ghost' })); ghost.name = 'ghost'; ghost.rotation.order = 'YXZ'; ghost.renderOrder = 10; scene.add(ghost); }
      ghost.visible = true; ghost.position.set(g.pos.x, g.pos.y, g.pos.z); ghost.rotation.set(-(g.pitch || 0), g.heading, g.roll || 0);
    },
    update(state, dt) {
      dt = Math.min(dt, 0.1); time += dt; frame++; U.uTime.value = time; const list = state.cars; let focus = list[0];
      for (let i = 0; i < list.length; i++) { if (list[i].isPlayer) { focus = list[i]; break; } if (list[i].place === 1) focus = list[i]; }
      if (!focus) return;
      const evs = state.events; if (evs) for (let i = 0; i < evs.length; i++) handle(evs[i], focus);
      list0 = list; if (rig.mode !== 'cockpit' && inside) { inside.group.visible = false; inside = null; }
      rig.update(focus, dt, state);
      if (rig.mode === 'cockpit' && relay && frame % 45 === 0) { const l = focus.legs?.[(focus.leg || 1)]; const id = l && `${l.carId}|${l.color}`; if (l && !insides.has(id)) { warm = insideOf(l.carId, l.color); warm.group.matrix.makeScale(0, 0, 0); warm.group.matrixWorldNeedsUpdate = true; warm.group.visible = true; } } else if (warm && frame % 45 === 3) { if (warm !== inside) warm.group.visible = false; warm = null; } // the next leg's car is furnished in good time, and drawn at size nought once so the graphics card has it
      for (const w of crew.values()) w.torso.count = w.head.count = 0;
      for (let i = 0; i < cars.length; i++) if (list[i]) drawCar(list[i], cars[i], i, dt, focus);
      for (const r of rims) if (r) r.instanceMatrix.needsUpdate = true; for (const w of crew.values()) for (const m of [w.torso, w.head]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
      brakes.instanceMatrix.needsUpdate = flames.instanceMatrix.needsUpdate = blobs.instanceMatrix.needsUpdate = true; if (beams) beams.instanceMatrix.needsUpdate = true; if (shards) shards.instanceMatrix.needsUpdate = true;
      fx.setNear(rig.mode === 'cockpit' ? 1 : 0); const fast = rig.mode === 'cinematic' ? 0 : (rig.mode === 'cockpit' ? 0.5 : 1) * (clamp((focus.speed - 48) / 35) * 0.4 + (focus.nitroActive ? 0.65 : 0) + (focus.slipstream || 0) * 0.2);
      fx.update(dt, time, rig.camera, state, fast, rig.covered(focus.s) ? 0 : 1); fx.setPx(height / (2 * Math.tan((rig.camera.fov * Math.PI) / 360)));
      if (shadows) { // the shadow box sits ahead of the camera and moves in whole texels
        const el = rig.camera.matrixWorld.elements, l = Math.hypot(el[8], el[10]) || 1, cp = rig.camera.position, k = half * 0.72, step = ((2 * half) / sun.shadow.mapSize.x) * 8;
        const tx = Math.round((cp.x - (el[8] / l) * k) / step) * step, tz = Math.round((cp.z - (el[10] / l) * k) / step) * step, ty = focus.pos.y;
        sun.target.position.set(tx, ty, tz); sun.position.set(tx + sunDir.x * 300, ty + sunDir.y * 300, tz + sunDir.z * 300);
      }
      land.update(time); if (frame % 8 === 1) sc.update(rig.camera);
    },
    render() { renderer.setRenderTarget(null); renderer.autoClear = true; renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.render(scene, rig.camera); },
    resize(w, h) { rig.resize(w, h); fx.resize(w, h); height = h * renderer.getPixelRatio(); },
    dispose() {
      for (const it of insides.values()) it.dispose(); insides.clear();
      const seen = new Set(geos.values()); scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry) seen.add(o.geometry); if (o.material) seen.add(o.material); });
      for (const k in mats) seen.add(mats[k]); for (const o of extras.own) seen.add(o); for (const o of seen) o.dispose(); fx.dispose(); sun.dispose(); hemi.dispose(); scene.clear();
    },
  };
  fx.onLightning = () => world.onLightning?.();
  const size = renderer.getSize(new THREE.Vector2()); world.resize(size.x || 1280, size.y || 720); world.buildMs = performance.now() - t0;
  return world;
}
