// Game catalogue: cars, upgrades, modes, cups, difficulties. Pure data and pure helpers; runs in Node and the browser.
// All car names are invented for this game.

const car = (id, name, tagline, tier, price, body, [topSpeed, accel, handling, grip, nitro, fuel], colors) =>
  ({ id, name, tagline, tier, price, body, stats: { topSpeed, accel, handling, grip, nitro, fuel }, colors });

const special = (id, name, tagline, tier, body, stats, achievementId, skill, colors) =>
  ({ ...car(id, name, tagline, tier, 0, body, stats, colors), special: true, achievementId, skill });

//                                                                 top  acc  hand  grip nitro fuel
export const CARS = [
  car('nibbin', 'Nibbin', 'Small car, big grin', 1, 0, 'hatch', [53.5, 16, 0.62, 0.58, 2.2, 48],
    ['#ff5a36', '#ffd23f', '#3ec9ff', '#f4f7ff', '#5b3df5']),
  car('tarnhopper', 'Tarnhopper', 'Finds grip where there is none', 1, 4500, 'rally', [54.5, 17, 0.66, 0.72, 2.2, 52],
    ['#2fbf71', '#f4f7ff', '#ff8a1f', '#1f4fd8', '#e6305a']),
  car('larkaby', 'Larkaby', 'Room for the band and the drums', 1, 5000, 'van', [53, 16.5, 0.56, 0.66, 2.6, 66],
    ['#1c8f8a', '#f4f7ff', '#ff8a1f', '#ff4f8b', '#1f4fd8']),
  car('marmocab', 'Marmocab', 'Meter running, doors open', 1, 5500, 'cab', [54, 17, 0.64, 0.62, 2.3, 60],
    ['#ffb01f', '#f4f7ff', '#5b3df5', '#2fbf71', '#22264f']),
  car('velisk', 'Velisk', 'Light feet, sharp nose', 1, 6000, 'coupe', [55.5, 17.5, 0.72, 0.6, 2.4, 50],
    ['#3ec9ff', '#ff4f8b', '#ffd23f', '#22264f', '#f4f7ff']),
  car('skitterin', 'Skitterin', 'No doors, no roof, no worries', 1, 7000, 'buggy', [55, 18.5, 0.7, 0.7, 2.3, 46],
    ['#ff8a1f', '#2fbf71', '#ffd23f', '#3ec9ff', '#22264f']),
  car('brackenby', 'Brackenby', 'Takes the hill the short way', 2, 10500, 'suv', [57.1, 18.5, 0.62, 0.82, 2.5, 70],
    ['#2fbf71', '#f4f7ff', '#22264f', '#ff5a36', '#ffb01f']),
  car('drifthorn', 'Drifthorn', 'Born sideways on fresh snow', 2, 11000, 'notch', [57.6, 19, 0.74, 0.78, 2.5, 58],
    ['#1f4fd8', '#ffb01f', '#e6305a', '#f4f7ff', '#2fbf71']),
  car('timberoy', 'Timberoy', 'Hauls logs, and itself', 2, 12000, 'pickup', [58.6, 20.5, 0.56, 0.74, 2.7, 72],
    ['#c41e4a', '#1f4fd8', '#ffb01f', '#6f7a94', '#f4f7ff']),
  car('bouldrun', 'Bouldrun', 'Subtle as a rockslide', 2, 12500, 'muscle', [60.2, 21, 0.5, 0.56, 2.8, 64],
    ['#e6305a', '#22264f', '#ff8a1f', '#6f7a94', '#2fbf71']),
  car('lumeveer', 'Lumeveer', 'Chases the last light home', 2, 14500, 'estate', [59.1, 20, 0.78, 0.68, 2.6, 56],
    ['#ff8a1f', '#5b3df5', '#3ec9ff', '#f4f7ff', '#ff4f8b']),
  car('solarkin', 'Solarkin', 'Roof down, whatever the weather', 2, 15500, 'roadster', [59.7, 20.5, 0.82, 0.66, 2.6, 52],
    ['#ffd23f', '#e6305a', '#3ec9ff', '#f4f7ff', '#1c8f8a']),
  car('halcyra', 'Halcyra', 'A whole continent before dinner', 3, 25000, 'gt', [62.7, 21.5, 0.76, 0.76, 2.9, 72],
    ['#5b3df5', '#f4f7ff', '#c41e4a', '#1c8f8a', '#ffb01f']),
  car('dunestrel', 'Dunestrel', 'Lands first, asks later', 3, 26500, 'dune', [61.2, 23.5, 0.8, 0.82, 3, 60],
    ['#ffb01f', '#ff5a36', '#3ec9ff', '#22264f', '#f4f7ff']),
  car('fjellwyn', 'Fjellwyn', 'Calm hands, cold air', 3, 28500, 'tourer', [61.7, 22, 0.84, 0.86, 2.8, 68],
    ['#1c8f8a', '#f4f7ff', '#1f4fd8', '#ff5a36', '#22264f']),
  car('granmoor', 'Granmoor', 'A mountain lodge with launch control', 3, 30000, 'lodge', [63.3, 22.5, 0.7, 0.88, 2.9, 80],
    ['#22264f', '#1c8f8a', '#f4f7ff', '#c41e4a', '#ffb01f']),
  car('cindermaw', 'Cindermaw', 'Eats straights whole', 3, 32000, 'blower', [65.3, 24, 0.6, 0.64, 3.2, 74],
    ['#22264f', '#ff5a36', '#ffd23f', '#c41e4a', '#6f7a94']),
  car('liorelle', 'Liorelle', 'Every corner is a love letter', 3, 34500, 'speedster', [63.8, 23, 0.88, 0.76, 3, 62],
    ['#ff4f8b', '#f4f7ff', '#5b3df5', '#ffd23f', '#1c8f8a']),
  car('thundrake', 'Thundrake', 'Weather warning on wheels', 4, 45000, 'hauler', [66.3, 25, 0.72, 0.86, 3.3, 82],
    ['#5b3df5', '#22264f', '#ff5a36', '#ffd23f', '#f4f7ff']),
  car('quillonix', 'Quillonix', 'Folded from a single line', 4, 49000, 'wedge', [66.9, 24.5, 0.84, 0.8, 3.2, 74],
    ['#ffd23f', '#ff4f8b', '#3ec9ff', '#f4f7ff', '#22264f']),
  car('zephyrane', 'Zephyrane', 'The wind asks it for tips', 4, 58000, 'finback', [68.4, 25, 0.86, 0.78, 3.5, 76],
    ['#ff4f8b', '#3ec9ff', '#5b3df5', '#ff8a1f', '#f4f7ff']),
  car('obsidyne', 'Obsidyne', 'Quiet until it is not', 4, 66000, 'stealth', [68.9, 25, 0.9, 0.84, 3.4, 76],
    ['#22264f', '#c41e4a', '#1c8f8a', '#f4f7ff', '#ff8a1f']),
  car('aurenzen', 'Aurenzen', 'First to see the sunrise', 4, 78000, 'proto', [69.4, 26, 0.94, 0.92, 3.6, 82],
    ['#f4f7ff', '#ff5a36', '#22264f', '#ffb01f', '#2fbf71']),
  car('halovex', 'Halovex', 'Bends light, then the road', 4, 96000, 'halo', [69.4, 26, 0.96, 0.95, 3.8, 84],
    ['#3ec9ff', '#f4f7ff', '#ff4f8b', '#ffd23f', '#5b3df5']),

  // Special cars: never for sale, each earned with one achievement (shared/achievements.js), easiest first.
  // Physics carries out the skills; they are switched off in time trials.
  special('firnwolf', 'Firnwolf', 'Knows every way that is not a road', 2, 'firn', [59.1, 20.5, 0.76, 0.86, 2.8, 70], 'pathless',
    { id: 'trailborn', name: 'Trailborn', desc: 'Loses no speed off the road', value: 1 }, ['#f4f7ff', '#ff5a36', '#1f4fd8', '#2fbf71', '#22264f']),
  special('bulwarrick', 'Bulwarrick', 'Excuse it, please', 3, 'shell', [62.7, 22, 0.76, 0.84, 3, 80], 'untouched',
    { id: 'shield', name: 'Bumper Shell', desc: 'Shrugs off the first hard bump of every race', value: 1 }, ['#ff8a1f', '#22264f', '#2fbf71', '#f4f7ff', '#c41e4a']),
  special('slipsilver', 'Slipsilver', 'Always just behind you, until it is not', 3, 'stream', [65.3, 23.5, 0.84, 0.82, 3.2, 76], 'hard-ten',
    { id: 'slipstream', name: 'Long Draft', desc: 'Slipstreams pull half as hard again', value: 1.5 }, ['#f4f7ff', '#3ec9ff', '#6f7a94', '#ff4f8b', '#22264f']),
  special('cometine', 'Cometine', 'Tomorrow, as they drew it long ago', 4, 'comet', [67.9, 25, 0.86, 0.86, 3.5, 80], 'expert-eight',
    { id: 'padrush', name: 'Pad Rush', desc: 'Nitro pads fill the bar half as fast again', value: 1.5 }, ['#e6305a', '#ffd23f', '#3ec9ff', '#f4f7ff', '#5b3df5']),
  special('mantelune', 'Mantelune', 'Treats the ground as a suggestion', 4, 'manta', [68.9, 25.5, 0.93, 0.91, 3.7, 82], 'corkscrew',
    { id: 'airtime', name: 'Wingspan', desc: 'More control in the air and softer landings', value: 1.6 }, ['#5b3df5', '#1c8f8a', '#ff4f8b', '#f4f7ff', '#22264f']),
  special('aurelion', 'Aurelion', 'The last light, and the fastest', 4, 'crown', [69.4, 26, 0.97, 0.96, 4, 88], 'crown-of-light',
    { id: 'afterglow', name: 'Afterglow', desc: 'The nitro bar slowly refills by itself', value: 0.02 }, ['#ffb01f', '#f4f7ff', '#ff4f8b', '#22264f', '#3ec9ff']),
];

