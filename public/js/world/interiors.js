// The inside of the player's car, seen from the driver's eyes. Every car has its own design (interior-specs.js, interior-specs2.js); all invented.
//   const it = createInterior(carId, color, { uniforms?, distance? })
//   It includes bonnet, pillars, roof, mirrors and the driver's arms, so nothing else of the player's car body or driver is needed.
//   it.group   the whole car as seen from inside: bare body shell, dash, gauges, seats, wheel, gloved hands. Give it the car's position and
//              rotation (same origin as the car mesh) and hide the ordinary car mesh and driver. Road wheels, lights and flames stay yours.
//   it.eye     {x, y, z} of the driver's eyes in the car's space (+Z forward)
//   it.wheel   the turning part of the steering wheel
//   it.update({ speed, topSpeed, nitro, steer, dt, nitroActive?, siren? })   speeds in m/s, nitro 0..1, steer -1..1 (+ right)
//   it.dispose()
import * as THREE from 'three';
import { C, clamp, mixHex, worldMaterial } from './util.js';
import { Shell } from './shell.js';
import { buildCarGeometry, cabinOf } from './cars.js';
import { Fit, WHEELS, dash, doors, seatFor, tunnel, mirror } from './interior-parts.js';
import { INSIDE } from './interior-specs.js';
import { INSIDE2 } from './interior-specs2.js';
import { CARS } from '/shared/catalog.js';

const ALL = { ...INSIDE, ...INSIDE2 };
export const INTERIORS = Object.keys(ALL);
const plain = () => ({ uTop: { value: C('#33407a') }, uMid: { value: C('#8f86c8') }, uHor: { value: C('#ffd9c4') }, uFog: { value: C('#ffd9c4') }, uSunCol: { value: C('#ffe0c0') }, uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.6).normalize() }, uGlow: { value: 1 }, uFlash: { value: 0 }, uTime: { value: 0 }, uFogNF: { value: new THREE.Vector2(1e6, 2e6) }, uFogMax: { value: 0 } });

