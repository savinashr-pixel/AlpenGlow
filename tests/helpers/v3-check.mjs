// Version 3 content and race rules, in Node, written from docs/CONTRACT.md and improvements.md.
//   node tests/helpers/v3-check.mjs [data pads ramps shortcuts specials ...]
import { buildTrack } from '../../shared/track.js';
import { TRACKS } from '../../shared/tracks.js';
import * as C from '../../shared/catalog.js';
import * as P from '../../shared/progression.js';
import { createRace } from '../../public/js/physics/race.js';
import { createAutopilot } from '../../public/js/physics/autopilot.js';
import { driver, lapsFor, simulate } from './sim.mjs';

const only = process.argv.slice(2), { CARS, CUPS, DIFFICULTIES, MODES } = C;
let fails = 0;
async function part(name, title, fn) {
  if (only.length && !only.includes(name)) return;
  const bad = [], t = Date.now(); let note = '';
  try { note = await fn((m) => bad.push(m)); } catch (e) { bad.push(`crashed: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
  if (bad.length) fails++;
  console.log(`${bad.length ? 'FAIL' : 'ok  '} [${name}] ${title}${note ? ` (${note})` : ''} ${((Date.now() - t) / 1000).toFixed(1)} s${bad.length ? `: ${bad.length} problems\n       ${bad.slice(0, 14).join('\n       ')}` : ''}`);
}
const wrapGap = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };
const MODE_IDS = ['championship', 'quickrace', 'timetrial', 'elimination', 'endurance', 'duel', 'virus', 'relay', 'checkpoint', 'stunt', 'lapdash'];
const V1 = { cars: ['nibbin', 'tarnhopper', 'velisk', 'drifthorn', 'bouldrun', 'lumeveer', 'halcyra', 'fjellwyn', 'cindermaw', 'quillonix', 'zephyrane', 'aurenzen'],
  tracks: ['alpine-pass', 'glacier-run', 'smaragd-lakes', 'fjord-line', 'aurora-night', 'ember-caldera', 'red-canyon', 'cliff-coast', 'blossom-hills', 'neon-harbor', 'monsoon-jungle', 'salt-mirror'] };

await part('data', 'content counts, ids kept, names unique', (bad) => {
  const want = { tracks: [TRACKS, 24], cars: [CARS, 30], cups: [CUPS, 8], modes: [MODES, 11], difficulties: [DIFFICULTIES, 6] };
  for (const [k, [l, n]] of Object.entries(want)) { if (l.length !== n) bad(`${l.length} ${k}, ${n} wanted`); if (new Set(l.map((x) => x.id)).size !== l.length) bad(`${k}: an id is used twice`); if (new Set(l.map((x) => x.name.toLowerCase())).size !== l.length) bad(`${k}: a name is used twice`); }
  for (const m of MODE_IDS) if (!MODES.some((x) => x.id === m)) bad(`race type ${m} is missing`);
  for (const i of V1.cars) if (!CARS.some((c) => c.id === i)) bad(`car ${i} went missing`);
  for (const i of V1.tracks) if (!TRACKS.some((c) => c.id === i)) bad(`track ${i} went missing`);
  return Object.entries(want).map(([k, [l]]) => `${l.length} ${k}`).join(', ');
});

await part('pads', 'nitro pads: 8-14 per lap, mixed lengths, on the road', (bad) => {
  const lens = { quarter: 0, half: 0, full: 0 }; let n = 0;
  for (const def of TRACKS) {
    const pads = def.pads ?? [], tr = buildTrack(def), L = tr.length; n += pads.length;
    if (pads.length < 8 || pads.length > 14) bad(`${def.id}: ${pads.length} pads`);
    const c = { quarter: 0, half: 0, full: 0 };
    for (const p of pads) {
      const cls = p.length < 18 ? 'quarter' : p.length < 38 ? 'half' : 'full'; c[cls]++; lens[cls]++;
      if (!(p.t >= 0 && p.t < 1 && Math.abs(p.lane) <= 1 && p.length >= 8 && p.length <= 60 && p.width >= 2)) bad(`${def.id}: odd pad ${JSON.stringify(p)}`);
      for (const r of def.ramps ?? []) if (wrapGap(r.t, p.t) * L < 6 && Math.abs(r.lane - p.lane) * def.width / 2 < 3) bad(`${def.id}: a pad and a ramp share t=${r.t}`);
    }
    for (const k in c) if (!c[k]) bad(`${def.id}: no pad that fills a ${k}`);
    if (def.pickups?.some((x) => x.type === 'nitro')) bad(`${def.id}: still has nitro bottles`);
  }
  return `${n} pads: ${JSON.stringify(lens)}`;
});

await part('ramps', 'ramps: two or more per track, barrel rolls, room to land', (bad) => {
  let n = 0, rolls = 0; const none = [];
  for (const def of TRACKS) {
    const ramps = def.ramps ?? [], tr = buildTrack(def); n += ramps.length;
    if (ramps.length < 2) bad(`${def.id}: ${ramps.length} ramps`);
    if (!ramps.some((r) => r.twist)) none.push(def.id);
    rolls += ramps.filter((r) => r.twist).length;
    for (const r of ramps) {
      if (![-1, 0, 1].includes(r.twist ?? 0)) bad(`${def.id}: twist ${r.twist}`);
      let k = 0; for (let x = 0; x < 90; x += 5) k = Math.max(k, Math.abs(tr.sampleAt(r.t * tr.length + x).curvature));
      if (k > 0.012) bad(`${def.id}: the ramp at t=${r.t} lands in a ${(1 / k).toFixed(0)} m bend`);
      if (r.width > def.width) bad(`${def.id}: the ramp at t=${r.t} is wider than the road`);
    }
  }
  if (none.length > TRACKS.length / 3) bad(`no barrel roll on ${none.length} tracks: ${none}`);
  return `${n} ramps, ${rolls} barrel rolls, none on: ${none.join(' ') || '-'}`;
});

await part('shortcuts', 'shortcuts: one or two per track, joined to the road, worth it but not free', (bad) => {
  let n = 0; const gain = [], d = (u, v) => Math.hypot(u.x - v.x, u.y - v.y, u.z - v.z);
  for (const def of TRACKS) {
    const l = def.shortcuts ?? [], tr = buildTrack(def); n += l.length;
    if (l.length < 1 || l.length > 2) bad(`${def.id}: ${l.length} shortcuts`);
    for (const sc of l) {
      const a = tr.toWorld(sc.from * tr.length, 0), b = tr.toWorld(sc.to * tr.length, 0), p = sc.points;
      if (d(a, p[0]) > def.width || d(b, p.at(-1)) > def.width) bad(`${sc.id}: ends ${d(a, p[0]).toFixed(0)} m and ${d(b, p.at(-1)).toFixed(0)} m from the road`);
      const len = p.slice(1).reduce((s, q, i) => s + d(q, p[i]), 0), road = ((((sc.to - sc.from) % 1) + 1) % 1) * tr.length;
      gain.push(1 - len / road);
      if (len > road * 0.98) bad(`${sc.id}: ${len.toFixed(0)} m, the road is ${road.toFixed(0)} m, so nothing is saved`);
      if (road - len > tr.length * 0.12) bad(`${sc.id}: saves ${(road - len).toFixed(0)} m of a ${tr.length.toFixed(0)} m lap`);
      if (sc.from > sc.to) bad(`${sc.id}: crosses the finish line`);
      if (!sc.hint) bad(`${sc.id}: no hint`);
    }
  }
  return gain.length ? `${n} shortcuts, ${(100 * Math.min(...gain)).toFixed(0)} to ${(100 * Math.max(...gain)).toFixed(0)}% shorter than the road` : 'none';
});

await part('specials', 'special cars: not for sale, one achievement each, harder means stronger', async (bad) => {
  const { ACHIEVEMENTS } = await import('../../shared/achievements.js');
  if (ACHIEVEMENTS.length < 20) bad(`${ACHIEVEMENTS.length} achievements, 20 wanted`);
  const rewards = ACHIEVEMENTS.filter((a) => a.reward?.carId), ids = rewards.map((a) => a.reward.carId);
  if (new Set(ids).size !== 6 || ids.length !== 6) bad(`${ids.length} achievements give ${new Set(ids).size} cars`);
  const rich = { ...P.newProfile('a', 'a'), credits: 9e6 };
  for (const t of TRACKS) rich.trackResults[t.id] = { bestPos: 1, bestLap: 60, bestTime: 200, stars: 3, coins: 0 };
  for (const c of CUPS) rich.cupResults[c.id] = { bestPos: 1, completed: 1 };
  const skills = new Set(), power = [];
  for (const a of rewards) {
    const c = CARS.find((x) => x.id === a.reward.carId); if (!c) { bad(`${a.id} gives the unknown car ${a.reward.carId}`); continue; }
    if (P.buyCar(rich, c.id).ok) bad(`${c.id} can be bought`);
    const s = c.skill?.id ?? c.skill; if (s) skills.add(s); else bad(`${c.id} has no skill`);
    power.push({ car: c.id, difficulty: a.difficulty, score: c.stats.topSpeed / 95 + c.stats.accel / 26 + c.stats.handling + c.stats.grip });
  }
  if (skills.size !== 6) bad(`${skills.size} different skills`);
  for (const a of power) for (const b of power) if (a.difficulty > b.difficulty && a.score < b.score - 0.02) bad(`${a.car} (difficulty ${a.difficulty}) is weaker than ${b.car} (difficulty ${b.difficulty})`);
  for (const a of ACHIEVEMENTS) { const x = a.progress(P.newProfile('a', 'a')), done = typeof x === 'number' ? x >= 1 : x?.done ?? x?.value >= x?.target; if (done) bad(`${a.id} is complete on a new save`); }
  return `${ACHIEVEMENTS.length} achievements; ${power.map((x) => `${x.car} ${x.difficulty}: ${x.score.toFixed(2)}`).join(', ')}`;
});

// ---------- driven
const car = CARS[0], DT = 1 / 60, me = (race) => race.state.cars.find((c) => c.isPlayer), track = new Map();
const trackOf = (def) => track.get(def.id) ?? track.set(def.id, buildTrack(def)).get(def.id);
const raceOn = (def, o = {}) => createRace({ track: trackOf(def), mode: 'timetrial', laps: 3, seed: 5, player: { carId: car.id, stats: C.effectiveStats(car, {}), color: '#fff' }, ...o });

await part('bar', 'nitro is one continuous bar; pads fill by their length; released nitro is kept', (bad) => {
  const per = { quarter: [], half: [], full: [] }, burn = []; let steps = 0;
  for (const def of TRACKS) {
    const race = raceOn(def), tr = race.track, drive = createAutopilot(race, car.stats, { skill: 0.7, ramps: false });
    let last = null, on = null;
    for (let i = 0; i < 60 * 260 && race.state.phase !== 'finished'; i++) {
      const inp = { ...drive() }, c = me(race); if (last && race.state.time % 24 < 12) inp.nitro = false;   // save up, then burn
      race.step(DT, inp); steps++;
      const now = { n: c.nitro, on: c.onPad, act: c.nitroActive, dist: c.dist };
      if (!(now.n >= 0 && now.n <= 1)) { bad(`${def.id}: the bar is at ${now.n}`); break; }
      if (last) {
        const up = now.n - last.n, stunt = race.state.events.some((e) => e.type === 'stunt' || e.type === 'driftBoost');
        if (!stunt && up > 0.06) bad(`${def.id}: the bar jumped by ${up.toFixed(2)} in one frame at ${c.s.toFixed(0)} m`);
        if (!now.act && !last.act && up < -1e-6) bad(`${def.id}: the bar lost ${(-up).toFixed(3)} without burning`);
        if (now.act && last.act && !now.on && !last.on && !stunt && last.n > 0.1) burn.push(-up / DT);
        if (now.on && !last.on) on = { n: last.n, dist: last.dist, clean: true };
        if (on) { if (now.act || stunt) on.clean = false; if (!now.on) { const m = last.dist - on.dist, got = last.n - on.n; if (on.clean && last.n < 0.98 && m > 6) (m < 18 ? per.quarter : m < 38 ? per.half : per.full).push(got / m); on = null; } }
      }
      last = now;
    }
  }
  const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  for (const k in per) { if (!per[k].length) bad(`no clean pass over a ${k} pad was measured`); else if (Math.abs(avg(per[k]) * 50 - 1) > 0.25) bad(`${k} pads give ${(avg(per[k]) * 50).toFixed(2)} of what their length promises`); }
  const full = 1 / avg(burn); if (Math.abs(full / car.stats.nitro - 1) > 0.2) bad(`a full bar burns for ${full.toFixed(2)} s, the car says ${car.stats.nitro} s`);
  return `${Object.entries(per).map(([k, l]) => `${k}: ${l.length} passes, ${l.length ? (avg(l) * 50).toFixed(2) : '-'} of 1/50 per metre`).join('; ')}; full bar ${full.toFixed(2)} s`;
});

await part('stunts', 'ramps and barrel rolls can be driven on every track and refill the bar', (bad) => {
  const got = { jump: [], roll: [] }; let dirty = 0;
  for (const def of TRACKS) {
    const race = raceOn(def), drive = createAutopilot(race, car.stats, { skill: 0.8, ramps: true, nitro: false }); let rolls = 0, jumps = 0, prev = 0;
    for (let i = 0; i < 60 * 260 && race.state.phase !== 'finished'; i++) {
      race.step(DT, { ...drive(), nitro: me(race).nitro > 0.5 });
      for (const e of race.state.events) if (e.type === 'stunt' && e.isPlayer) { if (e.kind === 'roll') rolls++; else if (e.rampId !== null) jumps++; if (e.clean) { if (e.rampId !== null && prev < 0.6) got[e.kind]?.push(me(race).nitro - prev); } else dirty++; }
      prev = me(race).nitro;
    }
    if (race.state.phase !== 'finished') bad(`${def.id}: not finished, stuck at ${me(race).s.toFixed(0)} m`);
    if (!jumps && def.ramps.some((r) => !r.twist)) bad(`${def.id}: no jump in 3 laps`);
    if (!rolls && def.ramps.some((r) => r.twist)) bad(`${def.id}: no barrel roll in 3 laps`);
  }
  const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  // improvements.md, second list: 20 percent for ramps, 40 for barrel rolls.
  if (Math.abs(avg(got.jump) - 0.2) > 0.015) bad(`a clean jump gives ${avg(got.jump).toFixed(3)}, 0.20 wanted`);
  if (Math.abs(avg(got.roll) - 0.4) > 0.015) bad(`a clean roll gives ${avg(got.roll).toFixed(3)}, 0.40 wanted`);
  return `${got.jump.length} clean jumps +${avg(got.jump).toFixed(2)}, ${got.roll.length} clean rolls +${avg(got.roll).toFixed(2)}, ${dirty} bad landings`;
});

await part('coins', 'a trail of coins leads along every nitro pad', (bad) => {
  let n = 0, with_ = 0;
  for (const def of TRACKS) {
    const tr = buildTrack(def), L = tr.length, none = [];
    for (const p of tr.pads) { n++; const c = tr.pickups.filter((k) => { if (k.type !== 'coin') return false; const x = ((k.s - p.s) % L + L) % L; return (x < p.length + 12 || x > L - 25) && Math.abs(k.d - p.d) < p.width / 2 + 0.6; }).length; if (c >= 3) with_++; else none.push(`${p.id} (${c})`); }
    if (none.length) bad(`${def.id}: ${none.length} of ${tr.pads.length} pads have fewer than 3 coins on or just before them`);
  }
  return `${with_} of ${n} pads`;
});

await part('drift', 'a good drift fills the bar a little', (bad) => {
  const gain = [];
  for (const def of TRACKS) {
    const race = raceOn(def), good = createAutopilot(race, car.stats, { skill: 0.8, ramps: false, pads: false, nitro: false }); let prev = 0, hold = 0, dir = 0;
    for (let i = 0; i < 60 * 200 && race.state.phase !== 'finished'; i++) {
      const c = me(race), k = race.track.curvatureAt(c.s + c.speed * 0.4), inp = { ...good(), nitro: c.nitro > 0.5 };
      if (hold <= 0 && Math.abs(k) > 0.008 && c.speed > 35) { hold = 70; dir = Math.sign(k); } if (hold > 0) { hold--; inp.steer = dir; inp.brake = hold > 55 ? 1 : 0; inp.throttle = 1; }
      race.step(DT, inp); const now = me(race).nitro; for (const e of race.state.events) if (e.type === 'driftBoost' && e.isPlayer && !me(race).onPad && prev < 0.85) gain.push(now - prev); prev = now;
    }
  }
  const avg = gain.reduce((a, b) => a + b, 0) / (gain.length || 1); if (gain.length < 10) bad(`only ${gain.length} drifts happened`); if (!(avg > 0.02 && avg < 0.15)) bad(`a drift gives ${avg.toFixed(3)}`);
  return `${gain.length} drifts, +${avg.toFixed(3)} on average, at most +${Math.max(...gain).toFixed(3)}`;
});

await part('handbrake', 'third list: the handbrake makes drifting easier, without being a faster way round', (bad) => {
  // A newcomer: holds the road well enough, and in a bend just steers in and pulls something for a moment, with no finesse.
  const attempt = (how) => {
    let tries = 0, good = 0; const gain = [], laps = [];
    for (const def of TRACKS) {
      const race = raceOn(def), calm = createAutopilot(race, car.stats, { skill: 0.4, ramps: false, nitro: false }); let hold = 0, dir = 0, wait = 0, prev = 0;
      for (let i = 0; i < 60 * 260 && race.state.phase !== 'finished'; i++) {
        const c = me(race), k = race.track.curvatureAt(c.s + c.speed * 0.35), inp = { ...calm(), nitro: c.nitro > 0.5 };         // keeps room in the bar, or a gain could not be seen
        if (how !== 'none') { if (hold <= 0 && wait <= 0 && Math.abs(k) > 0.007 && c.speed > 30 && !c.airborne) { hold = 50; dir = Math.sign(k); tries++; } if (hold > 0) { hold--; inp.steer = dir * 0.8; inp.throttle = 1; inp.brake = 0; if (how === 'hand') inp.handbrake = true; else inp.brake = hold > 30 ? 1 : 0; if (!hold) wait = 90; } else wait--; }
        race.step(DT, inp); const n = me(race).nitro; for (const e of race.state.events) if (e.type === 'driftBoost' && e.isPlayer) { good++; if (!me(race).onPad && !me(race).nitroActive) gain.push(n - prev); } prev = n;
      }
      const r = race.result(); if (!r.finished) bad(`${def.id}: not finished with ${how}`); laps.push(r.totalTime);
    }
    return { rate: good / Math.max(1, tries), good, tries, gain: gain.reduce((a, b) => a + b, 0) / (gain.length || 1), laps };
  };
  const none = attempt('none'), foot = attempt('foot'), hand = attempt('hand'), change = (a) => { const d = a.laps.map((v, i) => (v / none.laps[i] - 1) * 100).sort((x, y) => x - y); return d[d.length >> 1]; };
  if (hand.rate < 0.6) bad(`only ${(hand.rate * 100).toFixed(0)}% of the newcomer's handbrake turns become a drift`);
  // Since the speed limit a tidy drift works either way, so "easier" has to show when it is done badly: too late, held too long, in the fastest car.
  const clumsy = (how) => {
    const fast = CARS.find((c) => c.id === 'halovex'), st = C.effectiveStats(fast, { engine: 4, tyres: 4, nitro: 4, tank: 4 }); let n = 0, ok = 0, walls = 0;
    for (const def of TRACKS) {
      const race = raceOn(def, { laps: 2, player: { carId: fast.id, stats: st, color: '#fff' } }), a = createAutopilot(race, st, { skill: 0.45, nitro: false, ramps: false }); let hold = 0, dir = 0, wait = 0, late = 0, open = 0;
      for (let i = 0; i < 60 * 240 && race.state.phase !== 'finished'; i++) {
        const c = me(race), k = race.track.curvatureAt(c.s + c.speed * 0.35), inp = { ...a(), nitro: c.nitro > 0.5 };
        if (!late && hold <= 0 && wait <= 0 && Math.abs(k) > 0.007 && c.speed > 28 && !c.airborne) { late = 25; dir = Math.sign(k); }
        if (late && --late === 0) { hold = 80; open = 130; n++; }
        if (hold > 0) { hold--; inp.steer = dir * 0.8; inp.throttle = 1; inp.brake = 0; if (how === 'hand') inp.handbrake = true; else if (hold > 48) inp.brake = 1; if (!hold) wait = 90; } else wait--;
        race.step(DT, inp); if (open > 0) open--; for (const e of race.state.events) if (e.isPlayer) { if (e.type === 'driftBoost' && open > 0) { ok++; open = 0; } if (e.type === 'collision' && e.wall) walls++; }
      }
    }
    return { rate: ok / n, walls };
  };
  const badHand = clumsy('hand'), badFoot = clumsy('foot'), clumsyNote = `done badly: handbrake ${(badHand.rate * 100).toFixed(0)}% and ${badHand.walls} walls, foot brake ${(badFoot.rate * 100).toFixed(0)}% and ${badFoot.walls} walls`;
  if (badHand.rate < badFoot.rate + 0.15 || badHand.walls > badFoot.walls / 2) bad(`${clumsyNote}: not clearly easier`);
  if (change(hand) < -2) bad(`${change(hand).toFixed(1)}% on the time of driving without drifts: too good`);
  if (!(hand.gain > 0.02 && hand.gain < 0.12)) bad(`a handbrake drift gives ${hand.gain.toFixed(3)} nitro`);
  return `${clumsyNote}; done tidily, from ${hand.tries} tries: handbrake ${(hand.rate * 100).toFixed(0)}%, foot brake ${(foot.rate * 100).toFixed(0)}% of ${foot.tries}; nitro +${hand.gain.toFixed(3)}; race time against no drifting ${change(hand) >= 0 ? '+' : ''}${change(hand).toFixed(1)}%`;
});

await part('cuts', 'every shortcut can be driven, is recorded, and pays off for a good driver', (bad) => {
  const gain = [];
  for (const def of TRACKS) {
    const run = (shortcuts) => { const race = raceOn(def), drive = createAutopilot(race, car.stats, { skill: 0.9, shortcuts }); for (let i = 0; i < 60 * 300 && race.state.phase !== 'finished'; i++) race.step(DT, drive()); return race.result(); };
    const plain = run(false); if (plain.shortcuts?.length) bad(`${def.id}: a shortcut was taken by accident: ${plain.shortcuts}`);
    for (const s of def.shortcuts) {
      const r = run([s.id]);
      if (!r.finished || r.lapTimes.length !== 3) bad(`${s.id}: finished ${r.finished} with ${r.lapTimes.length} laps`);
      if (!r.shortcuts?.includes(s.id)) { bad(`${s.id}: could not be entered`); continue; }
      const g = (plain.totalTime - r.totalTime) / 3; gain.push(g);
      if (g < 0) bad(`${s.id}: ${(-g).toFixed(2)} s a lap SLOWER than the road`); if (g > 6) bad(`${s.id}: saves ${g.toFixed(1)} s a lap, too much`);
    }
  }
  return `${gain.length} driven, ${Math.min(...gain).toFixed(1)} to ${Math.max(...gain).toFixed(1)} s a lap`;
});

await part('cheat', 'wild driving in and around shortcuts never earns distance or laps', (bad) => {
  let worst = 0, n = 0, inside = 0;
  for (const def of TRACKS) for (let seed = 1; seed <= 4; seed++) {
    const race = raceOn(def, { laps: 9, seed }), good = createAutopilot(race, car.stats, { skill: 0.8, shortcuts: true });
    let a = seed * 7919, wild = 0, way = 0, last = null, d0 = 0, hold = {}; const rnd = () => ((a = (a * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 60 * 240 && race.state.phase !== 'finished'; i++) {
      const c = me(race), near = trackOf(def).shortcuts.some((s) => c.branch === s.id || Math.abs(c.s - s.to) < 50 || Math.abs(c.s - s.from) < 50);
      if (near && wild <= 0 && rnd() < 0.02) wild = 60 + rnd() * 240;
      if (wild > 0) { wild--; if (i % 25 === 0) hold = { throttle: rnd() < 0.5 ? 1 : 0, brake: rnd() < 0.5 ? 1 : 0, steer: rnd() * 2 - 1, nitro: rnd() < 0.3 }; }
      race.step(DT, wild > 0 ? hold : good());
      if (c.branch) inside++;
      if (last) { const m = Math.hypot(c.pos.x - last.x, c.pos.y - last.y, c.pos.z - last.z); if (m > 8) bad(`${def.id} run ${seed}: the car jumped ${m.toFixed(0)} m at ${c.s.toFixed(0)} m`); way += m; } else d0 = c.dist;
      last = { ...c.pos };
    }
    const c = me(race), ratio = (c.dist - d0) / way; worst = Math.max(worst, ratio); n++;
    if (ratio > 1.25) bad(`${def.id} run ${seed}: ${(c.dist - d0).toFixed(0)} m credited for ${way.toFixed(0)} m driven`);
    if (c.lapTimes.length > way / (trackOf(def).length * 0.8)) bad(`${def.id} run ${seed}: ${c.lapTimes.length} laps in ${way.toFixed(0)} m`);
  }
  return `${n} runs, ${(inside / 3600).toFixed(0)} min inside shortcuts, at most ${worst.toFixed(2)} m credited per metre driven`;
});

await part('types', 'the new race types last as long as they should, for weak and strong drivers', (bad) => {
  const rows = [];
  for (const mode of ['virus', 'relay', 'checkpoint', 'stunt', 'lapdash']) for (const d of ['beginner', 'normal', 'legend']) {
    const m = MODES.find((x) => x.id === mode), t = [], pos = [];
    for (const [i, def] of TRACKS.entries()) if (i % 3 === 0) { const x = simulate({ def, mode, laps: lapsFor(m, def), difficulty: d, car, seed: i + 2, driver: driver(0.5) }); t.push(x.result.totalTime); pos.push(x.result.position); if (x.bad.length) bad(`${mode} ${def.id}: ${x.bad}`); }
    t.sort((a, b) => a - b); const med = t[t.length >> 1]; rows.push(`${mode} ${d}: ${t[0].toFixed(0)}/${med.toFixed(0)}/${t.at(-1).toFixed(0)} s, places ${pos}`);
    if (t[0] < 30) bad(`${mode} on ${d}: over after ${t[0].toFixed(1)} s (median ${med.toFixed(0)} s)`);
  }
  return `shortest/median/longest\n       ${rows.join('\n       ')}`;
});

console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
