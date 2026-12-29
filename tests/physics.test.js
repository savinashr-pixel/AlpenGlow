import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../shared/tracks.js';
import { CARS, UPGRADES, STARTER_CAR, effectiveStats } from '../shared/catalog.js';
import { buildTrack } from '../shared/track.js';
import { MAX_SPEED, helpedTop, softTop } from '../shared/limits.js';
import { createRace } from '../public/js/physics/race.js';
import { buildLimits, driftNitro } from '../public/js/physics/handling.js';
import { createAutopilot } from '../public/js/physics/autopilot.js';

const S = { topSpeed: 74, accel: 19, handling: 0.6, grip: 0.6, nitro: 2.5, fuel: 52 };
const built = TRACKS.map(buildTrack);
const MODES = ['championship', 'quickrace', 'timetrial', 'elimination', 'endurance', 'duel'];
const NEW_MODES = ['virus', 'relay', 'checkpoint', 'stunt', 'lapdash'];
// Races are the slow part: each mode takes every third track, and the modes take turns so that every track is raced in several.
const turn = (mode) => { const k = [...MODES, ...NEW_MODES].indexOf(mode); return built.filter((_, i) => (i + k) % 3 === 0); };
const flat = (n = 24, r = 380, extra = {}) => buildTrack({
  id: 'ring', laps: 2, width: 16, pickups: [], ...extra,
  points: Array.from({ length: n }, (_, i) => ({ x: r * Math.cos((i / n) * 2 * Math.PI), y: 0, z: r * Math.sin((i / n) * 2 * Math.PI) })),
});
const make = (track, o = {}) => createRace({ track, player: { carId: 'x', stats: S, color: '#fff' }, seed: 7, ...o });
const mine = (r) => r.state.cars.find((c) => c.isPlayer);
const go = { throttle: 1, brake: 0, steer: 0, nitro: false }, none = { throttle: 0, brake: 0, steer: 0, nitro: false };
const until = (r, f, input = go, max = 60 * 900) => { let n = 0; while (!f(r.state) && n++ < max) r.step(1 / 60, typeof input === 'function' ? input() : input); return n < max; };

function play(track, o = {}, skill = 0.5) {
  const r = make(track, o), ap = createAutopilot(r, o.player?.stats || S, { skill });
  const seen = {}, half = track.width / 2, slow = new Map();
  let atEnd = null, n = 0;
  while (!r.state.allDone && n++ < 60 * 1200) {
    r.step(1 / 60, ap());
    for (const c of r.state.cars) {
      const sum = c.pos.x + c.pos.y + c.pos.z + c.heading + c.pitch + c.roll + c.speed + c.d + c.s + c.fuel + c.nitro + c.dist;
      if (!Number.isFinite(sum)) assert.fail(`NaN in ${c.id} at ${r.state.time}`);
      if (Math.abs(c.d) > half + 5.3) assert.fail(`${c.id} left the world: d=${c.d}`);
      if (c.nitro < 0 || c.nitro > 1) assert.fail(`${c.id} nitro ${c.nitro}`);
      if (r.state.time > 5 && !c.finished && !c.eliminated) {
        const t = c.speed < 5 ? (slow.get(c.id) || 0) + 1 : 0; slow.set(c.id, t);
        if (t > 240) assert.fail(`${c.id} stuck for 4 s at s=${c.s}`);
      }
    }
    for (const e of r.state.events) (seen[e.type] ||= []).push({ ...e, at: r.state.time });
    if (!atEnd && r.state.phase === 'finished') atEnd = r.result();
  }
  assert.ok(r.state.allDone, 'every car should finish or be eliminated');
  return { r, seen, atEnd };
}

test('track: spacing, frames, seam and projection on every track', () => {
  for (const t of [...built, flat()]) {
    const n = t.samples.length, id = t.def.id;
    assert.ok(Math.abs(t.ds - 2) < 0.1, id);
    for (let i = 0; i < n; i++) {
      const a = t.samples[i], b = t.samples[(i + 1) % n];
      const gap = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y, b.pos.z - a.pos.z);
      assert.ok(Math.abs(gap - t.ds) < 0.12, `${id} spacing at ${i}: ${gap}`);
      const dot = a.tangent.x * b.tangent.x + a.tangent.y * b.tangent.y + a.tangent.z * b.tangent.z;
      assert.ok(dot > 0.997, `${id} kink at ${i}`);
      const R = a.right, T = a.tangent, U = a.up;
      assert.ok(Math.abs(R.x * T.x + R.y * T.y + R.z * T.z) < 1e-9);
      assert.ok(Math.abs(T.y * U.z - T.z * U.y - R.x) < 1e-9 && U.y > 0.9, `${id} right = tangent x up`);
    }
    for (let s = 0.5; s < t.length; s += 61.3) for (const d of [-9, 0, 9]) {
      for (const hint of [s + 15, undefined]) {
        const q = t.project(t.toWorld(s, d), hint);
        let e = Math.abs(q.s - s); e = Math.min(e, t.length - e);
        assert.ok(e < 0.05 && Math.abs(q.d - d) < 0.05, `${id} project s=${s} d=${d} hint=${hint} got ${q.s},${q.d}`);
      }
    }
  }
});

test('track: curvature is positive exactly when the road bends right', () => {
  const t = flat(), a = t.sampleAt(100), b = t.sampleAt(110);
  const side = (b.tangent.x - a.tangent.x) * a.right.x + (b.tangent.z - a.tangent.z) * a.right.z;
  assert.equal(Math.sign(side), Math.sign(a.curvature));
  assert.ok(Math.abs(Math.abs(a.curvature) - 1 / 380) < 2e-4);
});

