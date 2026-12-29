// Race rules and state. Runs in Node; deterministic for a seed and a sequence of step(dt, input) calls.
import { TUNING, stepCar, buildLimits, roadHeight, shiftCar } from './handling.js';
import { CARS, TAXI_CAR, RELAY_LOANERS, RULES } from '../../../shared/catalog.js';   // resolves to /shared/catalog.js in the browser too
import { AI_LEVELS, makeDriver, bandPace, drive } from './ai.js';
import { rulesFor, TEAMS } from './modes.js';
import { readSkill, skillValue } from './skills.js';

const H = 1 / 120, AI_EVERY = 4;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const DEFAULT_FIELD = { championship: 19, quickrace: 19, elimination: 11, endurance: 15, duel: 1, timetrial: 0, virus: 11, relay: 5, checkpoint: 0, stunt: 7, lapdash: 11 };
const DEFAULT_LAPS = { relay: 3, checkpoint: 2, stunt: 2, lapdash: 4 };
const DEFAULT_STATS = { topSpeed: 72, accel: 18, handling: 0.6, grip: 0.6, nitro: 2.5, fuel: 60 };
// How much of the player's upgrades the rivals match. The rest is the edge that upgrades buy.
const UPGRADE_SHARE = { topSpeed: 0.3, accel: 0.6 };
const FUEL_REF = 60, FUEL_PICKUP = 16;                 // litres
const NAMES = ['Mika Vantor', 'Suri Okello', 'Bram Tesk', 'Ilse Marrow', 'Tavi Renn', 'Noor Halden', 'Pax Ondry', 'Greta Solvane',
  'Ruben Kask', 'Yuna Brisk', 'Dario Fenwick', 'Asta Lorn', 'Kofi Drummel', 'Lena Quarz', 'Otto Brandvik', 'Zadie Morrow',
  'Emil Stroud', 'Priya Calder', 'Juno Whitlock', 'Sven Aldermoor'];
const PAINT = ['#ff6b35', '#38bdf8', '#f43f5e', '#a3e635', '#facc15', '#a78bfa', '#f8fafc', '#14b8a6', '#fb7185', '#6366f1'];
const WET = { clear: 1, fog: 1, snow: 1.14, rain: 1.1, storm: 1.16 };

