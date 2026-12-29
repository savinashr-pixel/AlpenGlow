// Plays everything there is to do in Valmora with a scripted driver, without graphics, and shows every result to the server's own checks.
//   node tests/helpers/activities-check.mjs [sites finds races taxi football busy cost]
import * as map from '../../shared/roam/map.js';
import * as P from '../../shared/progression.js';
import { CARS, DIFFICULTIES, TAXI_CAR } from '../../shared/catalog.js';
import { createRoam } from '../../public/js/physics/roam.js';
import { createRoamAutopilot } from '../../public/js/physics/path-driver.js';
import { createActivities } from '../../public/js/roam/index.js';
import * as V from '../../server/validate.js';

const only = process.argv.slice(2), { ROAM } = map, DT = 1 / 60;
const loader = Object.entries(V).find(([k]) => /^load.*(roam|site)/i.test(k))?.[1], facts = loader ? await loader() : null;
let fails = 0;
async function part(name, title, fn) {
  if (only.length && !only.includes(name)) return;
  const bad = [], t = Date.now(); let note = '';
  try { note = await fn((m) => bad.push(m)); } catch (e) { bad.push(`crashed: ${e.stack.split('\n').slice(0, 4).join(' ')}`); }
  if (bad.length) fails++;
  console.log(`${bad.length ? 'FAIL' : 'ok  '} [${name}] ${title}${note ? ` (${note})` : ''} ${((Date.now() - t) / 1000).toFixed(1)} s${bad.length ? `: ${bad.length} problems\n       ${bad.slice(0, 12).join('\n       ')}` : ''}`);
}
function visit({ carId = 'velisk', seed = 1, difficulty = 'normal', traffic } = {}) {
  let profile = P.newProfile('a', 'a'); const car = CARS.find((c) => c.id === carId);
  const roam = createRoam({ map, player: { carId, stats: car.stats, color: '#fff' }, seed }), act = createActivities({ map, roam, profile, seed, difficulty, traffic });
  const v = { roam, act, results: [], events: {}, refused: [], paid: 0, get profile() { return profile; }, get me() { return roam.state.player; },
    step(input) {
      roam.step(DT, input); act.step(DT);
      for (const e of act.state.events) {
        v.events[e.type] = (v.events[e.type] || 0) + 1; if (e.type !== 'result') continue;
        v.results.push(e.result);
        try { const r = P.applyRoamResult(profile, facts ? V.cleanRoamResult(JSON.parse(JSON.stringify(e.result)), facts) : e.result); profile = r.profile; v.paid += r.rewards.credits; act.setProfile(profile); } catch (x) { v.refused.push(`${JSON.stringify(e.result).slice(0, 200)}: ${x.message} ${x.detail ?? ''}`); }
      }
    } };
  return v;
}
/** Follows a long route piece by piece. A circuit passes its own end on lap 1, which the plain path driver takes for arrival. */
function routeDriver(roam, points, skill) {
  const pilot = createRoamAutopilot(roam, { skill }), cum = [0]; for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  let from = 0, len = 0; const load = (i) => { from = i; let j = i; while (j < points.length - 1 && cum[j] - cum[i] < 700) j++; len = cum[j] - cum[i]; pilot.follow(points.slice(i, j + 1)); };
  load(0);
  return (dt) => { if (pilot.progress * len > 300 && cum.at(-1) - cum[from] > 700) { let i = from; while (cum[i] - cum[from] < pilot.progress * len - 10) i++; load(i); } return pilot(dt); };
}
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

await part('server', 'the server knows the map', (bad) => { if (!facts) bad(`no loader for roam facts among ${Object.keys(V)}`); return facts ? `${facts.size} ids` : ''; });

