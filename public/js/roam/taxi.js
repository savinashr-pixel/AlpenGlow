// Marmot Cabs: a taxi shift. A clock runs down; every ride delivered puts time back on it, a little less each time.
// Riders pay the meter plus tips. Tips grow with tricks in quick succession and shrink with every bump.
import { CARS, TAXI_RANKS } from '../../../shared/catalog.js';
import { speedProfile, driverSpec } from './pace.js';
import { clamp, mulberry, pick } from './util.js';

export const COMPANY = { name: 'Marmot Cabs', motto: 'Up the hill, round the bend, home by supper.' };
export const TAXI_RULES = [
  'Stop beside a waiting passenger to pick them up. The colour shows how far they are going: blue is close by, violet is across the region, orange is a long haul.',
  'Follow the line on the road and stop at the marker. The sooner you arrive, the bigger the bonus.',
  'Every ride you deliver puts time back on the shift clock. Long rides pay more and give more time, but you can lose one.',
  'Near misses, drifts, jumps and speed earn tips. String them together and each one is worth more.',
  'Bumps cost tips and break the chain. Some riders mind more than others, and some have a wish worth a bonus.',
  'If the clock runs out with a rider on board, you may still finish the ride and win time back.',
];
export const BANDS = {
  short: { min: 300, max: 900, color: '#6fd3ff' }, medium: { min: 900, max: 1900, color: '#c58bff' }, long: { min: 1900, max: 3800, color: '#ff8a3d' },
};
/** ride: slack on the fare time. give: share of the ride time returned to the clock. */
export const TAXI_LEVELS = {
  beginner: { ride: 1.95, give: 1.45, start: 130 }, easy: { ride: 1.75, give: 1.3, start: 115 }, normal: { ride: 1.55, give: 1.18, start: 100 },
  hard: { ride: 1.4, give: 1.08, start: 80 }, expert: { ride: 1.3, give: 1.0, start: 75 }, legend: { ride: 1.22, give: 0.94, start: 70 },
};
const GRADES = [[0, 'Valley Floor'], [500, 'Foothill'], [1500, 'Treeline'], [3500, 'Ridge'], [6500, 'Summit'], [11000, 'Above the Clouds']];
const APART = 130;                                                          // metres between a drop-off and the next passenger, at least
const CHAIN = 4.5, MAX_SHIFT = 1500, FAST = 36;                             // s, s, m/s (130 km/h)
const CAB = CARS.find((c) => c.body === 'cab')?.stats || { topSpeed: 58, accel: 18, grip: 0.62 };

