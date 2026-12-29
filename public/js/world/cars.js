// Turns the car designs in car-specs.js into geometry, and builds wheels, flames and stand-alone cars.
import * as THREE from 'three';
import { Geo, C, mixHex, worldMaterial } from './util.js';
import { Shell, Body, greenhouse, MATTE } from './shell.js';
import { TRIM, LAMP, TAIL, CREAM, TAU, tub, cockpit, seats, steering } from './car-parts.js';
import { createDriver } from './people.js';
import { SPEC as FIRST } from './car-specs.js';
import { SPEC2 } from './car-specs2.js';

const SPEC = { ...FIRST, ...SPEC2 };
const RIM = '#c4c9d6', models = new Map(); // Body objects are pure maths, so they are shared
export const CAR_BODIES = Object.keys(SPEC);

// the opening for driver and passengers, and where the driver sits: head just under the roof
function cabin(sp, b) {
  const cb = sp.cab, z1 = sp.body.z[1], solo = !!(cb && cb.wb < 0.62) || sp.seat?.x === 0, t = sp.tub ? tub(...sp.tub) : tub(Math.min(cb.f - 0.3, cb.rf + 0.55), Math.max(z1 + 0.62, cb.blind ? Math.max(cb.r + 0.2, cb.rr - 0.12) : cb.rr + (cb.r - cb.rr) * 0.35), cb.wb * 0.78), st = sp.seat || {}, roofY = st.top ?? cb.h, scale = st.scale ?? Math.min(0.96, 0.8 + Math.max(0, roofY - 1.0) * 0.28);
  const seat = { x: st.x ?? (solo ? 0 : Math.min(0.34, cb.wt * 0.54)), z: st.z ?? Math.min(cb.rf - 0.42, t.zc + 0.12), scale }, deck = b.topY(seat.x, seat.z); seat.y = Math.min(roofY - 0.05 - 0.86 * scale, deck - 0.1);
  return { tub: t, seat, roofY, deck, solo, floor: Math.max(b.B(seat.z) + 0.06, seat.y - 0.2) };
}
// the same measures for whoever furnishes the inside (interiors.js)
export function cabinOf(body) { const key = SPEC[body] ? body : 'coupe', sp = SPEC[key], b = models.get(key + 0) || new Body(sp.body); models.set(key + 0, b); return { ...cabin(sp, b), key, body: b, cab: sp.cab || null, track: sp.track }; }

// lod 0: full detail. lod 1: a plain shell of a few hundred triangles for cars in the distance. bare: no seats, dash or wheel (interiors.js brings its own)
export function buildCarGeometry(body, paint, { lod = 0, bare = false } = {}) {
  const key = SPEC[body] ? body : 'coupe', sp = SPEC[key], W = sp.body.wheels, id = key + lod; let b = models.get(id);
  if (!b) models.set(id, (b = new Body(lod ? { ...sp.body, closed: [0, 1] } : sp.body)));
  const second = mixHex(paint, C(paint).getHSL({}).l > 0.5 ? '#14142a' : '#ffffff', 0.84), sh = new Shell(), z0 = sp.body.z[0], z1 = sp.body.z[1];
  const k = { sh, b, bare, paint, second, dark: mixHex(paint, '#0b0b18', 0.62), light: mixHex(paint, '#ffffff', 0.12) }, colour = sp.livery ? (x, y, z, j) => (j >= (lod ? 1 : 3) ? '#f6f8fb' : '#0f7f86') : sp.twoTone ? (x, y, z, j) => (j >= (lod ? 1 : 3) ? second : paint) : null;
  const cb = sp.cab, { tub: t, seat, roofY, deck, solo, floor } = cabin(sp, b), st = sp.seat || {}, scale = seat.scale;
  b.skin(sh, paint, lod ? { stations: 9, NL: 1, NU: 4, colour } : { colour, NU: sp.twoTone ? 16 : 13, hole: t.inside });
  if (sp.cab) greenhouse(sh, b, sp.cab, { roof: sp.livery ? '#f6f8fb' : sp.roof === 'second' ? second : sp.roof === 'cream' ? CREAM : paint, pillar: sp.livery ? '#f6f8fb' : sp.twoTone ? second : sp.cab.glassRoof ? k.dark : paint, detail: lod ? 0.4 : 1, solid: !!lod });
  const bx = Math.min(sp.br[0], 0.7), bz = b.endZ(bx, Math.min(sp.br[1], b.T(z1) - 0.05), -1);
  if (!lod) {
    if (sp.lip) b.lips(sh, sp.lip === 'trim' ? TRIM : second, { w: 0.085, out: 0.045 }); else b.lips(sh, sp.livery ? '#0f7f86' : paint, { w: 0.05, out: 0.014 });
    for (const a of b.open) { const x = b.W(a.z) - W[4] - 0.2; for (const s of [1, -1]) sh.disc(x, a.r, a.z, a.R + 0.02, 'x', s, '#101018', { mirror: true, n: 18, floor: Math.max(0.13, b.B(a.z) - 0.05), ceil: (z) => Math.min(b.topY(x, z), b.topY(x, z + 0.12), b.topY(x, z - 0.12)) - 0.05, glow: MATTE }); } // closed from both sides // dark wells behind the wheels
    const wy = seat.y + 0.4 * scale, wz = seat.z + 0.42 * scale; cockpit(k, t, floor); if (!bare) { seats(k, seat, st.col, solo || st.single); steering(k, seat.x, wy, wz, 0.15 * scale); } if (cb && !bare) sh.rbox(0, deck + 0.0, wz + 0.2, t.w * 1.9, 0.2, 0.24, 0.08, '#24232e');
    sp.draw(k); const py = Math.max(0.36, b.B(z1) + 0.17); if (!sp.noPlate) sh.rbox(0, py, b.endZ(0, py, -1) - 0.02, 0.46, 0.12, 0.02, 0.008, '#f2f2f2', { seg: 1 });
  } else {
    const y = b.M(z0) + (b.T(z0) - b.M(z0)) * 0.35; sh.rbox(0.6, y, b.endZ(0.6, y, 1), 0.26, 0.12, 0.05, 0.02, LAMP, { glow: 0.95, mirror: true, seg: 1 }); sh.rbox(sp.br[0], sp.br[1], bz, 0.24, 0.1, 0.05, 0.02, TAIL, { glow: 0.8, mirror: true, seg: 1 });
    if (key === 'buggy') sh.rbox(0, 1.3, -0.3, 1.1, 0.56, 0.9, 0.2, second, { seg: 1 });
  }
  const geo = sh.build(), tr = sp.track || [b.W(W[0]) - W[4] / 2 + 0.02, b.W(W[1]) - W[4] / 2 + 0.02];
  geo.userData = { wheels: [W[0], W[1], tr[0], W[2], W[3], W[4], tr[1]], tailZ: z1, exhaust: [sp.ex[0], sp.ex[1], sp.ex[2] ?? b.endZ(sp.ex[0], Math.max(sp.ex[1], 0.42), -1) - 0.1], brake: [sp.br[0], sp.br[1], bz - 0.03], height: sp.cab ? sp.cab.h : 1.3, seat, wheelStyle: sp.rim || 0, beacons: sp.beacons || null };
  return geo;
}