for (const mode of MODES) {
  test(`${mode}: a third of the tracks complete with a valid result`, () => {
    for (const t of turn(mode)) {
      const { r, seen, atEnd } = play(t, { mode });
      const res = r.result(), id = `${t.def.id}/${mode}`;
      assert.equal(res.trackId, t.def.id);
      assert.deepEqual(res.standings.map((x) => x.place), res.standings.map((_, i) => i + 1), id);
      assert.equal(res.standings.find((x) => x.isPlayer).place, res.position, id);
      assert.equal(atEnd.position, res.position, `${id}: the player's place is frozen at the flag`);
      assert.equal(atEnd.totalTime, res.totalTime, id);
      const fin = res.standings.filter((x) => x.finished);
      for (let i = 1; i < fin.length; i++) assert.ok(fin[i].totalTime >= fin[i - 1].totalTime, `${id} order`);
      if (mode === 'elimination') {
        assert.equal(seen.eliminated.length + fin.length, res.totalCars, id);
        const cut = seen.eliminated.map((e) => e.place);
        assert.deepEqual(cut, cut.slice().sort((a, b) => b - a), `${id}: cuts run from last place up`);
        assert.ok(cut.length >= res.totalCars / 2, `${id}: only ${cut.length} cuts`);
        assert.equal(fin[0].place, 1, id);
      } else {
        assert.ok(res.standings.every((x) => x.finished), `${id}: all finish`);
        assert.equal(res.lapTimes.length, r.state.laps, id);
        assert.ok(Math.abs(res.lapTimes.reduce((a, b) => a + b, 0) - res.totalTime) < 1e-6, id);
        const avg = (t.length * r.state.laps) / res.totalTime;
        assert.ok(avg > 40 && avg < S.topSpeed * 1.2, `${id} average speed ${avg}`);
        assert.equal(res.bestLap, Math.min(...res.lapTimes), id);
      }
      if (mode === 'timetrial') assert.equal(res.totalCars, 1);
      if (mode === 'duel') assert.equal(res.totalCars, 2);
    }
  });
}

test('laps count over the seam, and reversing across it gains nothing', () => {
  const t = flat(24, 200), r = make(t, { mode: 'timetrial', laps: 3 });
  const steer = () => { const c = mine(r); return Math.max(-1, Math.min(1, -c.d * 0.3 + t.curvatureAt(c.s) * c.speed ** 2 * 0.012)); };
  const drive = () => ({ ...go, steer: steer() });
  assert.ok(until(r, () => mine(r).dist > t.length + 5, drive));
  assert.equal(mine(r).lap, 2); assert.equal(mine(r).lapTimes.length, 1);
  const back = { throttle: 0, brake: 1, steer: 0, nitro: false };
  for (let k = 0; k < 3; k++) {
    assert.ok(until(r, () => mine(r).dist < t.length - 10, back), 'reverses back over the line');
    assert.equal(mine(r).lap, 2);
    assert.ok(until(r, () => mine(r).dist > t.length + 5, drive));
    assert.equal(mine(r).lapTimes.length, 1); assert.equal(mine(r).lap, 2);
  }
});

test('reversing over the start line at the beginning does not give a lap', () => {
  const t = flat(), r = make(t, { mode: 'timetrial' });
  until(r, (s) => s.phase === 'racing', none);
  for (let i = 0; i < 60 * 20; i++) r.step(1 / 60, { throttle: 0, brake: 1, steer: 0, nitro: false });
  assert.ok(mine(r).dist < -100 && mine(r).s > t.length / 2);
  until(r, () => mine(r).dist > 20);
  assert.equal(mine(r).lap, 1); assert.equal(mine(r).lapTimes.length, 0);
});

test('deterministic for a seed, and different seeds differ', () => {
  const sum = (seed) => JSON.stringify(play(built[0], { seed, mode: 'quickrace' }).r.result());
  assert.equal(sum(5), sum(5)); assert.notEqual(sum(5), sum(6));
});

test('uneven frame times and junk input are safe', () => {
  const r = make(built[1]); let i = 0;
  const junk = [undefined, null, {}, { throttle: NaN, steer: 'x' }, { throttle: 9, steer: -40, brake: -3, nitro: 1 }, go];
  while (r.state.time < 40 && i < 20000) { r.step([0.004, 0.033, 0, NaN, 5, 0.0167, -1][i % 7], junk[i % junk.length]); i++; }
  assert.ok(r.state.time >= 40);
  for (const c of r.state.cars) assert.ok(Number.isFinite(c.pos.x + c.speed + c.d));
});

test('cars never pass through each other at a high closing speed', () => {
  const t = flat(24, 600), r = make(t, { mode: 'duel', laps: 9, player: { stats: { ...S, topSpeed: 130, accel: 45 } } });
  const slow = { topSpeed: 30, accel: 5 };
  const r2 = make(t, { mode: 'duel', laps: 9, opponents: [{ stats: { ...S, ...slow }, name: 'Slow', carId: 'y' }], player: { stats: { ...S, topSpeed: 130, accel: 45 } } });
  for (const race of [r, r2]) {
    let through = 0, was = null;
    for (let i = 0; i < 60 * 60; i++) {
      const me = mine(race), o = race.state.cars.find((c) => !c.isPlayer);
      const gap = ((o.dist - me.dist + t.length * 1.5) % t.length) - t.length / 2, side = Math.abs(o.d - me.d);
      if (was && was.gap > 0 && gap <= 0 && gap > -10 && was.side < 1.5 && side < 1.5) through++;
      was = { gap, side };
      race.step(1 / 60, { ...go, steer: Math.max(-1, Math.min(1, (o.d - me.d) * 0.4)) });
    }
    assert.equal(through, 0);
  }
});

test('barrier: full lock neither sticks nor escapes, and bridges are narrower', () => {
  for (const t of built) {
    const lim = buildLimits(t), r = make(t, { mode: 'timetrial', laps: 1 });
    let n = 0;
    while (!r.state.allDone && n++ < 60 * 400) {
      r.step(1 / 60, { ...go, steer: Math.floor(n / 240) % 2 ? 1 : -1 });
      const c = mine(r), at = Math.floor(c.s / t.ds) % t.samples.length;
      const near = Math.max(lim[at], lim[(at + t.samples.length - 1) % t.samples.length], lim[(at + 1) % t.samples.length]);
      assert.ok(Math.abs(c.d) <= near + 0.3 || c.branch, `${t.def.id} d=${c.d} limit=${near}`);
    }
    assert.ok(r.state.allDone, `${t.def.id}: a hopeless driver still gets home`);
    for (const f of t.def.features || []) if (['bridge', 'tunnel', 'cave'].includes(f.type)) {
      const mid = (f.from + ((((f.to - f.from) % 1) + 1) % 1) / 2) % 1;
      assert.ok(Math.abs(lim[Math.floor(mid * lim.length)] - t.width / 2 - 0.5) < 1e-9, `${t.def.id} ${f.type}`);
    }
  }
});