await part('sites', 'speed traps and jumps answer when driven', (bad) => {
  const seen = {};
  for (const s of ROAM.sites.filter((x) => ['speedtrap', 'jump'].includes(x.type))) {
    const v = visit({ carId: 'cindermaw', traffic: 0 }); let hit = null;
    for (const back of [130, 80, 45]) {
      v.roam.teleport(s.x - Math.sin(s.heading) * back, s.z - Math.cos(s.heading) * back, s.heading); v.roam.vehicle.c.v = 42;
      for (let i = 0; i < 60 * 9 && !hit; i++) { v.step({ throttle: 1, brake: 0, steer: 0, nitro: true }); hit = v.results.find((r) => r.id === s.id); }
      if (hit) break;
    }
    const k = (seen[s.type] ??= [0, 0, []]); k[1]++; if (hit) { k[0]++; k[2].push(hit.stars); } else bad(`${s.id} (${s.type}) at (${s.x.toFixed(0)}, ${s.z.toFixed(0)}) gave no result`);
    for (const r of v.refused) bad(`${s.id}: server refuses ${r}`);
  }
  return Object.entries(seen).map(([k, [a, b, st]]) => `${k} ${a}/${b}, stars ${st.join('')}`).join('; ');
});

await part('drift', 'every drift zone counts a slide with the handbrake and gives stars', (bad) => {
  const rows = [];
  for (const s of ROAM.sites.filter((x) => x.type === 'driftzone')) {
    const v = visit({ carId: 'lumeveer', traffic: 0 }); let hit = null;
    // A zone is a stretch of road and is driven from one end to the other; try both directions.
    const zone = v.act.sites.zones.find((z) => z.s.id === s.id);
    for (const line of [zone.r.points, zone.back.points]) {
      if (hit) break; const [p, q] = line, h = Math.atan2(q.x - p.x, q.z - p.z); v.roam.teleport(p.x - Math.sin(h) * 22, p.z - Math.cos(h) * 22, h); v.roam.vehicle.c.v = 16;
      const end = line.at(-1), prev = line.at(-2), e = Math.atan2(end.x - prev.x, end.z - prev.z), pilot = createRoamAutopilot(v.roam, { skill: 0.6 }).follow([{ x: v.me.pos.x, z: v.me.pos.z }, ...line, { x: end.x + Math.sin(e) * 40, z: end.z + Math.cos(e) * 40 }]); let pull = 0, dir = 1;
      for (let i = 0; i < 60 * 90 && !hit && !pilot.done; i++) { const c = { ...pilot(DT) }; if (pull <= -20 && v.me.speed > 12 && pilot.offPath < 3.5 && Math.abs(c.steer) > 0.1) { pull = 45; dir = Math.sign(c.steer); } if (--pull > 0) { c.handbrake = true; c.steer = pilot.offPath > 3 && Math.sign(c.steer) !== dir ? c.steer : dir * 0.75; c.throttle = 1; c.brake = 0; } v.step(c); hit = v.results.find((x) => x.id === s.id); }
    }
    if (hit) rows.push(`${s.id} ${Math.round(hit.score)} pts, ${hit.stars} stars`); else bad(`${s.id} at (${s.x.toFixed(0)}, ${s.z.toFixed(0)}): no result`); for (const q of v.refused) bad(`${s.id}: server refuses ${q}`);
  }
  if (!rows.some((r) => / [123] stars/.test(r))) bad('no zone gave a star'); return rows.join('; ');
});

await part('finds', 'every hidden collectible and every place can be found once', (bad) => {
  const v = visit({ traffic: 0 }), items = [...ROAM.sites.filter((s) => s.type === 'collectible'), ...ROAM.places];
  for (const pass of [1, 2]) for (const s of items) { v.roam.teleport(s.x, s.z, 0); for (let i = 0; i < 90; i++) v.step({}); }
  for (const s of items) { const n = v.results.filter((r) => r.id === s.id || r.id === `place:${s.id}`).length; if (n !== 1) bad(`${s.id} was reported ${n} times`); }
  for (const r of v.refused) bad(`server refuses ${r}`);
  return `${v.profile.roam.collectibles.length} collectibles, ${v.profile.roam.discovered.length} discoveries, ${v.paid} credits`;
});

await part('races', 'every street race starts, can be driven and pays', (bad) => {
  const rows = [];
  for (const s of ROAM.sites.filter((x) => x.type === 'race')) for (const d of ['easy', 'legend']) {
    const v = visit({ carId: 'halcyra', difficulty: d }), r = v.act.start(s.id); if (!r.ok) { bad(`${s.id}: ${r.error}`); continue; }
    const pilot = routeDriver(v.roam, v.act.state.route, 0.8); let i = 0;
    for (; i < 60 * 420 && v.act.race; i++) { const run = v.act.state.active?.phase === 'running'; v.step(run ? pilot(DT) : {}); }
    const x = v.results.find((q) => q.type === 'race');
    if (!x) bad(`${s.id} on ${d}: no result after ${(i / 60).toFixed(0)} s, ${v.act.state.active ? `${v.act.state.routeLength?.toFixed(0)} m left` : 'race gone'}`); else rows.push(`${s.id} ${d[0]} P${x.details.position} ${x.score.toFixed(0)}s`);
    for (const q of v.refused) bad(`${s.id}: server refuses ${q}`);
  }
  return rows.join(', ');
});

