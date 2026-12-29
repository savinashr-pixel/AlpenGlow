// Career rules: rewards, unlocks, purchases, cup points. Pure functions: inputs are never modified.
// Used by the server (authoritative) and by public/js/api.js when it runs offline.
import {
  CARS, CUPS, CUP_FINISH_PLACE, CAR_TIER_STARS, DIFFICULTIES, MAX_UPGRADE_LEVEL, RELAY_LOANERS, RULES, ROAM_PAY, STARTER_CAR, TAXI_RANKS, UPGRADES,
  cupOfTrack, defaultUpgrades, getCar, getCup, getDifficulty, getMode, taxiRankFor, upgradeCost,
} from './catalog.js';
import { ACHIEVEMENTS, CLEAN_WIN_BUMPS } from './achievements.js';

export const PROFILE_VERSION = 3;
export const STARTING_CREDITS = 300;
export const MAX_CREDITS = 9_999_999;
export const MAX_STARS_PER_TRACK = 3;

/** The cap only stops gains; a balance that is already higher is never cut. */
const addCredits = (have, gain) => Math.max(have, Math.min(MAX_CREDITS, have + gain));

const COIN_VALUE = 2;
const MAX_PAID_COINS = 100;
const ALL_COINS_BONUS = 150;
const NEW_STAR_BONUS = 100;
const TIER_PAYOUT = { 1: 1, 2: 1.7, 3: 2.8, 4: 3.6 };
const REMEMBERED_RESULTS = 8;
const REMEMBERED_ROAM_RESULTS = 32;