test('fuel: matters in endurance only, and an empty tank limps home', () => {
  const t = built[2];
  const dry = make(t, { mode: 'endurance', opponents: [] }), ap = createAutopilot(dry, S, { collect: false });
  let low = 0;
  while (!dry.state.allDone) { dry.step(1 / 60, ap()); for (const e of dry.state.events) low += e.type === 'fuelLow'; }
  const wet = play(t, { mode: 'endurance', opponents: [] });
  assert.ok(low >= 1);
  assert.ok(wet.r.result().totalTime < dry.result().totalTime, 'collecting fuel pays');
  const q = play(t, { mode: 'timetrial', player: { stats: { ...S, fuel: 48 } } });
  assert.ok(!q.seen.fuelEmpty && !q.seen.fuelLow);
  const e = play(flat(24, 300), { mode: 'endurance', opponents: [] });
  assert.equal(e.seen.fuelEmpty.length, 1); assert.ok(e.r.result().finished);
});

test('elimination: a parked player is cut first and the race goes on', () => {
  const r = make(built[3], { mode: 'elimination' });
  let first = null, next = Infinity;
  until(r, (s) => { first ||= s.events.find((e) => e.type === 'eliminated'); if (s.nextElimination !== null) next = Math.min(next, s.nextElimination); return s.allDone; }, none);
  assert.equal(first.carId, 'player'); assert.ok(next < 0.1);
  const res = r.result();
  assert.equal(res.position, res.totalCars); assert.equal(res.finished, false);
  assert.ok(res.standings[0].finished);
});

test('nitro: one bar, burns while held, keeps the rest, raises top speed', () => {
  const t = flat(24, 600), steer = (r) => { const c = mine(r); return Math.max(-1, Math.min(1, -c.d * 0.3 + t.curvatureAt(c.s) * c.speed ** 2 * 0.011)); };
  const top = (held) => {
    const r = make(t, { mode: 'timetrial', laps: 9 }); let m = 0;
    while (r.state.time < 14) { r.step(1 / 60, { ...go, nitro: held(r.state.time), steer: steer(r) }); m = Math.max(m, mine(r).speed); }
    return [m, mine(r).nitro];
  };
  const [plain, full] = top(() => false), [fast, empty] = top((s) => s > 9), [, part] = top((s) => s > 9 && s < 9.5);
  assert.equal(full, 0.5);
  assert.ok(plain > 70 && plain < 76, `top speed ${plain}`);
  assert.ok(fast > plain * 1.06, `nitro ${fast} vs ${plain}`);
  assert.equal(empty, 0);
  assert.ok(Math.abs(part - (0.5 - 0.5 / S.nitro)) < 0.02, `half a second of a ${S.nitro} s bar leaves ${part}`);
});

test('pads fill the bar in proportion to the metres driven on them, every time', () => {
  for (const [length, want] of [[12, 0.24], [25, 0.5], [50, 1]]) {
    const t = flat(24, 380, { pads: [{ t: 0.4, lane: 0, length, width: 4 }] }), r = make(t, { mode: 'timetrial', laps: 3 }); const got = [];
    until(r, (s) => {
      for (const e of s.events) if (e.type === 'pad') { if (e.on) got.push(-e.nitro); else got[got.length - 1] += e.nitro; }
      return s.allDone;
    }, () => { const c = mine(r); return { ...go, nitro: c.nitro > 0.02 && !c.onPad, steer: Math.max(-1, Math.min(1, -c.d * 0.3 + t.curvatureAt(c.s) * c.speed ** 2 * 0.0125)) }; });
    assert.equal(got.length, 3);
    for (const g of got) assert.ok(Math.abs(g - want) < 0.05, `${length} m gave ${got}`);
  }
});

const ramp = (o) => flat(24, 600, { laps: 1, ramps: [{ t: 0.3, lane: 0, width: 5, length: 14, height: 2, twist: 0, ...o }] });
const overRamp = (t, v, over = {}, extra = {}) => {
  const r = make(t, { mode: 'timetrial', laps: 1, player: { stats: { ...S, topSpeed: v }, ...extra } }), out = { ev: [], spin: 0, speed: 0 };
  until(r, (s) => {
    const c = mine(r); out.ev.push(...s.events); out.spin = Math.max(out.spin, Math.abs(c.spin));
    assert.ok(c.height >= 0 && c.height < 9, `height ${c.height}`);
    return c.s > t.length * 0.6 && c.s < t.length * 0.9;
  }, () => { const c = mine(r); return { ...go, steer: Math.max(-1, Math.min(1, (t.ramps[0].d - c.d) * 0.3 + t.curvatureAt(c.s) * c.speed ** 2 * 0.0125)), ...(c.airborne ? over : {}) }; });
  out.end = mine(r); out.stunt = out.ev.filter((e) => e.type === 'stunt'); return out;
};

test('ramps: clean jumps and barrel rolls pay nitro, bad landings cost speed, and every roll ends upright', () => {
  for (const v of [45, 62, 80, 110]) {
    const jump = overRamp(ramp({}), v), roll = overRamp(ramp({ twist: 1 }), v), left = overRamp(ramp({ twist: -1 }), v);
    assert.deepEqual(jump.stunt.map((e) => [e.kind, e.clean, e.nitro]), [['jump', true, 0.2]], `jump at ${v}`);
    for (const x of [roll, left]) {
      assert.deepEqual(x.stunt.map((e) => [e.kind, e.clean, e.nitro]), [['roll', true, 0.4]], `roll at ${v}`);
      assert.ok(x.spin > 5.5 && x.spin <= 2 * Math.PI + 1e-9);
      assert.equal(Math.abs(x.end.spin), 0); assert.ok(Math.abs(x.end.roll) < 0.4);
    }
    assert.ok(jump.end.nitro > 0.69 && roll.end.nitro > 0.89);
  }
  // Holding the wheel over in the air is forgiven; taking a corkscrew too slowly to come round is not.
  assert.equal(overRamp(ramp({ twist: 1 }), 80, { steer: 1 }).stunt[0].clean, true);
  const slow = overRamp(ramp({ twist: 1, length: 14, height: 0.6 }), 32);
  assert.deepEqual([slow.stunt[0].clean, slow.stunt[0].nitro], [false, 0]); assert.ok(slow.end.nitro <= 0.5);
  assert.equal(Math.abs(slow.end.spin), 0, 'a roll cut short still ends on the wheels'); assert.ok(Math.abs(slow.end.roll) < 0.4);
});