await part('taxi', 'a whole taxi shift, driven', (bad) => {
  const rows = [];
  for (const [seed, d] of [[1, 'beginner'], [2, 'normal'], [3, 'legend']]) {
    const v = visit({ carId: TAXI_CAR, seed, difficulty: d }); v.act.start('taxi');
    const pilot = createRoamAutopilot(v.roam, { skill: 0.7, lane: 1.5 }); let goal = null, i = 0, routed = 0, onRoute = 0, drops = 0, crowded = 0, twins = 0, was = 0, drop = null, who = null;
    for (; i < 60 * 1620 && v.act.state.taxi?.phase !== 'summary'; i++) {
      const T = v.act.state.taxi, me = v.me;
      const want = T.fare ? v.act.state.markers.find((m) => m.type === 'taxi_drop') : T.waiting.slice().sort((a, b) => far(a, me.pos) - far(b, me.pos))[0];
      if (want && want.id !== goal || (want && pilot.done && far(want, me.pos) > 10 && i % 60 === 0)) { const r = v.act.nav.route(me.pos, want, { heading: me.heading }); if (r) { pilot.follow(r.points); goal = want.id; } }
      if (T.fare) { routed++; if (v.act.state.route.length > 1) onRoute++; }
      v.step(want ? pilot(DT) : {});
      // improvements.md, second list: the next passenger must not stand where the last one got out.
      if (T.fare) who = T.fare.passenger; if (T.fare) drop = v.act.state.markers.find((m) => m.type === 'taxi_drop') ?? drop;
      if (T.fares > was) { was = T.fares; drops++; for (let k = 0; k < 90; k++) v.step({}); const close = T.waiting.some((w) => far(w, drop) < 119), again = T.waiting.some((w) => w.passenger === who); if (close) crowded++; if (again) twins++; }
      if (!want) goal = null;
    }
    const s = v.act.state.taxi?.summary; if (!s) { bad(`${d}: the shift did not end by the game's own limit of 25 minutes and a last ride`); continue; }
    rows.push(`${d}: ${s.fares} rides, ${s.lost} lost, ${s.earned} earned, ${s.grade}, ${(s.shiftTime / 60).toFixed(1)} min, ${v.paid} credits`);
    if (crowded) bad(`${d}: after ${crowded} of ${drops} rides a passenger waited within 120 m of the last drop`);
    if (twins) bad(`${d}: after ${twins} of ${drops} rides the same person was waiting again`);
    if (s.fares < 2) bad(`${d}: a decent driver delivered ${s.fares}`);
    if (onRoute < routed * 0.95) bad(`${d}: no guide line for ${(100 - (100 * onRoute) / routed).toFixed(0)}% of the ride time`);
    if (!v.results.some((r) => r.type === 'taxi')) bad(`${d}: no result`);
    for (const q of v.refused) bad(`${d}: server refuses ${q}`);
  }
  return rows.join('; ');
});

