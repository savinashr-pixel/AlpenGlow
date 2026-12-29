// Rules of the race types that are not a plain first-past-the-post race. race.js calls the hooks; g is the race's inner state:
// {cars, me, ctx, state, track, laps, L, refLap, ref, level, rng, emit(type, car, extra), finish(car, time), endAll(), running(car), timeLimit}
import { TUNING, cornerSpeed } from './handling.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const TEAMS = ['Cornice Club', 'Lantern Works', 'Saltwind Crew', 'Moraine Union', 'Tidewall Racing', 'Ridgeline Nine', 'Ember & Daughters',
  'Pinecone Motors', 'The Long Way Round', 'Halfmoon Garage'];

/** together: everybody stops when the player does or time is up, and places follow compare(), not the order of arrival. */
const plain = { together: false };

const virus = {
  together: true, hunt: true, laps: () => 99, endsOnLaps: false,
  init(g) {
    g.timeLimit = g.timeLimit || 120;
    const rivals = g.cars.filter((c) => c !== g.me);
    if (rivals.length) g.first = rivals[Math.floor(g.rng() * rivals.length)];
    g.grace = 8;
  },
  after(g, h) {
    if (g.first && g.ctx.time > g.grace) { const c = g.first; g.first = null; this.infect(g, c, null); }
    let clean = 0;
    for (const c of g.cars) if (!c.infected) { c.cleanTime += h; clean++; }
    g.clean = clean;
    if (g.ctx.time >= g.timeLimit || (g.cars.length > 1 && clean <= 1)) {
      // The last clean car has outlasted everyone and is credited with the full time.
      if (clean === 1) for (const c of g.cars) if (!c.infected) c.cleanTime = g.timeLimit;
      g.endAll();
    }
  },
  infect(g, c, by) {
    if (c.infected) return;
    if (c.shield) { c.shield = false; c.safe = g.ctx.time + 2; g.emit('shieldUsed', c, {}); return; }
    if (c.safe > g.ctx.time) return;
    c.infected = true; g.emit('infected', c, { by: by ? by.id : null });
    // A fresh carrier cannot pass it on at once, and needs a moment between catches: the field thins out over a minute or so.
    c.ready = g.ctx.time + 7; if (by) { by.spread++; by.ready = g.ctx.time + 7; }
  },
  touch(g, a, b) { if (a.infected !== b.infected && (a.infected ? a : b).ready <= g.ctx.time) { if (a.infected) this.infect(g, b, a); else this.infect(g, a, b); } },
  /** Pack control: hunters close on the nearest clean car, clean rivals stay near the middle of the field. */
  pace(g, c) {
    const L = g.L, boost = c.infected ? 1.03 : 1;
    let near = 1e9, fwd = 0;
    for (const o of g.cars) if (c.infected ? !o.infected : o === g.me && c !== o) {
      let x = (o.dist - c.dist) % L; if (x > L / 2) x -= L; else if (x < -L / 2) x += L;
      if (Math.abs(x) < near) { near = Math.abs(x); fwd = x; }
    }
    const base = c.ai.basePace;
    if (near > 1e8) return base * boost;
    if (c.infected) return boost * (fwd > 0 ? base * (1 + 0.06 * clamp(fwd / 60, 0.2, 1)) : base * (fwd < -8 ? 0.55 : 0.9));
    return base * (1 + 0.14 * clamp(fwd / 180, -1, 0.5));
  },
  boost: (c) => (c.infected ? 1.03 : 1),
  compare: (a, b) => b.cleanTime - a.cleanTime || b.spread - a.spread || b.dist - a.dist,
  publish(g, c, o) { o.infected = !!c.infected; o.cleanTime = c.cleanTime; },
  state(g, s) { s.timeLeft = Math.max(0, g.timeLimit - g.ctx.time); s.virus = { cleanCount: g.clean ?? g.cars.length, timeLeft: s.timeLeft }; },
  score: (c) => c.cleanTime,
  result(g, r) { r.score = round(g.me.cleanTime); r.cleanTime = r.score; r.infected = !!g.me.infected; r.spread = g.me.spread; r.timeLimit = g.timeLimit; },
};

const round = (x) => Math.round(x * 100) / 100;

const relay = {
  together: false, laps: (n) => Math.max(3, Math.round(n / 3) * 3),
  init(g) {
    const zone = g.zone = { s0: g.L - 70, s1: g.L, d: 0, width: 5 };
    g.ctx.handover = zone;
  },
  lap(g, c) {
    const per = g.laps / 3;
    if (c.lapsDone >= g.laps) { c.legTimes.push(g.ctx.time - c.legStart); return; }
    if (c.lapsDone % per) return;
    c.legTimes.push(g.ctx.time - c.legStart); c.legStart = g.ctx.time;
    const clean = Math.abs(c.d - g.zone.d) <= g.zone.width / 2 && !c.br;
    c.leg++; g.fit(c, c.legs[c.leg - 1]);
    c.nitro = Math.max(c.nitro, 0.35); c.drift = 0;
    if (clean) { c.boostT = Math.max(c.boostT, 1.3); c.nitro = Math.min(1, c.nitro + 0.2); c.cleanSwaps++; } else c.v *= 0.62;
    g.emit('handover', c, { leg: c.leg, clean, car: c.carId });
  },
  publish(g, c, o) { o.leg = c.leg; o.team = c.team; o.cleanSwaps = c.cleanSwaps; },
  state(g, s) { s.legs = 3; s.relay = { legs: 3, zone: g.zone }; },
  result(g, r) { r.legs = g.me.legs.map((l) => l.carId); r.carId = r.legs[0]; r.legTimes = g.me.legTimes.slice(); r.cleanSwaps = g.me.cleanSwaps; },
};

