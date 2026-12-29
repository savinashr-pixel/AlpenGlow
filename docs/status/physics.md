# physics status (29 Dec, VERSION 3.1)
Done
- Races: track.js (pads, ramps, shortcuts, coin trail at every pad), handling.js, skills.js, modes.js, race.js (11 types), ai.js, autopilot.js.
- Valmora: vehicle.js, roam.js, path-driver.js; ball.js (football); pursuit.js (contact, wear, boxing in for Cops and Robbers).
- 3.1 rewards: ramp jump 0.20, barrel roll 0.40, drift 0.03-0.10 by length, the same in Valmora. Big crest 0.08, clean shortcut 0.2 once a lap, slipstream 0.035/s, free-roam trickle 0.02/s.
- 3.1 handling: eased steering, calmer on fast straights, clear drift start and end, grip that fades in, faster falls, self-righting rolls.
- Coins: 258 of 258 pads have a trail; 100-124 coins per track (were 54-66).
- All notes in for-physics.md are closed.
Facts
- car.dist on a shortcut = metres of main road, always rising with progress along the branch, so laps and places need no special case.
- Bands: starter car, driver 0.5, quick race: beginner and easy win, normal P5, hard P11, expert P17, legend P20; best cars driven well win 4-8 of 24 on legend.
- Traffic entries with contact:false are not bumped by createRoam (their owner uses collideCars or createPursuit).
- Run parts of the race tests with: node --test --test-name-pattern='^bands' tests/physics.test.js
Known gaps
- About one shortcut in five gains nothing for a scripted driver; reward is then the 0.2 nitro.
- Numbers come from scripted drivers; feel should be judged by a person.