test('ramps: a newcomer with on/off keys lands most of them', () => {
  let clean = 0, all = 0;
  for (const t of built.filter((_, i) => i % 3 === 1)) {
    const r = make(t, { mode: 'timetrial', laps: 2 });
    until(r, (s) => { for (const e of s.events) if (e.type === 'stunt') { all++; clean += e.clean; } return s.allDone; }, novice(r, t));
  }
  assert.ok(all >= 10 && clean / all >= 0.75, `${clean} of ${all}`);
});

test('every nitro pad has a trail of coins, and coins count to the result', () => {
  for (const t of built) {
    const coins = t.pickups.filter((p) => p.type === 'coin'), had = t.def.pickups.filter((p) => p.type === 'coin').length;
    assert.ok(coins.length > had && t.pickups.every((p, i) => p.id === i), t.def.id);
    for (const p of t.pads) {
      const near = coins.filter((k) => { const x = (k.s - p.s + t.length * 1.5) % t.length - t.length / 2; return x > -25 && x < p.length + 12 && Math.abs(k.d - p.d) < p.width / 2 + 0.6; });
      assert.ok(near.length >= 3, `${t.def.id} pad ${p.id}: ${near.length} coins`);
    }
  }
});

test('ramps are solid from the side and from behind', () => {
  const t = ramp({}), k = t.ramps[0], r = make(t, { mode: 'timetrial', laps: 1 });
  until(r, () => mine(r).s > k.s + k.length + 60 && mine(r).s < t.length / 2, () => { const c = mine(r); return { ...go, steer: Math.max(-1, Math.min(1, (5.5 - c.d) * 0.3 + t.curvatureAt(c.s) * c.speed ** 2 * 0.0125)) }; });
  let low = Infinity;
  for (let i = 0; i < 60 * 20; i++) {                             // back into the lip
    const c = mine(r); r.step(1 / 60, { throttle: 0, brake: 1, steer: Math.max(-1, Math.min(1, c.d * 0.3)), nitro: false });
    const m = mine(r); if (Math.abs(m.d) < k.width / 2) low = Math.min(low, m.s);
  }
  assert.ok(low >= k.s + k.length - 0.1, `stopped at ${low - k.s} m, lip at ${k.length}`);
});

const cuts = built.flatMap((t) => t.shortcuts.map((q) => [t, q]));
test('shortcuts: each can be driven right through, laps stay exact, progress never goes backwards', () => {
  assert.ok(cuts.length >= 24);
  for (const [t, q] of cuts) {
    const r = make(t, { mode: 'timetrial', laps: 2 }), ap = createAutopilot(r, S, { skill: 0.7, shortcuts: [q.id] }); let done = 0, was = mine(r);
    until(r, (s) => {
      const c = mine(r); done += s.events.filter((e) => e.type === 'shortcut' && e.done).length;
      assert.ok(c.dist > was.dist - 0.7, `${q.id} progress ${was.dist} -> ${c.dist}`);
      const jump = Math.hypot(c.pos.x - was.pos.x, c.pos.y - was.pos.y, c.pos.z - was.pos.z);
      assert.ok(jump < c.speed / 60 + 1.2, `${q.id} moved ${jump} m in a frame at s=${c.s}`);
      was = { dist: c.dist, pos: { ...c.pos } }; return s.allDone;
    }, ap);
    assert.ok(done >= 1, `${q.id} never completed`); assert.ok(r.result().shortcuts.includes(q.id));
    assert.equal(r.result().lapTimes.length, 2);
    assert.ok(q.length < q.span, `${q.id} is shorter than the road`);
  }
});

test('shortcuts cannot be used to cheat: reversing in and out never earns distance or a lap', () => {
  let R = 7, swaps = 0; const rnd = () => (R = (R * 16807) % 2147483647) / 2147483647;
  for (const t of built) {
    const r = make(t, { mode: 'timetrial', laps: 9 }); let inp = go, hold = 0, was = null, path = 0;
    while (r.state.time < 150) {
      const c = mine(r), q = t.shortcuts.find((x) => c.s > x.from - 90 && c.s < x.to + 60);
      if (--hold < 0) { const back = q && rnd() < 0.45; hold = 10 + rnd() * (back ? 200 : 60); inp = { throttle: back ? 0 : 1, brake: back ? 1 : 0, m: rnd() }; }
      const tgt = c.branch ? (inp.m - 0.5) * 9 : q ? (c.s > q.winIn ? q.sideOut : q.side) * (t.width / 2 + (inp.m < 0.6 ? 3 : -4)) : 0;
      r.step(1 / 60, { ...inp, steer: Math.max(-1, Math.min(1, (tgt - c.d) * 0.25 + t.curvatureFor(c, 5) * c.speed ** 2 * 0.012)) });
      const m = mine(r); swaps += r.state.events.filter((e) => e.type === 'shortcut').length;
      if (was) path += Math.hypot(m.pos.x - was.x, m.pos.z - was.z); was = { ...m.pos };
    }
    const c = mine(r), most = Math.max(1, ...t.shortcuts.map((q) => q.span / q.length));
    assert.ok(c.dist <= path * most * 1.05 + 20, `${t.def.id}: ${c.dist} m of progress for ${path} m driven`);
    assert.ok(c.lapTimes.length <= Math.max(0, c.dist / t.length) + 1e-6);
  }
  assert.ok(swaps > 100, `only ${swaps} changes of road`);
});

