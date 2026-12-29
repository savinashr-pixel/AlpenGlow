// Computer drivers. They use the same car model and controls as the player.
import { ROUGH, cornerSpeed, curvatureAhead, pushCoef, steerAuthority } from './handling.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// boss: pace of a duel rival. centre: mean pace against the reference car; spread: gap between best and worst; ease/chase: rubber band.
// pads, ramps, cuts: how often a rival goes for a nitro pad, a ramp and a shortcut. nitro: how freely the bar is spent.
export const AI_LEVELS = {
  beginner: { centre: 0.86, spread: 0.10, boss: 0.92, ease: 0.07, chase: 0.0, use: 0.66, nitro: 0.2, pads: 0.15, ramps: 0.12, cuts: 0 },
  easy: { centre: 0.955, spread: 0.10, boss: 0.995, ease: 0.055, chase: 0.0, use: 0.72, nitro: 0.35, pads: 0.25, ramps: 0.2, cuts: 0 },
  normal: { centre: 0.992, spread: 0.09, boss: 1.02, ease: 0.035, chase: 0.025, use: 0.8, nitro: 0.65, pads: 0.4, ramps: 0.3, cuts: 0 },
  hard: { centre: 1.012, spread: 0.08, boss: 1.034, ease: 0.02, chase: 0.03, use: 0.87, nitro: 1, pads: 0.55, ramps: 0.4, cuts: 0.12 },
  expert: { centre: 1.04, spread: 0.07, boss: 1.055, ease: 0.012, chase: 0.03, use: 0.9, nitro: 1.15, pads: 0.7, ramps: 0.5, cuts: 0.2 },
  legend: { centre: 1.076, spread: 0.055, boss: 1.125, ease: 0.006, chase: 0.03, use: 0.96, nitro: 1.3, pads: 0.85, ramps: 0.6, cuts: 0.3 },
};

export function makeDriver(rng, rank, level) {
  // rank 0 (quickest) .. 1 (slowest)
  return {
    basePace: level.centre + level.spread * (0.5 - rank) + (rng() - 0.5) * 0.012,
    lane: rng() * 1.5 - 0.75,          // favourite part of the road
    line: 0.45 + rng() * 0.5,          // how well the inside line is used
    aggression: rng(),                 // holds position, blocks, follows closely
    wobble: 0.15 + rng() * 0.55,       // untidiness, metres
    nitroHappy: 0.5 + rng(),
    phase: rng() * 100, side: rng() < 0.5 ? -1 : 1,
    nextNitro: 4 + rng() * 10, burn: false, use: level.use * (0.96 + rng() * 0.08),
    inp: { throttle: 1, brake: 0, steer: 0, nitro: false }, stuck: 0,
  };
}

/** Rubber band: lets the pack come back to the player a little, never more than a few percent. */
export function bandPace(ai, gap, level, boss) {
  const g = clamp(gap / 350, -1, 1);
  return (boss ? level.boss : ai.basePace) * (g > 0 ? 1 - level.ease * g : 1 - level.chase * (boss ? 1.4 : 1) * g);
}

/** The same choice every time for the same driver, thing and lap; no random stream involved. */
function whim(ai, n) { const x = Math.sin(ai.phase * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); }

