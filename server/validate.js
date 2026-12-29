import { CARS, CUPS, RULES, DIFFICULTIES, getCar, getCup, getDifficulty, getMode } from '../shared/catalog.js';
import { MAX_SPEED } from '../shared/limits.js';
import { pursuitWon } from '../shared/progression.js';

export class HttpError extends Error {
  constructor(status, code, detail) { super(code); this.status = status; this.code = code; this.detail = detail; }
}
const bad = (detail) => new HttpError(400, 'invalid_request', detail);

// m/s, by the rules a result was made under: before the speed limit, and with it (a little above the limit itself).
const FASTEST = { 1: 170, [RULES]: MAX_SPEED + 0.7 };
/** Results without a mark come from a page opened before the speed limit. */
export function cleanRules(v) {
  if (v == null || v === 1) return 1;
  if (v !== RULES) throw bad('unknown rules');
  return v;
}
const COLOR = /^#[0-9a-f]{6}$/i;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function asObject(v, what = 'body') { if (!isObj(v)) throw bad(`${what} must be an object`); return v; }
function num(v, what, min, max) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw bad(`${what} must be a number from ${min} to ${max}`);
  return v;
}
function int(v, what, min, max) { num(v, what, min, max); if (!Number.isInteger(v)) throw bad(`${what} must be a whole number`); return v; }

