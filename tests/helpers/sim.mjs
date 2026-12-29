// Runs races in Node, without a browser, with a simple autopilot. Usage:
//   node tests/helpers/sim.mjs            every track x every mode
//   node tests/helpers/sim.mjs <trackId>  one track
import { TRACKS } from '../../shared/tracks.js';
import { buildTrack } from '../../shared/track.js';
import { CARS, MODES, UPGRADES, effectiveStats } from '../../shared/catalog.js';
import { createRace } from '../../public/js/physics/race.js';
import { createAutopilot } from '../../public/js/physics/autopilot.js';
import { cleanResult, loadTrackFacts } from '../../server/validate.js';

export const lapsFor = (mode, def) => mode.rules.laps ?? def.laps * (mode.rules.lapsMul ?? 1);
/** The physics team's scripted driver, which avoids traffic and picks up fuel. */
export const driver = (skill) => (race, stats) => createAutopilot(race, stats, { skill });

export function autopilot(car, track) {
  // Aim at the road centre, looking further ahead the faster the car goes.
  const look = 12 + car.speed * 0.45;
  const p = track.toWorld(car.s + look, 0);
  const want = Math.atan2(p.x - car.pos.x, p.z - car.pos.z);
  let e = want - car.heading;
  while (e > Math.PI) e -= 2 * Math.PI;
  while (e < -Math.PI) e += 2 * Math.PI;
  // heading = yaw with forward (sin h, 0, cos h), Y up: turning right lowers the yaw.
  return { throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, -e * 3)), nitro: car.nitro > 0.4 && Math.abs(e) < 0.1 };
}

export function simulate({ def, mode, laps, difficulty = 'normal', car = CARS[0], seed = 7, input = autopilot, driver: makeDriver, limit = 1200 }) {
  const track = buildTrack(def);
  const race = createRace({ track, mode, laps, difficulty, player: { carId: car.id, stats: effectiveStats(car, {}), color: car.colors[0] }, seed });
  const drive = makeDriver?.(race, effectiveStats(car, {}));
  const bad = [];
  let t = 0, maxD = 0, top = 0;
  const events = {};
  while (race.state.phase !== 'finished' && t < limit) {
    const me = race.state.cars.find((c) => c.isPlayer);
    race.step(1 / 60, drive ? drive() : input(me, track));
    t += 1 / 60;
    for (const e of race.state.events) events[e.type] = (events[e.type] || 0) + 1;
    for (const c of race.state.cars) {
      if (![c.s, c.d, c.pos.x, c.pos.y, c.pos.z, c.heading, c.speed, c.fuel, c.nitro].every(Number.isFinite) && !bad.length) bad.push(`${c.id} has a non-finite value at ${t.toFixed(1)} s`);
    }
    maxD = Math.max(maxD, Math.abs(me.d)); top = Math.max(top, me.speed);
  }
  if (race.state.phase !== 'finished') bad.push(`still ${race.state.phase} after ${limit} s`);
  return { race, track, result: race.result(), t, bad, maxD, top, events };
}

export function checkResult(r, { def, mode, difficulty, car }) {
  const bad = [];
  const want = { trackId: def.id, mode, difficulty, carId: car.id };
  for (const k in want) if (r[k] !== want[k]) bad.push(`result.${k} is ${r[k]}, wanted ${want[k]}`);
  if (!(r.position >= 1 && r.position <= r.totalCars)) bad.push(`position ${r.position} of ${r.totalCars}`);
  for (const k of ['totalTime', 'coins']) if (!Number.isFinite(r[k])) bad.push(`result.${k} is ${r[k]}`);
  for (const k of ['allCoins', 'finished']) if (typeof r[k] !== 'boolean') bad.push(`result.${k} is ${typeof r[k]}`);
  if (!Array.isArray(r.lapTimes)) bad.push('no lapTimes');
  else if (r.finished && mode !== 'virus') {        // that one is played against the clock, not over laps
    const sum = r.lapTimes.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - r.totalTime) > 0.1) bad.push(`laps add up to ${sum.toFixed(2)}, total ${r.totalTime}`);
    if (Math.abs(Math.min(...r.lapTimes) - r.bestLap) > 0.01) bad.push('bestLap is not the fastest lap');
  }
  return bad;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  let fails = 0;
  const facts = await loadTrackFacts();
  for (const def of TRACKS.filter((t) => !process.argv[2] || t.id === process.argv[2])) {
    for (const mode of MODES) {
      const car = CARS[0], difficulty = 'normal';
      let line;
      try {
        const x = simulate({ def, mode: mode.id, laps: lapsFor(mode, def), difficulty, car, driver: driver(0.5) });
        const bad = [...x.bad, ...checkResult(x.result, { def, mode: mode.id, difficulty, car })];
        const r = x.result;
        try { cleanResult(r, facts); } catch (e) { bad.push(`server rejects it: ${e.message} ${e.detail ?? ''}`); }
        line = `${bad.length ? 'FAIL' : 'ok  '} ${def.id.padEnd(20)} ${mode.id.padEnd(13)} P${r.position}/${r.totalCars} fin=${r.finished} t=${r.totalTime?.toFixed(1)} best=${r.bestLap?.toFixed?.(1)} laps=${r.lapTimes?.length} coins=${r.coins} top=${(x.top * 3.6).toFixed(0)}km/h |d|max=${x.maxD.toFixed(1)} ${bad.join('; ')}`;
        if (bad.length) fails++;
      } catch (e) { fails++; line = `FAIL ${def.id} ${mode.id} ${e.stack.split('\n').slice(0, 3).join(' ')}`; }
      console.log(line);
    }
  }
  console.log(fails ? `${fails} failed` : 'all ok');
  process.exit(fails ? 1 : 0);
}
