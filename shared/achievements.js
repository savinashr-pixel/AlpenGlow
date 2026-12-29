// Achievements: pure data and pure helpers; runs in Node and the browser.
// Progress is worked out from the saved profile alone, so the page cannot claim one: the server counts from checked results.
// reward.carId is one of the special cars, which cannot be bought. The harder the achievement, the stronger the car.
import { CUPS, CUP_FINISH_PLACE, MODES, TAXI_RANKS } from './catalog.js';

export const CLEAN_WIN_BUMPS = 3;
const CREDITS = { 1: 300, 2: 800, 3: 2000, 4: 4000, 5: 10000 };

const stars = (p) => Object.values(p.trackResults).reduce((n, r) => n + (r.stars || 0), 0);
const cupsWithin = (p, place) => CUPS.filter((c) => p.cupResults[c.id]?.bestPos <= place).length;
const shortcutTracks = (p) => Object.values(p.shortcuts).filter((l) => l.length).length;
const shortcutCount = (p) => Object.values(p.shortcuts).reduce((n, l) => n + l.length, 0);

/** parts: list of [value(profile), target]. All must be reached; the numbers shown are their sums. */
function achievement(id, name, desc, difficulty, parts, carId) {
  return {
    id, name, desc, difficulty, reward: carId ? { carId } : { credits: CREDITS[difficulty] },
    progress(profile) {
      const have = parts.map(([value, target]) => Math.min(target, Math.floor(value(profile) || 0)));
      return { value: have.reduce((a, b) => a + b, 0), target: parts.reduce((n, [, t]) => n + t, 0), done: have.every((v, i) => v >= parts[i][1]) };
    },
  };
}

export const ACHIEVEMENTS = [
  achievement('first-win', 'Dawn Chorus', 'Win a race', 1, [[(p) => p.stats.wins, 1]]),
  achievement('regular', 'Warm Tyres', 'Drive 15 races', 1, [[(p) => p.stats.races, 15]]),
  achievement('first-cup', 'Breakfast Trophy', 'Finish the First Light Cup in the top six', 1, [[(p) => (p.cupResults.firstlight?.bestPos <= CUP_FINISH_PLACE ? 1 : 0), 1]]),
  achievement('hopper', 'Daylight Underneath', 'Take 20 jumps in races', 1, [[(p) => p.career.jumps, 20]]),
  achievement('glow-line', 'Follow the Glow', 'Drive 2,500 metres on nitro pads', 1, [[(p) => p.career.padMetres, 2500]]),
  achievement('wanderer', 'Sunday Driver', 'Discover 12 roads, places or regions in Valmora', 1, [[(p) => p.roam.discovered.length, 12]]),

  achievement('pathless', 'The Pathless Way', 'Find 6 secret shortcuts', 2, [[shortcutCount, 6]], 'firnwolf'),
  achievement('all-rounder', 'Eleven Ways to Race', 'Complete a race of every type', 2, [[(p) => p.career.modes.length, MODES.length]]),
  achievement('barrel', 'Sky, Road, Sky, Road', 'Land 15 clean barrel rolls', 2, [[(p) => p.career.rolls, 15]]),
  achievement('collector', 'Sharp Eyes', 'Find 10 hidden collectibles in Valmora', 2, [[(p) => p.roam.collectibles.length, 10]]),
  achievement('cabbie', 'Known by Name', `Reach the taxi rank ${TAXI_RANKS[2].name}`, 2, [[(p) => p.roam.taxi.rank, 2]]),
  achievement('kick-off', 'Full Contact Sport', 'Win 3 football matches', 2, [[(p) => p.career.footballWins, 3]]),
  achievement('night-patrol', 'Long Arm of the Valley', 'Catch 20 cars as a police driver in Valmora', 2, [[(p) => p.career.arrests, 20]]),
  achievement('garage', 'Bigger Garage Needed', 'Own 8 cars', 2, [[(p) => p.ownedCars.length, 8]]),

  achievement('untouched', 'Not a Scratch', `Win 6 races against 7 or more rivals with at most ${CLEAN_WIN_BUMPS} bumps`, 3, [[(p) => p.career.cleanWins, 6]], 'bulwarrick'),
  achievement('hard-ten', 'Cold Shoulder', 'Win 10 races on Hard or above against 5 or more rivals', 3, [[(p) => p.career.hardWins, 10]], 'slipsilver'),
  achievement('sideways', 'Mostly Sideways', 'Drift for 60 seconds in total', 3, [[(p) => p.career.driftTime, 60]]),
  achievement('halfway', 'Halfway up the Mountain', 'Finish 4 cups in the top six', 3, [[(p) => cupsWithin(p, CUP_FINISH_PLACE), 4]]),
  achievement('star-field', 'Clear Night', 'Collect 45 track stars', 3, [[stars, 45]]),
  achievement('stadium', 'Home Crowd', 'Win 15 football matches', 3, [[(p) => p.career.footballWins, 15]]),
  achievement('vanished', 'Never There', 'Escape the police 6 times on Hard or above', 3, [[(p) => p.career.hardEscapes, 6]]),

  achievement('expert-eight', 'Shooting Star', 'Win on Expert or above on 8 different tracks', 4, [[(p) => p.career.expertTracks.length, 8]], 'cometine'),
  achievement('corkscrew', 'Upside Down Is a Direction', 'Land 150 clean barrel rolls and win 6 Stunt Shows on Hard or above', 4,
    [[(p) => p.career.rolls, 150], [(p) => p.career.stuntWins, 6]], 'mantelune'),
  achievement('secret-map', 'Every Way Round', 'Find a secret shortcut on all 24 tracks', 4, [[shortcutTracks, 24]]),
  achievement('valmora-legend', 'Everybody\'s Driver', `Reach the taxi rank ${TAXI_RANKS.at(-1).name}`, 4, [[(p) => p.roam.taxi.rank, TAXI_RANKS.length - 1]]),

  achievement('crown-of-light', 'Crown of Light', 'Win all 8 cups, and win on Legend on 12 different tracks', 5,
    [[(p) => cupsWithin(p, 1), CUPS.length], [(p) => p.career.legendTracks.length, 12]], 'aurelion'),
  achievement('perfect-sky', 'Not a Cloud', 'Collect all 72 track stars', 5, [[stars, 72]]),
];

export const getAchievement = (id) => ACHIEVEMENTS.find((a) => a.id === id) ?? null;
