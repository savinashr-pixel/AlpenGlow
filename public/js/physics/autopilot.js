// Scripted driver for tests and demos. Reads only public race state, like a person would.
import { cornerSpeed, pushCoef, steerAuthority } from './handling.js';

/** createAutopilot(race, stats, {skill 0..1}) -> () => input. skill 0.5 is a decent casual player. shortcuts: true, or a list of ids to take. */
export function createAutopilot(race, stats = {}, { skill = 0.5, nitro = true, collect = true, pads = true, ramps = skill >= 0.5, shortcuts = false } = {}) {
  const tr = race.track, car = { grip: stats.grip ?? 0.6, handling: stats.handling ?? 0.6 };
  const st = race.state;
  const out = { throttle: 1, brake: 0, steer: 0, nitro: false };
  let next = -1, burn = false;
  return () => {
    const me = st.cars.find((c) => c.isPlayer);
    if (st.time < next) return out;
    next = st.time + 0.12 - 0.08 * skill;                      // reaction interval
    const v = me.speed, br = me.branch ? tr.shortcuts.find((x) => x.id === me.branch) : null, lim = (br ? br.width : tr.width) / 2 - (br ? 1.2 : 1.8);
    let cut = null;
    if (shortcuts && !br) for (const q of tr.shortcuts) {
      const x = q.from - me.s;
      if (x < 330 && x > q.from - q.winIn && (shortcuts === true || shortcuts.includes(q.id))) cut = q;
    }
    const curv = (x) => (cut && x > cut.from - me.s ? cut.path.curvatureAt(Math.max(0, Math.min(cut.length, x - cut.from + me.s))) : tr.curvatureFor(me, x));
    let vmax = 999, kA = 0;
    for (let x = 0; x < 170; x += 12) {
      const k = curv(x);
      vmax = Math.min(vmax, Math.sqrt(cornerSpeed(car, k, br || (cut && x > cut.from - me.s) ? 1.35 : 1.1, 0.7 + 0.2 * skill) ** 2 + 2 * 22 * x));
      if (x < v && Math.abs(k) > Math.abs(kA)) kA = k;
    }
    let tgt = Math.sign(kA) * Math.min(1, Math.abs(kA) * 110) * lim * (0.3 + 0.55 * skill);
    let bx = 1e9, thirsty = false;
    if (collect && !br) for (const p of tr.pickups) {
      const x = (p.s - me.s + tr.length) % tr.length;
      const need = p.type === 'fuel' && st.mode === 'endurance' && me.fuel < me.fuelMax - 10;
      if (!st.pickups[p.id].active || x < 5 || x > (need ? 180 : 90) || Math.abs(p.d - me.d) > 1 + x / 14 || (thirsty && !need)) continue;
      if (x < bx || (need && !thirsty)) { bx = x; tgt = p.d; thirsty = need; }
    }
    if (!br && pads && me.nitro < 0.92) for (const p of tr.pads) {
      const x = (p.s - me.s + tr.length + p.length) % tr.length - p.length;
      if (x > -p.length && x < 60 + 60 * skill && x < bx && Math.abs(p.d - me.d) < 1.5 + x / 14) { bx = Math.max(0, x); tgt = p.d; }
    }
    let commit = me.airborne;
    if (!br) for (const r of tr.ramps) {
      const x = (r.s - me.s + tr.length + r.length) % tr.length - r.length;
      if (x > 110) continue;
      if (ramps && !(cut && cut.from - me.s < 300) && Math.abs(r.d - me.d) < 1.5 + x / 12) { tgt = r.d; commit = commit || x < 50; }
      else if (Math.abs(tgt - r.d) < r.width / 2 + 1.7) { const l = r.d - r.width / 2 - 2, h = r.d + r.width / 2 + 2; tgt = l > -lim && (h > lim || Math.abs(l - me.d) < Math.abs(h - me.d)) ? l : h; }
    }
    if (st.relay && !br) { const x = st.relay.zone.s1 - me.s; if (x > 0 && x < 120) tgt = st.relay.zone.d; }
    for (const o of st.cars) {
      if (o === me || o.branch !== me.branch || o.finished || o.eliminated) continue;
      const x = o.dist - me.dist;
      if (x > 0 && x < 12 + Math.max(0, v - o.speed) * 1.5 && Math.abs(o.d - tgt) < 2.6) {
        const l = o.d - 2.9, r = o.d + 2.9;
        tgt = l > -lim && (r > lim || Math.abs(l - me.d) < Math.abs(r - me.d)) ? l : r;
      }
    }
    tgt = Math.max(-lim, Math.min(lim, tgt));
    if (cut && cut.from - me.s < 110) tgt = cut.side * (tr.width / 2 + (cut.from - me.s < 24 ? 2.2 : -1.6));
    const ff = curv(v * 0.1) * v * v * pushCoef(car, br ? 1.2 : 1.05);
    out.steer = Math.max(-1, Math.min(1, ((tgt - me.d) * 1.5 + ff) / steerAuthority(car)));
    out.brake = v > vmax + 6 && !commit ? 1 : 0; out.throttle = v > vmax + 1 && !commit ? 0 : 1;
    // Burns the bar on straights; a better driver starts sooner and wastes less.
    if (burn) burn = me.nitro > 0.02 && Math.abs(kA) < 0.007 && !me.offroad;
    else burn = nitro && st.time > 4 && me.nitro > 0.75 - 0.45 * skill && Math.abs(kA) < 0.005 && !me.offroad;
    out.nitro = burn;
    return out;
  };
}
