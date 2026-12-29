// Drives the open world in Node, without graphics: node tests/helpers/roam-check.mjs [--fake] [part ...]
import { createRoam, nearestRoad } from '../../public/js/physics/roam.js';
import { createRoamAutopilot } from '../../public/js/physics/path-driver.js';
import { CARS } from '../../shared/catalog.js';

const args = process.argv.slice(2), fake = args.includes('--fake'), only = args.filter((a) => !a.startsWith('--'));
const map = await import(fake ? '../../public/js/physics/fake-map.js' : '../../shared/roam/map.js');
const { ROAM } = map, H = (ROAM.size || 4000) / 2, DT = 1 / 60;
const player = (i = 0) => ({ carId: CARS[i].id, stats: CARS[i].stats, color: '#fff' });
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let fails = 0;
async function part(name, fn) {
  if (only.length && !only.includes(name)) return;
  const t = Date.now(), bad = [], note = await fn((m) => bad.push(m));
  if (bad.length) fails++;
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name}${note ? ` (${note})` : ''} ${((Date.now() - t) / 1000).toFixed(1)} s${bad.length ? `: ${bad.length} problems\n       ${bad.slice(0, 10).join('\n       ')}` : ''}`);
}
const at = (p) => `(${p.x.toFixed(0)}, ${p.z.toFixed(0)})`;
/** Something impossible about the car right now, or null. */
function broken(p) {
  for (const k of ['speed', 'heading', 'pitch', 'roll']) if (!Number.isFinite(p[k])) return `${k} is ${p[k]}`;
  if (![p.pos.x, p.pos.y, p.pos.z].every(Number.isFinite)) return `position is ${JSON.stringify(p.pos)}`;
  const g = map.heightAt(p.pos.x, p.pos.z);
  if (p.pos.y < g - 0.3) return `${(g - p.pos.y).toFixed(1)} m under the ground at ${at(p.pos)}`;
  if (p.pos.y > g + 120) return `${(p.pos.y - g).toFixed(0)} m above the ground at ${at(p.pos)}`;
  if (Math.abs(p.pos.x) > H + 5 || Math.abs(p.pos.z) > H + 5) return `outside the map at ${at(p.pos)}`;
  if (Math.abs(p.speed) > 170) return `${p.speed.toFixed(0)} m/s at ${at(p.pos)}`;
  return null;
}

await part('random', (bad) => {
  let km = 0; const surf = new Set(), events = {};
  for (let run = 0; run < 12; run++) {
    const r = rng(run + 1), roam = createRoam({ map, player: player(run % CARS.length), seed: run }), p = roam.state.player;
    roam.teleport((r() - 0.5) * H * 1.9, (r() - 0.5) * H * 1.9, r() * 6.28);
    const inp = { throttle: 1, brake: 0, steer: 0, nitro: false }; let last = null, wasAir = false;
    for (let i = 0; i < 60 * 180; i++) {
      if (i % 30 === 0) { inp.throttle = r() < 0.85 ? 1 : 0; inp.brake = r() < 0.12 ? 1 : 0; inp.steer = r() < 0.4 ? 0 : r() * 2 - 1; inp.nitro = r() < 0.15; }
      if (i % 2400 === 2399) roam.recover();
      roam.step(DT, inp); surf.add(p.surface);
      for (const e of roam.state.events) events[e.type] = (events[e.type] || 0) + 1;
      if (last) km += Math.min(5, Math.hypot(p.pos.x - last.x, p.pos.z - last.z)) / 1000;
      // Leaving a peak may take a car far above the valley; being thrown up is the fault to catch
      // (physics caps a climb at 20 m/s, and driving up a steep hill on the wheels is no launch).
      const up = last ? (p.pos.y - last.y) * 60 : 0; if (up > 24 && p.airborne && wasAir && last && Math.hypot(p.pos.x - last.x, p.pos.z - last.z) < 5) { bad(`run ${run}, ${(i / 60).toFixed(1)} s: rising at ${up.toFixed(0)} m/s at ${at(p.pos)}`); break; }
      wasAir = p.airborne; last = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      const b = broken(p); if (b) { bad(`run ${run}, ${(i / 60).toFixed(1)} s: ${b}`); break; }
    }
  }
  return `${km.toFixed(0)} km, surfaces ${[...surf].join(' ')}, events ${JSON.stringify(events)}`;
});

await part('repeatable', (bad) => {
  const go = () => { const r = rng(9), roam = createRoam({ map, player: player(3), seed: 4 }); for (let i = 0; i < 60 * 120; i++) roam.step(DT, { throttle: 1, brake: 0, steer: Math.sin(i / 40) * r(), nitro: i % 900 === 0 }); return JSON.stringify(roam.state.player); };
  if (go() !== go()) bad('the same seed and input gave two results');
});

await part('recover', (bad) => {
  const r = rng(5), roam = createRoam({ map, player: player() });
  for (let i = 0; i < 1500; i++) {
    roam.teleport((r() - 0.5) * H * 1.98, (r() - 0.5) * H * 1.98, r() * 6.28); roam.step(DT, {}); roam.recover(); roam.step(DT, {});
    const p = roam.state.player.pos, q = nearestRoad(map, p.x, p.z);
    if (q.dist > q.width / 2) bad(`ends ${q.dist.toFixed(1)} m from the middle of ${q.roadId}, which is ${q.width} m wide`);
  }
});

await part('stops', (bad) => {
  const list = [...(ROAM.taxiStops || []), ...(ROAM.sites || []), ...(ROAM.places || []), { id: 'spawn', ...ROAM.spawn }];
  for (const s of list) {
    let best = 0;
    for (const back of [false, true]) {       // a driver may also reverse out
      const roam = createRoam({ map, player: player() }), p = roam.state.player;
      roam.teleport(s.x, s.z, s.heading ?? 0);
      for (let i = 0; i < 60 * 5; i++) { roam.step(DT, { throttle: back ? 0 : 1, brake: back ? 1 : 0, steer: 0, nitro: false }); const b = broken(p); if (b) { bad(`${s.id}: ${b}`); break; } }
      best = Math.max(best, Math.hypot(p.pos.x - s.x, p.pos.z - s.z));
    }
    if (best < 12) bad(`${s.id} ${at(s)}: the car gets only ${best.toFixed(1)} m away in 5 s, forwards or backwards`);
  }
  return `${list.length} positions`;
});

await part('roads', (bad) => {
  let km = 0, t = 0, crashes = 0;
  for (const road of ROAM.roads) for (const back of road.oneWay ? [false] : [false, true]) {
    let pts = back ? [...road.points].reverse() : [...road.points]; if (pts.length < 2) continue;
    // On a closed road the end is the start, so the driver would count as arrived at once: stop 30 m short.
    while (pts.length > 2 && Math.hypot(pts[0].x - pts.at(-1).x, pts[0].z - pts.at(-1).z) < 30) pts.pop();
    const L = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0); if (L < 30) continue;
    const roam = createRoam({ map, player: player() }), p = roam.state.player, pilot = createRoamAutopilot(roam, { skill: 0.5 }).follow(pts, { loop: false });
    roam.teleport(pts[0].x, pts[0].z, Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z));
    const limit = 25 + L / 7; let i = 0, off = 0, hits = 0, lastHit = '', b = null;
    for (; i < limit * 60 && !pilot.done && !b; i++) {
      roam.step(DT, pilot(DT)); off = Math.max(off, pilot.offPath); b = broken(p);
      for (const e of roam.state.events) if (e.type === 'collision') { hits++; lastHit = at(p.pos); } else if (e.type === 'recover') b = `fell into the water near ${at(p.pos)}`;
    }
    km += L / 1000; t += i / 60; crashes += hits;
    const n = `${road.id}${back ? ' (reverse)' : ''}, ${road.kind}, ${L.toFixed(0)} m`;
    if (b) bad(`${n}: ${b}`);
    else if (L / (i / 60) > 100) bad(`${n}: "finished" in ${(i / 60).toFixed(1)} s, so it was not driven`);
    else if (!pilot.done) bad(`${n}: ${(pilot.progress * 100).toFixed(0)}% done after ${limit.toFixed(0)} s, at ${at(p.pos)}`);
    else if (off > road.width / 2 + 3) bad(`${n}: ${off.toFixed(1)} m off the middle of a ${road.width} m road`);
    else if (hits) bad(`${n}: hit something ${hits} times, last at ${lastHit}`);
  }
  return `${km.toFixed(0)} km in both directions, average ${((km / t) * 3600).toFixed(0)} km/h, ${crashes} hits`;
});

await part('walls', (bad) => {
  // Aim at solid things all over the map, flat out: the car must never end up deep inside one.
  const r = rng(8), out = []; let n = 0;
  for (let i = 0; i < 4000 && n < 250; i++) {
    const x = (r() - 0.5) * H * 1.8, z = (r() - 0.5) * H * 1.8; out.length = 0;
    const l = map.collidersNear(x, z, 40, out), found = (Array.isArray(l) ? l : out).find((o) => !o.soft); if (!found) continue;   // soft ones: next part
    const c = { ...found }, a = r() * 6.28, R = c.kind === 'circle' ? c.r : Math.hypot(c.hx, c.hz), sx = c.x - Math.sin(a) * (R + 30), sz = c.z - Math.cos(a) * (R + 30);
    if (map.surfaceAt(c.x, c.z) === 'water' || map.surfaceAt(sx, sz) === 'water') continue;
    const roam = createRoam({ map, player: player(6) }); n++;
    roam.teleport(sx, sz, a); roam.vehicle.c.v = 70;
    for (let k = 0; k < 90; k++) {
      roam.step(DT, { throttle: 1, brake: 0, steer: 0, nitro: true });
      const p = roam.state.player.pos, b = broken(roam.state.player), d = Math.hypot(p.x - c.x, p.z - c.z); if (b) { bad(b); break; }
      if (c.h !== undefined && p.y > map.heightAt(c.x, c.z) + c.h) break;       // jumped over it
      if (d < (c.kind === 'circle' ? c.r : Math.min(c.hx, c.hz)) * 0.7) { bad(`the car is inside a ${c.kind} at ${at(c)} after ${(k / 60).toFixed(2)} s`); break; }
    }
  }
  return `${n} obstacles`;
});

await part('soft', (bad) => {
  // Fences and signs are meant to give way: hitting one must be felt, and must neither stop the car nor throw it about.
  const r = rng(3), out = []; let n = 0, smashed = 0;
  for (let i = 0; i < 6000 && n < 80; i++) {
    const x = (r() - 0.5) * H * 1.8, z = (r() - 0.5) * H * 1.8; out.length = 0; map.collidersNear(x, z, 40, out);
    const c = out.find((o) => o.soft); if (!c) continue;
    const a = r() * 6.28, sx = c.x - Math.sin(a) * 15, sz = c.z - Math.cos(a) * 15, near = [];
    map.collidersNear(c.x, c.z, 30, near); if (near.some((o) => !o.soft) || map.surfaceAt(sx, sz) === 'water') continue;
    const roam = createRoam({ map, player: player(6) }); n++; roam.teleport(sx, sz, a); roam.vehicle.c.v = 40;
    let hit = false; for (let k = 0; k < 60; k++) { roam.step(DT, { throttle: 1, brake: 0, steer: 0, nitro: false }); hit ||= roam.state.events.some((e) => e.type === 'smash'); const b = broken(roam.state.player); if (b) { bad(b); break; } }
    if (hit) { smashed++; if (roam.state.player.speed < 18) bad(`a ${c.kind} at ${at(c)} slowed the car from 40 to ${roam.state.player.speed.toFixed(0)} m/s`); }
  }
  if (!n || smashed < n * 0.5) bad(`only ${smashed} of ${n} soft things reacted`);
  return `${smashed} of ${n} knocked over`;
});

await part('cost', (bad) => {
  const roam = createRoam({ map, player: player() }), t = performance.now(); let worst = 0;
  for (let i = 0; i < 6000; i++) { const a = performance.now(); roam.step(DT, { throttle: 1, brake: 0, steer: Math.sin(i / 90) * 0.4, nitro: false }); worst = Math.max(worst, performance.now() - a); }
  const ms = (performance.now() - t) / 6000; if (ms > 1) bad(`${ms.toFixed(2)} ms per frame`);
  return `${ms.toFixed(3)} ms per frame, worst ${worst.toFixed(1)}`;
});
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
