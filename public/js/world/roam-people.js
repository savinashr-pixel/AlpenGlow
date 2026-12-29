// People in Valmora: a driver in every nearby car, the passenger in the cab, passengers waiting at the kerb or just dropped off, and the Wardens' lamps.
import * as THREE from 'three';
import { clamp, hashStr, worldMaterial } from './util.js';
import { INSIDE } from './roam-cockpit.js';
import { PEOPLE, driverParts, styleOf, createPassenger } from './people.js';

const LOOKS = { baker: [4, 1], climber: [7, 0, 3], clerk: [9, 2], cellist: [5, 11], granny: [10], birder: [6, 2], student: [8, 3, 1], angler: [6, 7] }; // roam's characters
export const lookOf = (who) => { const l = LOOKS[who?.look?.style]; return l ? l[Math.abs(who.look.seed || 0) % l.length] : styleOf(who?.passenger || who?.name || who?.id || 'x'); };

export function createPeople({ scene, map, U, shadows, L }) {
  const mat = worldMaterial(U, { name: 'people', side: THREE.DoubleSide }), root = new THREE.Group(); root.name = 'people'; scene.add(root);
  const A = new THREE.Matrix4(), B = new THREE.Matrix4(), H = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), S = new THREE.Vector3(), CAP = 24, crews = new Map(), memo = new WeakMap(), riders = new Map(), M = new THREE.Matrix4();
  const inst = (g, m, name) => { const im = new THREE.InstancedMesh(g, m, CAP); im.name = name; im.frustumCulled = false; im.count = 0; im.visible = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(im); return im; };
  const crew = (style) => { let c = crews.get(style); if (!c) { const P = driverParts(style); crews.set(style, (c = { neck: P.neck, torso: inst(P.torso, mat, 'driver'), head: inst(P.head, mat, 'driver') })); } return c; }; for (const s of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 'police']) crew(s);
  const styleFor = (c, me) => (c.police || (me && api.body) ? 'police' : me ? 0 : c.kind === 'traffic' || !c.name ? hashStr(String(c.id)) % PEOPLE : styleOf(c.name));
  // ---- lamps on patrol cars: soft amber and teal discs that take turns
  const lampG = new THREE.PlaneGeometry(1, 1), lampM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; varying vec3 vC; void main(){ vU = uv * 2.0 - 1.0; vC = instanceColor; vec4 q = viewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(instanceMatrix[0].xyz); q.xy += position.xy * s; q.z += 0.3; gl_Position = projectionMatrix * q; }', fragmentShader: 'varying vec2 vU; varying vec3 vC; void main(){ float r = length(vU), a = pow(max(1.0 - r, 0.0), 2.0) * 0.7 + smoothstep(0.16, 0.05, r); gl_FragColor = vec4(vC, a); }' }), lamps = inst(lampG, lampM, 'beacons'), amber = new THREE.Color('#ffae2e'), teal = new THREE.Color('#2ee6d6'); lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3); lamps.renderOrder = 16;

  const put = (torso, head, neck, base, seat, side, st, yaw) => { // one seated person: lean with the bend, head into it
    if (torso.count >= CAP) return; A.compose(V.set(seat.x * side, seat.y, seat.z), Q.setFromEuler(E.set(st.lean || 0, st.twist || 0, st.roll)), S.setScalar(seat.scale || 1)); B.multiplyMatrices(base, A); torso.setMatrixAt(torso.count++, B); H.compose(V.set(neck[0], neck[1], neck[2]), Q.setFromEuler(E.set(st.nod || 0, yaw, st.roll * 0.8)), S.setScalar(1)); B.multiply(H); head.setMatrixAt(head.count++, B);
  };
  let taxi = null, fareId = null, mood = 'happy', moodT = 0, time = 0, last = null, marks = [];
  const rider = (style, face, near) => { const k = `${style}:${face}:${near}`; let r = riders.get(k); if (!r) { const P = driverParts(style, { rider: true, mood: face, near }); riders.set(k, (r = { neck: P.neck, torso: inst(P.torso, mat, 'rider'), head: inst(P.head, mat, 'rider') })); } return r; };

  // first person: only the driver's own arms and body, never the head
  const self = new THREE.Mesh(new THREE.BufferGeometry(), mat); self.name = 'driver:self'; self.layers.set(INSIDE); self.frustumCulled = false; self.matrixAutoUpdate = false; self.visible = false; root.add(self);
  const own = (id, base, seat, k) => { self.geometry = crew(id).torso.geometry; A.compose(V.set(seat.x, seat.y, seat.z), Q.setFromEuler(E.set(0, 0, k.roll * 0.3)), S.setScalar(seat.scale || 1)); self.matrix.multiplyMatrices(base, A); self.matrixWorldNeedsUpdate = true; self.visible = api.arms; };
  const api = {
    body: null, inside: null, arms: true, setTaxi(t) { taxi = t; }, setMarkers(l) { marks = (l || []).filter((m) => m.type === 'taxi_waiting'); },
    get riding() { return !!taxi?.fare; }, begin() { self.visible = false; for (const c of crews.values()) c.torso.count = c.head.count = 0; for (const c of riders.values()) c.torso.count = c.head.count = 0; lamps.count = 0; },
    seat(c, seat, base, me, dt) {
      if (!seat) return; let k = memo.get(c); if (!k) memo.set(c, (k = { yaw: 0, roll: 0, nod: 0, style: null, was: 0 })); const steer = c.steer || 0, f = Math.min(1, dt * 7), acc = dt > 0 ? clamp((k.was - (c.speed || 0)) / dt / 60, -0.12, 0.16) : 0; k.was = c.speed || 0;
      k.yaw += (-(steer * 0.42 + (c.drift || 0) * 0.4) + Math.sin(time * 0.6 + seat.y * 90) * 0.07 - k.yaw) * f; k.roll += (steer * clamp(Math.abs(c.speed || 0) / 30) * 0.12 - k.roll) * f; k.nod += (acc - k.nod) * f; const id = styleFor(c, me); if (me && api.inside) { own(id, base, seat, k); } else { const w = crew(id); put(w.torso, w.head, w.neck, base, seat, 1, k, k.yaw); }
      const fare = me && taxi?.fare; if (fare && Math.abs(seat.x) > 0.1) { const face = fare.face || (fare.mood > 0.45 || fare.mood === undefined ? 'happy' : 'angry'); if (face !== mood || fare.passenger !== fareId) { mood = face; fareId = fare.passenger; moodT = 3.2; } moodT -= dt; const r = rider(lookOf(fare), face, !!api.inside); r.torso.layers.set(api.inside ? INSIDE : 0); r.head.layers.set(api.inside ? INSIDE : 0); const talk = moodT > 0 ? 1.15 : Math.sin(time * 0.35) > 0.7 ? 0.9 : 0, sh = face === 'scared' ? Math.sin(time * 37) * 0.02 : face === 'delighted' ? Math.sin(time * 9) * 0.05 : 0; k.ride = (k.ride || 0) + (talk - (k.ride || 0)) * Math.min(1, dt * 5); const d = Math.sign(seat.x), q = seat.scale || 1; if (api.inside) put(r.torso, r.head, r.neck, base, { x: seat.x * 1.33, y: seat.y + 0.2 * q, z: seat.z + 0.38, scale: q * 0.67 }, -1, { roll: k.roll * 0.4 + sh * 0.4, nod: k.nod, lean: 0.16, twist: d * 0.45 }, d * (1.1 + k.ride * 0.12) + sh); else put(r.torso, r.head, r.neck, base, seat, -1, { roll: k.roll + sh, nod: k.nod }, k.ride * d + sh); } // seen from the driver's seat they are a little smaller and further forward, half turned to you: a readable face in the right fifth of the picture
    },
    beacons(list, base, t) { for (let i = 0; i < list.length && lamps.count < CAP; i++) { const on = Math.sin(t * 13 + i * Math.PI) > -0.2, b = list[i]; V.set(b[0], b[1], b[2]).applyMatrix4(base); M.makeScale(on ? 2.6 : 0.5, 1, 1).setPosition(V); lamps.setMatrixAt(lamps.count, M); lamps.setColorAt(lamps.count++, i % 2 ? teal : amber); } },
    end() { for (const l of [crews, riders]) for (const c of l.values()) for (const im of [c.torso, c.head]) { im.visible = im.count > 0; if (im.count) im.instanceMatrix.needsUpdate = true; } lamps.visible = lamps.count > 0; if (lamps.count) lamps.instanceMatrix.needsUpdate = lamps.instanceColor.needsUpdate = true; },
    update(t, dt, cam, p) { // the people on foot
      time = t; if (taxi?.last && taxi.last !== last) { last = taxi.last; const o = { ...last }; spawn(`last:${o.passenger}:${Math.round(o.x)}`, o, o.mood || 'happy', 6.5); } if (!taxi) last = null;
      let made = 0; for (const m of marks) { const d = Math.hypot(m.x - cam.x, m.z - cam.z); if (d < L.foot && (foot.has(m.id) || made < 1)) { if (!foot.has(m.id)) made++; const f = spawn(m.id, m, m.mood || 'waiting', Infinity); f.seen = t; const near = Math.hypot(m.x - p.x, m.z - p.z); f.g.userData.set(f.base === 'waiting' && near < 28 ? 'happy' : f.base); } }
      for (const [id, f] of foot) {
        f.left -= dt; if (f.left === Infinity ? f.seen < t - 0.6 : f.left <= 0) { root.remove(f.g); f.g.userData.dispose(); foot.delete(id); continue; } const going = f.left < 4.2, hop = f.g.userData.update(t); let x = f.x, z = f.z, yaw = Math.atan2(p.x - x, p.z - z);
        if (going) { const s = (4.2 - f.left) * 1.5; x += f.ox * s; z += f.oz * s; yaw = Math.atan2(f.ox, f.oz); } f.yaw += Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw)) * Math.min(1, dt * 6 + (dt === 0 ? 1 : 0)); f.g.position.set(x, map.heightAt(x, z) + hop + (going ? Math.abs(Math.sin(t * 9)) * 0.05 : 0), z); f.g.rotation.y = f.yaw; f.g.scale.setScalar(1.08 * clamp(f.left / 0.4, 0.01, 1));
      }
    },
    dispose() { for (const f of foot.values()) f.g.userData.dispose(); for (const l of [crews, riders]) for (const c of l.values()) for (const im of [c.torso, c.head]) { im.geometry.dispose(); im.dispose(); } lampG.dispose(); lampM.dispose(); lamps.dispose(); mat.dispose(); },
  };
  const foot = new Map();
  function spawn(id, m, base, left) { // beside the road, on the side of the stop
    let f = foot.get(id); if (f) return f; let x = m.x, z = m.z, ox = 1, oz = 0; const t = map.ROAM.taxiStops.find((s) => Math.hypot(s.x - m.x, s.z - m.z) < 9); if (t) { ox = -Math.cos(t.heading); oz = Math.sin(t.heading); x = t.x + ox * 2.4; z = t.z + oz * 2.4; }
    for (const [k, o] of foot) if (Math.hypot(o.x - x, o.z - z) < 1) { root.remove(o.g); o.g.userData.dispose(); foot.delete(k); } // one person per spot
    const g = createPassenger(lookOf(m), base, mat); g.children.forEach((c) => { c.castShadow = shadows; }); root.add(g); f = { g, x, z, ox, oz, base, left, seen: time, yaw: Math.atan2(-ox, -oz) }; foot.set(id, f); return f;
  }
  return api;
}