export const CUP_POINTS = [25, 20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
export const pointsFor = (place) => CUP_POINTS[place - 1] ?? 0;

const newRoam = () => ({
  sites: {}, collectibles: [], discovered: [],
  taxi: { bestShift: 0, totalFares: 0, totalEarned: 0, shifts: 0, rank: 0 },
  lastPos: null, recentResults: [],
});

// Lifetime counters behind the achievements.
const newCareer = () => ({
  modes: [], jumps: 0, rolls: 0, padMetres: 0, driftTime: 0, cleanWins: 0, hardWins: 0, stuntWins: 0,
  expertTracks: [], legendTracks: [], footballPlayed: 0, footballWins: 0, footballGoals: 0,
  arrests: 0, copWins: 0, robberWins: 0, hardEscapes: 0,
});

export function newProfile(name, id = 'local') {
  return {
    version: PROFILE_VERSION, id, name: String(name ?? '').trim() || 'Racer', credits: STARTING_CREDITS,
    ownedCars: [STARTER_CAR], selectedCar: STARTER_CAR, colors: {},
    upgrades: { [STARTER_CAR]: defaultUpgrades() },
    trackResults: {}, cupResults: {}, cup: null, settings: {},
    stats: { races: 0, wins: 0 }, recentResults: [], roam: newRoam(),
    shortcuts: {}, achievements: {}, career: newCareer(),
  };
}

/**
 * Brings a save from any older version up to date. Adds what is missing; everything earned is kept.
 * Only a half-finished cup can change: rounds that are no longer part of it start over (see settleCup).
 */
export function normalizeProfile(saved) {
  const p = structuredClone(saved);
  const fill = (target, defaults) => { for (const [k, v] of Object.entries(defaults)) target[k] ??= v; };
  fill(p, newProfile(p.name, p.id));
  fill(p.roam, newRoam());
  fill(p.roam.taxi, newRoam().taxi);
  fill(p.career, newCareer());
  settleCup(p);
  p.version = Math.max(PROFILE_VERSION, Number(p.version) || 0);
  return p;
}

/** Drops rounds that no longer belong to the cup in progress, and sets a cup that is closed now aside until it opens. */
function settleCup(p) {
  if (p.cup) {
    const ids = getCup(p.cup.cupId)?.trackIds ?? [];
    const cut = p.cup.results.findIndex((r, i) => r.trackId !== ids[i]);
    if (cut >= 0) p.cup.results.length = cut;
    if (!p.cup.results.length) p.cup = null;
    else if (!isUnlocked(p, 'cup', p.cup.cupId)) { p.pausedCup = p.cup; p.cup = null; }
  }
  if (!p.cup && p.pausedCup && isUnlocked(p, 'cup', p.pausedCup.cupId)) { p.cup = p.pausedCup; delete p.pausedCup; }
}

export const totalStars = (profile) =>
  Object.values(profile.trackResults).reduce((sum, r) => sum + (r.stars || 0), 0);

export const cupFinished = (profile, cupId) => profile.cupResults[cupId]?.bestPos <= CUP_FINISH_PLACE;

/**
 * What a cup still waits for: {open, after:{cupId,done}|null, stars:{need,have}}; null for an unknown cup.
 * Every earlier cup must be finished, not only the last one, so no save can skip ahead. `after` names the first unfinished one.
 */
export function cupLock(profile, cupId) {
  const at = CUPS.findIndex((c) => c.id === cupId);
  if (at < 0) return null;
  const missing = CUPS.slice(0, at).find((c) => !cupFinished(profile, c.id));
  const after = missing ?? CUPS[at - 1];
  const stars = { need: CUPS[at].unlock.stars, have: totalStars(profile) };
  return { open: !missing && stars.have >= stars.need, after: after ? { cupId: after.id, done: !missing } : null, stars };
}

/**
 * kind: 'cup' | 'track' | 'car' | 'mode'. A track is open when its own cup is, or as a replay once it has been
 * raced; a replay never opens anything else. Special cars open by achievement only.
 */
export function isUnlocked(profile, kind, id) {
  switch (kind) {
    case 'cup': return !!cupLock(profile, id)?.open;
    case 'track': return Object.hasOwn(profile.trackResults, id) || !!cupLock(profile, cupOfTrack(id)?.id)?.open;
    case 'car': { const car = getCar(id); return !!car && (profile.ownedCars.includes(id) || (!car.special && totalStars(profile) >= CAR_TIER_STARS[car.tier])); }
    case 'mode': return !!getMode(id);
    default: return false;
  }
}

/** Stars still missing (0 when stars are not what is missing), null for an unknown id. For cups and tracks see cupLock too. */
export function starsNeeded(profile, kind, id) {
  const car = kind === 'car' ? getCar(id) : null;
  const need = kind === 'cup' ? getCup(id)?.unlock.stars
    : kind === 'track' ? cupOfTrack(id)?.unlock.stars
      : car?.special ? 0 : CAR_TIER_STARS[car?.tier];
  if (need === undefined) return null;
  return isUnlocked(profile, kind, id) ? 0 : Math.max(0, need - totalStars(profile));
}

/** Why this race may not count for this profile: 'locked' | 'not_owned' | null. The server and the offline page both ask. */
export function resultRefusal(profile, result) {
  if (!isUnlocked(profile, 'track', result.trackId) || (result.cupId && !isUnlocked(profile, 'cup', result.cupId))) return 'locked';
  const mayDrive = (id) => profile.ownedCars.includes(id) || (result.mode === 'relay' && RELAY_LOANERS.includes(id));
  return [result.carId, ...(result.mode === 'relay' ? result.legs ?? [] : [])].every(mayDrive) ? null : 'not_owned';
}

// Elimination ends early for everyone but the winner, so a place there counts even when `finished` is false.
const placeCounts = (r) => r.finished || r.mode === 'elimination';

export function starsFor(result) {
  if (result.mode === 'checkpoint') {
    if (!result.finished) return 0;
    const spare = result.timeLimit > 0 ? (result.timeLeft || 0) / result.timeLimit : 0;
    return spare >= 0.15 ? 3 : spare >= 0.06 ? 2 : 1;
  }
  if (!placeCounts(result) || result.mode === 'timetrial') return 0;
  if (result.mode === 'duel') return result.position === 1 ? 2 : 0;
  if (result.position === 1) return 3;
  if (result.position <= 3) return 2;
  return result.position <= 6 ? 1 : 0;
}

function placePay(result, isLapRecord) {
  const { mode, position, totalCars } = result;
  if (mode === 'timetrial') return result.finished ? 500 + (isLapRecord ? 300 : 0) : 100;
  if (mode === 'checkpoint') return result.finished ? 550 + 200 * starsFor(result) : 200;
  if (!placeCounts(result)) return 200;
  if (mode === 'duel') return position === 1 ? 1000 : 400;
  const ahead = totalCars > 1 ? (totalCars - position) / (totalCars - 1) : 1;
  return 580 + 480 * Math.pow(ahead, 1.5) + ([200, 120, 60][position - 1] ?? 0);
}

/** A Frostbite round can be over in seconds, so a short one pays only part. */
const lengthShare = ({ mode, totalTime }) => (mode === 'virus' ? Math.min(1, Math.max(0.35, totalTime / 100)) : 1);

const PRIZE_SHARE = [1, 0.6, 0.4, 0.2, 0.2, 0.2];
const prizeShare = (place) => PRIZE_SHARE[place - 1] ?? 0.08;

/**
 * Cup table from race results, best first: [{name, carId, isPlayer, points, wins, place}].
 * Each result needs `standings`; without it, anonymous rivals fill the other places.
 */
export function cupStandings(results) {
  const table = new Map();
  for (const r of results) {
    const field = r.standings?.length ? r.standings
      : Array.from({ length: r.totalCars ?? 20 }, (_, i) => (i + 1 === r.position
        ? { name: 'You', carId: r.carId, isPlayer: true, place: i + 1 }
        : { name: `Rival ${i + 1 > r.position ? i : i + 1}`, carId: null, isPlayer: false, place: i + 1 }));
    for (const e of field) {
      const key = e.isPlayer ? '\0player' : e.name;
      const row = table.get(key) ?? { name: e.name, carId: e.carId ?? null, isPlayer: !!e.isPlayer, points: 0, wins: 0, best: Infinity };
      row.points += pointsFor(e.place);
      if (e.place === 1) row.wins += 1;
      row.best = Math.min(row.best, e.place);
      table.set(key, row);
    }
  }
  return [...table.values()]
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.best - b.best || b.isPlayer - a.isPlayer || (a.name < b.name ? -1 : 1))
    .map(({ best, ...row }, i) => ({ ...row, place: i + 1 }));
}