// Unit wheel: radius 1, width 1 along x, alike on both faces and closed all round.
// style 0: five double spokes, 1: flat turbine disc, 2: fine wire spokes, 3: chunky off-road steel
// lite: a dozen segments and a flat face, for phones
export function buildWheelGeometry(style = 0, { lite = false } = {}) {
  const sh = new Shell(), n = lite ? 12 : 22, ring = (r, x) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU; return [x, Math.sin(a) * r, Math.cos(a) * r]; });
  if (lite) { sh.grid([[0.62, 0.46], [0.94, 0.5], [1, 0.3], [1, -0.3], [0.94, -0.5], [0.62, -0.46]].map(([r, x]) => ring(r, x)), '#1c1c25', { closed: true, glow: MATTE }); for (const s of [1, -1]) sh.grid([ring(0.64, 0.46 * s), ring(0.36, 0.4 * s), ring(0, 0.42 * s)], (i, j) => (i ? '#3a3d49' : j % 2 ? RIM : '#5a5e6b'), { closed: true, flip: s > 0, sharp: true }); return sh.build(); }
  sh.grid([[0.64, 0.42], [0.74, 0.5], [0.9, 0.5], [0.97, 0.42], [1, 0.25], [1, -0.25], [0.97, -0.42], [0.9, -0.5], [0.74, -0.5], [0.64, -0.42]].map(([r, x]) => ring(r, x)), '#1c1c25', { closed: true, glow: MATTE });
  for (const s of [1, -1]) {
    const face = (rows, col) => sh.grid(rows.map(([r, x]) => ring(r, x * s)), col, { closed: true, flip: s > 0 });
    face([[0.67, 0.45], [0.64, 0.475], [0.58, 0.46], [0.56, 0.28]], RIM); face([[0.58, 0.2], [0, 0.2]], '#24252f'); face([[0.44, 0.215], [0.2, 0.215]], '#777c8a'); face([[0.16, 0.36], [0.13, 0.42], [0, 0.43]], '#e8ebf2');
    const P = (r, t, w, x) => [x * s, Math.sin(t) * r + Math.cos(t) * w, Math.cos(t) * r - Math.sin(t) * w], spoke = (list, col) => sh.grid(list.map(([r, t, w, x]) => [P(r, t, -w, x - 0.05), P(r, t, -w * 0.6, x), P(r, t, w * 0.6, x), P(r, t, w, x - 0.05)]), col, { flip: s < 0 });
    if (style === 1) { face([[0.62, 0.45], [0.5, 0.42], [0.14, 0.44]], '#8d93a4'); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; spoke([[0.2, a, 0.035, 0.47], [0.42, a + 0.16, 0.05, 0.46], [0.6, a + 0.34, 0.04, 0.47]], i % 3 ? '#3a3d49' : RIM); } }
    else if (style === 2) for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; spoke([[0.12, a + (i % 2 ? 0.3 : -0.3), 0.022, 0.4], [0.6, a, 0.022, i % 2 ? 0.44 : 0.4]], '#e4e7ef'); }
    else if (style === 3) { for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; spoke([[0.1, a, 0.1, 0.4], [0.36, a, 0.12, 0.43], [0.6, a, 0.17, 0.42]], '#5a5e6b'); } for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * TAU; sh.rbox(0.42 * s, Math.sin(a) * 0.24, Math.cos(a) * 0.24, 0.08, 0.07, 0.07, 0.02, RIM, { seg: 1 }); } }
    else for (let i = 0; i < 5; i++) for (const o of [-0.17, 0.17]) { const a = (i / 5) * TAU + o; spoke([[0.12, (i / 5) * TAU + o * 0.7, 0.075, 0.36], [0.4, a, 0.055, 0.4], [0.59, a, 0.05, 0.44]], RIM); }
  }
  return sh.build();
}
// Flame cone pointing to -z, unit length
export function buildFlameGeometry() {
  const g = new Geo(8), n = 9;
  for (const [r, l, col, gl] of [[0.15, 1, '#3f7bff', 1.4], [0.085, 0.62, '#e8fbff', 2.2]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, P = (t, q, z) => [Math.cos(t) * q, Math.sin(t) * q, z]; g.tri(P(a, r, -0.16 * l), P(b, r, -0.16 * l), [0, 0, -l], col, gl).tri(P(b, r, -0.16 * l), P(a, r, -0.16 * l), [0, 0, 0], col, gl); }
  return g.build();
}

const plainU = () => ({ uTop: { value: C('#33407a') }, uMid: { value: C('#8f86c8') }, uHor: { value: C('#ffd9c4') }, uFog: { value: C('#ffd9c4') }, uSunCol: { value: C('#ffe0c0') }, uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.6).normalize() }, uGlow: { value: 1 }, uFlash: { value: 0 }, uTime: { value: 0 }, uFogNF: { value: new THREE.Vector2(1e6, 2e6) }, uFogMax: { value: 0 } });

