// Chase, close, hood, cockpit and cinematic cameras.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';

const FAST = 83.3; // the speed limit, m/s: views and streaks are at their widest here
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const MODES = { chase: { dist: 7.6, h: 2.95, look: 11, lookH: 1.15, fov: 63 }, close: { dist: 5.3, h: 2.05, look: 12, lookH: 1.15, fov: 68 }, hood: { dist: -0.35, h: 1.32, look: 22, lookH: 0.95, fov: 72 }, cockpit: { fov: 68 } };
const SHOTS = ['side', 'heli', 'front', 'side', 'lead', 'heli'], RACING = { phase: 'racing' };

export function createCameraRig(track, ground) {
  const cam = new THREE.PerspectiveCamera(63, 1.6, 0.25, 6000), at = new THREE.Vector3(), want = new THREE.Vector3(), post = new THREE.Vector3(), n = track.samples.length;
  let mode = 'chase', yaw = null, shake = 0, kick = 0, wide = false, lost = 0, shot = -1, shotT = 0, seed = 0, snap = true, y = 0, t = 0;
  const fit = (fov) => { const f = cam.aspect < 1.25 ? fov + (1.25 - cam.aspect) * 26 : fov; if (Math.abs(cam.fov - f) > 0.02) { cam.fov = f; cam.updateProjectionMatrix(); } };
  const feature = (s) => ground.feat[(((Math.floor((s / track.length) * n) % n) + n) % n)];
  const at0 = (c, ds, d, h) => { if (!c.branch || !track.sampleFor) return track.toWorld(c.s + ds, d, h); const q = track.sampleFor(c, ds), p = q.pos; return { x: p.x + q.right.x * d + q.up.x * h, y: p.y + q.right.y * d + q.up.y * h, z: p.z + q.right.z * d + q.up.z * h }; };
  // from the driver's eyes. seat(c, dt) gives the car's matrix with its roll already calmed, and the eyes in the car's space
  const base = new THREE.Quaternion(), turn = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ'), head = { x: 0, y: 0, z: 0, yaw: 0, v: 0, h: 0 }, scl = new THREE.Vector3();
  function cockpit(c, dt) {
    const p = api.seat?.(c, dt); if (!p) { chase(c, dt, MODES.hood, RACING, true); return; }
    if (snap) { head.x = head.z = head.y = head.yaw = 0; head.v = c.speed; head.h = c.pos.y; }
    // the head gives way a few centimetres to braking, bends and bumps, always slowly
    const acc = clamp((c.speed - head.v) / Math.max(dt, 1e-3), -30, 30), st = clamp(c.steer || 0, -1, 1), k = 1 - Math.exp(-dt * 5); head.v = c.speed;
    head.x += (st * clamp(c.speed / 60) * 0.03 - head.x) * k; head.z += (-acc * 0.0011 - head.z) * k; head.yaw += (-st * 0.11 - head.yaw) * k; head.y += ((c.airborne ? 0.012 : 0) - head.y) * k;
    p.matrix.decompose(cam.position, base, scl); cam.position.set(p.eye.x + head.x, p.eye.y + head.y, p.eye.z + head.z).applyMatrix4(p.matrix);
    cam.quaternion.copy(base).multiply(turn.setFromEuler(eul.set(-0.1, Math.PI + head.yaw, 0))); fit(MODES.cockpit.fov + clamp(c.speed / FAST) * 5 + kick * 4);
  }
  const covered = (s) => { const f = feature(s); return !!f && (f.type === 'tunnel' || f.type === 'cave'); };

  function chase(c, dt, m, state, hood) {
    const s = track.sampleFor ? track.sampleFor(c) : track.sampleAt(c.s), ty = Math.atan2(s.tangent.x, s.tangent.z), target = c.heading + angle(ty - c.heading) * (hood ? 0.15 : 0.6);
    if (yaw === null || snap) { yaw = target; y = c.pos.y; }
    yaw += angle(target - yaw) * (1 - Math.exp(-dt * (hood ? 16 : 7))); y = lerp(c.pos.y, y, Math.exp(-dt * 14)); y = clamp(y, c.pos.y - 1.2, c.pos.y + 1.2);
    let dist = m.dist + (hood ? 0 : kick * 0.9), h = m.h, yw = yaw;
    if (state.phase === 'countdown' && !hood) { const k = clamp((state.countdown - 0.3) / 3), e = k * k * (3 - 2 * k); yw += e * 1.5; dist += e * 3; h += e * 0.6; }
    const sx = Math.sin(yw), cz = Math.cos(yw), grade = c.airborne ? 0 : s.tangent.y / Math.max(0.2, Math.hypot(s.tangent.x, s.tangent.z)), roll = clamp(-s.right.y, -0.2, 0.2) * 0.45;
    cam.position.set(c.pos.x - sx * dist, y + h - grade * dist * 0.75, c.pos.z - cz * dist); at.set(c.pos.x + Math.sin(yaw) * m.look, y + m.lookH + grade * m.look * 0.8, c.pos.z + Math.cos(yaw) * m.look);
    cam.up.set(s.right.x * roll, 1, s.right.z * roll).normalize(); cam.lookAt(at); fit(m.fov + clamp(c.speed / FAST) * 13 + kick * 9);
  }
  // the high orbit only where nothing tall stands close to the road; elsewhere it stays above the tarmac
  const open = ['salt', 'coast', 'glacier', 'canyon'].includes(track.def.theme);
  // true when the straight line from a to b stays over the road corridor and clears the ground and any crest in the road
  const sight = (ax, ay, az, bx, by, bz) => { for (let i = 1; i < 9; i++) { const f = i / 9, x = lerp(ax, bx, f), z = lerp(az, bz, f), y = lerp(ay, by, f), i2 = ground.nearest(x, z); if (ground.roadDist(x, z) > ground.hw + 8.5 || ground.at(x, z) > y - 0.2 || (i2 >= 0 && track.samples[i2].pos.y > y - 0.15)) return false; } return true; };
  // a trackside spot that can see the car all the way in and for a while after it has passed
  function findPost(c) {
    const far = clamp(c.speed * 2.4, 30, 130);
    for (let k = 0; k < 8; k++) for (const side of seed > 0.5 ? [1, -1] : [-1, 1]) {
      const s = c.s + far * (1 - k * 0.09); if (feature(s)) continue; const q = track.toWorld(s, side * (ground.hw + 5.2), 1.1 + seed * 1.6); let ok = true;
      for (let j = 0; j <= 6 && ok; j++) { const o = track.toWorld(lerp(c.s, s + 45, j / 6), 0, 0.9); ok = sight(q.x, q.y, q.z, o.x, o.y, o.z); }
      if (ok) { post.set(q.x, q.y, q.z); return true; }
    }
    return false;
  }
  function nextShot(c) {
    shot++; shotT = 8; seed = (shot * 0.618) % 1; const f = feature(c.s + 60); wide = open || (!!f && f.type === 'bridge' && f.style !== 'expressway' && f.style !== 'wood'); if (SHOTS[shot % SHOTS.length] !== 'side') return;
    lost = 0; if (!findPost(c)) shot++; // no clear spot here: go on to the next kind of shot
  }
  function cinematic(c, dt) {
    shotT -= dt; if (shotT <= 0 || shot < 0 || (SHOTS[shot % SHOTS.length] === 'side' && Math.hypot(post.x - c.pos.x, post.z - c.pos.z) > 170)) nextShot(c);
    if (covered(c.s) || covered(c.s + 25) || covered(c.s - 20)) { chase(c, dt, MODES.close, RACING, false); return; }
    const name = SHOTS[shot % SHOTS.length], h = c.heading, sh = Math.sin(h), ch = Math.cos(h); cam.up.set(0, 1, 0);
    if (name === 'side' && !c.branch) { lost = sight(post.x, post.y, post.z, c.pos.x, c.pos.y + 0.9, c.pos.z) ? 0 : lost + dt; if (lost > 0.25) shotT = 0; cam.position.copy(post); at.set(c.pos.x, c.pos.y + 0.8, c.pos.z); fit(clamp(1500 / Math.max(22, cam.position.distanceTo(at)), 20, 58)); cam.lookAt(at); return; }
    if (name === 'heli') { const a = h + 2.5 + (8 - shotT) * 0.11 * (seed > 0.5 ? 1 : -1), r = wide ? 27 + seed * 14 : 15 + seed * 4; want.set(c.pos.x + Math.sin(a) * r, c.pos.y + (wide ? 11 + seed * 10 : 6 + seed * 3), c.pos.z + Math.cos(a) * r); at.set(c.pos.x + sh * 14, c.pos.y + 3.5, c.pos.z + ch * 14); fit(50); }
    else if (name === 'front') { const a = h + 0.5 - (8 - shotT) * 0.05; want.set(c.pos.x + Math.sin(a) * 9.5, c.pos.y + 1.25, c.pos.z + Math.cos(a) * 9.5); at.set(c.pos.x - sh * 3, c.pos.y + 1.2, c.pos.z - ch * 3); fit(48); }
    else { const d = at0(c, -13, seed > 0.5 ? 4.5 : -4.5, 5.6); want.set(d.x, d.y, d.z); at.set(c.pos.x + sh * 30, c.pos.y + 3, c.pos.z + ch * 30); fit(56); }
    want.y = Math.max(want.y, ground.at(want.x, want.z) + 2.2); cam.position.copy(want); cam.lookAt(at); // rigid to the car, so speed never drags the camera behind
  }
  const api = {
    camera: cam, covered, seat: null, get mode() { return mode; },
    setMode(m) { if (m === 'cinematic' || MODES[m]) { mode = m; snap = true; shot = -1; shotT = 0; const near = m === 'cockpit' ? 0.06 : 0.25; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); } } },
    kick(v) { shake = Math.min(1, shake + v); },
    update(c, dt, state) {
      t += dt; kick += ((c.nitroActive ? 1 : c.boost ? 0.4 : 0) - kick) * (1 - Math.exp(-dt * 5));
      if (mode === 'cinematic') cinematic(c, dt); else if (mode === 'cockpit') { cockpit(c, dt); snap = false; } else { chase(c, dt, MODES[mode], state, mode === 'hood'); snap = false; }
      shake *= Math.exp(-dt * 5.5); const a = shake * (mode === 'cockpit' ? 0.03 : 0.22) + (mode === 'cinematic' || mode === 'cockpit' ? 0 : kick * 0.018 + (c.offroad ? clamp(c.speed / 50) * 0.035 : 0));
      if (a > 0.002) { cam.position.x += Math.sin(t * 47) * a * 0.6; cam.position.y += Math.sin(t * 61 + 1) * a; cam.rotateZ(Math.sin(t * 39) * a * 0.05); }
      cam.updateMatrixWorld();
    },
    resize(w, h) { cam.aspect = w / h; cam.updateProjectionMatrix(); },
  };
  return api;
}