function mulberry(a) {
  a = (a >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const num = (x, d, lo, hi) => (Number.isFinite(x) ? clamp(x, lo, hi) : d);
function cleanStats(s) {
  const D = DEFAULT_STATS; s = s || {};
  return {
    topSpeed: num(s.topSpeed, D.topSpeed, 30, 130), accel: num(s.accel, D.accel, 5, 45),
    handling: num(s.handling, D.handling, 0, 1.3), grip: num(s.grip, D.grip, 0, 1.3),
    nitro: num(s.nitro, D.nitro, 0.5, 8), fuel: num(s.fuel, D.fuel, 10, 200),
  };
}

export function createRace({ track, mode = 'quickrace', laps, difficulty = 'normal', player, opponents, seed = 1, cupId, timeLimit } = {}) {
  player = player || {};
  const rng = mulberry(seed), L = track.length, T = TUNING;
  const diffId = (typeof difficulty === 'string' ? difficulty : difficulty?.id) || 'normal';
  const level = AI_LEVELS[diffId] || AI_LEVELS.normal;
  const rules = rulesFor(mode);
  laps = Math.max(1, Math.round(laps || DEFAULT_LAPS[mode] || (track.def?.laps || 3) * (mode === 'endurance' ? 2 : 1)));
  if (rules.laps) laps = rules.laps(laps);
  const boss = mode === 'duel', fuelMatters = mode === 'endurance';
  const pStats = cleanStats(player.stats);

  // Rivals are set against the car as bought, plus most of its upgrades, so upgrades give an edge without ending the contest.
  const base = CARS.find((c) => c.id === player.carId);
  const ref = { ...pStats };
  if (base) for (const k of ['topSpeed', 'accel']) ref[k] = base.stats[k] + (pStats[k] - base.stats[k]) * UPGRADE_SHARE[k];

  let field = opponents;
  if (!Array.isArray(field)) {
    const names = NAMES.map((n) => [rng(), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const garage = CARS.filter((c) => c.id !== TAXI_CAR && !c.special && (!base || Math.abs(c.tier - base.tier) <= 1));
    field = Array.from({ length: DEFAULT_FIELD[mode] ?? 19 }, (_, i) => {
      const car = garage[Math.floor(rng() * garage.length)];
      const paint = car.colors?.length ? car.colors : PAINT;
      return {
        carId: car.id, name: names[i % names.length], color: paint[Math.floor(rng() * paint.length)],
        stats: { ...car.stats, topSpeed: ref.topSpeed * (0.99 + rng() * 0.02), accel: ref.accel * (0.95 + rng() * 0.1) },
      };
    });
  }
  if (mode === 'timetrial' || mode === 'checkpoint') field = [];
  field = field.slice(0, boss ? 1 : 23);

  // A 60 L tank covers 45% of an endurance race. Elsewhere any tank lasts the distance with margin.
  const raceDist = laps * L;
  const fuelRange = Math.max(raceDist * 0.45, L * 1.5);

  /** Put the numbers of a car (stats, look, skill) into a runner. Relay teams do this at every hand-over. */
  function fit(c, spec) {
    const st = cleanStats(spec.stats), own = CARS.find((k) => k.id === spec.carId);
    c.carId = spec.carId ?? null; c.color = spec.color || (c.color && own?.colors?.[0]) || c.color || '#ff6b35';
    c.top = st.topSpeed; c.accel = st.accel * 0.8; c.handling = st.handling; c.grip = st.grip; c.nitroDur = st.nitro;
    c.fuel = st.fuel * (c.fuelMax ? c.fuel / c.fuelMax : 1); c.fuelMax = st.fuel;
    c.burn = fuelMatters ? FUEL_REF / fuelRange : st.fuel / (raceDist * 1.9);
    c.skill = readSkill(c.isPlayer ? spec.skill ?? own?.skill : null, mode !== 'timetrial');
    c.shield = c.skill.id === 'shield' && !c.shieldGone;
    if (!c.isPlayer) {
      // Rivals are drawn towards the player's car, so any opponent list gives a race while upgrades still count.
      c.top += (ref.topSpeed - c.top) * 0.7;
      c.accel += (ref.accel * 0.8 - c.accel) * 0.5;
      c.handling += (0.7 - c.handling) * 0.4; c.grip += (0.7 - c.grip) * 0.4;
    }
  }
  function makeCar(id, spec, isPlayer) {
    const c = {
      id, isPlayer, name: spec.name || (isPlayer ? 'You' : id), carId: null, color: null,
      top: 0, accel: 0, handling: 0, grip: 0, nitroDur: 1, fuelMax: 0, burn: 0, pace: 1, skill: null, shield: false, shieldGone: false,
      dist: 0, d: 0, v: 0, vd: 0, y: 0, vy: 0, air: false, airT: 0, steer: 0, yaw: 0, slide: 0, lean: 0, nose: 0, squash: 0, bump: 0,
      br: null, q: 0, base: 0, cameIn: false, plan: null, took: new Set(), cutPaid: {}, cutClean: true, hop: false,
      ramp: null, rampU: 0, flight: null, spinDir: 0, spin: 0, spinRate: 0, touched: false,
      drift: 0, driftT: 0, straightT: 0, hand: false, handOn: false, handCd: 0, catchT: 0, bendT: 0, lockT: 0, boostT: 0, draft: 0, draftIn: 0, hitCd: 0,
      nitro: T.nitroStart, nitroOn: false, onPad: false, fuel: 0, lowWarned: false, coins: 0, offroad: false, scrub: 0,
      jumps: 0, rolls: 0, padMetres: 0, driftTotal: 0, bumps: 0,
      infected: false, ready: 0, cleanTime: 0, spread: 0, safe: 0, score: 0, combo: 0, comboUntil: 0, legs: null, leg: 1, legTimes: [], legStart: 0, cleanSwaps: 0, team: null,
      place: 1, lapsDone: 0, lapStart: 0, lapTimes: [], bestLap: null, totalTime: 0, finished: false, eliminated: false, outPlace: 0,
      ai: null, p: { dist: 0, d: 0, y: 0, yaw: 0, v: 0, spin: 0, br: null, q: 0 },
    };
    fit(c, spec); c.fuel = c.fuelMax;
    return c;
  }
  if (mode === 'relay') {
    // Everyone needs three cars. Missing ones are loaners, brought up to the level of the first car.
    const loan = (first, i, st) => {
      const pool = (RELAY_LOANERS || []).map((id) => CARS.find((c) => c.id === (id.id ?? id))).filter((c) => c && c.id !== first);
      const car = pool.length ? pool[i % pool.length] : CARS[(i * 5 + 1) % CARS.length];
      return { carId: car.id, color: car.colors?.[0], stats: { ...car.stats, topSpeed: st.topSpeed * 0.99, accel: st.accel } };
    };
    const own = Array.isArray(player.legs) ? player.legs.filter(Boolean).slice(0, 3) : [];
    if (!own.length) own.push(player);
    while (own.length < 3) own.push(loan(own[0].carId, own.length - 1, cleanStats(own[0].stats)));
    player = { ...player, ...own[0], name: player.name, legs: own };
    // Rivals follow the average of the three cars.
    const all = own.map((o) => cleanStats(o.stats));
    for (const k of ['topSpeed', 'accel']) {
      ref[k] = own.reduce((sum, o, i) => { const c = CARS.find((x) => x.id === o.carId); return sum + (c ? c.stats[k] + (all[i][k] - c.stats[k]) * UPGRADE_SHARE[k] : all[i][k]) / 3; }, 0);
    }
  }
  const me = makeCar('player', player, true);
  const rivals = field.map((o, i) => {
    const c = makeCar('ai' + (i + 1), o, false);
    c.ai = makeDriver(rng, field.length > 1 ? i / (field.length - 1) : 0, level);
    return c;
  });
  const cars = [...rivals, me];
  if (mode === 'relay') {
    const shift = Math.floor(rng() * TEAMS.length);
    // Three different models per team, so that every hand-over is a visible change of car.
    const spare = CARS.filter((c) => c.id !== TAXI_CAR && !c.special && (!base || Math.abs(c.tier - base.tier) <= 1));
    const threeCars = (i) => {
      const legs = [field[i]], has = (id) => legs.some((l) => l.carId === id);
      for (let j = 1; j < field.length && legs.length < 3; j++) { const o = field[(i + j) % field.length]; if (!has(o.carId)) legs.push(o); }
      for (let j = 0; j < spare.length && legs.length < 3; j++) {
        const c = spare[(i * 3 + j) % spare.length]; if (!has(c.id)) legs.push({ carId: c.id, color: c.colors?.[i % c.colors.length], stats: { ...c.stats, topSpeed: ref.topSpeed, accel: ref.accel } });
      }
      while (legs.length < 3) legs.push(legs[0]);
      return legs;
    };
    me.legs = player.legs; me.team = player.team || 'Your team';
    rivals.forEach((c, i) => {
      c.team = field[i].team || TEAMS[(shift + i) % TEAMS.length]; c.legs = threeCars(i);
    });
  }

  // Grid: quick rivals in front, the player starts at the back. A duel lines up side by side.
  cars.forEach((c, i) => {
    if (boss) { c.dist = -8; c.d = (c.isPlayer ? 1 : -1) * track.width * 0.2; }
    else if (cars.length === 1) c.dist = -8;
    else { const col = i % 3; c.dist = -8 - Math.floor(i / 3) * 9 - col * 3; c.d = (col - 1) * track.width * 0.27; }
    c.y = track.heightAt(c.dist); c.place = i + 1; save(c);
  });

  // Every leg's car is known from the start, so the scene can build them all while loading.
  const legLooks = new Map(cars.filter((c) => c.legs).map((c) => [c, c.legs.map((l) => ({ carId: l.carId, color: l.color || CARS.find((k) => k.id === l.carId)?.colors?.[0] || '#ff6b35' }))]));
  const env = { track, wet: WET[track.def?.weather] ?? 1, level, limits: buildLimits(track) };
  // Fuel cans exist in endurance only. Elsewhere they stay in the list, inactive, so indexes match track.pickups.
  const onRoad = (p) => p.type !== 'fuel' || fuelMatters;
  const pick = track.pickups.map((p) => ({ ...p, active: onRoad(p) && p.type !== 'nitro' }));
  const coinTotal = pick.filter((p) => p.type === 'coin').length;
  const refLap = L / (ref.topSpeed * 0.92);
  const n0 = cars.length;
  // Cuts are spaced so the last one falls just before the leader would finish.
  const elimGrace = Math.min(20, refLap * 0.6);
  const elimEvery = mode === 'elimination' && n0 > 1 ? Math.max(5, (refLap * laps * 0.95 - elimGrace) / (n0 - 1)) : 0;
  let elimAt = elimGrace + elimEvery;

  const state = {
    phase: 'countdown', countdown: 3, time: 0, laps, mode, cars: cars.map((c) => ({ id: c.id })),
    pickups: pick.map((p) => ({ id: p.id, active: p.active })), events: [],
    nextElimination: elimEvery ? elimAt : null, allDone: false, timeLeft: null,
  };
  const ctx = { time: 0, live: cars.slice(), player: me, boss, fuelMatters, fuelSpots: pick.filter((p) => p.type === 'fuel'), hunt: !!rules.hunt, showoff: !!rules.showoff, handover: null };

  let acc = 0, tick = 0, beep = 4, throttleAt = null, lastOvertake = -9, finishers = 0;
  const push = (type, car, extra) => state.events.push({ type, carId: car ? car.id : null, isPlayer: !!car?.isPlayer, ...extra });
  const emitters = new Map(cars.map((c) => [c, (type, extra) => {
    if (rules.event && running(c)) rules.event(g, c, type, extra);
    push(type, c, extra);
  }]));
  const idle = { throttle: 0, brake: 0, steer: 0, nitro: false }, parked = { ...idle, brake: 0.5 }, mute = () => {};

  function save(c) { const p = c.p; p.dist = c.dist; p.d = c.d; p.y = c.y; p.yaw = c.yaw; p.v = c.v; p.spin = c.spin; p.br = c.br; p.q = c.q; }
  const running = (c) => !c.finished && !c.eliminated;
  const group = (c) => (c.eliminated ? 2 : c.finished ? 0 : 1);

  function rank() {
    const before = me.place;
    if (rules.together) { cars.slice().sort(rules.compare).forEach((c, i) => { c.place = i + 1; }); return; }
    const order = cars.slice().sort((a, b) => group(a) - group(b)
      || (running(a) ? b.dist - a.dist || (a.id < b.id ? -1 : 1) : a.outPlace - b.outPlace));
    order.forEach((c, i) => { c.place = i + 1; });
    if (running(me) && me.place !== before && ctx.time - lastOvertake > 0.6 && ctx.time > 1) {
      lastOvertake = ctx.time;
      const gained = me.place < before;
      const other = order[gained ? me.place : me.place - 2];
      if (other) push('overtake', gained ? me : other, { otherId: gained ? other.id : me.id, place: me.place, gained });
    }
  }

  function finish(c, time) {
    if (rules.together) { c.finished = true; c.totalTime = time; if (c === me) endAll(); return; }
    c.finished = true; c.totalTime = time; c.outPlace = ++finishers; c.place = finishers;
    if (!c.ai) c.ai = makeDriver(rng, 0.5, level);
    push('finish', c, { place: c.place, time });
    if (c === me) state.phase = 'finished';
  }

  /** The session is over for everybody at once; places follow the mode's own order. */
  function endAll() {
    if (state.phase === 'finished') return;
    const order = cars.slice().sort(rules.compare);
    order.forEach((c, i) => {
      if (!c.finished) c.totalTime = c === me && me.totalTime ? me.totalTime : ctx.time;
      c.finished = true; c.place = c.outPlace = i + 1; if (!c.ai) c.ai = makeDriver(rng, 0.5, level);
      push('finish', c, { place: i + 1, time: c.totalTime });
    });
    finishers = cars.length; ctx.live = []; state.phase = 'finished';
  }
  function retire(c) {
    c.eliminated = true; c.outPlace = cars.filter((x) => !x.eliminated).length + 1; c.totalTime = ctx.time; ctx.live = ctx.live.filter((x) => x !== c);
    if (c === me) state.phase = 'finished';
  }

  function checkLaps(c, prev) {
    // lapsDone only ever rises, so backing over the line and crossing again counts nothing twice.
    while (running(c) && c.dist >= (c.lapsDone + 1) * L) {
      const f = clamp(((c.lapsDone + 1) * L - prev) / Math.max(1e-9, c.dist - prev), 0, 1);
      const at = ctx.time - H + f * H, lapTime = at - c.lapStart;
      c.lapsDone++; c.lapStart = at; c.lapTimes.push(lapTime);
      const best = c.bestLap === null || lapTime < c.bestLap;
      if (best) c.bestLap = lapTime;
      if (rules.lap) rules.lap(g, c);
      if (c.lapsDone >= laps) crossing.push([at, c]);
      else {
        push('lap', c, { lap: c.lapsDone + 1, lapTime, best });
        if (c.lapsDone === laps - 1) push('finalLap', c, {});
      }
      if (c === me) pick.forEach((p, i) => { if (p.type !== 'coin' && onRoad(p)) { p.active = true; state.pickups[i].active = true; } });
      if (c.lapsDone >= laps) break;
    }
  }
  const crossing = [];

  function give(c, type) {
    if (type === 'coin') c.coins++;
    else if (type === 'fuel') c.fuel = Math.min(c.fuelMax, c.fuel + FUEL_PICKUP);
  }
  function checkPickups(c, prev) {
    // Pickups on the road are the player's. Rivals refuel at the same spots without taking them away.
    if (c.br) return;
    const list = c === me ? pick : fuelMatters ? ctx.fuelSpots : null;
    if (!list) return;
    const a = ((prev % L) + L) % L;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (c === me && !p.active) continue;
      let x = p.s - a;
      if (x > L / 2) x -= L; else if (x < -L / 2) x += L;
      if (c === me) {
        if (Math.abs(x) > 2.6 || Math.abs(p.d - c.d) > 2.0 || c.y - track.heightAt(p.s) > 2.5) continue;
        p.active = false; state.pickups[i].active = false;
        give(c, p.type); push('pickup', c, { kind: p.type, pickupId: p.id, coins: c.coins });
      } else if (x > 0 && x <= c.dist - prev && Math.abs(p.d - c.d) < 2.2) give(c, 'fuel');
    }
  }

  function contacts() {
    const live = ctx.live, len = T.carLen, wid = T.carWid;
    for (const c of live) c.draftIn = 0;
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      let a = live[i], b = live[j], x = a.br ? b.q - a.q : b.dist - a.dist;
      if (a.br !== b.br) continue;
      if (a.br) { /* same shortcut, own distances */ } else if (x > L / 2 || x < -L / 2) x -= L * Math.round(x / L);      // lapped traffic shares the road
      if (x < 0) { const t = a; a = b; b = t; x = -x; }            // b is ahead
      if (x > 42) continue;
      const y = b.d - a.d, ay = Math.abs(y);
      if (x > len && ay < 2.4 && a.v > 30) a.draftIn = Math.max(a.draftIn, (1 - Math.max(0, x - 12) / 30) * (1 - (ay / 2.4) * 0.4));
      if (rules.touch && x < len + 0.7 && ay < wid + 0.45 && Math.abs(a.y - b.y) < 1.8) rules.touch(g, a, b);
      if (x >= len || ay >= wid || Math.abs(a.y - b.y) > 1.6) continue;
      const px = len - x, py = wid - ay, sgn = y >= 0 ? 1 : -1;
      let power; const va = a.v, vb = b.v, ba = a.bump, bb = b.bump;
      if (py / wid < (px / len) * 1.6) {
        // Side by side: slide apart and trade a little sideways speed.
        const rel = (a.vd - b.vd) * sgn;
        a.d -= sgn * py * 0.5; b.d += sgn * py * 0.5;
        if (rel > 0) { a.vd -= sgn * rel * 0.6; b.vd += sgn * rel * 0.6; }
        const kick = 0.8 + Math.max(0, rel) * 0.3;
        a.bump = clamp(a.bump - sgn * kick, -5, 5); b.bump = clamp(b.bump + sgn * kick, -5, 5);
        power = Math.max(0, rel) / 12;
      } else {
        // Nose to tail: the car behind loses a little, the one ahead gains a shove, and they are steered apart.
        const rel = a.v - b.v;
        shiftCar(a, -px * 0.5); shiftCar(b, px * 0.5);
        if (rel > 0) { const m = (a.v + b.v) / 2; a.v = m - rel * 0.12; b.v = m + rel * 0.12; }
        power = Math.max(0, rel) / 25;
        a.bump = clamp(a.bump - sgn * 0.5, -5, 5);
      }
      if (power > 0.03 && a.hitCd <= 0 && b.hitCd <= 0) {
        a.hitCd = b.hitCd = 0.35; a.bumps++; b.bumps++;
        if (power > 0.2) {
          if (a.shield) { a.v = va; a.bump = ba; a.shield = false; a.shieldGone = true; push('shieldUsed', a, {}); }
          if (b.shield) { b.v = Math.max(vb, b.v); b.bump = bb; b.shield = false; b.shieldGone = true; push('shieldUsed', b, {}); }
        }
        const p = b.isPlayer ? b : a, o = p === a ? b : a;
        push('collision', p, { otherId: o.id, wall: false, intensity: clamp(power, 0.05, 1) });
      }
    }
    for (const c of live) c.draft += clamp(c.draftIn - c.draft, -1.2 * H, 0.9 * H);
  }

  function eliminate() {
    if (finishers > 0) { state.nextElimination = null; return; }
    if (ctx.time >= elimAt) {
      elimAt += elimEvery;
      const act = cars.filter(running);
      const last = act.reduce((a, b) => (b.dist < a.dist ? b : a));
      last.eliminated = true; last.outPlace = act.length; last.totalTime = ctx.time; last.place = act.length;
      ctx.live = ctx.live.filter((c) => c !== last);
      push('eliminated', last, { place: act.length, remaining: act.length - 1 });
      if (last === me) state.phase = 'finished';
      if (act.length === 2) { finish(act.find((c) => c !== last), ctx.time); state.nextElimination = null; return; }
    }
    state.nextElimination = elimAt - ctx.time;
  }

  function countdown(input) {
    const n = Math.ceil(state.countdown - 1e-9);
    if (n < beep && n > 0) { beep = n; push('countdown', null, { n }); }
    if ((+input.throttle || 0) > 0.5) { if (throttleAt === null) throttleAt = state.countdown; } else throttleAt = null;
    state.countdown -= H;
    if (state.countdown <= 1e-9) {
      state.countdown = 0; state.phase = 'racing'; push('go', null, {});
      // Pressing throttle in the last beat before "go" gives a clean launch.
      if (throttleAt !== null && throttleAt < 0.55) { me.boostT = 1.3; push('perfectStart', me, {}); }
    }
  }

  function substep(input) {
    for (const c of cars) save(c);
    if (state.phase === 'countdown') { countdown(input); return; }
    ctx.time += H; tick++;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.eliminated) { if (c.v > 0) { stepCar(c, parked, H, env, mute); if (c.v < 0) c.v = 0; } continue; }
      let inp = input;
      if (c.ai) {
        if ((tick + i) % AI_EVERY === 0) {
          c.pace = c.finished ? 0.8 : rules.pace ? rules.pace(g, c) : rules.noBand ? c.ai.basePace : bandPace(c.ai, running(me) ? c.dist - me.dist : 0, level, boss);
          drive(c, env, ctx, H * AI_EVERY);
        }
        inp = c.ai.inp;
      }
      else if (rules.boost) c.pace = rules.boost(c);
      const prev = c.dist;
      stepCar(c, inp, H, env, c.finished ? mute : emitters.get(c));
      if (running(c)) { checkPickups(c, prev); checkLaps(c, prev); }
    }
    if (crossing.length) {                                          // photo finish: order by exact crossing time
      crossing.sort((a, b) => a[0] - b[0]);
      for (const [at, c] of crossing) finish(c, at);
      crossing.length = 0;
      ctx.live = ctx.live.filter(running);                          // finishers become ghosts
    }
    contacts();
    if (rules.after && state.phase === 'racing') rules.after(g, H);
    if (elimEvery) eliminate();
    if (tick % 4 === 0) rank();
  }

  function publish(alpha) {
    state.time = ctx.time;
    state.allDone = !cars.some(running);
    if (rules.state) rules.state(g, state);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], o = state.cars[i], p = c.p, br = c.br;
      if (p.br !== br || c.hop) { save(c); c.hop = false; }        // changed road in this step: nothing to blend from
      const mix = (a, b) => a + (b - a) * alpha;
      const dist = mix(p.dist, c.dist), d = mix(p.d, c.d), yaw = mix(p.yaw, c.yaw);
      const road = br ? br.path : track, at = br ? mix(p.q, c.q) : dist;
      const q = road.sampleAt(at), rise = Math.max(0, mix(p.y, c.y) - road.heightAt(at));
      o.isPlayer = c.isPlayer; o.name = c.name; o.carId = c.carId; o.color = c.color;
      o.s = track.wrap(dist); o.d = d; o.branch = br ? br.id : null; o.q = br ? at : 0; o.dist = dist; o.lap = Math.min(laps, c.lapsDone + 1);
      o.pos = { x: q.pos.x + q.right.x * d, y: q.pos.y + q.right.y * d + rise, z: q.pos.z + q.right.z * d };
      o.heading = Math.atan2(q.tangent.x, q.tangent.z) - yaw;
      o.airborne = c.air && rise > 0.12; o.height = rise;
      o.pitch = Math.asin(clamp(q.tangent.y, -1, 1)) + c.nose;
      o.spin = c.spin >= p.spin ? mix(p.spin, c.spin) * c.spinDir : 0;
      o.roll = -Math.asin(clamp(q.right.y, -1, 1)) + c.lean + o.spin;
      o.speed = mix(p.v, c.v); o.steer = c.steer; o.drift = clamp(c.slide / 0.46, -1, 1);
      o.nitro = c.nitro; o.nitroActive = c.nitroOn; o.nitroDuration = c.nitroDur; o.onPad = c.onPad; o.drifting = c.drift !== 0; o.driftTime = c.driftT; o.handbrake = c.handOn; o.slip = c.scrub; o.shield = c.shield;
      o.boost = c.boostT > 0; o.slipstream = c.draft; o.fuel = c.fuel; o.fuelMax = c.fuelMax; o.coins = c.coins;
      o.offroad = c.offroad; o.place = c.place; o.finished = c.finished; o.eliminated = c.eliminated;
      o.lapTimes = c.lapTimes; o.bestLap = c.bestLap; o.currentLapTime = running(c) ? ctx.time - c.lapStart : 0;
      o.totalTime = running(c) ? ctx.time : c.totalTime;
      if (c.legs) o.legs = legLooks.get(c);
      if (rules.publish) rules.publish(g, c, o);
    }
  }

  function step(dt, input) {
    state.events.length = 0;
    acc += clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    while (acc >= H - 1e-9) { acc -= H; substep(input || idle); }
    publish(clamp(acc / H, 0, 1));
    return state;
  }

  function result() {
    const standings = cars.slice().sort((a, b) => a.place - b.place).map((c) => ({
      id: c.id, name: c.name, carId: c.carId, isPlayer: c.isPlayer, place: c.place, finished: c.finished, eliminated: c.eliminated,
      bestLap: c.bestLap, estimated: running(c),
      ...(rules.score ? { score: Math.round(rules.score(c) * 100) / 100 } : null), ...(mode === 'virus' ? { cleanTime: Math.round(c.cleanTime * 100) / 100, infected: c.infected } : null), ...(c.team ? { team: c.team } : null),
      totalTime: running(c) ? ctx.time + Math.max(0, raceDist - c.dist) / Math.max(20, c.top * 0.8) : c.totalTime,
    }));
    const r = {
      rules: RULES, trackId: track.def?.id, mode, difficulty: diffId, carId: me.carId, position: me.place, totalCars: cars.length,
      totalTime: running(me) ? ctx.time : me.totalTime, bestLap: me.bestLap, lapTimes: me.lapTimes.slice(), coins: me.coins,
      allCoins: coinTotal > 0 && me.coins >= coinTotal, finished: me.finished, standings,
    };
    r.shortcuts = [...me.took];
    r.feats = { jumps: me.jumps, rolls: me.rolls, padMetres: Math.round(me.padMetres), driftTime: Math.round(me.driftTotal * 10) / 10, bumps: me.bumps };
    if (rules.result) rules.result(g, r);
    if (cupId !== undefined) r.cupId = cupId;
    return r;
  }

  const g = {
    cars, me, ctx, state, track, laps, L, ref, refLap, level, rng, diffId, timeLimit, fit, finish, endAll, retire, running,
    emit: (type, c, extra) => push(type, c, extra), wet: env.wet, // Stunt points of rivals: more on higher levels, less in fast cars, which fly and slide further by themselves.
    style: ({ beginner: 0.35, easy: 0.55, normal: 0.8, hard: 0.92, expert: 1.02, legend: 1.15 }[diffId] ?? 0.8) * Math.min(1, (55 / ref.topSpeed) ** 0.9),
  };
  if (rules.init) rules.init(g);

  publish(1);
  return { state, step, result, track };
}