// Results made under the speed limit (shared/limits.js) carry `rules: RULES`; results without the mark come from before it.
// The two are never compared with each other.
export const RULES = 2;
export const STARTER_CAR = 'nibbin';
// The taxi company lends this car for shifts, so nobody has to own it to play the taxi game.
export const TAXI_CAR = 'marmocab';
// Anyone may drive these in a relay leg, so three different cars are always available.
export const RELAY_LOANERS = ['tarnhopper', 'velisk'];
export const MAX_UPGRADE_LEVEL = 4;

// cost[] and effect[] are indexed by level-1. effect values are totals at that level, not increments.
export const UPGRADES = {
  engine: { id: 'engine', name: 'Engine', desc: 'Stronger acceleration and a little more top speed',
    levels: 4, cost: [800, 1700, 3200, 5600], effect: { topSpeed: [0.015, 0.03, 0.045, 0.06], accel: [0.05, 0.10, 0.15, 0.20] }, op: 'mul' },
  tyres: { id: 'tyres', name: 'Tyres', desc: 'More grip and quicker turn-in',
    levels: 4, cost: [700, 1500, 2800, 4800], effect: { grip: [0.04, 0.08, 0.12, 0.16], handling: [0.03, 0.06, 0.09, 0.12] }, op: 'add' },
  nitro: { id: 'nitro', name: 'Nitro', desc: 'A full bar burns for longer',
    levels: 4, cost: [600, 1300, 2500, 4300], effect: { nitro: [0.3, 0.6, 0.9, 1.2] }, op: 'add' },
  tank: { id: 'tank', name: 'Fuel tank', desc: 'Go further on a tank. Matters most in Endurance',
    levels: 4, cost: [500, 1000, 1900, 3300], effect: { fuel: [0.10, 0.20, 0.30, 0.40] }, op: 'mul' },
};