for (const mode of NEW_MODES) {
  test(`${mode}: a third of the tracks complete with a valid result`, () => {
    for (const t of turn(mode)) {
      const { r, seen } = play(t, { mode }), res = r.result(), id = `${t.def.id}/${mode}`, st = res.standings;
      assert.deepEqual(st.map((x) => x.place), st.map((_, i) => i + 1), id);
      assert.equal(st.find((x) => x.isPlayer).place, res.position, id);
      if (mode === 'virus') {
        assert.ok(res.finished && res.score <= 120 && res.totalTime >= 25 && res.totalTime <= 120.1, `${id} ${res.totalTime} s`);
        for (let i = 1; i < st.length; i++) assert.ok(st[i - 1].cleanTime >= st[i].cleanTime, id);
        assert.ok(seen.infected.length >= 4 && seen.infected.length <= 12, `${id}: ${seen.infected.length} infected`);
      } else if (mode === 'relay') {
        assert.equal(res.legs.length, 3); assert.equal(new Set(res.legs).size, 3, id); assert.equal(res.legTimes.length, 3, id);
        assert.ok(Math.abs(res.legTimes.reduce((a, b) => a + b, 0) - res.totalTime) < 0.05, id);
        assert.equal(seen.handover.filter((e) => e.isPlayer).length, 2, id); assert.ok(st.every((x) => x.team), id);
      } else if (mode === 'checkpoint') {
        assert.equal(res.totalCars, 1); assert.ok(res.finished && res.gates === res.gatesTotal, `${id}: gate ${res.gates}/${res.gatesTotal}`);
        assert.ok(res.timeLeft / res.timeLimit > 0.06 && res.timeLeft / res.timeLimit < 0.2, `${id}: ${res.timeLeft} of ${res.timeLimit}`);
      } else if (mode === 'stunt') {
        for (let i = 1; i < st.length; i++) assert.ok(st[i - 1].score >= st[i].score, id);
        assert.ok(res.score > 0, id);
      } else {
        for (let i = 1; i < st.length; i++) assert.ok((st[i - 1].bestLap ?? 1e9) <= (st[i].bestLap ?? 1e9), id);
        assert.equal(res.lapTimes.length, 4);
      }
    }
  });
}

test('checkpoint: legend is very hard but possible in the starter car, and comfortable on beginner', () => {
  const stats = effectiveStats(STARTER_CAR, {}), run = (difficulty, skill) => built.filter((t) => {
    const r = make(t, { mode: 'checkpoint', difficulty, player: { carId: STARTER_CAR, stats } }); until(r, (s) => s.allDone, createAutopilot(r, stats, { skill })); return r.result().finished;
  }).length;
  const best = run('legend', 1); assert.ok(best >= 4 && best <= 18, `legend: ${best} of 24`); assert.equal(run('beginner', 0.5), 24);
});

test('checkpoint: the clock runs out on a parked car', () => {
  const r = make(built[0], { mode: 'checkpoint' }), ev = [];
  assert.ok(until(r, (s) => { ev.push(...s.events); return s.allDone; }, none, 60 * 60));
  assert.ok(ev.some((e) => e.type === 'timeUp')); assert.equal(r.result().finished, false); assert.equal(r.state.timeLeft, 0);
});

test('cup rounds: elimination, virus and lapdash take 19 rivals and carry the cup id', () => {
  for (const mode of ['elimination', 'virus', 'lapdash']) {
    const opponents = Array.from({ length: 19 }, (_, i) => ({ carId: CARS[i % 20].id, name: 'R' + i, color: '#fff', stats: CARS[i % 20].stats }));
    const res = play(built[4], { mode, opponents, cupId: 'c1' }).r.result();
    assert.equal(res.totalCars, 20); assert.equal(res.cupId, 'c1'); assert.equal(new Set(res.standings.map((x) => x.place)).size, 20);
  }
});

test('skills: each does its job, and none works in a time trial', () => {
  const pad = flat(24, 380, { pads: [{ t: 0.4, lane: 0, length: 20, width: 4 }] });
  const gain = (skill, mode = 'stunt') => {
    const r = make(pad, { mode, laps: 1, opponents: [], player: { stats: S, skill } }); let g = 0;
    until(r, (s) => { for (const e of s.events) if (e.type === 'pad') g += e.on ? -e.nitro : e.nitro; return s.allDone; }, () => { const c = mine(r); return { ...go, steer: Math.max(-1, Math.min(1, -c.d * 0.3 + pad.curvatureAt(c.s) * c.speed ** 2 * 0.0125)) }; });
    return g;
  };
  assert.ok(Math.abs(gain('padrush') / 1.25 - gain(null)) < 0.03 || gain('padrush') > gain(null) * 1.2);
  assert.ok(Math.abs(gain('padrush', 'timetrial') - gain(null, 'timetrial')) < 1e-9);
  const grass = (skill) => { const r = make(flat(24, 600), { mode: 'quickrace', opponents: [], player: { stats: S, skill } }); while (r.state.time < 15) r.step(1 / 60, { ...go, steer: 1 }); return mine(r).speed; };
  assert.ok(grass('trailborn') > grass(null) * 1.3);
  const wait = (skill) => { const r = make(flat(), { mode: 'quickrace', opponents: [], player: { stats: S, skill } }); while (r.state.time < 5) r.step(1 / 60, none); return mine(r).nitro; };
  assert.ok(Math.abs(wait({ id: 'afterglow', value: 0.02 }) - wait(null) - 0.1) < 0.01);
  assert.equal(mine(make(built[0], { player: { stats: S, skill: 'shield' } })).shield, true);
  assert.equal(mine(make(built[0], { mode: 'timetrial', player: { stats: S, skill: 'shield' } })).shield, false);
  assert.ok(CARS.filter((c) => c.special).length === 6);
  for (const t of built.slice(0, 6)) assert.ok(make(t).state.cars.every((c) => c.isPlayer || !CARS.find((k) => k.id === c.carId).special), 'no rival drives a special car');
});

test('drift: a well-timed slide pays more than a short one', () => {
  const ring = flat(24, 95), dir = Math.sign(ring.curvatureAt(50));
  const slide = (frames) => {
    const r = make(ring, { mode: 'timetrial', laps: 9 }); let q = null, on = 0;
    until(r, (s) => { q ||= s.events.find((e) => e.type === 'driftBoost'); return q || s.time > 25; }, () => {
      const c = mine(r); if (on || (c.speed > 62 && c.d * dir < -2)) on++;
      if (!on) return { ...go, steer: Math.max(-1, Math.min(1, (-dir * 4 - c.d) * 0.2 + dir * c.speed ** 2 * 0.00013)) };
      return on > frames ? { ...go, steer: -dir * 0.2 } : { ...go, steer: dir * 0.8, brake: on > 8 && on < 18 ? 1 : 0 };
    });
    return q ? q.quality : 0;
  };
  const short = slide(50), good = slide(100);
  assert.ok(good > 0.6, `good ${good}`); assert.ok(good > short, `${good} > ${short}`);
  assert.ok(driftNitro(0.5) >= 0.03 && driftNitro(0.5) < 0.04 && driftNitro(1.4) > 0.05 && driftNitro(3) === 0.1, 'a little nitro, more for longer');
});