export function drive(c, env, race, dtAI) {
  const ai = c.ai, tr = env.track, L = tr.length, inp = ai.inp, v = Math.max(0, c.v);
  const br = c.br, lv = env.level, half = (br ? br.path : tr).width / 2, lim = half - (br ? 1.1 : 1.5), t = race.time;
  const lap = Math.floor(c.dist / L), s = c.dist - lap * L, ahead = (x) => { const g = x - s; return g < -60 ? g + L : g; };

  // Shortcuts: a few rivals on hard and above know them.
  if (br || c.finished) c.plan = null;
  else if (tr.shortcuts.length) {
    if (c.plan) { const x = ahead(c.plan.from); if (x < c.plan.from - c.plan.winIn - 5 || x > 330) c.plan = null; }
    else for (let i = 0; i < tr.shortcuts.length; i++) {
      const q = tr.shortcuts[i], x = ahead(q.from);
      if (x > 120 && x < 320 && whim(ai, 31 + i * 7 + lap) < lv.cuts) c.plan = q;
    }
  }

  // Speed: brake for bends ahead.
  let vmax = 999, kAhead = 0;
  for (let i = 0; i < 7; i++) {
    const x = i * i * 4.5 + i * 3;                          // 0 .. 180 m
    const k = curvatureAhead(c, x, tr);
    const vc = cornerSpeed(c, k, br ? env.wet / (ROUGH[br.surface] || ROUGH.dirt)[1] : env.wet, ai.use);
    const allow = Math.sqrt(vc * vc + 2 * 24 * x);
    if (allow < vmax) vmax = allow;
    if (x < 20 + v * 0.9 && Math.abs(k) > Math.abs(kAhead)) kAhead = k;
  }

  // Line: own lane on straights, inside in bends, gentle untidiness.
  const bend = clamp(Math.abs(kAhead) * 110, 0, 1) * ai.line;
  let tgt = ai.lane * lim * (1 - bend) + Math.sign(kAhead) * lim * 0.85 * bend
    + Math.sin(t * 0.7 + ai.phase) * ai.wobble;

  // Pads and ramps on the way.
  let set = c.air;
  if (!br && !race.hunt) {
    let near = 150;
    for (let i = 0; i < tr.pads.length; i++) {
      const p = tr.pads[i], x = ahead(p.s);
      if (x > -p.length && x < near && Math.abs(p.d - c.d) < 2 + (Math.max(0, x) / Math.max(20, v)) * 7 && c.nitro < 0.9
        && whim(ai, i * 3 + lap * 17) < lv.pads) { near = Math.max(0, x); tgt = p.d + ai.lane * 0.6; }
    }
    for (let i = 0; i < tr.ramps.length; i++) {
      const r = tr.ramps[i], x = ahead(r.s);
      if (x > 130 || x < -r.length) continue;
      const reach = Math.abs(r.d - c.d) < 1 + (Math.max(0, x) / Math.max(20, v)) * 7, on = r.width / 2 - 0.9;
      if (reach && !(c.plan && ahead(c.plan.from) < 300) && whim(ai, 101 + i * 5 + lap * 13) < (race.showoff ? Math.min(0.9, 0.35 + lv.ramps) : lv.ramps)) { tgt = r.d + clamp(ai.lane, -on, on); set = set || x < 60; near = 0; }
      else if (Math.abs(tgt - r.d) < r.width / 2 + 1.7) {
        const l = r.d - r.width / 2 - 1.9, h = r.d + r.width / 2 + 1.9;
        tgt = l > -lim && (h > lim || Math.abs(l - c.d) < Math.abs(h - c.d)) ? l : h;
      }
    }
  }

  // Endurance: go and get fuel.
  if (!br && race.fuelMatters && c.fuel < c.fuelMax - 12) {
    let bx = 1e9, bd = 0;
    for (const p of race.fuelSpots) {
      const x = (((p.s - c.dist) % L) + L) % L;
      if (x > 6 && x < 200 && x < bx && Math.abs(p.d - c.d) < 2 + (x / Math.max(20, v)) * 7) { bx = x; bd = p.d; }
    }
    if (bx < 1e9) tgt = bd;
  }

  // Traffic
  let hold = 999, prey = null, near = 60, flee = 0;
  for (const o of race.live) {
    if (o === c || o.br !== br) continue;
    const y = o.d - c.d, close = v - o.v;
    let x = br ? o.q - c.q : o.dist - c.dist;
    if (race.hunt && !br) {
      if (x > L / 2 || x < -L / 2) x -= L * Math.round(x / L);
      if (c.infected && !o.infected) { if (x > -6 && x < near) { near = x; prey = o; } continue; }
      if (!c.infected && o.infected && Math.abs(x) < 26 && Math.abs(y) < 5) flee = Math.sign(-y || ai.side) * (1 - Math.abs(x) / 40);
    }
    if (x > 0 && x < 14 + Math.max(0, close) * 1.6 && Math.abs(o.d - tgt) < 2.7) {
      const left = o.d - 2.9, right = o.d + 2.9;
      const canL = left > -lim, canR = right < lim;
      if (canL && (!canR || Math.abs(left - c.d) < Math.abs(right - c.d))) tgt = left; else if (canR) tgt = right;
      if (Math.abs(y) < 2.2 && x < 7 + Math.max(0, close) * 0.5) hold = Math.min(hold, o.v - 0.5 + ai.aggression);
    } else if (Math.abs(x) < 5.2 && Math.abs(y) < 3.2) {
      if (y > 0) tgt = Math.min(tgt, o.d - 2.6); else tgt = Math.max(tgt, o.d + 2.6);   // leave room alongside
    } else if (o.isPlayer && x < -5 && x > -16 && o.v > c.v && ai.aggression > 0.8) {
      tgt += clamp(o.d - tgt, -1.6, 1.6);                                               // mild defence
    }
  }
  if (prey) tgt = prey.d; else if (flee) tgt = c.d + flee * 5;
  if (race.handover && !br && !c.finished) { const x = ahead(race.handover.s0); if (x < 90 && whim(ai, lap) < lv.use) tgt = race.handover.d + clamp(ai.lane, -1, 1); }
  tgt = clamp(tgt, -lim, lim);
  if (c.plan) { const x = ahead(c.plan.from); if (x < 110) { tgt = c.plan.side * (tr.width / 2 + (x < 24 ? 2.2 : -1.6)); if (x < 60) hold = 999; } }

  const kNow = curvatureAhead(c, v * 0.08, tr);
  const ff = kNow * v * v * pushCoef(c, env.wet);
  const auth = steerAuthority(c) * Math.min(1, Math.max(3, v) / 20);
  inp.steer = clamp(((tgt - c.d) * 1.6 - c.vd * 0.12 + ff) / auth, -1, 1);

  vmax = Math.min(vmax, hold);
  if (v > vmax + 6 && !set) { inp.brake = clamp((v - vmax) / 14, 0.25, 1); inp.throttle = 0; }
  else { inp.brake = 0; inp.throttle = v > vmax + 1.5 && !set ? 0 : 1; }

  // Nitro: spend the bar on straights, sooner when it is full or a rival is close; bolder on higher levels.
  if (ai.burn) {
    if (c.nitro <= 0.02 || Math.abs(kAhead) > 0.0065 || c.offroad || hold < 900) ai.burn = false;
  } else if (!c.finished && t > ai.nextNitro && c.nitro > 0.3 && Math.abs(kAhead) < 0.0045 && !c.offroad && hold > 900) {
    const gap = race.player ? race.player.dist - c.dist : 0;
    if (race.boss || gap > -60 || c.nitro > 0.8 || t > ai.nextNitro + 8) {
      ai.burn = true;
      ai.nextNitro = t + (5 + 8 * ((ai.phase * 7.3) % 1)) / (ai.nitroHappy * lv.nitro);
    }
  }
  inp.nitro = ai.burn;

  // Nothing should pin a car, but if it happens, move aside.
  ai.stuck = v < 4 && t > 4 ? ai.stuck + dtAI : 0;
  if (ai.stuck > 1.2) { inp.brake = 0; inp.throttle = 1; inp.steer = ai.side; if (ai.stuck > 2.4) { ai.stuck = 0; ai.side = -ai.side; } }
  return inp;
}