/** Records a cup race. Returns null if it is out of order, else the progress and, after the last race, the prize. */
function advanceCup(profile, result) {
  const cup = getCup(result.cupId);
  if (!cup || !isUnlocked(profile, 'cup', cup.id)) return null;
  let done = profile.cup?.cupId === cup.id ? profile.cup.results : [];
  if (result.trackId !== cup.trackIds[done.length]) {
    if (result.trackId !== cup.trackIds[0]) return null;
    done = []; // started the cup again
  }
  if (![cup.modes[done.length], 'championship'].includes(result.mode)) return null;
  const { trackId, position, totalCars, carId, standings } = result;
  const results = [...done, { trackId, position, totalCars, carId, ...(standings ? { standings } : {}) }];
  const table = cupStandings(results);
  const cupPlace = table.find((r) => r.isPlayer).place;
  const complete = results.length === cup.trackIds.length;
  let prize = 0;
  if (complete) {
    // First finish pays in full; later ones pay the improvement, or a quarter of the prize if that is more.
    const before = profile.cupResults[cup.id];
    const full = cup.prize * prizeShare(cupPlace);
    prize = Math.round(before ? Math.max(full - cup.prize * prizeShare(before.bestPos), full * 0.25) : full);
  }
  return { cupId: cup.id, position: cupPlace, complete, prize, racesDone: results.length, racesTotal: cup.trackIds.length, standings: table, results };
}