const TIER_COST = { 1: 1, 2: 1.6, 3: 2.4, 4: 3.4 };

export const getCar = (id) => CARS.find((c) => c.id === id) ?? null;
export const getCup = (id) => CUPS.find((c) => c.id === id) ?? null;
export const getMode = (id) => MODES.find((m) => m.id === id) ?? null;
export const getDifficulty = (id) => DIFFICULTIES.find((d) => d.id === id) ?? null;
export const defaultUpgrades = () => ({ engine: 0, tyres: 0, nitro: 0, tank: 0 });

/** Price of moving `car` to `level` (1..4) of an upgrade, or null when there is no such level. */
export function upgradeCost(carOrId, upgradeId, level) {
  const c = typeof carOrId === 'string' ? getCar(carOrId) : carOrId;
  const base = Object.hasOwn(UPGRADES, upgradeId) ? UPGRADES[upgradeId].cost[level - 1] : undefined;
  return c && base !== undefined ? Math.round((base * TIER_COST[c.tier]) / 50) * 50 : null;
}

/** Car stats with upgrades applied. Accepts a car or a car id. handling and grip are capped at 1. */
export function effectiveStats(carOrId, upgrades = {}) {
  const c = typeof carOrId === 'string' ? getCar(carOrId) : carOrId;
  const out = { ...c.stats };
  for (const up of Object.values(UPGRADES)) {
    const level = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(Number(upgrades?.[up.id]) || 0)));
    if (!level) continue;
    for (const [stat, totals] of Object.entries(up.effect)) {
      out[stat] = up.op === 'mul' ? out[stat] * (1 + totals[level - 1]) : out[stat] + totals[level - 1];
    }
  }
  out.handling = Math.min(1, out.handling);
  out.grip = Math.min(1, out.grip);
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 1000) / 1000;
  return out;
}