export function createInterior(carId, color = '#ff5a4f', { uniforms = null } = {}) {
  const U = uniforms || plain(), body = CARS.find((c) => c.id === carId)?.body || (carId === 'patrol' ? 'patrol' : 'coupe'), D = ALL[carId] || ALL.nibbin, m = cabinOf(body), S = m.seat, e = S.scale;
  const paintM = worldMaterial(U, { gloss: 0.5, name: 'car' }), mat = worldMaterial(U, { side: THREE.DoubleSide, name: 'interior' }), second = mixHex(color, C(color).getHSL({}).l > 0.5 ? '#14142a' : '#ffffff', 0.84);
  // where things go: the eyes, the front edge of the opening, the dash between them
  const zf = m.tub.z0 + 0.03, w = Math.min(m.tub.w, m.body.W(S.z + 0.5) * 0.9), yf = m.body.topY(S.x * 0.6, zf), high = S.y + 0.77 * e, eye = { x: S.x, y: Math.min(high, Math.max(yf + 0.19, m.cab ? m.roofY - 0.2 : high)), z: S.z + 0.06 }, zn = Math.min(zf - 0.1, S.z + 0.8), yt = clamp(yf + 0.035, eye.y - 0.4, eye.y - 0.15), gy = eye.y - 0.37 * (zn - eye.z);
  const k = new Fit(new Shell(), mat, { S, eye, zf, zn, yt, gy, w, floor: m.floor, roofY: m.roofY, solo: m.solo, cab: m.cab, open: !m.cab, body: m.body, paint: color, second, dark: mixHex(color, '#0b0b18', 0.62), pale: mixHex(color, '#ffffff', 0.4), Shell });
  const add = (geo, material, name) => { const q = new THREE.Mesh(k.keep(geo), material); q.name = name; q.frustumCulled = false; k.group.add(q); return q; }; k.group.name = 'interior';
  add(buildCarGeometry(body, color, { bare: true }), paintM, 'interior:shell');

  // steering wheel: a holder that leans back, with the turning part inside
  const W = { style: 'three', r: 0.17, rim: '#1b1b24', spoke: '#2a2a36', hub: '#22222c', metal: '#c9ccd6', glove: '#2b2b36', sleeve: '#33406a', turn: 1.35, tilt: 0.42, drop: 0.3, reach: 0.5, ...D.wheel }, holder = k.face(S.x, eye.y - W.drop, Math.min(eye.z + W.reach, zn - 0.09), W.tilt), wheel = new THREE.Group(); holder.add(wheel); k.wheelHolder = holder; k.wheelPart = wheel;
  let hold; k.part(Shell, (sh) => { hold = WHEELS[W.style](sh, W.r, W); }, wheel).name = 'interior:wheel'; k.part(Shell, (sh) => sh.tube([[0, 0, -0.03], [0, -0.05, -0.34]], 0.026, '#17171f', { seg: 8 }), holder);
  D.build(k, { dash: (o) => dash(k, o), doors: (...a) => doors(k, ...a), seat: (...a) => seatFor(k, ...a), tunnel: (...a) => tunnel(k, ...a), mirror: (...a) => mirror(k, ...a) });
  if (k.sh.p.length) add(k.sh.build(), mat, 'interior:trim');

  // gloved hands stay on the rim; the forearms follow them from the elbows
  const palm = k.keep(((sh) => { sh.rbox(0, 0, 0.004, 0.05, 0.085, 0.062, 0.022, W.glove); for (let i = 0; i < 4; i++) sh.rbox(-0.012, 0.03 - i * 0.02, 0.026, 0.05, 0.017, 0.022, 0.008, mixHex(W.glove, '#ffffff', 0.08), { seg: 1 }); sh.rbox(0.02, 0.046, 0.016, 0.02, 0.036, 0.022, 0.009, W.glove, { seg: 1, rz: 0.5 }); return sh.build(); })(new Shell()));
  const arm = k.keep(((sh) => { sh.tube([[0, 0, 0], [0, 0, 0.55], [0, 0, 1]], 0.052, W.sleeve, { seg: 9, r1: 0.032 }); return sh.build(); })(new Shell()));
  const hands = hold.map(([x, y], i) => { const s = i ? -1 : 1, h = new THREE.Mesh(palm, mat), a = new THREE.Mesh(arm, mat); h.position.set(x * W.r, y * W.r, 0.006); h.scale.x = s; h.rotation.z = s * 0.1; h.frustumCulled = a.frustumCulled = false; h.material = a.material = mat; wheel.add(h); k.group.add(a); return { h, a, elbow: new THREE.Vector3(S.x - s * 0.25 * e, eye.y - 0.5 * e, S.z + 0.2) }; });
  const V = new THREE.Vector3(), Qh = new THREE.Vector3(), state = { v: 0, kmh: 0, nitro: 0.4, steer: 0, t: 0, dt: 0, burn: 0, siren: false }; let st = 0;
  const api = {
    group: k.group, wheel, eye,
    update({ speed = 0, topSpeed = 80, nitro = 0, steer = 0, dt = 1 / 60, nitroActive = false, siren = false } = {}) {
      st += (clamp(steer, -1, 1) - st) * Math.min(1, dt * 11); const s = state; s.dt = dt; s.t += dt; s.v = Math.abs(speed) / Math.max(1, topSpeed * 1.12); s.kmh = Math.abs(speed) * 3.6; s.top = topSpeed * 3.6; s.nitro = nitro; s.steer = st; s.burn += ((nitroActive ? 1 : 0) - s.burn) * Math.min(1, dt * 9); s.siren = siren;
      wheel.rotation.z = -st * W.turn; for (const f of k.live) f(s);
      holder.updateMatrix(); wheel.updateMatrix(); for (const q of hands) { Qh.copy(q.h.position).applyMatrix4(wheel.matrix).applyMatrix4(holder.matrix); q.a.position.copy(q.elbow); V.subVectors(Qh, q.elbow); const l = V.length(); q.a.scale.set(1, 1, l * 0.97); q.a.quaternion.setFromUnitVectors(Z, V.multiplyScalar(1 / l)); }
    },
    dispose() { for (const o of k.own) o.dispose(); paintM.dispose(); mat.dispose(); k.group.removeFromParent(); k.group.clear(); },
  };
  api.update({}); return api;
}
const Z = new THREE.Vector3(0, 0, 1);
