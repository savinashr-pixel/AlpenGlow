// Every car in Valmora. The player's car has its own mesh in its exact paint; all others share one instanced mesh per body, tinted per car.
import * as THREE from 'three';
import { Geo, clamp, worldMaterial } from './util.js';
import { buildCarGeometry, buildWheelGeometry, buildFlameGeometry } from './cars.js';
import { INSIDE } from './roam-cockpit.js';
import { CARS } from '/shared/catalog.js';

const MAX = 64, bodyOf = (c) => c.body || CARS.find((k) => k.id === c.carId)?.body || 'coupe';

// Paint enters a car's vertex colours linearly, so two builds give "fixed part + paint part" and any paint can be added per instance.
function paintable(body, lod) {
  const a = buildCarGeometry(body, '#ffffff', { lod }), b = buildCarGeometry(body, '#c0c0c0', { lod }), ca = a.attributes.color.array, cb = b.attributes.color.array, k = new THREE.Color('#c0c0c0').r, n = ca.length, base = new Float32Array(n), part = new Float32Array(n);
  if (cb.length === n) for (let i = 0; i < n; i++) { part[i] = clamp((ca[i] - cb[i]) / (1 - k)); base[i] = Math.max(0, ca[i] - part[i]); } else base.set(ca);
  a.setAttribute('color', new THREE.BufferAttribute(base, 3)); a.setAttribute('paint', new THREE.BufferAttribute(part, 3)); b.dispose(); return a;
}

