// VERSION 3.3: no car ever goes faster than 300 km/h, and newcomers stay in control. Written from docs/CONTRACT.md.
//   node tests/helpers/speed-check.mjs [races roam control order records]        CHECK_ROOT=<folder> tests another copy of the game
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), ROOT = path.resolve(process.env.CHECK_ROOT || HERE), only = process.argv.slice(2);
const load = (f) => import(pathToFileURL(path.join(ROOT, f)));
const [{ TRACKS }, { buildTrack }, C, P, { createRace }, { createAutopilot }] = await Promise.all(['shared/tracks.js', 'shared/track.js', 'shared/catalog.js', 'shared/progression.js', 'public/js/physics/race.js', 'public/js/physics/autopilot.js'].map(load));
const { CARS } = C, LIMIT = 301 / 3.6, DT = 1 / 60, FULL = { engine: 4, tyres: 4, nitro: 4, tank: 4 }, kmh = (v) => `${(v * 3.6).toFixed(0)} km/h`;
const tracks = TRACKS.map((d) => buildTrack(d)), me = (r) => r.state.cars.find((c) => c.isPlayer);
let fails = 0;
async function part(name, title, fn) {
  if (only.length && !only.includes(name)) return;
  const bad = [], t = Date.now(); let note = ''; try { note = await fn((m) => bad.push(m)); } catch (e) { bad.push(`crashed: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
  if (bad.length) fails++;
  console.log(`${bad.length ? 'FAIL' : 'ok  '} [${name}] ${title}${note ? ` (${note})` : ''} ${((Date.now() - t) / 1000).toFixed(1)} s${bad.length ? `: ${bad.length} problems\n       ${bad.slice(0, 10).join('\n       ')}` : ''}`);
}

await part('races', 'all 30 cars, fully upgraded, on all 24 maps, nitro whenever there is any', (bad) => {
  const top = {}, told = new Set(); let all = 0, who = '';
  for (const [i, car] of CARS.entries()) for (const [j, track] of tracks.entries()) {
    // Alone, and every third pairing in a full Legend field for slipstream, bumps and the computer cars.
    const crowd = (i + j) % 3 === 0, stats = C.effectiveStats(car, FULL), race = createRace({ track, mode: crowd ? 'quickrace' : 'timetrial', laps: 1, difficulty: 'legend', seed: i * 31 + j, player: { carId: car.id, stats, color: '#fff' } }), drive = createAutopilot(race, stats, { skill: 1, shortcuts: j % 2 === 0 });
    let last = null; const way = [];
    for (let k = 0; k < 60 * 120 && race.state.phase !== 'finished'; k++) {
      race.step(DT, { ...drive(), nitro: true });
      for (const c of race.state.cars) if (c.speed > all) { all = c.speed; who = `${c.isPlayer ? car.id : `computer ${c.carId}`} on ${track.def.id}`; }
      const c = me(race); top[car.id] = Math.max(top[car.id] || 0, c.speed);
      // The road under the car must agree with the number on the speedometer (jumps between road and shortcut aside).
if (last && last.b === c.branch) { way.push(Math.hypot(c.pos.x - last.x, c.pos.z - last.z)); if (way.length > 15) way.shift(); const v = way.reduce((x, y) => x + y, 0) / way.length / DT; if (way.length === 15 && v > LIMIT * 1.12) { if (!told.has(car.id)) bad(`${car.id} on ${track.def.id}: covers ${kmh(v)} of ground over a quarter second while the speed says ${kmh(c.speed)}`); told.add(car.id); } } else way.length = 0;
      last = { x: c.pos.x, z: c.pos.z, b: c.branch };
    }
  }
  if (all > LIMIT) bad(`${who}: ${kmh(all)}`); for (const [id, v] of Object.entries(top).sort((a, b) => b[1] - a[1])) if (v > LIMIT) bad(`${id}: ${kmh(v)}`);
  const l = Object.values(top).sort((a, b) => a - b); return `slowest car reaches ${kmh(l[0])}, fastest ${kmh(l.at(-1))}`;
});

await part('roam', 'all 30 cars in Valmora: roads, downhill, off cliffs', async (bad) => {
  const map = await load('shared/roam/map.js'), { createRoam } = await load('public/js/physics/roam.js'), { createRoamAutopilot } = await load('public/js/physics/path-driver.js'); let all = 0, who = ''; const top = [];
  const long = [...map.ROAM.roads].sort((a, b) => b.points.length - a.points.length).slice(0, 6);
  for (const [i, car] of CARS.entries()) {
    let best = 0; const roam = createRoam({ map, player: { carId: car.id, stats: C.effectiveStats(car, FULL), color: '#fff' }, seed: i }), p = roam.state.player, see = (how) => { if (p.speed > best) best = p.speed; if (p.speed > all) { all = p.speed; who = `${car.id} ${how}`; } };
    for (const road of long) for (const back of [false, true]) { const pts = back ? [...road.points].reverse() : road.points, ap = createRoamAutopilot(roam, { skill: 1 }).follow(pts); roam.teleport(pts[0].x, pts[0].z, Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z)); for (let k = 0; k < 60 * 45 && !ap.done; k++) { roam.step(DT, { ...ap(DT), nitro: true }); see(`on ${road.id}`); } }
    for (let n = 0; n < 12; n++) { const a = (n * 137 + i * 53) % 360, x = Math.sin(a) * 1500, z = Math.cos(a * 1.7) * 1500; roam.teleport(x, z, a); for (let k = 0; k < 60 * 15; k++) { roam.step(DT, { throttle: 1, brake: 0, steer: 0, nitro: true }); see(`across country from (${x.toFixed(0)}, ${z.toFixed(0)})`); } }
    top.push(best);
  }
  if (all > LIMIT) bad(`${who}: ${kmh(all)}`); return `slowest car reaches ${kmh(Math.min(...top))}, fastest ${kmh(Math.max(...top))}`;
});

/** A beginner on a keyboard: foot down, keys fully on or off, sees things late, brakes only when a bend is already there. */
function beginner(race) {
  const seen = []; let key = 0, steer = 0, brake = 0, next = 0;
  return () => {
    const c = me(race), t = race.state.time, tr = race.track; seen.push([t, c.d, tr.curvatureFor(c, c.speed * 0.45), c.speed, tr.curvatureFor(c, 0)]); while (seen.length > 1 && seen[0][0] < t - 0.3) seen.shift();
    if (t >= next) { next = t + 0.12; const [, d, k, v, here] = seen[0], want = k * v * 0.75 - d * 0.09; key = want > 0.22 ? 1 : want < -0.22 ? -1 : 0; brake = Math.abs(here) * v * v > 62 ? 1 : 0; }
    steer += Math.max(-6.5 * DT, Math.min(6.5 * DT, key - steer)); return { throttle: brake ? 0 : 1, brake, steer, nitro: Math.abs(key) < 0.5 && c.nitro > 0.3 };
  };
}
await part('control', 'a beginner on a keyboard keeps the fastest cars on the road', (bad) => {
  const rows = []; for (const id of ['nibbin', 'halcyra', 'halovex', 'aurelion']) {
    const car = CARS.find((c) => c.id === id), stats = C.effectiveStats(car, FULL); let off = 0, n = 0, walls = 0, worst = 0, where = '';
    for (const track of tracks) { const race = createRace({ track, mode: 'timetrial', laps: 2, seed: 4, player: { carId: id, stats, color: '#fff' } }), drive = beginner(race); let o = 0, m = 0; for (let k = 0; k < 60 * 300 && race.state.phase !== 'finished'; k++) { race.step(DT, drive()); for (const e of race.state.events) if (e.type === 'collision' && e.wall) walls++; if (race.state.phase === 'racing') { m++; if (me(race).offroad) o++; } } if (race.state.phase !== 'finished') bad(`${id} does not finish ${track.def.id}`); off += o; n += m; if (o / m > worst) { worst = o / m; where = track.def.id; } }
    rows.push(`${id} ${((100 * off) / n).toFixed(1)}% (worst ${(100 * worst).toFixed(0)}% on ${where}), ${(walls / 48).toFixed(1)} walls a lap`); if (off / n > 0.12) bad(`${id}: off the road ${((100 * off) / n).toFixed(1)}% of the time`);
  }
  return `time off the road: ${rows.join('; ')}`;
});

await part('order', 'dearer cars stay the better ones', (bad) => {
  const time = (car, up) => { const stats = C.effectiveStats(car, up); return tracks.filter((_, i) => i % 6 === 0).reduce((s, track) => { const race = createRace({ track, mode: 'timetrial', laps: 2, seed: 4, player: { carId: car.id, stats, color: '#fff' } }), d = createAutopilot(race, stats, { skill: 0.7 }); for (let k = 0; k < 60 * 260 && race.state.phase !== 'finished'; k++) race.step(DT, d()); return s + race.result().totalTime; }, 0); };
  const tier = {}; for (const c of CARS.filter((x) => !x.special)) (tier[c.tier] ??= []).push(time(c, {})); const avg = Object.values(tier).map((l) => l.reduce((a, b) => a + b, 0) / l.length); for (let i = 1; i < avg.length; i++) if (!(avg[i] < avg[i - 1] * 0.99)) bad(`tier ${i + 1} is not clearly quicker than tier ${i}: ${avg[i].toFixed(1)} s against ${avg[i - 1].toFixed(1)} s`);
  for (const id of ['nibbin', 'halovex']) { const c = CARS.find((x) => x.id === id), a = time(c, {}), b = time(c, FULL); if (!(b < a * 0.985)) bad(`${id}: all upgrades bring only ${((1 - b / a) * 100).toFixed(1)}%`); }
  return `race times by tier: ${avg.map((a) => a.toFixed(0)).join(', ')} s`;
});

await part('records', 'records from before the limit are kept, and a new result does not overwrite them', async (bad) => {
  const base = path.join(HERE, 'backups/v32-before-speed-limit/data-snapshot/profiles'), files = await readdir(base).catch(() => null); if (!files) return 'SKIPPED: no backup in this copy'; let n = 0;
  const holds = (o, v) => (o === v ? true : o && typeof o === 'object' ? Object.values(o).some((x) => holds(x, v)) : false);
  const lost = (o, v, at) => (o && typeof o === 'object' ? (v && typeof v === 'object' ? Object.keys(o).flatMap((k) => lost(o[k], v[k], `${at}.${k}`)) : [at]) : o === v ? [] : [`${at}: ${o} -> ${v}`]);
  for (const f of files) {
    const old = JSON.parse(await readFile(path.join(base, f))), now = P.normalizeProfile(structuredClone(old)), id = f.slice(0, 6); for (const k of ['credits', 'ownedCars', 'cupResults', 'achievements', 'shortcuts', 'upgrades', 'career']) if (old[k] !== undefined) for (const x of lost(old[k], now[k], k)) bad(`${id}: ${x}`);
    for (const [t, r] of Object.entries(old.trackResults)) {
      n++; if (!holds(now.trackResults[t], r.bestLap)) bad(`${id}: the best lap on ${t} is gone after loading`); if (now.trackResults[t].stars !== r.stars) bad(`${id}: stars on ${t} changed`);
      const slow = { trackId: t, mode: 'quickrace', difficulty: 'normal', carId: old.ownedCars[0], position: 9, totalCars: 20, totalTime: r.bestLap * 4, bestLap: r.bestLap * 1.2, lapTimes: [r.bestLap * 1.2, r.bestLap * 1.3, r.bestLap * 1.5], coins: 0, allCoins: false, finished: true, resultId: `s-${t}`, ...(C.RULES ? { rules: C.RULES } : {}) };
      const { profile: q, rewards } = P.applyRaceResult(now, slow); if (!holds(q.trackResults[t], r.bestLap)) bad(`${id}: a new result wiped the old best lap on ${t}`); if (C.RULES && !holds(q.trackResults[t], slow.bestLap)) bad(`${id}: the first lap time under the limit on ${t} is not kept as a new best`); if (q.trackResults[t].stars < r.stars) bad(`${id}: stars on ${t} fell`); if (rewards.newStars) bad(`${id}: 9th place paid new stars on ${t}`);
    }
  }
  if (!C.RULES) bad('the catalogue has no RULES mark yet'); return `${files.length} saves, ${n} track records`;
});
console.log(fails ? `${fails} failed` : 'all ok'); process.exit(fails ? 1 : 0);