// Stand-alone car for menus and tools. group.userData.set({steer, spin, brake, nitro}) animates it; .dispose() frees it.
// opts.driver: a style from people.js, or false for an empty car.
export function createCarMesh(body, color, uniforms = null, { driver = 0 } = {}) {
  const U = uniforms || plainU(), group = new THREE.Group(), geo = buildCarGeometry(body, color), mat = worldMaterial(U, { gloss: 0.55, name: 'car' });
  const u = geo.userData, wg = buildWheelGeometry(u.wheelStyle), fg = buildFlameGeometry(), bodyM = new THREE.Mesh(geo, mat); bodyM.castShadow = true; bodyM.name = 'car'; group.add(bodyM);
  const wheels = [], [zf, zr, x, rf, rr, w, xr] = u.wheels;
  for (const [sx, z, r] of [[1, zf, rf], [-1, zf, rf], [1, zr, rr], [-1, zr, rr]]) { const tx = z === zf ? x : xr; const m = new THREE.Mesh(wg, mat); m.name = 'wheel'; m.castShadow = true; m.position.set(sx * tx, r, z); m.scale.set(w, r, r); m.rotation.order = 'YXZ'; group.add(m); wheels.push(m); }
  const flames = [1, -1].map((s) => { const m = new THREE.Mesh(fg, mat); m.name = 'flame'; m.position.set(s * u.exhaust[0], u.exhaust[1], u.exhaust[2]); m.visible = false; group.add(m); return m; });
  const bl = new Geo(1); for (const s of [1, -1]) bl.box(s * u.brake[0], u.brake[1] - 0.05, u.brake[2], 0.26, 0.09, 0.03, '#ff2030', { glow: 2, bottom: true });
  const brake = new THREE.Mesh(bl.build(), mat); brake.name = 'brake'; brake.visible = false; group.add(brake);
  let t = 0, man = null; if (driver !== false && u.seat) { man = createDriver(driver, mat, U); man.position.set(u.seat.x, u.seat.y, u.seat.z); man.scale.setScalar(u.seat.scale); group.add(man); }
  group.userData = {
    set({ steer = 0, spin = 0, brake: b = false, nitro = false }) {
      wheels[0].rotation.y = wheels[1].rotation.y = -steer * 0.45; for (const q of wheels) q.rotation.x = spin;
      man?.userData.set({ steer, look: -steer * 0.5, lean: steer * 0.5, nod: 0 }); brake.visible = b; t += 1; for (const f of flames) { f.visible = nitro; f.scale.set(1.2, 1.2, 1.5 + Math.sin(t * 1.9) * 0.35); }
    },
    seat: u.seat,
    dispose() { man?.userData.dispose(); geo.dispose(); wg.dispose(); fg.dispose(); brake.geometry.dispose(); mat.dispose(); },
  };
  return group;
}