/** Adds one race to the lifetime counters behind the achievements. */
function countRace(profile, result, won) {
  const { career, shortcuts } = profile;
  const feats = result.feats ?? {};
  const add = (list, id) => { if (!list.includes(id)) list.push(id); };
  if (placeCounts(result)) add(career.modes, result.mode);
  for (const k of ['jumps', 'rolls', 'padMetres', 'driftTime']) career[k] = Math.round((career[k] + (feats[k] || 0)) * 10) / 10;
  for (const id of result.shortcuts ?? []) add(shortcuts[result.trackId] ??= [], id);
  if (!won || result.totalCars < 6) return;
  const level = DIFFICULTIES.findIndex((d) => d.id === result.difficulty);
  const from = (id) => level >= DIFFICULTIES.findIndex((d) => d.id === id);
  if (feats.bumps !== null && feats.bumps <= CLEAN_WIN_BUMPS && result.totalCars >= 8) career.cleanWins += 1;
  if (from('hard')) career.hardWins += 1;
  if (from('hard') && result.mode === 'stunt') career.stuntWins += 1;
  if (from('expert')) add(career.expertTracks, result.trackId);
  if (from('legend')) add(career.legendTracks, result.trackId);
}

/** Hands out every achievement that is reached and not yet given. Changes `profile`; returns {credits, unlocks}. */
function grantAchievements(profile) {
  const out = { credits: 0, unlocks: [] };
  for (const a of ACHIEVEMENTS) {
    if (Object.hasOwn(profile.achievements, a.id) || !a.progress(profile).done) continue;
    profile.achievements[a.id] = { race: profile.stats.races };
    out.unlocks.push({ kind: 'achievement', id: a.id, name: a.name });
    out.credits += a.reward.credits ?? 0;
    const { carId } = a.reward;
    if (carId && !profile.ownedCars.includes(carId)) {
      profile.ownedCars.push(carId);
      profile.upgrades[carId] = defaultUpgrades();
      out.unlocks.push({ kind: 'car', id: carId, name: getCar(carId).name });
    }
  }
  return out;
}

const lower = (a, b) => (b > 0 && (a == null || b < a) ? b : a ?? null);

/**
 * The best times of a track: {bestLap, bestTime} under the speed limit, and `before` = {bestLap, bestTime} | null from the time without it.
 * In a save, an entry with `rules` holds the new times, with the old ones in `before`; an entry without it is all from before.
 */
export function trackBests(profile, trackId) {
  const { bestLap = null, bestTime = null, rules, before = null } = profile.trackResults[trackId] ?? {};
  const old = rules === RULES ? before : { bestLap, bestTime };
  return { ...(rules === RULES ? { bestLap, bestTime } : { bestLap: null, bestTime: null }), before: old?.bestLap || old?.bestTime ? old : null };
}

/** The same for an activity in Valmora: {best, before}, either may be null. */
export function siteBests(profile, id) {
  const { best = null, rules, bestBefore = null } = profile.roam?.sites?.[id] ?? {};
  return rules === RULES ? { best, before: bestBefore } : { best: null, before: best };
}