await part('football', 'matches of every size and difficulty run to a result', (bad) => {
  const rows = [], site = ROAM.sites.find((s) => s.type === 'football'); if (!site?.arena) { bad('no football ground with an arena on the map'); return ''; }
  const A = site.arena, sn = Math.sin(site.heading), cs = Math.cos(site.heading);
  for (const size of [1, 2, 3]) for (const { id: d } of DIFFICULTIES) {
    const v = visit({ carId: 'velisk', seed: size * 10, difficulty: d }), r = v.act.start('football', { size, difficulty: d }); if (!r.ok) { bad(`${size}v${size} ${d}: ${r.error}`); continue; }
    let i = 0, sum = null, out = 0; const cars = v.act.state.football.cars.length;
    for (; i < 60 * 500 && v.act.match; i++) {
      const F = v.act.state.football, b = F.ball, me = v.me, a = Math.atan2(b.x - me.pos.x, b.z - me.pos.z) - me.heading, e = Math.atan2(Math.sin(a), Math.cos(a));
      v.step({ throttle: Math.abs(e) > 1.6 && me.speed > 12 ? 0 : 1, brake: 0, steer: Math.max(-1, Math.min(1, -e * 2)), nitro: Math.abs(e) < 0.2 });
      for (const c of [b]) { const dx = c.x - site.x, dz = c.z - site.z, lz = dx * sn + dz * cs, lx = dx * cs - dz * sn; if (!Number.isFinite(c.x + c.y + c.z) || Math.abs(lx) > A.width / 2 + 2 || Math.abs(lz) > A.length / 2 + A.goalDepth + 2 || c.y < A.y - 0.5) out++; }
      sum ??= v.act.state.football?.summary; if (v.act.state.football?.phase === 'done' && v.results.length) { v.act.cancel(); break; }
    }
    const x = v.results.find((q) => q.type === 'football'); if (cars !== size * 2) bad(`${size}v${size}: ${cars} cars`);
    if (!x) bad(`${size}v${size} ${d}: no result after ${(i / 60).toFixed(0)} s`); else rows.push(`${size}v${size} ${d} ${x.details.goalsFor}-${x.details.goalsAgainst}${x.details.overtime ? ' ot' : ''}`);
    if (out) bad(`${size}v${size} ${d}: the ball was out of the arena for ${(out / 60).toFixed(1)} s`);
    for (const q of v.refused) bad(`${size}v${size} ${d}: server refuses ${q}`);
  }
  return rows.join(', ');
});

await part('pursuit', 'cops and robbers: both sides, all sizes, a clear winner in time', (bad) => {
  const rows = [], wins = { cop: {}, robber: {} };
  for (const side of ['cop', 'robber']) for (const d of ['beginner', 'normal', 'legend']) for (const count of [1, 3, 6]) {
    const tag = `${side} ${d} x${count}`, v = visit({ carId: 'halcyra', seed: count * 7 + d.length, difficulty: d }), r = v.act.start('pursuit', { side, count, difficulty: d }); if (!r.ok) { bad(`${tag}: ${r.error}`); continue; }
    const q0 = v.act.state.pursuit, total = q0?.timeTotal ?? q0?.timeLeft; if (!q0) { bad(`${tag}: no state`); continue; }
    if (q0.cars.filter((c) => !c.isPlayer).length < count) bad(`${tag}: ${q0.cars.length} cars`);
    const pilot = createRoamAutopilot(v.roam, { skill: 0.85, lane: 1 }); let i = 0, t = 0, k = 0, sirens = 0;
    for (; i < 60 * 900 && !v.results.some((x) => x.type === 'pursuit'); i++) {
      const q = v.act.state.pursuit, me = v.me.pos; if (!q) break;
      if (q.phase === 'running') t += DT; if (q.cars.some((c) => c.role === 'cop' && c.siren)) sirens++;
      if (side === 'cop') { const c = q.cars.filter((x) => x.role === 'robber' && x.mode !== 'caught').map((x) => ({ x: x.x ?? x.pos.x, z: x.z ?? x.pos.z })).sort((a, b) => far(a, me) - far(b, me))[0]; if (c && i % 45 === 0) { const w = v.act.nav.route(me, c, { heading: v.me.heading }); if (w) pilot.follow(w.points); } }
      else if (pilot.done || i % 3600 === 0) { const s = ROAM.taxiStops[(k += 19) % ROAM.taxiStops.length], w = v.act.nav.route(me, s, { heading: v.me.heading }); if (w) pilot.follow(w.points); }
      let inp = q.phase === 'running' ? { ...pilot(DT) } : {};
      if (side === 'cop' && q.phase === 'running') {
        // Close behind, a person drives at the car itself, not along the road.
        const c = q.cars.filter((y) => y.role === 'robber' && y.mode !== 'caught').map((y) => ({ x: y.x ?? y.pos.x, z: y.z ?? y.pos.z })).sort((g, h) => far(g, me) - far(h, me))[0];
        if (c && far(c, me) < 90) { const e = Math.atan2(c.x - me.x, c.z - me.z) - v.me.heading, w = Math.atan2(Math.sin(e), Math.cos(e)); inp = { throttle: Math.abs(w) > 1.2 && v.me.speed > 15 ? 0 : 1, brake: Math.abs(w) > 1.2 && v.me.speed > 20 ? 1 : 0, steer: Math.max(-1, Math.min(1, -w * 2.2)), nitro: Math.abs(w) < 0.15 }; }
      }
      v.step(inp);
    }
    const x = v.results.find((y) => y.type === 'pursuit'); if (!x) { bad(`${tag}: no result after ${(i / 60).toFixed(0)} s`); continue; }
    const D = x.details; if (D.side !== side || D.difficulty !== d) bad(`${tag}: result says ${JSON.stringify(D)}`); if (t > total + 1) bad(`${tag}: ran ${t.toFixed(0)} s, the limit is ${total} s`); if (side === 'robber' && !sirens) bad(`${tag}: no police car used its siren`);   // as a cop, the only police car is the player's own
    const won = side === 'cop' ? D.caught >= D.total : !!D.escaped; if (won ? x.stars < 1 : x.stars > 1) bad(`${tag}: won ${won} with ${x.stars} stars`); (wins[side][d] ??= []).push(won); if (t < 10) bad(`${tag}: over after ${t.toFixed(0)} s`);
    rows.push(`${tag} ${won ? 'won' : 'lost'} ${D.caught}/${D.total} ${t.toFixed(0)}s`); for (const e of v.refused) bad(`${tag}: server refuses ${e}`);
  }
  for (const s of ['cop', 'robber']) { const n = (l) => (l ?? []).filter(Boolean).length; if (!n(wins[s].beginner)) bad(`${s}: never won on beginner`); if (n(wins[s].legend) > n(wins[s].beginner)) bad(`${s}: legend is easier than beginner`); }
  return rows.join(', ');
});

