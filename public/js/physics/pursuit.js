// Contact rules for a chase between cars made with createVehicle. Who drives where, sight and the clock are the caller's.
// A suspect is worn down by solid hits and by being boxed in; at worn = 1 it is caught. Left alone, it recovers a little.
import { collideCars } from './ball.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const PURSUIT = {
  perHit: 0.16,         // wear from a firm hit (closing speed 14 m/s); gentle leaning gives little, a big one at most twice this
  hitGap: 0.7,          // seconds before the same pair of cars counts again
  near: 7.5, slow: 5,   // boxed in: a unit this close (m) while the suspect is slower than this (m/s)
  boxTime: 3,           // seconds alone in the box until caught; more units make it quicker, down to half
  heal: 0.012, healWait: 6,
};

/**
 * createPursuit({units, toughness}) -> {step(h, emit), suspects, reset()}
 * units: [{id, role:'cop'|'robber', vehicle}]. toughness > 1 makes the suspects harder to wear down (difficulty).
 * Call step once per frame AFTER every vehicle has moved. It also pushes the cars apart, so give the traffic entries of these
 * units contact:false. Each suspect: {id, worn 0..1, boxed 0..1, caught, lastHit}.
 * emit('bump', {unitId, by, power, worn}), emit('boxed', {unitId}), emit('caught', {unitId, by, how:'worn'|'boxed'})
 */
export function createPursuit({ units, toughness = 1 }) {
  const P = PURSUIT, tough = Math.max(0.3, toughness);
  const make = () => units.map((u) => (u.role === 'robber' ? { id: u.id, unit: u, worn: 0, boxed: 0, caught: false, lastHit: -99, told: false } : null));
  let list = make(), time = 0; const pairAt = new Map(), cars = units.map((u) => u.vehicle);
  const suspects = list.filter(Boolean);

  function caught(s, by, how, emit) { s.caught = true; s.worn = 1; if (emit) emit('caught', { unitId: s.id, by, how }); }

  function step(h, emit) {
    time += h;
    collideCars(cars, (i, j, hit) => {
      const s = list[i] || list[j]; if (!s || (list[i] && list[j]) || s.caught) return;
      const by = list[i] ? units[j].id : units[i].id, key = s.id + '|' + by;
      if (time - (pairAt.get(key) ?? -99) < P.hitGap) return;
      pairAt.set(key, time); s.lastHit = time;
      const closing = hit.closing;
      s.worn = Math.min(1, s.worn + (P.perHit * clamp((closing - 1) / 13, 0.1, 2)) / tough);
      if (emit) emit('bump', { unitId: s.id, by, power: hit.intensity, worn: s.worn });
      if (s.worn >= 1) caught(s, by, 'worn', emit);
    });
    for (const s of suspects) {
      if (s.caught) continue;
      const c = s.unit.vehicle.c; let close = 0, first = null;
      if (Math.hypot(c.v, c.bx, c.bz) < P.slow && !c.air) for (let i = 0; i < units.length; i++) {
        const k = cars[i].c; if (units[i].role !== 'cop' || Math.abs(k.y - c.y) > 3) continue;
        if ((k.x - c.x) ** 2 + (k.z - c.z) ** 2 < P.near * P.near) { close++; first ||= units[i].id; }
      }
      if (close) {
        s.boxed += (h / (P.boxTime * tough)) * Math.min(2, 1 + (close - 1) * 0.5); s.lastHit = time;
        if (!s.told && s.boxed > 0.15) { s.told = true; if (emit) emit('boxed', { unitId: s.id }); }
        if (s.boxed >= 1) { s.boxed = 1; caught(s, first, 'boxed', emit); }
      } else { s.boxed = Math.max(0, s.boxed - h * 0.6); if (s.boxed < 0.05) s.told = false; if (time - s.lastHit > P.healWait) s.worn = Math.max(0, s.worn - P.heal * h); }
    }
  }
  function reset() { time = 0; pairAt.clear(); for (const s of suspects) { s.worn = s.boxed = 0; s.caught = s.told = false; s.lastHit = -99; } }
  return { step, suspects, reset };
}