test('handbrake: missing means off, and off changes nothing', () => {
  const run = (extra) => { const r = make(built[5], { seed: 3 }), ap = createAutopilot(r, S, { skill: 0.8 }); while (r.state.time < 40) r.step(1 / 60, { ...ap(), ...extra }); return JSON.stringify(r.state.cars.map((c) => [c.dist, c.d, c.speed, c.nitro])); };
  assert.equal(run({}), run({ handbrake: false }));
});

test('handbrake: breaks loose at once, holds while pulled, is caught or let go, and slows a straight car less than the brake', () => {
  const ring = flat(24, 95), dir = Math.sign(ring.curvatureAt(50));
  const upTo = (v, t = ring) => { const r = make(t, { mode: 'timetrial', laps: 9 }); until(r, () => mine(r).speed > v, () => { const c = mine(r); return { ...go, steer: Math.max(-1, Math.min(1, -c.d * 0.3 + t.curvatureAt(c.s) * c.speed ** 2 * 0.0125)) }; }); return r; };
  const slide = (after) => {
    const r = upTo(50), ev = []; let first = null;
    for (let i = 0; i < 150; i++) { r.step(1 / 60, i < 90 ? { ...go, steer: dir, handbrake: true } : after); ev.push(...r.state.events); if (mine(r).drifting && first === null) first = i; if (i === 89) assert.ok(mine(r).drifting && !mine(r).offroad && mine(r).handbrake, 'still sliding, still on the road'); }
    return { first, ev, end: mine(r) };
  };
  const go1 = slide({ ...go, steer: 0 }), boost = go1.ev.find((e) => e.type === 'driftBoost');
  assert.ok(go1.first <= 9, `loose after ${go1.first} frames`); assert.ok(boost && boost.time > 1.2 && boost.nitro > 0.05); assert.equal(go1.end.drifting, false);
  const caught = slide({ ...go, steer: -dir, handbrake: true }); assert.ok(caught.ev.some((e) => e.type === 'driftBoost'), 'countersteer catches it with the lever still up');
  const long = flat(24, 2000), stop = (inp) => { const r = upTo(50, long); for (let i = 0; i < 60; i++) r.step(1 / 60, inp); return mine(r).speed; };
  const roll = stop(none), hand = stop({ ...go, handbrake: true }), foot = stop({ ...none, brake: 1 });
  assert.ok(foot < hand - 8 && hand < roll - 8, `after 1 s: brake ${foot}, handbrake ${hand}, rolling ${roll}`);
  const r = upTo(60, long); let paid = 0;
  for (let i = 0; i < 600; i++) { r.step(1 / 60, { ...go, steer: Math.floor(i / 50) % 2 ? 1 : -1, handbrake: i % 50 > 5 }); paid += r.state.events.filter((e) => e.type === 'driftBoost').length; }
  assert.equal(paid, 0, 'swerving along a straight earns nothing');
});

test('handbrake: a newcomer holds far more bends than with the brake, and good lap times move by about 2 % at most', () => {
  // Same late on/off keys for both; the only difference is how the slide is asked for.
  const slider = (r, t, how) => {
    const q = []; let next = 0, inp = go, on = 0;
    return () => {
      const m = mine(r); if (r.state.time < next) return inp; next = r.state.time + 0.05;
      let k = 0; for (let x = 0; x < m.speed * 0.35; x += 8) if (Math.abs(t.curvatureFor(m, x)) > Math.abs(k)) k = t.curvatureFor(m, x);
      const e = -m.d - (q.length ? (m.d - q.at(-1).d) * 4 : 0), bend = Math.abs(k) > 0.0045 && !m.offroad, o = { d: m.d, steer: Math.abs(e) > 1.5 ? Math.sign(e) : 0, brake: Math.abs(m.d) > t.width / 2 - 1.5 && m.speed > 45 ? 1 : 0, handbrake: false };
      on = bend ? on + 1 : 0;
      if (bend && !o.brake) { if (m.d * Math.sign(k) < 3.5) o.steer = Math.sign(k); if (how === 'brake') o.brake = on > 2 && on < 7 ? 1 : 0; else o.handbrake = on > 2; }
      q.push(o); const u = q.length > 4 ? q.shift() : q[0]; inp = { throttle: u.brake ? 0 : 1, brake: u.brake, steer: u.steer, handbrake: u.handbrake, nitro: false }; return inp;
    };
  };
  const some = built.filter((_, i) => i % 4 === 0), stats = effectiveStats(STARTER_CAR, {}), solo = (t) => make(t, { mode: 'timetrial', laps: 1, player: { carId: STARTER_CAR, stats } });
  const held = (how) => { let n = 0, ok = 0; for (const t of some) { const r = solo(t), a = slider(r, t, how); let b = null, run = 0; until(r, (s) => { const m = mine(r); if (Math.abs(t.curvatureFor(m)) > 0.0045 && !m.airborne) { b ||= { f: 0, best: 0, off: 0 }; b.f++; b.off += m.offroad; run = m.drifting ? run + 1 : 0; b.best = Math.max(b.best, run); } else { if (b && b.f >= 72) { n++; ok += b.best / b.f >= 0.6 && !b.off; } b = null; run = 0; } return s.allDone; }, a); } return ok / n; };
  const brake = held('brake'), hand = held('hand'); assert.ok(hand > 0.45 && hand > brake * 2, `held: handbrake ${hand}, brake ${brake}`);
  const time = (use) => { let sum = 0; for (const t of some) { const r = solo(t), ap = createAutopilot(r, stats, { skill: 0.8 }); until(r, (s) => s.allDone, () => { const m = mine(r), k = t.curvatureFor(m, 8), i = ap(); return { ...i, handbrake: use && ((Math.abs(k) > 0.0045 && i.steer * k > 0 && Math.abs(i.steer) > 0.22) || (m.drifting && Math.abs(k) > 0.003)) }; }); sum += r.result().totalTime; } return sum; };
  const change = time(true) / time(false) - 1; assert.ok(Math.abs(change) < 0.022, `lap time ${(change * 100).toFixed(1)} %`);
});