export function createCars({ scene, U, shadows, fx, crew, L }) {
  const mat = worldMaterial(U, { gloss: 0.5, name: 'car' }), tinted = worldMaterial(U, { gloss: 0.4, name: 'traffic' }), hook = tinted.onBeforeCompile, key = tinted.customProgramCacheKey();
  tinted.onBeforeCompile = (sh, r) => { hook(sh, r); sh.vertexShader = sh.vertexShader.replace('attribute float glow;', 'attribute float glow; attribute vec3 paint; attribute vec3 tint;').replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb += paint * tint;'); }; tinted.customProgramCacheKey = () => `${key}|tint`;
  const bg = new Geo(1); bg.box(0, -0.05, 0, 0.3, 0.1, 0.03, '#ff2030', { glow: 2.2, bottom: true }); const fleet = new Map(), own = new Map(), memo = new WeakMap();
  const inst = (g, m, n, name, order = 0) => { const im = new THREE.InstancedMesh(g, m, n); im.name = name; im.frustumCulled = false; im.renderOrder = order; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); return im; };
  const rims = [0, 1, 2, 3].map((k) => { const im = inst(buildWheelGeometry(k), mat, 160, 'wheel'); im.castShadow = shadows; return im; }), brakes = inst(bg.build(), mat, MAX * 2, 'brake'), flames = inst(buildFlameGeometry(), mat, MAX * 2, 'flame'), blobs = inst(fx.shadowG, fx.shadowM, MAX, 'fx:shadow', 3), beams = inst(fx.lightG, fx.lightM, MAX, 'fx:beam', 4);
  const player = new THREE.Mesh(new THREE.BufferGeometry(), mat); player.name = 'car:player'; player.castShadow = shadows; player.frustumCulled = false; player.rotation.order = 'YXZ'; scene.add(player); let look = '';
  function group(body, lod) { // full model close by, light one further off
    const id = body + lod; let f = fleet.get(id); if (f) return f; const g = paintable(body, lod), tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); tint.setUsage(THREE.DynamicDrawUsage); g.setAttribute('tint', tint);
    const im = inst(g, tinted, MAX, `cars:${id}`); im.castShadow = shadows && !lod; fleet.set(id, (f = { im, tint, u: g.userData })); return f;
  }
  const A = new THREE.Matrix4(), B = new THREE.Matrix4(), M = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), col = new THREE.Color(), one = new THREE.Vector3(1, 1, 1);
  const local = (im, base, x, y, z, ry, rx, sx, sy, sz) => { if (im.count >= im.instanceMatrix.count) return; A.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, 0)), S.set(sx, sy, sz)); B.multiplyMatrices(base, A); im.setMatrixAt(im.count++, B); };
  function parts(c, u, base, dt, time, night, close, i, near) {
    let k = memo.get(c); if (!k) memo.set(c, (k = { spin: 0, last: c.speed || 0, brake: 0 })); const W = u.wheels, st = -(c.steer || 0) * 0.42 + (c.drift || 0) * 0.3;
    if (dt > 0) { const acc = (c.speed - k.last) / dt; k.last = c.speed; k.brake += ((c.braking || c.handbrake || acc < -6 ? 1 : 0) - k.brake) * Math.min(1, dt * 12); } k.spin = (k.spin + ((c.speed || 0) * dt) / W[3]) % 6.283185;
    if (close && crew.inside && i === 0) { const lift = c.height || 0; M.compose(V.set(c.pos.x, c.pos.y, c.pos.z), Q.setFromEuler(E.set(-(c.pitch || 0), c.heading, c.roll || 0)), one); if (lift < 6) local(blobs, M, 0, 0.05 - lift, 0, 0, 0, 1, 1, 1); } else if (close) {
      for (let q = 0; q < 4; q++) { const s = q % 2 ? -1 : 1, front = q < 2, r = front ? W[3] : W[4]; local(rims[u.wheelStyle || 0], base, s * (front ? W[2] : W[6]), r, front ? W[0] : W[1], front ? st : 0, k.spin, W[5], r, r); }
      if (k.brake > 0.3) for (const s of [1, -1]) local(brakes, base, s * u.brake[0], u.brake[1], u.brake[2], 0, 0, 1.15, 1.2, 1);
      if (c.nitroActive) for (const s of [1, -1]) local(flames, base, s * u.exhaust[0], u.exhaust[1], u.exhaust[2], 0, 0, 1.35, 1.35, 1.3 + Math.sin(time * 71 + i * 2 + s) * 0.35);
      const lift = c.height || 0, b = clamp(1 - lift * 0.12, 0.3, 1); local(blobs, base, 0, 0.05 - lift, 0, 0, 0, b, 1, b);
    }
    if (near) crew.seat(c, u.seat, base, i === 0, dt); if (u.beacons && (c.siren || c.lights)) crew.beacons(u.beacons, base, time);
    if (night > 0.35 && i) local(beams, base, 0, 0.12 - (c.height || 0), 0, 0, 0, 1, 1, 1);
  }
  for (const b of ['hatch', 'suv', 'pickup', 'van', 'coupe', 'roadster']) for (const l of [0, 1]) group(b, l); group('patrol', 0); group('patrol', 1); // everyday traffic, made up front
  return {
    mat,
    update(p, traffic, dt, time, cam, night, hidePlayer, inside = null, bare = true) { // inside: the eased frame of first person; bare: no interior, so the body's own cabin shows
      for (const f of fleet.values()) f.im.count = 0; for (const im of [...rims, brakes, flames, blobs, beams]) im.count = 0;
      crew.begin(); const body = crew.body || bodyOf(p), k = body + (p.color || ''); if (k !== look) { look = k; let g = own.get(k); if (!g) { g = buildCarGeometry(body, p.color || '#ff6b35'); own.set(k, g); } player.geometry = g; }
      player.visible = !hidePlayer; player.layers.set(inside ? INSIDE : 0); player.position.set(p.pos.x, p.pos.y, p.pos.z); player.rotation.set(-(p.pitch || 0), p.heading, p.roll || 0); player.updateMatrixWorld(); crew.inside = inside; if (inside) { player.visible = bare; player.matrixWorld.copy(inside.matrix); player.matrixWorldAutoUpdate = false; } else player.matrixWorldAutoUpdate = true; if (!hidePlayer || inside) parts(p, player.geometry.userData, player.matrixWorld, dt, time, night, true, 0, true);
      let drawn = 0, sight = L.seen; if (traffic && traffic.length > L.cars) { const far = traffic.map((c) => Math.hypot(c.pos.x - cam.x, c.pos.z - cam.z)).sort((a, b) => a - b); sight = Math.min(sight, far[L.cars - 1] + 1e-3); } // too many: the nearest are drawn, never a gap close by
      if (traffic) for (let i = 0; i < traffic.length && drawn < L.cars; i++) {
        const c = traffic[i], d = Math.hypot(c.pos.x - cam.x, c.pos.z - cam.z); if (d > sight) continue; drawn++; const f = group(bodyOf(c), d < L.near ? 0 : 1), n = f.im.count++; M.compose(V.set(c.pos.x, c.pos.y, c.pos.z), Q.setFromEuler(E.set(-(c.pitch || 0), c.heading, c.roll || 0)), one); f.im.setMatrixAt(n, M); col.set(c.color || '#d9e2ec'); f.tint.setXYZ(n, col.r, col.g, col.b); parts(c, f.u, M, dt, time, night, d < 260, i + 1, d < L.faces);
      }
      crew.end(); for (const f of fleet.values()) { f.im.visible = f.im.count > 0; f.im.instanceMatrix.needsUpdate = f.tint.needsUpdate = true; } for (const im of [...rims, brakes, flames, blobs, beams]) { im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; }
    },
    get seat() { return player.geometry.userData?.seat; },
    dispose() { for (const f of fleet.values()) { f.im.geometry.dispose(); f.im.dispose(); } for (const g of own.values()) g.dispose(); for (const im of [...rims, brakes, flames]) im.geometry.dispose(); for (const im of [...rims, brakes, flames, blobs, beams]) im.dispose(); mat.dispose(); tinted.dispose(); },
  };
}