await part('busy', 'half an hour of cruising in traffic: no pile-ups, no leaks, repeatable', (bad) => {
  const go = (min) => {
    const v = visit({ seed: 4 }), pilot = createRoamAutopilot(v.roam, { skill: 0.5, lane: 1.8 }), stops = ROAM.taxiStops; let k = 0, still = 0, n = 0, seen = 0, most = 0;
    for (let i = 0; i < 3600 * min; i++) {
      if (pilot.done || i % 7200 === 0) { const r = v.act.nav.route(v.me.pos, stops[(k += 17) % stops.length], { heading: v.me.heading }); if (r) pilot.follow(r.points); }
      v.step(pilot(DT)); const T = v.roam.state.traffic; most = Math.max(most, T.length);
      if (i % 60 === 0) for (const c of T) { seen++; if (Math.abs(c.speed) < 0.5) still++; if (Math.abs(map.heightAt(c.pos.x, c.pos.z) - c.pos.y) > 1.5) n++; }
    }
    return { v, still: still / seen, n, most, seen: seen / (60 * min) };
  };
  const a = go(30); if (a.seen < 12) bad(`only ${a.seen.toFixed(0)} cars about on average`); if (a.still > 0.35) bad(`${(a.still * 100).toFixed(0)}% of the traffic stands still`); if (a.n) bad(`${a.n} traffic cars off the ground`);
  const b = go(2), c = go(2); if (JSON.stringify(b.v.me) !== JSON.stringify(c.v.me)) bad('two visits with the same seed differ');
  for (const q of a.v.refused) bad(`server refuses ${q}`);
  return `${a.seen.toFixed(0)} cars on average, at most ${a.most}, ${(a.still * 100).toFixed(0)}% waiting, events ${JSON.stringify(a.v.events)}`;
});

await part('cost', 'one frame of physics, traffic and activities', (bad) => {
  const v = visit({ seed: 2 }); v.act.start('taxi'); const t = []; for (let i = 0; i < 6000; i++) { const a = performance.now(); v.step({ throttle: 1, steer: Math.sin(i / 90) * 0.3 }); t.push(performance.now() - a); }
  t.sort((a, b) => a - b); if (t[5700] > 3) bad(`p95 ${t[5700].toFixed(1)} ms`); if (t.at(-1) > 40) bad(`worst ${t.at(-1).toFixed(0)} ms`);
  return `median ${t[3000].toFixed(2)}, p95 ${t[5700].toFixed(2)}, worst ${t.at(-1).toFixed(1)} ms`;
});
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
