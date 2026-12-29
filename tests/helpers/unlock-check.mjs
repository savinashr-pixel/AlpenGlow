// The reported unlock bug: nothing of a later phase may open early, on any path. Runs in Node, without a server.
//   node tests/helpers/unlock-check.mjs
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUPS, DIFFICULTIES, MODES } from '../../shared/catalog.js';
import { TRACKS } from '../../shared/tracks.js';
import * as P from '../../shared/progression.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOP = 6;
let fails = 0;
const report = (name, bad, note = '') => { if (bad.length) fails++; console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name}${note ? ` (${note})` : ''}${bad.length ? `: ${bad.length} problems\n       ${[...new Set(bad)].slice(0, 8).join('\n       ')}` : ''}`); };
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The rule as the contract words it, written independently of the game's own code. */
export const starsOf = (p) => Object.values(p.trackResults).reduce((n, r) => n + (r.stars || 0), 0);
export const finished = (p, cup) => { const r = p.cupResults[cup.id]; return !!r && r.bestPos >= 1 && r.bestPos <= TOP; };
export function mayBeOpen(p, i) {
  for (let k = 0; k <= i; k++) { if (k && !finished(p, CUPS[k - 1])) return false; if (starsOf(p) < (CUPS[k].unlock?.stars ?? 0)) return false; }
  return true;
}
/** Replay rule (docs/CONTRACT.md): a map this driver has a result on stays playable. Nothing else about it opens. */
const played = (p, t) => Object.hasOwn(p.trackResults, t);
/** Everything that is open although the rule says no, or closed although the rule says yes. */
export function lockFaults(p, where) {
  const bad = [];
  CUPS.forEach((c, i) => {
    const want = mayBeOpen(p, i), got = P.isUnlocked(p, 'cup', c.id);
    if (want !== got) bad.push(`${where}: phase ${i + 1} (${c.id}) is ${got ? 'OPEN too early' : 'closed although earned'}`);
    for (const t of c.trackIds) { const o = P.isUnlocked(p, 'track', t); if (o !== (want || played(p, t))) bad.push(`${where}: map ${t} of phase ${i + 1} is ${o ? 'OPEN too early' : want ? 'closed although earned' : 'closed although played before (replay rule)'}`); }
  });
  return bad;
}
let n = 0;
export const resultFor = (trackId, mode, position, extra = {}) => ({
  trackId, mode, difficulty: 'normal', carId: 'nibbin', position, totalCars: mode === 'duel' ? 2 : 20, totalTime: 200, bestLap: 60,
  lapTimes: [66, 74, 60], coins: 5, allCoins: false, finished: true, resultId: `q${++n}`, ...extra,
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  {
    const bad = [], seen = new Map();
    if (CUPS.length !== 8) bad.push(`${CUPS.length} cups, 8 wanted`);
    if (TRACKS.length !== 24) bad.push(`${TRACKS.length} tracks, 24 wanted`);
    for (const c of CUPS) { if (c.trackIds.length !== 3) bad.push(`${c.id} has ${c.trackIds.length} maps`); for (const t of c.trackIds) { if (seen.has(t)) bad.push(`${t} is in ${seen.get(t)} and in ${c.id}`); seen.set(t, c.id); if (!TRACKS.some((x) => x.id === t)) bad.push(`${c.id} names the unknown map ${t}`); } }
    for (const t of TRACKS) if (!seen.has(t.id)) bad.push(`${t.id} is in no cup`);
    report('every map belongs to exactly one phase', bad, `${CUPS.length} phases, ${TRACKS.length} maps`);
  }
  report('a new driver has phase 1 only', lockFaults(P.newProfile('a', 'a'), 'new save'));
  {
    // The user's exact case: play every open map to three stars in every race type, but never finish a cup.
    const bad = []; let p = P.newProfile('a', 'a');
    for (const m of MODES) for (const t of CUPS[0].trackIds) { p = P.applyRaceResult(p, resultFor(t, m.id, 1)).profile; bad.push(...lockFaults(p, `all of phase 1 won in ${m.id}, cup not finished`)); }
    // Even with a full set of stars from anywhere.
    // One phase at a time is left without results, so that the replay rule cannot hide a map that opens early.
    for (const out of CUPS.slice(1)) {
      p.trackResults = {}; for (const t of TRACKS) if (!out.trackIds.includes(t.id)) p.trackResults[t.id] = { bestPos: 1, bestLap: 60, bestTime: 200, stars: 3, coins: 0 };
      bad.push(...lockFaults(p, `three stars everywhere but in ${out.id}, no cup finished`));
    }
    report('stars alone open nothing', bad, `${starsOf(p)} stars`);
  }
  {
    // Every combination of finished cups (2^8) with none, few and all stars.
    const bad = []; let k = 0;
    for (let mask = 0; mask < 2 ** CUPS.length; mask++) for (const stars of [0, 1, 2, 3]) for (const pos of [1, 6]) {
      const p = P.newProfile('a', 'a'); k++;
      CUPS.forEach((c, i) => { p.cupResults[c.id] = mask & (1 << i) ? { bestPos: pos, completed: 1 } : { bestPos: 7, completed: 1 }; });
      // Every save leaves other maps without a result (see above).
      TRACKS.forEach((t, i) => { if (stars && (i * 7 + mask + pos) % 5) p.trackResults[t.id] = { bestPos: 1, bestLap: 60, bestTime: 200, stars, coins: 0 }; });
      bad.push(...lockFaults(p, `cups ${mask.toString(2)}, ${stars} stars each`));
    }
    report('every combination of finished cups', bad, `${k} saves`);
  }
  {
    // Random careers through the real rules, including results a cheat or an old page might send.
    const bad = []; let steps = 0, best = 0;
    for (let run = 0; run < 300; run++) {
      const r = rng(run + 1), pick = (l) => l[Math.floor(r() * l.length)]; let p = P.newProfile('a', 'a');
      for (let i = 0; i < 120; i++) {
        const x = r(), pos = pick([1, 1, 2, 3, 5, 6, 7, 12, 20]); let res;
        const open = CUPS.filter((c, k) => mayBeOpen(p, k));
        if (x < 0.65) { const c = r() < 0.7 ? open.at(-1) : pick(open), done = p.cup?.cupId === c.id ? p.cup.results.length : 0; res = resultFor(c.trackIds[done], 'championship', pos, { cupId: c.id }); const round = c.rounds?.[done]?.mode ?? c.modes?.[done]; if (round) res.mode = round; }
        else if (x < 0.85) res = resultFor(pick(pick(open).trackIds), pick(MODES).id, pos, { difficulty: pick(DIFFICULTIES).id });
        else { const c = pick(CUPS); res = resultFor(pick(c.trackIds), pick(MODES).id, 1, r() < 0.6 ? { cupId: pick(CUPS).id } : {}); }
        const before = CUPS.map((c) => P.isUnlocked(p, 'cup', c.id));
        try { p = P.applyRaceResult(p, res).profile; } catch { /* a refusal is fine */ }
        steps++; bad.push(...lockFaults(p, `career ${run}, step ${i}, after ${res.mode} on ${res.trackId}`));
        const now = CUPS.map((c) => P.isUnlocked(p, 'cup', c.id)); if (now.filter((v, k) => v && !before[k]).length > 1) bad.push(`career ${run}: one result opened two phases`);
        if (bad.length > 50) break;
      }
      best = Math.max(best, CUPS.filter((c, k) => mayBeOpen(p, k)).length);
      if (bad.length > 50) break;
    }
    if (best < CUPS.length) bad.push(`no random career got past phase ${best}`);
    report('random careers', bad, `${steps} results, furthest phase ${best}`);
  }
  {
    // Replaying a map of a closed phase: it counts for that map only. Cups, phases and every other map stay exactly as they were.
    const bad = []; let k = 0;
    const locks = (p, but) => JSON.stringify([CUPS.map((c) => P.isUnlocked(p, 'cup', c.id)), TRACKS.filter((t) => t.id !== but).map((t) => P.isUnlocked(p, 'track', t.id))]);
    for (let done = 0; done < CUPS.length - 1; done++) for (const later of CUPS.slice(done + 1)) for (const t of later.trackIds) for (const stars of [0, 1]) for (const m of MODES) for (const cupId of [undefined, later.id]) {
      const p = P.newProfile('a', 'a'); CUPS.slice(0, done).forEach((c) => { p.cupResults[c.id] = { bestPos: 1, completed: 1 }; c.trackIds.forEach((x) => { p.trackResults[x] = { bestPos: 1, bestLap: 60, bestTime: 200, stars: 3, coins: 0 }; }); });
      p.trackResults[t] = { bestPos: 6, bestLap: 90, bestTime: 300, stars, coins: 0 }; k++;
      if (mayBeOpen(p, CUPS.indexOf(later))) continue;
      const before = locks(p, t); let q; try { q = P.applyRaceResult(p, resultFor(t, m.id, 1, cupId ? { cupId } : {})).profile; } catch { continue; }
      if (locks(q, t) !== before) bad.push(`${done} cups finished: replaying ${t} (${later.id}) in ${m.id}${cupId ? ' as a cup race' : ''} from ${stars} stars opened something`);
      if (JSON.stringify(q.cupResults) !== JSON.stringify(p.cupResults)) bad.push(`replaying ${t} in ${m.id} changed the cup results`);
    }
    report('a replay opens nothing', bad, `${k} replays`);
  }
  {
    const bad = [], base = path.join(ROOT, 'backups'); let n = 0;
    for (const set of (await readdir(base).catch(() => [])).filter((d) => d.startsWith('saves-')).sort()) for (const f of await readdir(path.join(base, set, 'profiles'))) {
      const old = JSON.parse(await readFile(path.join(base, set, 'profiles', f))), now = P.normalizeProfile(structuredClone(old)), id = `${set.slice(11)} ${f.slice(0, 6)} (version ${old.version})`; n++;
      // Every value that was in the save is still there. Newer builds may only add fields.
      const lost_ = (o, v, at) => (o && typeof o === 'object' ? (v && typeof v === 'object' ? Object.keys(o).flatMap((k) => lost_(o[k], v[k], `${at}.${k}`)) : [at]) : o === v ? [] : [`${at}: ${o} -> ${v}`]);
      for (const x of lost_({ ...old, version: 0 }, { ...now, version: 0 }, 'save')) bad.push(`${id}: ${x}`);
      bad.push(...lockFaults(now, `save ${id}`));
      const lost = Object.keys(old.trackResults).filter((t) => !P.isUnlocked(now, 'track', t));
      console.log(`     save ${id}: ${old.credits} credits, ${starsOf(old)} stars, open now: ${CUPS.filter((c) => P.isUnlocked(now, 'cup', c.id)).map((c) => c.id)}, played maps that are closed now: ${lost.length ? lost : 'none'}`);
    }
    if (n) report('real saves keep everything', bad, `${n} saves`); else console.log('     SKIPPED real saves: the backups folder is not in this copy of the game');
  }
  console.log(fails ? `${fails} failed` : 'all ok');
  process.exit(fails ? 1 : 0);
}