/** `result` must already be validated (the server does this). Repeating a resultId returns the first rewards again. */
export function applyRaceResult(saved, result) {
  const profile = normalizeProfile(saved);
  const seen = result.resultId && profile.recentResults?.find((r) => r.id === result.resultId);
  if (seen) return { profile, rewards: { ...structuredClone(seen.rewards), duplicate: true } };

  // A race on a track that is still closed changes nothing, whoever calls this.
  if (resultRefusal(profile, result) === 'locked') {
    return { profile, rewards: { credits: 0, stars: 0, newStars: 0, unlocks: [], breakdown: { race: 0, coins: 0, stars: 0, cup: 0, achievements: 0 }, isLapRecord: false, cup: null, refused: 'locked' } };
  }

  const next = structuredClone(profile);
  const rec = { bestPos: null, bestLap: null, bestTime: null, stars: 0, coins: 0, ...profile.trackResults[result.trackId] };
  const mode = getMode(result.mode);
  const lapCounts = result.mode !== 'virus'; // frozen cars get a boost there
  if (result.rules === RULES && rec.rules !== RULES) { // the first race under the speed limit: the old times step aside, unchanged
    const { bestLap, bestTime } = rec;
    if (bestLap != null || bestTime != null) rec.before = { bestLap, bestTime };
    Object.assign(rec, { bestLap: null, bestTime: null, rules: RULES });
  }
  // A result from before the limit, sent late by an open page, goes to the old times.
  const times = rec.rules === RULES && result.rules !== RULES ? (rec.before = { bestLap: null, bestTime: null, ...rec.before }) : rec;
  const isLapRecord = lapCounts && result.bestLap > 0 && (times.bestLap == null || result.bestLap < times.bestLap);
  const stars = starsFor(result);
  const newStars = Math.max(0, stars - rec.stars);

  // Duels and solo races have no full field, so their place is not a track placing.
  const placed = placeCounts(result) && !mode.rules.solo;
  if (placed && result.mode !== 'duel') rec.bestPos = lower(rec.bestPos, result.position);
  if (lapCounts) times.bestLap = lower(times.bestLap, result.bestLap);
  // Total times only compare at the track's standard lap count.
  if (result.finished && mode.rules.lapsMul === 1) times.bestTime = lower(times.bestTime, result.totalTime);
  rec.stars = Math.max(rec.stars, stars);
  rec.coins = Math.max(rec.coins, result.coins || 0);
  next.trackResults[result.trackId] = rec;
  const won = placed && result.position === 1;
  next.stats = { races: (profile.stats?.races ?? 0) + 1, wins: (profile.stats?.wins ?? 0) + (won ? 1 : 0) };
  countRace(next, result, won);

  const step = result.cupId ? advanceCup(profile, result) : null;
  const { tier } = cupOfTrack(result.trackId);
  const breakdown = {
    race: Math.round(placePay(result, isLapRecord) * lengthShare(result) * TIER_PAYOUT[tier] * mode.rules.payout * getDifficulty(result.difficulty).payout),
    coins: Math.min(MAX_PAID_COINS, result.coins || 0) * COIN_VALUE + (result.allCoins ? ALL_COINS_BONUS : 0),
    stars: newStars * NEW_STAR_BONUS,
    cup: step?.prize ?? 0,
  };

  let cup = null;
  if (step) {
    const { results, ...outcome } = step;
    cup = outcome;
    next.cup = step.complete ? null : { cupId: step.cupId, results };
    if (step.complete) {
      const before = profile.cupResults[step.cupId];
      next.cupResults[step.cupId] = { bestPos: lower(before?.bestPos, step.position), completed: (before?.completed ?? 0) + 1 };
    }
  }

  settleCup(next); // a cup that opened just now may have rounds waiting
  const granted = grantAchievements(next);
  breakdown.achievements = granted.credits;
  const credits = Object.values(breakdown).reduce((a, b) => a + b, 0);
  next.credits = addCredits(profile.credits, credits);

  const unlocks = [];
  const opened = (kind, item) => {
    if (!isUnlocked(profile, kind, item.id) && isUnlocked(next, kind, item.id)) unlocks.push({ kind, id: item.id, name: item.name ?? null });
  };
  CUPS.forEach((c) => opened('cup', c));
  CUPS.flatMap((c) => c.trackIds).forEach((id) => opened('track', { id }));
  CARS.filter((c) => !c.special).forEach((c) => opened('car', c));
  unlocks.push(...granted.unlocks);

  const rewards = { credits, stars, newStars, unlocks, breakdown, isLapRecord, cup };
  if (result.resultId) {
    next.recentResults = [...(next.recentResults ?? []), { id: result.resultId, rewards: structuredClone(rewards) }].slice(-REMEMBERED_RESULTS);
  }
  return { profile: next, rewards };
}

export function buyCar(profile, carId) {
  const car = getCar(carId);
  const fail = (error) => ({ ok: false, profile, error });
  if (!car) return fail('unknown_item');
  if (profile.ownedCars.includes(carId)) return fail('already_owned');
  if (car.special) return fail('not_for_sale');
  if (!isUnlocked(profile, 'car', carId)) return fail('locked');
  if (profile.credits < car.price) return fail('not_enough_credits');
  const next = structuredClone(profile);
  next.credits -= car.price;
  next.ownedCars.push(carId);
  next.upgrades[carId] = defaultUpgrades();
  next.selectedCar = carId;
  return { ok: true, profile: next };
}

