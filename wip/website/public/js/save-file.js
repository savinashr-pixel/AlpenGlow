// Reading a save that came from outside (an imported file). Nothing in it is trusted: a fresh profile is built and only
// known fields with sensible values are copied into it, so a damaged or edited file can never break the game.
import { newProfile, normalizeProfile, MAX_CREDITS } from '/shared/progression.js';
import { CARS, CUPS, MODES, UPGRADES, MAX_UPGRADE_LEVEL, getDifficulty } from '/shared/catalog.js';
import { ACHIEVEMENTS } from '/shared/achievements.js';
import { TRACKS } from '/shared/tracks.js';

export const SAVE_TAG = 'alpenglow-gp-save', MAX_FILE = 8e6;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), obj = (v) => (isObj(v) ? v : {}), arr = (v) => (Array.isArray(v) ? v : []);
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const int = (v, lo, hi, d = 0) => Math.round(num(v, lo, hi, d));
const time = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 7200 ? v : null);
const id = (v) => typeof v === 'string' && /^[\w:.-]{1,64}$/.test(v);
const uniq = (list, ok) => [...new Set(arr(list).filter(ok))];
const pick = (o, ok, fn) => Object.fromEntries(Object.entries(obj(o)).filter(([k]) => ok(k)).slice(0, 2000).map(([k, v]) => [k, fn(v, k)]));
const CAR = new Set(CARS.map((c) => c.id)), TRACK = new Set(TRACKS.map((t) => t.id)), CUP = new Set(CUPS.map((c) => c.id)), MODE = new Set(MODES.map((m) => m.id)), GOT = new Set(ACHIEVEMENTS.map((a) => a.id));
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v), text = (v, n) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{M}\p{N} _.'’-]/gu, '').slice(0, n) : '');
const placed = (v) => { const p = int(v, 1, 30, 0); return p || null; };

export const cleanSettings = (s) => {
  const out = pick(s, (k) => /^[a-zA-Z]{1,24}$/.test(k), (v, k) => (['string', 'number', 'boolean'].includes(typeof v) && String(v).length <= 200 ? v : k === 'keys' && isObj(v) ? pick(v, (a) => /^[a-zA-Z]{1,24}$/.test(a), (c) => (typeof c === 'string' && /^[\w,]{0,80}$/.test(c) ? c : '')) : null));
  for (const k of ['master', 'music', 'sfx']) if (k in out) out[k] = num(out[k], 0, 1, 0.7);
  if (out.difficulty && !getDifficulty(out.difficulty)) delete out.difficulty;
  for (const k in out) if (out[k] === null && k !== 'keys') delete out[k];
  return out;
};
const standings = (list) => arr(list).slice(0, 30).filter(isObj).map((x) => ({ name: text(x.name, 24) || 'Rival', carId: CAR.has(x.carId) ? x.carId : null, isPlayer: x.isPlayer === true, place: int(x.place, 1, 30, 30) }));
const cupRun = (c) => (isObj(c) && CUP.has(c.cupId) ? { cupId: c.cupId, results: arr(c.results).slice(0, 5).filter((r) => isObj(r) && TRACK.has(r.trackId)).map((r) => ({ trackId: r.trackId, position: int(r.position, 1, 30, 20), totalCars: int(r.totalCars, 1, 30, 20), carId: CAR.has(r.carId) ? r.carId : CARS[0].id, ...(Array.isArray(r.standings) ? { standings: standings(r.standings) } : {}) })) } : null);
const times = (r) => ({ bestLap: time(r.bestLap), bestTime: time(r.bestTime) });

