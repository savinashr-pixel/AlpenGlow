// Valmora's cameras: chase, close, hood, a slow cinematic orbit and the free photo camera. All stay above the ground and out of walls.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';

export const LIMIT = 300 / 3.6; // the speed limit for every car, m/s: field of view, streaks and shake are scaled to it
const WATER = 0, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const MODES = { chase: { dist: 7.6, h: 2.95, look: 11, lookH: 1.15, fov: 63 }, close: { dist: 5.3, h: 2.05, look: 12, lookH: 1.15, fov: 68 }, hood: { dist: -0.35, h: 1.32, look: 22, lookH: 0.95, fov: 72 } };

export function createRoamCamera(map) {
  const cam = new THREE.PerspectiveCamera(63, 1.6, 0.3, 14000), at = new THREE.Vector3(), near = [];
  let mode = 'chase', photo = null, yaw = null, y = 0, grade = 0, kick = 0, shake = 0, reach = 1, t = 0, snap = true;
  const fit = (fov) => { const f = cam.aspect < 1.25 ? fov + (1.25 - cam.aspect) * 26 : fov; if (Math.abs(cam.fov - f) > 0.02) { cam.fov = f; cam.updateProjectionMatrix(); } };
  // how far along the line from the car to the wanted spot the view stays clear of buildings and the arena's walls (0..1)
  function clear(ax, az, bx, bz, top) {
    map.collidersNear((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2 + 1, near); let best = 1;
    for (let i = 0; i < near.length; i++) {
      const c = near[i]; if (c.soft || c.h < 3 || c.h + 1 < top || (c.kind === 'circle' && c.r < 1.4)) continue;
      const s = Math.sin(c.rot || 0), k = Math.cos(c.rot || 0), hx = c.kind === 'box' ? c.hx + 0.5 : c.r * 1.7 + 0.5, hz = c.kind === 'box' ? c.hz + 0.5 : hx; // rocks and ice lean out beyond their foot
      const px = (ax - c.x) * k - (az - c.z) * s, pz = (ax - c.x) * s + (az - c.z) * k, dx = (bx - ax) * k - (bz - az) * s, dz = (bx - ax) * s + (bz - az) * k;
      let lo = 0, hi = 1, ok = true;
      for (const [p, d, h] of [[px, dx, hx], [pz, dz, hz]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(p) > h) ok = false; continue; } const u = (-h - p) / d, v = (h - p) / d; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
      if (ok && lo < hi && lo > 0.02) best = Math.min(best, lo);
    }
    return best;
  }
  // the ice vaults: how far inside one's thick shell a point is (0 = outside), and how high the roof is there
  const vault = (x, z) => { for (const c of map.caves) { const P = c.points, big = c.id === 'cathedral', R = c.width / 2 + (big ? 14 : 8.5); if (Math.abs(P[P.length >> 1].x - x) + Math.abs(P[P.length >> 1].z - z) > 260) continue; for (let i = 0; i < P.length; i++) if ((P[i].x - x) ** 2 + (P[i].z - z) ** 2 < R * R) return big ? 12 : 4.6; } return 0; };
  const floor = (x, z) => Math.max(map.heightAt(x, z), map.groundAt(x, z), WATER); // never under the land, never under water
  function chase(c, dt, m, hood) {
    const slip = wrap((c.course ?? c.heading) - c.heading), back = c.speed < -1 ? 0 : slip * (hood ? 0 : 0.55), target = c.heading + back;
    if (yaw === null || snap) { yaw = target; y = c.pos.y; reach = 1; }
    yaw += wrap(target - yaw) * (1 - Math.exp(-dt * (hood ? 16 : 6.5))); y = clamp(lerp(c.pos.y, y, Math.exp(-dt * 14)), c.pos.y - 1.2, c.pos.y + 1.2);
    const sx = Math.sin(yaw), cz = Math.cos(yaw), g = c.airborne ? 0 : clamp((map.heightAt(c.pos.x + sx * 7, c.pos.z + cz * 7) - map.heightAt(c.pos.x - sx * 7, c.pos.z - cz * 7)) / 14, -0.4, 0.4); grade = snap ? g : lerp(g, grade, Math.exp(-dt * 6));
    let dist = m.dist + (hood ? 0 : kick * 0.9), h = m.h; const ex = c.pos.x - sx * dist, ez = c.pos.z - cz * dist;
    if (!hood) { const r = clear(c.pos.x, c.pos.z, ex, ez, 3); reach = r < reach ? r : Math.min(r, reach + dt * 1.2); dist *= Math.max(0.3, reach); h += (1 - reach) * 1.1; }
    cam.position.set(c.pos.x - sx * dist, y + h - grade * dist * 0.75, c.pos.z - cz * dist);
    cam.position.y = Math.max(cam.position.y, floor(cam.position.x, cam.position.z) + (hood ? 0.95 : 1.15)); if (vault(c.pos.x, c.pos.z)) cam.position.y = Math.min(cam.position.y, c.pos.y + 4.6);
    at.set(c.pos.x + sx * m.look, y + m.lookH + grade * m.look * 0.8, c.pos.z + cz * m.look); cam.up.set(0, 1, 0); cam.lookAt(at); if (hood) cam.rotateZ((c.roll || 0) * 0.6); fit(m.fov + clamp(c.speed / LIMIT) * 13 + kick * 9);
  }
  // from the driver's seat. The car's frame is eased: hills tilt the view gently, and in a barrel roll the horizon leans only a little.
  // `frame` is that eased frame; whatever belongs to the car's inside is drawn in it, so the cabin never swims against the eyes.
  const frame = { matrix: new THREE.Matrix4(), pos: new THREE.Vector3(), q: new THREE.Quaternion() }, eye = new THREE.Vector3(0.34, 1.05, -0.1), e = new THREE.Euler(0, 0, 0, 'YXZ'), q2 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1); let pit = 0, rol = 0, aside = 0, turn = 0, room = 0, wide = 0, look = 0, head = 0, surge = 0, was = 0, steady = 0;
  function cockpit(c, dt) {
    const f = (r) => 1 - Math.exp(-dt * r), rr = wrap(c.roll || 0), pp = wrap(c.pitch || 0), air = c.airborne ? 1 : 0; steady += (air - steady) * f(air ? 8 : 3);
    const wantR = Math.abs(rr) > 1.2 ? 0 : 0.42 * Math.tanh(rr / 0.5) * (1 - steady * 0.6), wantP = 0.5 * Math.tanh(pp / 0.5) * (1 - steady * 0.35), course = c.course ?? c.heading, slip = Math.abs(c.speed) > 6 && c.speed > 0 ? clamp(wrap(course - c.heading), -0.5, 0.5) : 0;
    if (snap) { pit = wantP; rol = wantR; head = c.heading; look = 0; y = c.pos.y; surge = 0; was = c.speed || 0; } else { pit += (wantP - pit) * f(9); rol += (wantR - rol) * f(5); head += wrap(c.heading - head) * f(26); look += (slip * 0.6 - (c.steer || 0) * 0.11 - look) * f(4); y = clamp(lerp(c.pos.y, y, Math.exp(-dt * 24)), c.pos.y - 0.12, c.pos.y + 0.12); }
    turn += (aside - turn) * f(2.5); wide += (room - wide) * f(2.5); const acc = dt > 0 ? clamp(((c.speed || 0) - was) / dt / 40, -1, 1) : 0; was = c.speed || 0; surge += (acc - surge) * f(3); // the head sways a couple of centimetres
    frame.pos.set(c.pos.x, y, c.pos.z); frame.q.setFromEuler(e.set(-pit, head, rol)); frame.matrix.compose(frame.pos, frame.q, one);
    cam.position.set(eye.x + (c.steer || 0) * 0.012, eye.y - Math.abs(surge) * 0.006, eye.z - surge * 0.025).applyMatrix4(frame.matrix); cam.quaternion.copy(frame.q).multiply(q2.setFromEuler(e.set(-0.1, Math.PI + look + turn, 0))); fit(72 + wide + clamp(c.speed / LIMIT) * 7 + kick * 4);
  }
  function orbit(c, a, pitch, dist, h, fov, roll) {
    const k = Math.cos(pitch) * dist, dx = Math.sin(a) * k, dz = Math.cos(a) * k; let r = clear(c.pos.x, c.pos.z, c.pos.x + dx, c.pos.z + dz, h + Math.sin(pitch) * dist); const roof = vault(c.pos.x, c.pos.z);
    if (roof) r = Math.min(r, (roof > 5 ? 9 : 5) / Math.max(1, k)); else while (r > 0.15 && vault(c.pos.x + dx * r, c.pos.z + dz * r)) r -= 0.05; // inside the ice stay inside, outside stay outside
    const x = c.pos.x + dx * r, z = c.pos.z + dz * r; let y = Math.max(c.pos.y + h + Math.sin(pitch) * dist, floor(x, z) + 1); if (roof) y = Math.min(y, c.pos.y + roof);
    for (let i = 1; i < 8; i++) { const f = i / 8, gy = floor(c.pos.x + dx * r * f, c.pos.z + dz * r * f) + 0.3, ly = c.pos.y + 0.8 + (y - c.pos.y - 0.8) * f; if (gy > ly) y += (gy - ly) / f; } // look over a crest instead of through it
    for (const [u, v] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) y = Math.max(y, floor(x + u, z + v) + (r * k > 4 ? 0.7 : 0.35)); if (roof) y = Math.min(y, c.pos.y + roof);
    cam.position.set(x, y, z); at.set(c.pos.x, c.pos.y + Math.max(0.6, h * 0.8), c.pos.z); cam.up.set(0, 1, 0); cam.lookAt(at); if (roll) cam.rotateZ(roll); fit(fov);
  }
  return {
    camera: cam, get mode() { return photo ? 'photo' : mode; }, frame, setEye(v, guest = false) { eye.set(v.x, v.y, v.z - (guest ? 0.13 : 0)); aside = guest ? -Math.sign(v.x) * 0.14 : 0; room = guest ? 6 + clamp((1.6 - cam.aspect) * 25, 0, 8) : 0; }, // with a passenger the view opens a little to their side
    setMode(m) { if (m === 'cinematic' || m === 'cockpit' || MODES[m]) { mode = m; snap = true; } }, setPhoto(p) { photo = p; snap = true; }, snap() { snap = true; },
    kick(v) { shake = Math.min(1, shake + v); },
    update(c, dt) {
      t += dt; kick += ((c.nitroActive ? 1 : c.boost ? 0.4 : 0) - kick) * (1 - Math.exp(-dt * 5));
      if (photo) { orbit(c, c.heading + (photo.yaw ?? 2.6), photo.pitch ?? 0.18, photo.dist ?? 8, photo.height ?? 1, photo.fov ?? 45, photo.roll || 0); cam.updateMatrixWorld(); return; }
      if (mode === 'cinematic') orbit(c, c.heading + 2.4 + Math.sin(t * 0.13) * 1.5, 0.2 + 0.12 * Math.sin(t * 0.21), 13 + 5 * Math.sin(t * 0.17), 1, 48, 0); else if (mode === 'cockpit') cockpit(c, dt); else chase(c, dt, MODES[mode], mode === 'hood');
      snap = false; shake *= Math.exp(-dt * 5.5); const a = shake * 0.22 + (mode === 'cinematic' ? 0 : kick * 0.018 + (c.offroad && !c.airborne ? clamp(Math.abs(c.speed) / (LIMIT * 0.55)) * 0.03 : 0)) * (mode === 'cockpit' ? 0.3 : 1);
      if (a > 0.002 && dt > 0) { cam.position.x += Math.sin(t * 47) * a * 0.6; cam.position.y += Math.sin(t * 61 + 1) * a; cam.rotateZ(Math.sin(t * 39) * a * 0.05); }
      cam.updateMatrixWorld();
    },
    resize(w, h) { cam.aspect = w / h; cam.updateProjectionMatrix(); },
  };
}