export function buyUpgrade(profile, carId, kind) {
  const fail = (error) => ({ ok: false, profile, error });
  if (!getCar(carId) || !Object.hasOwn(UPGRADES, kind)) return fail('unknown_item');
  if (!profile.ownedCars.includes(carId)) return fail('not_owned');
  const level = profile.upgrades[carId]?.[kind] ?? 0;
  if (level >= MAX_UPGRADE_LEVEL) return fail('max_level');
  const cost = upgradeCost(carId, kind, level + 1);
  if (profile.credits < cost) return fail('not_enough_credits');
  const next = structuredClone(profile);
  next.credits -= cost;
  next.upgrades[carId] = { ...defaultUpgrades(), ...next.upgrades[carId], [kind]: level + 1 };
  return { ok: true, profile: next };
}

/** Stars earned at free-roam activities. Kept apart from career stars: they do not unlock cups, tracks or cars. */
export const roamStars = (profile) => Object.values(profile.roam?.sites ?? {}).reduce((sum, r) => sum + (r.stars || 0), 0);

/** Credits for a shift before the rank bonus. */
function shiftPay(score, shiftTime) {
  const { rate, maxPerSecond, softCap, maxPerShift } = ROAM_PAY.taxi;
  const base = Math.min(score * rate, shiftTime * maxPerSecond);
  return Math.round(Math.min(maxPerShift, base > softCap ? softCap + (base - softCap) / 2 : base));
}

/** Pay for a football match; also counts it. */
function footballPay({ goalsFor, goalsAgainst, size, difficulty }, career) {
  const { win, goal, maxGoals, draw, loss, maxPerMatch } = ROAM_PAY.football;
  const won = goalsFor > goalsAgainst;
  career.footballPlayed += 1;
  career.footballGoals += goalsFor;
  if (won) career.footballWins += 1;
  const share = won ? 1 : goalsFor === goalsAgainst ? draw : loss;
  return Math.min(maxPerMatch, Math.round((win[size] * share + Math.min(maxGoals, goalsFor) * goal) * getDifficulty(difficulty).payout));
}

/** True when the player's side won: every car caught, or still free at the end. */
export const pursuitWon = ({ side, caught, total, escaped }) => (side === 'cop' ? caught >= total : !!escaped);

/** Pay for a round of cops and robbers; also counts it. The time cap keeps very short rounds from paying. */
function pursuitPay(details, career) {
  const { side, caught, total, timeLeft, duration, difficulty } = details;
  const { win, perCar, lossShare, maxPerSecond, maxPerRound } = ROAM_PAY.pursuit;
  const won = pursuitWon(details);
  const hard = DIFFICULTIES.findIndex((d) => d.id === difficulty) >= DIFFICULTIES.findIndex((d) => d.id === 'hard');
  if (side === 'cop') career.arrests += caught;
  if (won) career[side === 'cop' ? 'copWins' : 'robberWins'] += 1;
  if (won && side === 'robber' && hard) career.hardEscapes += 1;
  const done = side === 'cop' ? caught / total : duration / Math.max(1, duration + timeLeft);
  const share = won ? 1 : lossShare * Math.min(1, done);
  const { payout } = getDifficulty(difficulty);
  return Math.min(maxPerRound, Math.round(Math.min((win + perCar * total) * share, duration * maxPerSecond) * payout));
}

/**
 * RoamResult = {type, id, score, stars, details, resultId}; the server validates it before it gets here.
 * football: score = own goals, details {goalsFor, goalsAgainst, size, difficulty}. jump: details.roll marks a barrel-roll ramp.
 * pursuit: details {side:'cop'|'robber', caught, total, timeLeft, duration, escaped, difficulty}.
 * score: speedtrap m/s, driftzone points, jump metres, race seconds (lower is better), taxi money on the meter.
 * details used: race {position}, taxi {shiftTime, fares}. Discovery ids start with 'road:', 'place:', 'secret:' or 'region:'.
 */