/** A complete, safe profile made from whatever `raw` holds, or null when it is not a profile at all. */
export function cleanProfile(raw, newId = 'web') {
  if (!isObj(raw) || typeof raw.name !== 'string' || !isObj(raw.trackResults) || !Array.isArray(raw.ownedCars)) return null;
  const p = newProfile(text(raw.name, 20).trim() || 'Racer', newId), roam = obj(raw.roam), taxi = obj(roam.taxi), career = obj(raw.career);
  p.version = int(raw.version, 1, 99, 1);
  p.credits = int(raw.credits, 0, MAX_CREDITS, p.credits);
  p.ownedCars = uniq([...p.ownedCars, ...raw.ownedCars], (c) => CAR.has(c));
  p.selectedCar = p.ownedCars.includes(raw.selectedCar) ? raw.selectedCar : p.ownedCars[0];
  p.colors = Object.fromEntries(Object.entries(obj(raw.colors)).filter(([k, v]) => CAR.has(k) && hex(v)));
  p.upgrades = Object.fromEntries(p.ownedCars.map((c) => [c, Object.fromEntries(Object.keys(UPGRADES).map((u) => [u, int(obj(obj(raw.upgrades)[c])[u], 0, MAX_UPGRADE_LEVEL)]))]));
  p.trackResults = pick(raw.trackResults, (k) => TRACK.has(k), (v) => { const r = obj(v); return { bestPos: placed(r.bestPos), ...times(r), stars: int(r.stars, 0, 3), coins: int(r.coins, 0, 1e5), ...(r.rules === 2 ? { rules: 2 } : {}), ...(isObj(r.before) ? { before: times(r.before) } : {}) }; });
  p.cupResults = pick(raw.cupResults, (k) => CUP.has(k), (v) => { const c = typeof v === 'number' ? { bestPos: v, completed: 1 } : obj(v); return { bestPos: placed(c.bestPos) ?? 30, completed: int(c.completed, 0, 1e6, 1) }; });
  p.cup = cupRun(raw.cup); if (isObj(raw.pausedCup)) { const q = cupRun(raw.pausedCup); if (q) p.pausedCup = q; }
  p.settings = cleanSettings(raw.settings);
  p.stats = { races: int(obj(raw.stats).races, 0, 1e7), wins: int(obj(raw.stats).wins, 0, 1e7) };
  p.shortcuts = pick(raw.shortcuts, (k) => TRACK.has(k), (v) => uniq(v, id).slice(0, 20));
  p.achievements = pick(raw.achievements, (k) => GOT.has(k), (v) => pick(v, (k) => /^\w{1,20}$/.test(k), (n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0)));
  for (const k in p.career) p.career[k] = Array.isArray(p.career[k]) ? uniq(career[k], (x) => (k === 'modes' ? MODE : TRACK).has(x)) : num(career[k], 0, 1e9);
  p.roam.sites = pick(roam.sites, id, (v) => { const s = obj(v), n = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null); return { stars: int(s.stars, 0, 3), best: n(s.best), ...(s.rules === 2 ? { rules: 2 } : {}), ...(n(s.bestBefore) != null ? { bestBefore: s.bestBefore } : {}) }; });
  p.roam.collectibles = uniq(roam.collectibles, id).slice(0, 500); p.roam.discovered = uniq(roam.discovered, id).slice(0, 2000);
  for (const k in p.roam.taxi) p.roam.taxi[k] = num(taxi[k], 0, 1e9);
  p.roam.taxi.rank = int(taxi.rank, 0, 5);
  const at = obj(roam.lastPos); if (['x', 'z'].every((k) => typeof at[k] === 'number' && Math.abs(at[k]) < 2e4)) p.roam.lastPos = { x: at.x, z: at.z, heading: num(at.heading, -1e4, 1e4) };
  return normalizeProfile(p);
}
export const cleanBoard = (list) => arr(list).filter((e) => isObj(e) && (e.trackId === 'taxi' ? Number.isFinite(e.score) : TRACK.has(e.trackId) && MODE.has(e.mode) && time(e.bestLap))).slice(-800).map((e) => ({
  trackId: e.trackId, name: text(e.name, 20) || 'Racer', isYou: true, ...(e.trackId === 'taxi' ? { score: num(e.score, 0, 1e7), fares: int(e.fares, 0, 1e4) } : { mode: e.mode, rules: e.rules === 2 ? 2 : 1, carId: CAR.has(e.carId) ? e.carId : CARS[0].id, bestLap: e.bestLap, totalTime: time(e.totalTime), ...(Number.isFinite(e.score) ? { score: num(e.score, 0, 1e7) } : {}) }),
}));
export function cleanGhost(g) {
  if (!isObj(g) || !CAR.has(g.carId) || !hex(g.color) || !time(g.lapTime) || !(g.dt >= 0.005 && g.dt <= 1) || !Array.isArray(g.frames) || g.frames.length < 3 || g.frames.length > 12000) return null;
  const ok = g.frames.every((f) => Array.isArray(f) && f.length >= 3 && f.length <= 8 && f.every((n) => typeof n === 'number' && Math.abs(n) < 1e6));
  return ok ? { carId: g.carId, color: g.color, lapTime: g.lapTime, dt: g.dt, frames: g.frames } : null;
}
/** text of a save file -> {profile, board, ghosts} or {error} in words a player can use. */
export function readSaveFile(txt) {
  if (typeof txt !== 'string' || txt.length > MAX_FILE) return { error: 'That file is too large to be a save.' };
  let raw; try { raw = JSON.parse(txt); } catch { return { error: 'That file is not a save from this game.' }; }
  if (!isObj(raw) || raw.game !== SAVE_TAG) return { error: 'That file is not a save from this game.' };
  if (raw.format !== 1) return { error: 'That save was made by a newer version of the game.' };
  const profile = cleanProfile(raw.profile); if (!profile) return { error: 'The save is damaged and could not be read.' };
  const ghosts = {}; for (const [t, g] of Object.entries(obj(raw.ghosts))) { const c = TRACK.has(t) && cleanGhost(g); if (c) ghosts[t] = c; }
  return { profile, board: cleanBoard(raw.board), ghosts };
}