export function cleanName(v, what = 'name', max = 20) {
  const s = typeof v === 'string' ? v.normalize('NFC').trim().replace(/ +/g, ' ') : '';
  if (!s || [...s].length > max || !/^[\p{L}\p{M}\p{N} _.'’-]+$/u.test(s)) throw bad(`${what} must be 1-${max} letters, numbers, spaces or _ . ' -`);
  return s;
}
function carId(v) { if (typeof v !== 'string' || !getCar(v)) throw bad('unknown carId'); return v; }
function color(v) { if (typeof v !== 'string' || !COLOR.test(v)) throw bad('color must look like #rrggbb'); return v.toLowerCase(); }

/** Optional client-made key that makes a repeated request safe; undefined when absent. */
export function cleanKey(v, what) {
  if (v == null) return undefined;
  if (typeof v !== 'string' || !/^[\w-]{1,64}$/.test(v)) throw bad(`${what} must be 1-64 letters, digits, - or _`);
  return v;
}

/** Track facts used for limits: Map id -> {length, coins}. Falls back to the cup list if tracks cannot load. */
export async function loadTrackFacts() {
  const facts = new Map(CUPS.flatMap((c) => c.trackIds).map((id) => [id, { length: 0, coins: null, saving: 0, shortcuts: [] }]));
  try {
    // buildTrack adds coins of its own along the nitro pads, so the count comes from the finished track.
    const [{ TRACKS }, { buildTrack }] = await Promise.all([import('../shared/tracks.js'), import('../shared/track.js')]);
    for (const t of TRACKS) {
      const p = t.points;
      // Straight lines between points are never longer than the real curve, so this limit is safe.
      const length = p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); }, 0);
      const saving = (t.shortcuts ?? []).reduce((sum, x) => {
        const own = x.points.reduce((n, a, i) => (i ? n + Math.hypot(a.x - x.points[i - 1].x, a.z - x.points[i - 1].z) : 0), 0);
        return sum + Math.max(0, ((x.to - x.from + 1) % 1) * length - own);
      }, 0);
      facts.set(t.id, { saving, length, coins: buildTrack(t).pickups.filter((k) => k.type === 'coin').length, shortcuts: (t.shortcuts ?? []).map((x) => x.id) });
    }
  } catch (err) { console.error(`shared/tracks.js could not be loaded (${err.message}); lap-time and coin limits are off`); }
  return facts;
}

/** Every activity site and discoverable thing: Map id -> type, discoveries as 'road:<id>' and so on. null without a map. Tests pass their own. */
export async function loadRoamFacts(map) {
  try {
    const ROAM = map ?? (await import('../shared/roam/map.js')).ROAM;
    const facts = new Map(ROAM.sites.map((s) => [s.id, s.type]));
    for (const s of ROAM.sites) if (s.type === 'jump' && s.twist) facts.set(`roll:${s.id}`, 'roll');
    for (const [kind, list] of [['region', ROAM.regions], ['road', ROAM.roads], ['place', ROAM.places], ['secret', ROAM.secrets ?? []]]) {
      for (const x of list) facts.set(`${kind}:${x.id}`, 'discover');
    }
    return facts;
  } catch (err) { console.error(`shared/roam/map.js could not be loaded (${err.message}); free roam results are refused`); return null; }
}

const SITE_SCORES = { speedtrap: 170, driftzone: 1e6, jump: 600, race: 3600, football: 60, pursuit: 20000 }; // m/s, points, metres, seconds, own goals, points

export function cleanRoamResult(body, facts) {
  asObject(body);
  if (!facts) throw new HttpError(503, 'roam_unavailable');
  const { type } = body;
  const isSite = typeof type === 'string' && Object.hasOwn(SITE_SCORES, type);
  if (!isSite && !['collectible', 'discover', 'taxi'].includes(type)) throw bad('unknown type');
  // Not tied to one place on the map. A chase may also name the police station or hide-out it began at.
  const isGlobal = type === 'taxi' || (type === 'pursuit' && facts.get(body.id) !== 'pursuit');
  const out = { type, id: isGlobal ? type : body.id };
  if (!isGlobal && facts.get(out.id) !== type) throw bad('unknown id for this type');
  const rules = cleanRules(body.rules);
  if (rules > 1) out.rules = rules;
  const resultId = cleanKey(body.resultId, 'resultId');
  if (resultId) out.resultId = resultId;
  const details = body.details == null ? {} : asObject(body.details, 'details');
  if (isSite) {
    out.score = num(body.score, 'score', type === 'race' ? 5 : 0, type === 'speedtrap' ? FASTEST[rules] : SITE_SCORES[type]);
    out.stars = int(body.stars, 'stars', 0, 3);
    if (type === 'race') out.details = { position: int(details.position, 'details.position', 1, 30) };
    if (type === 'race' && out.stars > Math.max(0, 4 - out.details.position)) throw bad('stars do not match position');
  }
  if (type === 'jump' && facts.has(`roll:${out.id}`)) out.details = { roll: true };
  if (type === 'football') out.details = cleanMatch(details, out);
  if (type === 'pursuit') out.details = cleanPursuit(details, out);
  if (type === 'taxi') {
    const shiftTime = num(details.shiftTime, 'details.shiftTime', 0, 7200);
    const fares = int(details.fares, 'details.fares', 0, Math.floor(shiftTime / 6)); // no fare takes under 6 s
    out.score = num(body.score, 'score', 0, fares * 1500);
    out.stars = int(body.stars ?? 0, 'stars', 0, 3);
    out.details = { shiftTime, fares };
  }
  return out;
}

/** A match is three minutes plus extra time. Unfinished matches are not reported. */
function cleanMatch(details, { score, stars }) {
  const goalsFor = int(details.goalsFor, 'details.goalsFor', 0, 60);
  const goalsAgainst = int(details.goalsAgainst, 'details.goalsAgainst', 0, 60);
  const difficulty = getDifficulty(details.difficulty)?.id;
  if (!difficulty) throw bad('unknown details.difficulty');
  const margin = goalsFor - goalsAgainst;
  const hard = DIFFICULTIES.findIndex((d) => d.id === difficulty) >= DIFFICULTIES.findIndex((d) => d.id === 'hard');
  if (score !== goalsFor || stars > (margin <= 0 ? 0 : margin < 2 ? 1 : hard ? 3 : 2)) throw bad('stars or score do not match the goals');
  return { goalsFor, goalsAgainst, difficulty, size: int(details.size, 'details.size', 1, 3),
    duration: num(details.duration, 'details.duration', 170, 600), overtime: details.overtime === true };
}

/** Cops and robbers. Three stars need a win; a police driver who caught at least half may keep one. */
function cleanPursuit(details, { stars }) {
  const { side } = details;
  if (side !== 'cop' && side !== 'robber') throw bad("details.side must be 'cop' or 'robber'");
  const difficulty = getDifficulty(details.difficulty)?.id;
  if (!difficulty) throw bad('unknown details.difficulty');
  const total = int(details.total, 'details.total', 1, 6);
  const out = { side, difficulty, total, caught: int(details.caught, 'details.caught', 0, side === 'cop' ? total : 1),
    timeLeft: num(details.timeLeft, 'details.timeLeft', 0, 1800), duration: num(details.duration, 'details.duration', 0, 1800), escaped: details.escaped === true };
  if (side === 'robber' && out.escaped && out.caught) throw bad('nobody is both caught and free');
  const most = pursuitWon(out) ? 3 : side === 'cop' && out.caught * 2 >= total ? 1 : 0;
  if (stars > most) throw bad('stars do not match the outcome');
  return out;
}

export function checkTrack(facts, id) {
  if (typeof id !== 'string' || !facts.has(id)) throw new HttpError(404, 'unknown_track');
  return id;
}

/** No lap can be quicker than this. Under the speed limit the bound is close, so shortcuts and cut corners are allowed for. */
const fastestLap = (track, rules) => Math.max(1, (rules > 1 ? (track.length - track.saving) * 0.95 : track.length) / FASTEST[rules]);

export function cleanResult(body, facts) {
  asObject(body);
  if (typeof body.trackId !== 'string' || !facts.has(body.trackId)) throw bad('unknown trackId');
  if (typeof body.mode !== 'string' || !getMode(body.mode)) throw bad('unknown mode');
  if (typeof body.difficulty !== 'string' || !getDifficulty(body.difficulty)) throw bad('unknown difficulty');
  if (typeof body.finished !== 'boolean') throw bad('finished must be true or false');
  const track = facts.get(body.trackId);
  const rules = cleanRules(body.rules);
  const minLap = fastestLap(track, rules);
  const totalCars = int(body.totalCars, 'totalCars', 1, 30);
  if (!Array.isArray(body.lapTimes) || body.lapTimes.length > 60) throw bad('lapTimes must be a list of at most 60');
  const lapTimes = body.lapTimes.map((t) => num(t, 'lap time', minLap, 7200));
  if (body.finished && !lapTimes.length && body.mode !== 'virus') throw bad('a finished race needs lapTimes');
  const out = {
    trackId: body.trackId, mode: body.mode, difficulty: body.difficulty, carId: carId(body.carId),
    position: int(body.position, 'position', 1, totalCars), totalCars,
    totalTime: num(body.totalTime, 'totalTime', body.finished ? minLap * lapTimes.length : 0, 7200),
    bestLap: lapTimes.length ? Math.min(...lapTimes) : null, // derived, not trusted
    lapTimes, finished: body.finished,
    coins: int(body.coins ?? 0, 'coins', 0, 100000),
    ...(rules > 1 ? { rules } : {}),
  };
  if (track.coins !== null) out.coins = Math.min(out.coins, track.coins * (lapTimes.length + 1));
  out.allCoins = body.allCoins === true && track.coins > 0 && out.coins >= track.coins;
  const resultId = cleanKey(body.resultId, 'resultId');
  if (resultId) out.resultId = resultId;
  cleanModeFields(body, out);
  const feats = isObj(body.feats) ? body.feats : {};
  // Limited to what fits in the time rather than refused: a miscount must not cost anyone their race.
  const upTo = (v, max) => (Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
  out.feats = {
    jumps: Math.floor(upTo(feats.jumps, out.totalTime / 2)), rolls: Math.floor(upTo(feats.rolls, out.totalTime / 5)),
    padMetres: upTo(feats.padMetres, out.totalTime * 100), driftTime: upTo(feats.driftTime, out.totalTime),
    bumps: Number.isInteger(feats.bumps) && feats.bumps >= 0 ? feats.bumps : null, // unknown is not the same as none
  };
  out.shortcuts = Array.isArray(body.shortcuts) ? track.shortcuts.filter((id) => body.shortcuts.includes(id)) : [];
  if (body.cupId != null) {
    const cup = getCup(body.cupId);
    if (!cup) throw bad('unknown cupId');
    const round = cup.trackIds.indexOf(out.trackId);
    if (round < 0) throw bad('that track is not in the cup');
    if (![cup.modes[round], 'championship'].includes(out.mode)) throw bad(`that cup round is a ${cup.modes[round]} race`);
    out.cupId = cup.id;
    out.standings = cleanStandings(body.standings, out);
  }
  return out;
}

/** Fields that only some race types have. */
function cleanModeFields(body, out) {
  const { rules } = getMode(out.mode);
  if (out.mode === 'virus') out.score = num(body.score, 'score', 0, rules.timeLimit + 5);
  if (out.mode === 'stunt') out.score = num(body.score, 'score', 0, 1e6);
  if (out.mode === 'checkpoint') {
    if (out.totalCars !== 1) throw bad('checkpoint races are driven alone');
    out.timeLimit = num(body.timeLimit, 'timeLimit', 1, 7200);
    out.timeLeft = num(body.timeLeft, 'timeLeft', 0, out.timeLimit);
  }
  if (out.mode === 'relay') {
    if (!Array.isArray(body.legs) || body.legs.length !== rules.legs || new Set(body.legs).size !== rules.legs) throw bad(`legs must be ${rules.legs} different cars`);
    out.legs = body.legs.map(carId);
  }
}

function cleanStandings(list, result) {
  if (!Array.isArray(list) || list.length !== result.totalCars) throw bad('cup races need standings with one entry per car');
  const places = new Set(); const names = new Set();
  const rows = list.map((e) => {
    asObject(e, 'standings entry');
    const row = { name: cleanName(e.name, 'standings name', 32), carId: carId(e.carId), isPlayer: e.isPlayer === true, place: int(e.place, 'place', 1, result.totalCars) };
    if (!row.isPlayer && names.has(row.name)) throw bad('rival names must be unique');
    if (!row.isPlayer) names.add(row.name);
    places.add(row.place);
    return row;
  });
  const me = rows.filter((r) => r.isPlayer);
  if (places.size !== rows.length || me.length !== 1 || me[0].place !== result.position) throw bad('standings do not match position');
  return rows;
}

const KEY = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
/** Settings are free-form for the UI: primitives, short lists and one nested level, with strict size limits. */
function cleanSettings(v, depth = 0) {
  asObject(v, 'settings');
  const entries = Object.entries(v);
  if (entries.length > 40) throw bad('too many settings');
  const scalar = (x) => x === null || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)) || (typeof x === 'string' && x.length <= 64);
  return Object.fromEntries(entries.map(([k, x]) => {
    if (!KEY.test(k) || k === 'constructor' || k === 'prototype') throw bad('bad setting name');
    if (scalar(x) || (Array.isArray(x) && x.length <= 8 && x.every(scalar))) return [k, x];
    if (isObj(x) && depth === 0) return [k, cleanSettings(x, 1)];
    throw bad(`setting ${k} has an unsupported value`);
  }));
}

export function cleanPreferences(body) {
  asObject(body);
  const out = {};
  if (body.settings !== undefined) {
    out.settings = cleanSettings(body.settings);
    if (out.settings.difficulty != null && !getDifficulty(out.settings.difficulty)) throw bad('unknown difficulty');
  }
  if (body.selectedCar !== undefined) out.selectedCar = carId(body.selectedCar);
  if (body.colors !== undefined) {
    const entries = Object.entries(asObject(body.colors, 'colors'));
    if (entries.length > CARS.length) throw bad('too many colors');
    out.colors = Object.fromEntries(entries.map(([id, c]) => [carId(id), color(c)]));
  }
  if (body.roam !== undefined) {
    const pos = asObject(asObject(body.roam, 'roam').lastPos, 'roam.lastPos');
    out.lastPos = { x: num(pos.x, 'lastPos.x', -2e4, 2e4), z: num(pos.z, 'lastPos.z', -2e4, 2e4), heading: num(pos.heading ?? 0, 'lastPos.heading', -1e4, 1e4) };
  }
  if (!Object.keys(out).length) throw bad('send settings, selectedCar, colors or roam.lastPos');
  return out;
}

export function cleanGhost(body, trackId, facts) {
  asObject(body);
  const rules = cleanRules(body.rules);
  if (!Array.isArray(body.frames) || body.frames.length < 2 || body.frames.length > 12000) throw bad('frames must be a list of 2-12000');
  const frames = body.frames.map((f) => {
    if (!Array.isArray(f) || f.length < 2 || f.length > 8) throw bad('each frame must have 2-8 numbers');
    return f.map((n) => Math.round(num(n, 'frame value', -1e6, 1e6) * 1000) / 1000);
  });
  return {
    carId: carId(body.carId), color: color(body.color),
    lapTime: num(body.lapTime, 'lapTime', fastestLap(facts.get(trackId), rules), 7200),
    dt: num(body.dt, 'dt', 0.005, 1), frames, ...(rules > 1 ? { rules } : {}),
  };
}