export function applyRoamResult(saved, result) {
  const profile = normalizeProfile(saved);
  const seen = result.resultId && profile.roam.recentResults.find((r) => r.id === result.resultId);
  if (seen) return { profile, rewards: { ...structuredClone(seen.rewards), duplicate: true } };

  const { roam } = profile;
  const { type } = result;
  // A chase started without a police station or hide-out still keeps the two sides apart.
  const id = result.id === 'pursuit' ? `pursuit-${result.details.side}` : result.id;
  const pay = ROAM_PAY;
  const breakdown = { activity: 0, stars: 0, bonus: 0, achievements: 0 };
  const rewards = { credits: 0, stars: 0, newStars: 0, isBest: false, alreadyClaimed: false, unlocks: [], breakdown, taxi: null };

  if (type === 'collectible' || type === 'discover') {
    const list = type === 'collectible' ? roam.collectibles : roam.discovered;
    if (list.includes(id)) rewards.alreadyClaimed = true;
    else {
      list.push(id);
      if (type === 'discover') breakdown.activity = pay.discover[id.split(':')[0]] ?? 0;
      else {
        breakdown.activity = pay.collectible;
        if (list.length % pay.collectibleSetSize === 0) breakdown.bonus = pay.collectibleSet;
      }
    }
  } else if (type === 'taxi') {
    const { shiftTime = 0, fares = 0 } = result.details ?? {};
    const { taxi } = roam;
    const score = Math.round(result.score);
    const oldRank = taxi.rank;
    breakdown.activity = shiftPay(score, shiftTime);
    breakdown.bonus = Math.round(breakdown.activity * TAXI_RANKS[oldRank].bonus); // the rank held during the shift
    rewards.stars = result.stars || 0;
    rewards.isBest = score > taxi.bestShift;
    taxi.bestShift = Math.max(taxi.bestShift, score);
    taxi.totalFares += fares;
    taxi.totalEarned += score;
    taxi.shifts += 1;
    taxi.rank = Math.max(oldRank, taxiRankFor(taxi.totalFares));
    for (let i = oldRank + 1; i <= taxi.rank; i++) rewards.unlocks.push({ kind: 'taxiRank', id: TAXI_RANKS[i].id, name: TAXI_RANKS[i].name });
    rewards.taxi = { score, bestShift: taxi.bestShift, rank: taxi.rank, rankUp: taxi.rank > oldRank, totalFares: taxi.totalFares };
  } else {
    const isRace = type === 'race';
    const old = Object.hasOwn(roam.sites, id) ? roam.sites[id] : { stars: 0, best: null };
    const stars = result.stars || 0;
    rewards.stars = stars;
    rewards.newStars = Math.max(0, stars - old.stars);
    const limited = result.rules === RULES;
    // The same split as for lap times: best and rules belong together, bestBefore is from the time without the speed limit.
    const site = { ...old };
    if (limited && site.rules !== RULES) { if (site.best != null) site.bestBefore = site.best; Object.assign(site, { best: null, rules: RULES }); }
    const key = site.rules === RULES && !limited ? 'bestBefore' : 'best';
    rewards.isBest = site[key] == null || (isRace ? result.score < site[key] : result.score > site[key]);
    breakdown.stars = rewards.newStars * pay.star;
    if (isRace) {
      const share = pay.race.share[(result.details?.position ?? 99) - 1] ?? pay.race.otherShare;
      const again = old.best == null ? 1 : pay.race.repeatShare;
      breakdown.activity = Math.round(Math.min(result.score, pay.race.maxSeconds) * pay.race.perSecond * share * again);
    } else if (type === 'football') breakdown.activity = footballPay(result.details, profile.career);
    else if (type === 'pursuit') breakdown.activity = pursuitPay(result.details, profile.career);
    else if (!rewards.newStars) breakdown.activity = pay.repeat;
    if (type === 'jump' && result.details?.roll && stars) profile.career.rolls += 1;
    if (rewards.isBest) site[key] = result.score;
    roam.sites[id] = { ...site, stars: Math.max(old.stars, stars) };
  }

  const granted = grantAchievements(profile);
  breakdown.achievements = granted.credits;
  rewards.unlocks.push(...granted.unlocks);
  rewards.credits = Object.values(breakdown).reduce((a, b) => a + b, 0);
  profile.credits = addCredits(profile.credits, rewards.credits);
  if (result.resultId) {
    roam.recentResults = [...roam.recentResults, { id: result.resultId, rewards: structuredClone(rewards) }].slice(-REMEMBERED_ROAM_RESULTS);
  }
  return { profile, rewards };
}