// rules: opponents = rival count, lapsMul multiplies TrackDef.laps, laps overrides it, payout multiplies credits.
// timeLimit is in seconds. solo: no rivals to be placed against. score: ranked by RaceResult.score.
// fuel = running dry is a real risk (elsewhere a tank outlasts the race).
export const MODES = [
  { id: 'championship', name: 'Championship', desc: 'Race a full cup. Points decide who takes the trophy.',
    rules: { opponents: 19, lapsMul: 1, fuel: false, payout: 1, cup: true } },
  { id: 'quickrace', name: 'Quick Race', desc: 'Pick a track, pick a car, go.',
    rules: { opponents: 19, lapsMul: 1, fuel: false, payout: 1 } },
  { id: 'timetrial', name: 'Time Trial', desc: 'Just you, the road and your best ghost.',
    rules: { opponents: 0, laps: 3, fuel: false, payout: 0.6, ghost: true, solo: true } },
  { id: 'elimination', name: 'Elimination', desc: 'Last place is cut at regular intervals. Stay ahead.',
    rules: { opponents: 11, laps: 6, fuel: false, payout: 1.15 } },
  { id: 'endurance', name: 'Endurance', desc: 'Long race, thirsty engine. Do not miss the fuel cans.',
    rules: { opponents: 15, lapsMul: 2, fuel: true, payout: 1.9 } },
  { id: 'duel', name: 'Boss Duel', desc: 'One rival. Nowhere to hide.',
    rules: { opponents: 1, lapsMul: 1, fuel: false, payout: 1, boss: true } },
  { id: 'virus', name: 'Frostbite', desc: 'One car starts frozen and passes it on by touch. Stay warm the longest.',
    rules: { opponents: 11, laps: 6, timeLimit: 120, fuel: false, payout: 1, score: true } },
  { id: 'relay', name: 'Relay', desc: 'Three legs, three cars, one team. Hand over cleanly.',
    rules: { opponents: 5, laps: 3, legs: 3, fuel: false, payout: 1.1 } },
  { id: 'checkpoint', name: 'Checkpoint', desc: 'Every gate buys a few more seconds. Do not run out.',
    rules: { opponents: 0, laps: 2, fuel: false, payout: 0.9, solo: true } },
  { id: 'stunt', name: 'Stunt Show', desc: 'Ramps, rolls and drifts score. The finish line does not.',
    rules: { opponents: 7, laps: 2, fuel: false, payout: 0.9, score: true } },
  { id: 'lapdash', name: 'Lap Dash', desc: 'A busy track, four laps, and only your best one counts.',
    rules: { opponents: 11, laps: 4, fuel: false, payout: 1 } },
];

// Ordered from gentlest to toughest. aiSkill 0..1 is only a rough guide; public/js/physics/ai.js holds the real tuning.
// payout multiplies race credits.
export const DIFFICULTIES = [
  { id: 'beginner', name: 'Beginner', desc: 'Learn the road in peace', aiSkill: 0.35, payout: 0.7 },
  { id: 'easy', name: 'Easy', desc: 'Relaxed rivals', aiSkill: 0.55, payout: 0.85 },
  { id: 'normal', name: 'Normal', desc: 'A fair fight', aiSkill: 0.75, payout: 1 },
  { id: 'hard', name: 'Hard', desc: 'They want it badly', aiSkill: 0.93, payout: 1.3 },
  { id: 'expert', name: 'Expert', desc: 'No mistakes, theirs or yours', aiSkill: 0.97, payout: 1.6 },
  { id: 'legend', name: 'Legend', desc: 'Bring everything you have', aiSkill: 1, payout: 2 },
];
export const DEFAULT_DIFFICULTY = 'normal';

