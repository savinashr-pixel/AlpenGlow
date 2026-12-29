# physics status (29 Dec, VERSION 3.3)
Done
- Races: track.js (pads, ramps, shortcuts, coin trail at every pad), handling.js, skills.js, modes.js, race.js (11 types), ai.js, autopilot.js.
- Valmora: vehicle.js, roam.js, path-driver.js; ball.js (football); collideCars and the `closing` speed on contacts for Cops and Robbers (rules are in roam/pursuit.js).
- 3.1 rewards: ramp jump 0.20, barrel roll 0.40, drift 0.03-0.10 by length, the same in Valmora. Big crest 0.08, clean shortcut 0.2 once a lap, slipstream 0.035/s, free-roam trickle 0.02/s.
- 3.1 handling: eased steering, calmer on fast straights, clear drift start and end, grip that fades in, faster falls, self-righting rolls.
- Coins: 258 of 258 pads have a trail; 100-124 coins per track (were 54-66).
- All notes in for-physics.md are closed.
- 3.2 handbrake: input.handbrake (missing = off, bit-identical to before). Steering + lever breaks the rear loose at once; the slide lasts while it is held; opposite lock for 0.45 s or letting go ends it and pays boost and nitro for the time spent in a bend (races). Tight turns from 5 m/s in Valmora. CarState.handbrake (lever up) and drifting; event 'driftStart' {handbrake:true}.
- 3.2 relay: carId AND color change at the hand-over; rival teams always have three different models.
- 3.3 speed limit: shared/limits.js (MAX_SPEED 83.3, softTop, helpedTop). Nitro +10 m/s, boost +3, slipstream +2.6: the biggest in full, the rest at 40%, eased under the ceiling. The limit covers all motion over the ground. result.rules = RULES.
- 3.3 steering: near the inner edge of a bend the car settles on the kerb line instead of crossing it (kerb, kerbEase in handling.js); shortcut mouths stay open. Checkpoint clocks follow the car and track by themselves.
Facts
- car.dist on a shortcut = metres of main road, always rising with progress along the branch, so laps and places need no special case.
- Bands (3.3), starter car, driver 0.5, quick race: beginner and easy win, normal P6, hard P12, expert P15, legend P20; best cars driven well win 4-12 of 24 on legend.
- Traffic entries with contact:false are not bumped by createRoam (their owner uses collideCars).
- Run parts of the race tests with: node --test --test-name-pattern='^bands' tests/physics.test.js
Known gaps
- About one shortcut in five gains nothing for a scripted driver; reward is then the 0.2 nitro.
- Numbers come from scripted drivers; feel should be judged by a person.