// Riders. mind: what a bump costs; trick/speed: how much they like it; wishes they may have.
const PEOPLE = [
  { id: 'baker', names: ['Orla Finch', 'Bram Tully'], mind: 1.3, trick: 0.8, speed: 1, wishes: ['smooth', 'early'], lines: ['Four trays of buns. If one tips over, you are eating it.', 'The oven waits for nobody, and nor does my sister.', 'Mind the kerbs. These are filled.'] },
  { id: 'climber', names: ['Runa Vale', 'Teo Marsh'], mind: 0.7, trick: 1.3, speed: 1, wishes: ['air', 'drift'], lines: ['I fall off mountains for a living. Drive how you like.', 'Show me what the road looks like from above.', 'My rope is in the boot. Hope we will not need it.'] },
  { id: 'clerk', names: ['Edwin Pask', 'Nell Harrow'], mind: 1.1, trick: 0.7, speed: 1.4, wishes: ['early', 'fast'], lines: ['My meeting began ten minutes ago. In another town.', 'I have a form for lateness. I would rather not fill it in.', 'Straight there, please. I will hold my hat.'] },
  { id: 'cellist', names: ['Mirela Stroud', 'Jonah Wick'], mind: 2, trick: 0.6, speed: 0.8, wishes: ['smooth'], lines: ['The cello gets the seat belt. I will manage.', 'It is two hundred years old. So is my patience.', 'Think of the road as a slow movement.'] },
  { id: 'granny', names: ['Hedda Broom', 'Winifred Oake'], mind: 0.8, trick: 1.5, speed: 1.2, wishes: ['near', 'drift', 'air'], lines: ['I raced sledges before you were born. Impress me.', 'My doctor said avoid excitement. I changed doctor.', 'Closer to that lorry, dear. I want to read the plate.'] },
  { id: 'birder', names: ['Fenn Ostler', 'Lise Quarrow'], mind: 1, trick: 1, speed: 0.8, wishes: ['smooth', 'air'], lines: ['There is a rare swift by the water. It will not wait.', 'If you see something with a blue tail, say so.', 'Quietly and quickly. Mostly quickly.'] },
  { id: 'student', names: ['Kit Arden', 'Zofia Penn'], mind: 0.8, trick: 1.2, speed: 1.2, wishes: ['near', 'fast'], lines: ['I overslept my own exam on punctuality.', 'I can pay. Mostly in coins.', 'Take the fun way, but make it the short way.'] },
  { id: 'angler', names: ['Old Perrin', 'Dagny Holt'], mind: 1.2, trick: 0.9, speed: 0.9, wishes: ['smooth', 'early'], lines: ['The bucket is full and the lid is loose. Just so you know.', 'Fish bite at the hour. That gives us not very long.', 'It smells like that on purpose.'] },
];
const THANKS = { good: ['Keep the change.', 'Same time tomorrow?', 'I have had worse flights.'], ok: ['That will do nicely.', 'We got here. Good.'], poor: ['My knees will write to you.', 'I may walk back.'] };
const WISHES = {
  smooth: { text: 'Not a single bump', goal: 1 }, early: { text: 'Arrive with a third of the time left', goal: 1 }, fast: { text: 'Hold 130 km/h for 6 seconds', goal: 6 },
  near: { text: 'Three near misses', goal: 3 }, drift: { text: 'Drift for 5 seconds', goal: 5 }, air: { text: 'Take off once', goal: 1 },
};
const rankOf = (i = 0) => { const r = TAXI_RANKS[clamp(i | 0, 0, TAXI_RANKS.length - 1)]; return { id: r.id, name: r.name }; };
/** Everything needed to draw a rider: the character and a number that fixes skin, hair and clothes. */
const lookOf = (p, name) => ({ style: p.id, seed: [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) });
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createTaxi({ map, nav, profile, difficulty = 'normal', seed = 1 }) {
  const rng = mulberry(seed ^ 0x7a11), level = TAXI_LEVELS[difficulty] || TAXI_LEVELS.normal, stops = map.ROAM.taxiStops, spec = driverSpec(CAB), saved = profile?.roam?.taxi || {};
  const state = { phase: 'free', shiftLeft: level.start, shiftTime: 0, earned: 0, fares: 0, lost: 0, combo: 0, comboMult: 1, chainLeft: 0, chainMax: CHAIN, company: COMPANY.name, rank: rankOf(saved.rank), waiting: [], fare: null, last: null, summary: null };
  let dest = null, still = 0, bestCombo = 0, tipsTotal = 0, serial = 0, fill = 0, bag = [], here = null, noted = 0, driftT = 0, speedT = 0, dropped = null, lastId = null, lastName = null, thrillT = -9, bumpT = -9;

  function person() {                                                        // everyone gets a turn before anyone comes back
    if (!bag.length) { bag = PEOPLE.map((_, i) => i); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
    return PEOPLE[bag.pop()];
  }
  /** Puts one more person at the kerb, with somewhere to go. `close` asks for one near the player. */
  function hail(P, close) {
    const near = stops.filter((s) => s.id !== here && far(s, P.pos) > 35 && !(dropped && far(s, dropped) < APART) && !state.waiting.some((w) => w.stopId === s.id)).sort((a, b) => far(a, P.pos) - far(b, P.pos));
    if (!near.length) return false;
    const inside = near.filter((s) => far(s, P.pos) < 950).length, from = near[Math.floor(rng() * Math.max(1, close ? Math.min(3, inside) : inside))];
    const n = state.fares, r = rng(), want = n < 2 ? (n || r < 0.85 ? 'short' : 'medium') : r < 0.35 ? 'short' : r < 0.75 ? 'medium' : 'long';
    for (const band of n < 3 ? [want, 'short', 'medium', 'long'] : [want, 'medium', 'short', 'long']) {
      const b = BANDS[band], fits = stops.filter((s) => { const d = far(s, from); return s !== from && d > b.min * 0.7 && d < b.max * 0.9; });
      for (let i = 0; i < 3 && fits.length; i++) {
        const to = pick(rng, fits), route = nav.route(from, to, { heading: from.heading }); if (!route || route.length < b.min || route.length > b.max) continue;
        let p = person(); if (p.id === lastId) p = person();                 // never the one who just got out
        const passenger = pick(rng, p.names.filter((x) => x !== lastName));
        state.waiting.push({ id: `w${++serial}`, stopId: from.id, x: from.x, z: from.z, name: from.name, passenger, person: p, mood: 'waiting', look: lookOf(p, passenger), band, color: b.color, distance: Math.round(route.length), pay: Math.round(45 + route.length * 0.115), dest: to, route });
        return true;
      }
    }
    return false;
  }

  function board(w, emit) {
    state.waiting.splice(state.waiting.indexOf(w), 1);
    const p = w.person, par = speedProfile(w.route, spec, { surfaceAt: map.surfaceAt, vEnd: 4 }).time, id = rng() < 0.7 ? pick(rng, p.wishes) : null, n = state.fares,
      tight = par * level.ride * (1 - Math.min(0.2, n * 0.012)) * (1 + 0.5 * Math.pow(0.75, n)) + 6 + 8 * Math.pow(0.8, n),
      total = Math.round(Math.max(tight, (w.distance / (9 + n * 1.8)) * (level.ride / 1.55)));   // the first rides leave room to learn the roads
    dest = w.dest; here = w.stopId; state.phase = 'riding'; still = driftT = speedT = 0; thrillT = bumpT = -9;
    state.fare = { passenger: w.passenger, personality: p.id, look: w.look, face: 'happy', person: p, line: pick(rng, p.lines), destId: dest.id, destName: dest.name, band: w.band, color: w.color, timeLeft: total, timeTotal: total, par, distance: w.distance, base: w.pay, tips: 0, mood: 0.7, bumps: 0, wish: id ? { id, text: WISHES[id].text, progress: id === 'smooth' ? 1 : 0, goal: WISHES[id].goal, done: false } : null };
    emit.sound('board'); emit.message(`To ${dest.name}`, 'big'); emit.event({ type: 'board', par, total, distance: w.distance, band: w.band }); emit.route(dest);
  }
  function breakChain() { state.combo = 0; state.comboMult = 1; state.chainLeft = 0; }
  /** One trick: worth `worth` before the chain and the rider's taste. Tips per ride are capped, so circling a car park does not pay. */
  function trick(kind, x) {
    const f = state.fare; if (!f) return;
    thrillT = state.shiftTime;
    const worth = kind === 'nearmiss' ? 9 : kind === 'jump' ? 8 + Math.min(20, x * 9) : kind === 'roll' ? 30 : kind === 'drift' ? 8 : kind === 'speed' ? 6 : kind === 'trap' ? 14 : 0;
    state.combo++; bestCombo = Math.max(bestCombo, state.combo); state.comboMult = 1 + Math.min(10, state.combo - 1) * 0.15; state.chainLeft = CHAIN;
    f.tips = Math.min(f.base * 1.25, f.tips + worth * state.comboMult * (kind === 'speed' || kind === 'trap' ? f.person.speed : f.person.trick)); f.mood = Math.min(1, f.mood + 0.04 * f.person.trick);
    if (f.wish && ((f.wish.id === 'near' && kind === 'nearmiss') || (f.wish.id === 'air' && (kind === 'jump' || kind === 'roll')))) f.wish.progress = Math.min(f.wish.goal, f.wish.progress + 1);
  }
  function upset(cost, mood) {
    const f = state.fare; bumpT = state.shiftTime; f.tips = Math.max(0, f.tips - cost); f.mood = Math.max(0, f.mood - mood); f.bumps++; breakChain(); if (f.wish?.id === 'smooth') f.wish.progress = 0;
  }
  function deliver(emit) {
    const f = state.fare, share = f.timeLeft / f.timeTotal;
    if (f.wish) f.wish.done = f.wish.id === 'smooth' ? f.bumps === 0 : f.wish.id === 'early' ? share > 0.33 : f.wish.progress >= f.wish.goal;
    const haste = Math.round(f.base * 0.6 * share), wish = f.wish?.done ? Math.round(f.base * 0.35) : 0, tips = Math.round(f.tips) + haste + wish, pay = f.base + tips;
    // Time back: generous at first, then a little less with every ride.
    const give = Math.round(f.par * level.give * Math.pow(0.945, state.fares) + 6 + 12 * share + 18 * Math.pow(0.8, state.fares));
    state.earned += pay; state.fares++; tipsTotal += tips; state.shiftLeft = Math.min(180, state.shiftLeft + give);
    emit.sound('fare'); emit.message(`+${pay}   +${give} s`, 'big'); emit.message(pick(rng, f.mood > 0.75 ? THANKS.good : f.mood > 0.4 ? THANKS.ok : THANKS.poor), 'good');
    emit.event({ type: 'fare', pay, tips, haste, wish, time: give, band: f.band, share });
    here = f.destId; leave(dest, f.mood > 0.75 ? 'delighted' : f.mood > 0.4 ? 'happy' : 'angry'); release(emit);
  }
  /** The rider steps out: nobody else waits near here, and the same person does not turn up again at once. */
  function leave(at, mood) {
    const f = state.fare; dropped = { x: at.x, z: at.z }; lastId = f.person.id; lastName = f.passenger;
    state.last = { passenger: f.passenger, look: f.look, mood, x: at.x, z: at.z, t: 0 };
    for (let i = state.waiting.length - 1; i >= 0; i--) if (far(state.waiting[i], dropped) < APART || state.waiting[i].passenger === lastName) state.waiting.splice(i, 1);
  }
  function release(emit) { state.fare = null; dest = null; state.phase = 'free'; still = 0; fill = 0; emit.route(null); }

  /** near: near misses this step. */
  function step(dt, P, physics, near, emit) {
    if (state.phase === 'summary') return;
    if (state.last && (state.last.t += dt) > 6) state.last = null;
    state.shiftTime += dt; state.shiftLeft = state.shiftTime > MAX_SHIFT ? 0 : Math.max(0, state.shiftLeft - dt);
    const f = state.fare, sp = Math.abs(P.speed), tick = Math.ceil(state.shiftLeft); if (tick !== noted && tick <= 10 && tick > 0) emit.sound('tick'); noted = tick;
    if (state.combo && (state.chainLeft -= dt) <= 0) breakChain();

    if (f) {
      const W = f.wish; f.timeLeft -= dt; f.distance = emit.left() ?? f.distance;
      for (let i = 0; i < near; i++) trick('nearmiss', 1);
      if (P.drifting) { if ((driftT += dt) >= 1) { driftT -= 1; trick('drift', 1); } if (W?.id === 'drift') W.progress = Math.min(W.goal, W.progress + dt); } else driftT = Math.max(0, driftT - dt * 0.5);
      if (sp > FAST) { if ((speedT += dt) >= 2) { speedT -= 2; trick('speed', 1); } if (W?.id === 'fast') W.progress = Math.min(W.goal, W.progress + dt); } else speedT = 0;
      if (W?.id === 'early') W.progress = clamp((f.timeLeft / f.timeTotal - 0.33) / 0.67, 0, 1);
      for (const e of physics) {
        if (e.type === 'collision' && (e.intensity ?? 0) > 0.12) upset((4 + 22 * e.intensity) * f.person.mind, 0.1 * f.person.mind + 0.15 * e.intensity);
        else if (e.type === 'water') upset(f.tips * 0.5, 0.3);
      }
      if (W && W.id !== 'smooth' && W.id !== 'early' && !W.done && W.progress >= W.goal) { W.done = true; emit.sound('tip'); emit.message('Wish granted', 'good'); }
      // What the face shows: the last bump or thrill first, then the general mood.
      const sinceBump = state.shiftTime - bumpT, sinceThrill = state.shiftTime - thrillT, brave = f.person.trick >= 1;
      f.face = sinceBump < 2.5 ? (f.mood < 0.45 ? 'angry' : 'scared') : (P.airborne || sp > 47) && !brave ? 'scared' : sinceThrill < 2.5 ? (brave ? 'delighted' : f.person.trick < 0.75 ? 'scared' : 'happy') : f.mood < 0.35 ? 'angry' : f.mood > 0.88 ? 'delighted' : 'happy';
      still = far(P.pos, dest) < 14 && sp < 5 ? still + dt : 0;
      if (still > 0.25) deliver(emit);
      else if (f.timeLeft <= 0) { state.lost++; breakChain(); emit.sound('lost'); emit.message(`${f.passenger} got out and walked`, 'bad'); here = null; leave(P.pos, 'angry'); release(emit); }
    } else {
      let w = null, bd = 13; for (const o of state.waiting) { const d = far(P.pos, o); if (d < bd) { bd = d; w = o; } }
      still = w && sp < 5 ? still + dt : 0;
      if (still > 0.35) board(w, emit); else if (state.shiftLeft <= 0) return end(emit);
    }
    // Keep a few people about; forget those far behind. One search per step keeps the cost even.
    if (state.phase === 'free' && (fill -= dt) <= 0) {
      for (let i = state.waiting.length - 1; i >= 0; i--) if (far(state.waiting[i], P.pos) > 1500) state.waiting.splice(i, 1);
      if (state.waiting.length < 7) fill = hail(P, state.waiting.filter((o) => far(o, P.pos) < 420).length < 3) ? 0.05 : 0.4; else fill = 0.5;
    }
  }

  function end(emit) {
    if (state.phase === 'summary') return;
    if (state.fare) { state.lost++; state.fare = null; emit.route(null); }
    const e = state.earned, was = saved.bestShift || 0, stars = e >= 6500 ? 3 : e >= 3000 ? 2 : e >= 900 ? 1 : 0, total = (saved.totalFares || 0) + state.fares;
    let grade = GRADES[0][1]; for (const [at, name] of GRADES) if (e >= at) grade = name;
    const rank = rankOf(Math.max(saved.rank || 0, TAXI_RANKS.findLastIndex((r) => total >= r.fares)));
    const line = state.fares === 0 ? 'The meter never started. Pull up right beside someone and stop.' : e > was && was > 0 ? 'Your best shift yet. The kettle is on.' : state.lost > state.fares ? 'Try shorter rides until you know the roads.' : 'Good work. The marmots are proud.';
    state.phase = 'summary'; state.waiting.length = 0; breakChain(); state.rank = rank;
    const mins = `${Math.floor(state.shiftTime / 60)}:${String(Math.floor(state.shiftTime % 60)).padStart(2, '0')}`;
    state.summary = { earned: e, fares: state.fares, lost: state.lost, bestCombo, grade, stars, shiftTime: Math.round(state.shiftTime * 10) / 10, tips: tipsTotal, best: Math.max(was, e), isBest: e > was, rank, line,
      lines: [['Earned', e], ['Rides', state.fares], ['Walked off', state.lost], ['Tips', tipsTotal], ['Longest chain', bestCombo], ['On the road', mins]] };
    emit.sound(e > was ? 'fare' : 'ok');
    if (state.fares > 0) emit.result({ type: 'taxi', id: 'taxi', score: e, stars, details: { shiftTime: state.summary.shiftTime, fares: state.fares } }, `${COMPANY.name}: ${grade}`, state.summary.lines);
  }
  function markers(out) {
    if (state.fare) out.push({ id: 'taxi-drop', type: 'taxi_drop', x: dest.x, z: dest.z, name: dest.name, color: state.fare.color });
    else for (const w of state.waiting) out.push({ id: w.id, type: 'taxi_waiting', x: w.x, z: w.z, name: w.name, color: w.color, band: w.band, pay: w.pay, passenger: w.passenger, look: w.look, mood: w.mood });
  }
  return { state, step, trick, end, markers, get dest() { return dest; } };
}