// The career, in order. Every track belongs to exactly one cup. A cup opens when the one before it (unlock.after)
// is finished in the top CUP_FINISH_PLACE and unlock.stars track stars are collected; see cupLock in progression.js.
// modes[i] is the race type of round i. The boss drives in duels on that cup's tracks.
export const CUP_FINISH_PLACE = 6;
const PLAIN = 'championship';
export const CUPS = [
  { id: 'firstlight', name: 'First Light Cup', tier: 1, stars: 0, prize: 1000, modes: [PLAIN, PLAIN, PLAIN],
    trackIds: ['smaragd-lakes', 'blossom-hills', 'alpine-pass'], boss: { name: 'Mika Dawnley', carId: 'velisk' } },
  { id: 'coldwater', name: 'Coldwater Cup', tier: 1, stars: 3, prize: 3000, modes: [PLAIN, 'lapdash', PLAIN],
    trackIds: ['fjord-line', 'cliff-coast', 'glacier-run'], boss: { name: 'Sten Isvik', carId: 'drifthorn' } },
  { id: 'goldenroad', name: 'Golden Road Cup', tier: 2, stars: 7, prize: 4500, modes: [PLAIN, PLAIN, 'elimination'],
    trackIds: ['tulip-polder', 'coral-keys', 'amber-plain'], boss: { name: 'Pella Windmore', carId: 'solarkin' } },
  { id: 'heathaze', name: 'Heat Haze Cup', tier: 2, stars: 11, prize: 6000, modes: [PLAIN, 'virus', PLAIN],
    trackIds: ['salt-mirror', 'red-canyon', 'ember-caldera'], boss: { name: 'Rook Calderon', carId: 'bouldrun' } },
  { id: 'nightshift', name: 'Night Shift Cup', tier: 3, stars: 16, prize: 10000, modes: [PLAIN, 'elimination', PLAIN],
    trackIds: ['aurora-night', 'neon-harbor', 'glowcap-hollow'], boss: { name: 'Vesper Lux', carId: 'cindermaw' } },
  { id: 'highstone', name: 'High Stone Cup', tier: 3, stars: 21, prize: 12000, modes: [PLAIN, 'lapdash', PLAIN],
    trackIds: ['larch-dam', 'marble-quarry', 'moon-dunes'], boss: { name: 'Corin Slate', carId: 'granmoor' } },
  { id: 'wildweather', name: 'Wild Weather Cup', tier: 3, stars: 27, prize: 14000, modes: [PLAIN, 'virus', PLAIN],
    trackIds: ['monsoon-jungle', 'geyser-basin', 'thunder-col'], boss: { name: 'Gale Thornbury', carId: 'quillonix' } },
  { id: 'alpenglow', name: 'Alpenglow Grand Prix', tier: 4, stars: 33, prize: 25000, modes: [PLAIN, 'elimination', PLAIN],
    trackIds: ['drift-ice', 'frozen-falls', 'cloud-ridge'], boss: { name: 'Solenne Ardent', carId: 'aurenzen' } },
].map(({ stars, ...cup }, i, all) => ({ ...cup, unlock: { stars, after: all[i - 1]?.id ?? null } }));
export const cupOfTrack = (trackId) => CUPS.find((c) => c.trackIds.includes(trackId)) ?? null;

// Total stars needed before a car of each tier can be bought.
export const CAR_TIER_STARS = { 1: 0, 2: 3, 3: 9, 4: 15 };

// Taxi company ranks, by passengers delivered in all shifts together. bonus is added to every shift's pay.
export const TAXI_RANKS = [
  { id: 'trainee', name: 'Trainee', fares: 0, bonus: 0 },
  { id: 'regular', name: 'Regular Driver', fares: 10, bonus: 0.05 },
  { id: 'pathfinder', name: 'Pathfinder', fares: 30, bonus: 0.1 },
  { id: 'nightowl', name: 'Night Owl', fares: 70, bonus: 0.15 },
  { id: 'valleyace', name: 'Valley Ace', fares: 140, bonus: 0.2 },
  { id: 'valmoralegend', name: 'Legend of Valmora', fares: 250, bonus: 0.3 },
];
/** Index into TAXI_RANKS for a lifetime number of fares. */
export const taxiRankFor = (totalFares) => TAXI_RANKS.findLastIndex((r) => totalFares >= r.fares);

// Free-roam pay, in credits. Stars and finds pay once; repeats pay little, so roaming never pays better than racing.
export const ROAM_PAY = {
  star: 120, repeat: 20, collectible: 100, collectibleSet: 500, collectibleSetSize: 10,
  discover: { road: 25, place: 75, secret: 120, region: 150 },
  race: { perSecond: 6.5, maxSeconds: 240, share: [1, 0.7, 0.5], otherShare: 0.25, repeatShare: 0.6 },
  // A win pays by team size, times the difficulty payout; a draw half, a loss a quarter.
  football: { win: { 1: 700, 2: 800, 3: 900 }, goal: 15, maxGoals: 6, draw: 0.5, loss: 0.25, maxPerMatch: 1800 },
  // Cops and robbers. win + perCar x cars in the chase, times the difficulty payout; losing pays a part of it.
  pursuit: { win: 500, perCar: 70, lossShare: 0.4, maxPerSecond: 6, maxPerRound: 1800 },
  // Meter money becomes credits at `rate`, limited by the time the shift took; above `softCap` only half counts.
  taxi: { rate: 0.5, maxPerSecond: 8, softCap: 3000, maxPerShift: 6000 },
};