test('relay: car and colour both change at every hand-over, three different models per team', () => {
  const legs = [['nibbin', '#111111'], ['velisk', '#222222'], ['tarnhopper', undefined]].map(([carId, color]) => ({ carId, color, stats: effectiveStats(carId, {}) }));
  for (const seed of [1, 2, 3]) {
    const r = make(built[2], { mode: 'relay', seed, player: { ...legs[0], legs } }), ap = createAutopilot(r, S), seen = new Map();
    until(r, (s) => {
      for (const c of s.cars) { const l = seen.get(c.id) || seen.set(c.id, []).get(c.id); l[c.leg - 1] ||= [c.carId, c.color]; assert.deepEqual(l[c.leg - 1], [c.carId, c.color]); }
      for (const e of s.events) if (e.type === 'handover') assert.equal(s.cars.find((c) => c.id === e.carId).carId, e.car);
      return s.allDone;
    }, ap);
    for (const c of r.state.cars) assert.deepEqual(c.legs.map((l) => [l.carId, l.color]), seen.get(c.id), 'legs are announced from the start');
    for (const [id, l] of seen) { assert.equal(new Set(l.map((x) => x[0])).size, 3, id); assert.ok(l.every((x) => /^#/.test(x[1])), id); }
    assert.deepEqual(seen.get('player'), [['nibbin', '#111111'], ['velisk', '#222222'], ['tarnhopper', CARS.find((c) => c.id === 'tarnhopper').colors[0]]]);
  }
});

test('speed limit: 83.3 m/s over the ground for every car, with everything helping, approached softly', () => {
  for (let v = 40, was = 0; v < 160; v += 0.5) { const s = softTop(v); assert.ok(s > was && s < MAX_SPEED + 1e-9 && s <= v + 1e-9); was = s; }
  assert.ok(Math.abs(softTop(79.6) - 79.6) < 0.02, 'no step at the knee');
  const full = { engine: 4, tyres: 4, nitro: 4, tank: 4 }, top = (c, up) => effectiveStats(c, up).topSpeed;
  assert.ok(CARS.every((c) => top(c, full) >= 55 && top(c, full) <= 74 && helpedTop(top(c, full), true, true, 1.5) < MAX_SPEED));
  CARS.forEach((car, i) => {
    const t = built[i % built.length], r = make(t, { mode: 'timetrial', laps: 1, player: { carId: car.id, stats: { ...effectiveStats(car, full), nitro: 8 } } }), a = createAutopilot(r, S, { skill: 1 }); let was = null;
    until(r, (s) => { const c = mine(r); if (was && !s.events.length) assert.ok(Math.hypot(c.pos.x - was.x, c.pos.z - was.z) * 60 < MAX_SPEED + 0.6, `${car.id} on ${t.def.id}: ${c.speed}`); assert.ok(c.speed <= MAX_SPEED); was = { ...c.pos }; return s.allDone; }, () => ({ ...a(), nitro: true }));
  });
  // Even a car whose numbers ask for far more, on a legend grid.
  const r = make(built[11], { difficulty: 'legend', player: { stats: { ...S, topSpeed: 130, accel: 45, nitro: 8 } } });
  until(r, (s) => { for (const c of s.cars) assert.ok(c.speed <= MAX_SPEED); return s.time > 60; }, { ...go, nitro: true });
});

test('control: a newcomer in the fastest car, fully upgraded and burning nitro all the way, stays on all 24 roads', () => {
  const stats = effectiveStats('aurelion', { engine: 4, tyres: 4, nitro: 4, tank: 4 }); let trips = 0;
  for (const t of built) {
    const r = make(t, { mode: 'timetrial', laps: 1, player: { carId: 'aurelion', stats } }), drive = novice(r, t); let was = false;
    until(r, (s) => { const off = mine(r).offroad; trips += off && !was; was = off; return s.allDone; }, () => ({ ...drive(), nitro: true }));
  }
  assert.ok(trips <= 1, `${trips} trips off the road`);
  // A clumsier one: keys fully on or off, 0.3 s late, holds the key too long in bends.
  const clumsy = (r, t) => {
    const seen = []; let key = 0, steer = 0, brake = 0, next = 0;
    return () => {
      const c = mine(r), now = r.state.time; seen.push([now, c.d, t.curvatureFor(c, c.speed * 0.45), c.speed, t.curvatureFor(c)]); while (seen.length > 1 && seen[0][0] < now - 0.3) seen.shift();
      if (now >= next) { next = now + 0.12; const [, d, k, v, here] = seen[0], want = k * v * 0.75 - d * 0.09; key = want > 0.22 ? 1 : want < -0.22 ? -1 : 0; brake = Math.abs(here) * v * v > 62 ? 1 : 0; }
      steer += Math.max(-0.108, Math.min(0.108, key - steer)); return { throttle: brake ? 0 : 1, brake, steer, nitro: Math.abs(key) < 0.5 && c.nitro > 0.3 };
    };
  };
  let off = 0, all = 0;
  for (const t of built) { const r = make(t, { mode: 'timetrial', laps: 1, player: { carId: 'aurelion', stats } }); until(r, (s) => { off += mine(r).offroad; all++; return s.allDone; }, clumsy(r, t)); }
  assert.ok(off / all < 0.01, `clumsy newcomer off the road ${(100 * off / all).toFixed(1)} % of the time`);
});

test('crests: a sharp hump throws the car, and it lands back on the road', () => {
  const N = 96, R = 420, t = buildTrack({
    id: 'hump', laps: 1, width: 16, pickups: [],
    points: Array.from({ length: N }, (_, i) => ({ x: R * Math.cos((i / N) * 2 * Math.PI), z: R * Math.sin((i / N) * 2 * Math.PI), y: [2, 6, 2][i - 60] || 0 })),
  });
  for (const topSpeed of [64, 95, 106]) {
    const r = make(t, { mode: 'timetrial', laps: 1, player: { stats: { ...S, topSpeed } } }), ap = createAutopilot(r, S);
    let high = 0; const lands = [];
    until(r, (s) => { high = Math.max(high, mine(r).height); lands.push(...s.events.filter((e) => e.type === 'land')); return s.phase === 'finished'; }, ap);
    assert.ok(lands.length >= 1 && lands.length <= 2, `${topSpeed}: ${lands.length} landings`);
    assert.ok(high > 0.3 && high < 9, `${topSpeed}: height ${high}`);
    assert.ok(lands[0].airTime > 0.2 && lands[0].airTime < 2, `${topSpeed}: ${lands[0].airTime} s`);
    assert.equal(mine(r).airborne, false);
  }
});

test('pickups: coins count once', () => {
  const t = flat(24, 300, { pickups: [{ t: 0.3, lane: 0, type: 'coin' }] }), { r, seen } = play(t, { mode: 'timetrial', laps: 3 });
  assert.equal(seen.pickup.filter((e) => e.kind === 'coin').length, 1); assert.equal(r.result().allCoins, true);
});

test('fuel cans are active in endurance only, and stay hidden after each lap', () => {
  const t = built[0], cans = t.pickups.filter((p) => p.type === 'fuel');
  assert.ok(cans.length >= 3);
  for (const mode of MODES) {
    const r = make(t, { mode, laps: 2, opponents: mode === 'timetrial' ? [] : undefined }), ap = createAutopilot(r, S);
    const on = () => cans.filter((p) => r.state.pickups[p.id].active).length;
    assert.equal(r.state.pickups.length, t.pickups.length);
    assert.equal(on(), mode === 'endurance' ? cans.length : 0, mode);
    if (mode === 'endurance') continue;
    until(r, (s) => { assert.equal(on(), 0, mode); return s.phase === 'finished'; }, ap);
  }
});

test('catalogue cars laps cleanly, and full upgrades make it faster', () => {
  const full = Object.fromEntries(Object.keys(UPGRADES).map((k) => [k, 4]));
  for (const car of CARS.filter((_, i) => i % 3 === 0)) {
    const lap = (up) => play(built[0], { mode: 'timetrial', laps: 1, player: { carId: car.id, stats: effectiveStats(car, up) } }).r.result().totalTime;
    const stock = lap({}), max = lap(full);
    assert.ok(max < stock, `${car.id}: ${stock} -> ${max}`);
  }
});

// Bands set by the lead: scripted driver at skill 0.5 in the starter car, no upgrades, default rivals.
const place = (difficulty, { up = 0, car = STARTER_CAR, skill = 0.5, seeds = [1], drive } = {}) => {
  const stats = effectiveStats(car, { engine: up, tyres: up, nitro: up, tank: up }), out = [];
  for (const t of built.filter((_, i) => i % 2 === 0)) for (const seed of seeds) {
    const r = make(t, { difficulty, seed, player: { carId: car, stats } });
    until(r, (s) => s.phase === 'finished', drive ? drive(r, t) : createAutopilot(r, stats, { skill }));
    const st = r.result().standings, me = st.find((x) => x.isPlayer);
    out.push({ place: me.place, lead: st.find((x) => !x.isPlayer).totalTime - me.totalTime });
  }
  return out.sort((a, b) => a.place - b.place);
};
const share = (p, f) => p.filter((x) => f(x.place)).length / p.length, mid = (p) => p[p.length >> 1].place, list = (p) => p.map((x) => x.place).join();
// On/off keys, 0.2 s reactions, aims for the middle of the road and only brakes when already running wide.
const novice = (r, t) => {
  const q = []; let next = 0, inp = go;
  return () => {
    const m = mine(r);
    if (r.state.time >= next) {
      next = r.state.time + 0.05;
      const e = -m.d - (q.length ? (m.d - q.at(-1).d) * 4 : 0);
      q.push({ d: m.d, steer: Math.abs(e) > 1.5 ? Math.sign(e) : 0, brake: Math.abs(m.d) > t.width / 2 - 1.5 && m.speed > 45 ? 1 : 0 });
      const o = q.length > 4 ? q.shift() : q[0];
      inp = { throttle: o.brake ? 0 : 1, brake: o.brake, steer: o.steer, nitro: Math.floor(r.state.time) % 15 === 12 };
    }
    return inp;
  };
};

test('bands: beginner is won by a big margin, even by a novice', () => {
  const p = place('beginner'), n = place('beginner', { drive: novice, seeds: [4] });
  assert.ok(share(p, (x) => x === 1) >= 0.95, list(p));
  const gap = p.map((x) => x.lead).sort((a, b) => a - b)[p.length >> 1];
  assert.ok(gap > 5, `median lead ${gap} s`);
  assert.ok(share(n, (x) => x === 1) >= 0.7, `novice ${list(n)}`);
});

test('bands: easy usually won, normal typically P3-P8, hard rarely on the podium', () => {
  const easy = place('easy'), normal = place('normal'), hard = place('hard'), tuned = place('normal', { up: 2 });
  assert.ok(share(easy, (x) => x === 1) >= 0.7, `easy ${list(easy)}`);
  assert.ok(mid(normal) >= 3 && mid(normal) <= 8, `normal ${list(normal)}`);
  assert.ok(share(normal, (x) => x >= 3 && x <= 8) >= 0.6, `normal ${list(normal)}`);
  assert.ok(mid(hard) >= 8 && mid(hard) <= 13 && share(hard, (x) => x <= 3) <= 0.15, `hard ${list(hard)}`);
  assert.ok(share(tuned, (x) => x === 1) > share(normal, (x) => x === 1), `upgrades win races: ${list(tuned)}`);
});

test('bands: expert is out of the top 12, legend near the back, yet a great car driven well can win', () => {
  const expert = place('expert'), legend = place('legend'), ace = ['thundrake', 'aurenzen'].flatMap((car) => place('legend', { up: 4, car, skill: 1 }));
  assert.ok(mid(expert) > 12 && share(expert, (x) => x > 12) >= 0.7, `expert ${list(expert)}`);
  assert.ok(mid(legend) >= 18, `legend ${list(legend)}`);
  const wins = share(ace, (x) => x === 1);
  assert.ok(wins >= 0.05 && wins <= 0.65, `legend, top cars: ${list(ace)}`);
});

test('performance: 20 cars well under 1 ms a frame', () => {
  const r = make(built[0], { mode: 'quickrace' }), ap = createAutopilot(r, S);
  let n = 0; const t0 = performance.now();
  while (r.state.phase !== 'finished' && n++ < 60 * 300) r.step(1 / 60, ap());
  const ms = (performance.now() - t0) / n;
  assert.equal(r.state.cars.length, 20); assert.ok(ms < 0.5, `${ms} ms`);
});