/** Seconds from the grid to each of n gates for a tidy lap in this car: corner speeds, then what the engine and brakes allow. */
function gateTimes(g, n) {
  const { track, ref, laps, L } = g, N = track.samples.length, ds = track.ds, wet = g.wet, v = new Float64Array(N * 2);
  for (let i = 0; i < v.length; i++) v[i] = Math.min(ref.topSpeed * 1.02, cornerSpeed(ref, track.curvatureAt((i % N) * ds), wet, 0.8));
  for (let i = v.length - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 24 * ds));
  const out = []; let t = 0, u = 1;
  for (let i = 0; i < N * laps; i++) {
    const cap = v[(i % N) + (i < N ? 0 : N)];
    u = Math.min(cap, Math.sqrt(u * u + 2 * ds * ref.accel * 0.8 * Math.max(0.02, 1 - (u / (ref.topSpeed * 1.03)) ** 3)));
    t += ds / Math.max(3, u);
    while (out.length < n && (i + 1) * ds >= ((out.length + 1) * L * laps) / n - 1e-6) out.push(t);
  }
  while (out.length < n) out.push(t);
  return out;
}
// How the clock compares with that tidy lap: below 1 leaves time to spare.
const GATE_PACE = { beginner: 0.78, easy: 0.86, normal: 0.93, hard: 0.98, expert: 1.02, legend: 1.05 };
const checkpoint = {
  together: false,
  init(g) {
    const per = Math.max(4, Math.round(g.L / 420)), n = per * g.laps, gap = (g.L * g.laps) / n;
    const at = gateTimes(g, n), pace = GATE_PACE[g.diffId] ?? 1, bonus = at.map((t, i) => (t - (i ? at[i - 1] : 0)) / pace);
    g.gate = { next: 0, total: n, gap, bonus, left: bonus[0] + 2, granted: bonus[0] + 2 };
  },
  after(g, h) {
    const k = g.gate, c = g.me; if (!g.running(c)) return;
    k.left -= h; this.pass(g, c);
    if (k.left <= 0 && k.next < k.total) { k.left = 0; g.emit('timeUp', c, { gates: k.next }); g.retire(c); }
  },
  lap(g, c) { this.pass(g, c); },                                 // the finish line is the last gate
  pass(g, c) {
    const k = g.gate;
    while (k.next < k.total && c.dist >= (k.next + 1) * k.gap - 1e-6) {
      k.next++;
      const more = k.next < k.total ? k.bonus[k.next] : 0; k.left += more; k.granted += more;
      g.emit('checkpoint', c, { index: k.next, total: k.total, bonus: more, timeLeft: k.left });
    }
  },
  state(g, s) {
    const k = g.gate, i = Math.min(k.next, k.total - 1);
    s.timeLeft = k.left; s.gate = { index: k.next, total: k.total, s: ((i + 1) * k.gap) % g.L, distance: Math.max(0, (i + 1) * k.gap - g.me.dist) };
  },
  result(g, r) { const k = g.gate; r.timeLeft = round(k.left); r.timeLimit = round(k.granted); r.gates = k.next; r.gatesTotal = k.total; r.score = r.timeLeft; },
};

const POINTS = { jump: 200, roll: 450, drift: 110, bad: 20 };
const stunt = {
  together: true, showoff: true, endsOnLaps: true,
  init(g) { g.timeLimit = g.timeLimit || Math.round(g.refLap * g.laps * 1.5 + 12); },
  event(g, c, type, e) {
    if (type !== 'stunt' && type !== 'driftBoost') return;
    const t = g.ctx.time;
    if (t > c.comboUntil) c.combo = 0;
    let pts;
    if (type === 'driftBoost') pts = POINTS.drift * (e.time || 0) * (0.5 + e.quality / 2);
    else if (!e.clean) { pts = POINTS.bad; c.combo = 0; } else pts = POINTS[e.kind] * clamp(e.airTime, 0.6, 1.6);
    if (type === 'driftBoost' || e.clean) { c.combo = Math.min(5, c.combo + 1); c.comboUntil = t + 9; }
    if (c.ai) pts *= g.style;
    pts = Math.round((pts * (1 + 0.25 * Math.max(0, c.combo - 1))) / 10) * 10;
    c.score += pts; e.points = pts; e.combo = c.combo;
    if (type === 'driftBoost') g.emit('stunt', c, { kind: 'drift', clean: true, nitro: 0, points: pts, combo: c.combo, airTime: 0 });
  },
  after(g) { if (g.ctx.time >= g.timeLimit) { g.emit('timeUp', g.me, {}); g.endAll(); } },
  compare: (a, b) => b.score - a.score || b.dist - a.dist,
  publish(g, c, o) { o.score = c.score; o.combo = g.ctx.time < c.comboUntil ? c.combo : 0; },
  state(g, s) { s.timeLeft = Math.max(0, g.timeLimit - g.ctx.time); },
  score: (c) => c.score,
  result(g, r) { r.score = g.me.score; r.timeLimit = g.timeLimit; },
};

const lapdash = {
  together: true, endsOnLaps: true, noBand: true,
  compare: (a, b) => (a.bestLap ?? 1e9) - (b.bestLap ?? 1e9) || b.dist - a.dist,
};

export const MODE_RULES = { virus, relay, checkpoint, stunt, lapdash };
export const rulesFor = (mode) => MODE_RULES[mode] || plain;
export const startNitro = TUNING.nitroStart;
