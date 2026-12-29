# QA results, version 3.3 (29 December 2026)

Everything you asked for in `improvements.md` and in your later messages is in the game and passes its tests on this final version.
Still to come: one last test of the final zip.

Tested on a MacBook (Apple M2) with Chrome and scripted drivers. No person played for these results and nobody listened
to the sound. How the driving feels is for you to judge.

## First list in improvements.md

| # | What you asked for | Result | Evidence |
|---|---|---|---|
| 1 | Cars less blocky | Pass | All 30 cars looked at side by side and in races: curved bodies, round arches, shaped lights |
| 2 | One continuous nitro bar, refilled by pads | Pass | The bar never jumps and keeps the rest when released; no bottles left on any map |
| 3 | More nitro on the maps | Pass | 258 pads on 24 maps, 8 to 14 per lap |
| 4 | Pads of different lengths | Pass | 138 fill about a quarter, 80 about half, 40 the whole bar; the measured gain matches the length |
| 5 | Ramps and barrel rolls that give nitro | Pass | 66 ramps, 24 of them barrel rolls, at least one roll on every map; all still land well with the speed limit |
| 6 | More kinds of races | Pass | 11 types, each to its results in the browser; all 24 maps in all 11 types without graphics |
| 7 | Car football in the 3D world | Pass | 1 against 1 up to 3 against 3, all six levels, to the final whistle; at the stadium or from the pause menu |
| 8 | Secret shortcuts | Pass | 45, each saves a good driver 0.3 to 1.2 s a lap; 96 wild runs never earned a lap that was not driven |
| 9 | A map of phase 1 opened the last phase | Fixed | Reproduced first. Now 2,048 save states, 36,000 random results and 3,696 replays open nothing early; also seen in the browser, online and offline |
| 10 | More phases and cars, special cars by achievement | Pass | 8 phases, 24 maps, 30 cars, 25 achievements. Firnwolf was earned by driving; the other five special cars were checked by rule only |
| 11 | Docker for testing and for sending the game | Pass, one retest left | Afternoon version in Docker: all 363 unit tests and 127 browser checks, saves survive a restart. An earlier zip ran with and without Docker and held no save ids, driver names or paths. The final zip is not tested yet |

## Second list ("Urgent")

| # | What you asked for | Result | Evidence |
|---|---|---|---|
| 1 | Cars that look the same (Halovex, Aurenzen) | Fixed | 21 cars shared a shape with another; now no two do |
| 2 | Inside of the tyres visible | Fixed | Close-ups of four cars from three low angles; artist's script covered all cars |
| 3 | Seeing through the sides of the map | Fixed | The map border was open. Now 1,920 views along every road and the border show no gap |
| 4 | Better driving | Pass by numbers | A scripted beginner on a keyboard is off the road 0.2% of the time in the fastest car. The feel is yours to judge |
| 5 | 20% for ramps, 40% for barrel rolls, and easier | Pass | 126 jumps gave 20%, 72 rolls gave 40%, no bad landing |
| 6 | Coins where the nitro pads are | Pass | All 258 pads have a trail (13 before) |
| 7 | Faces, next passenger elsewhere, people driving | Pass | Passengers have faces and wave; the next one is at least 120 m away, another person at another stop; drivers sit in the cars, the passenger beside the driver |
| 8 | Hovering changes the car | Fixed | 4 of 6 mouse picks went wrong before, none now |
| 9 | Cops and robbers | Pass | Both sides, 1, 3 and 6 opponents, from beginner to legend, each with a clear result |
| 10 | Drifts give a little nitro | Pass | About 6% per drift |

## Later requests

| What you asked for | Result |
|---|---|
| Cars change in the relay | Pass: yours and the rivals' cars change at each hand-over, without a pause |
| Handbrake for easier drifts | Pass, with one weak spot. Done clumsily in a fast car, 100% of the drifts work without touching a wall; with the foot brake 70%, with 29 wall hits. But a very short tug (0.4 s) gives no boost: hold it for about a second |
| First-person view | Pass in races and Valmora; in a barrel roll the view leans 11 degrees at most |
| Own interior for every car | Pass: all 30 differ and have live gauges; the police car has its own too |
| Top speed about 300 km/h | Pass: at most 297 km/h in races and 296 in Valmora, with everything on (before: 484 and 479). Dearer cars are still quicker |
| Old records | Kept. All six track records in your save survive, new times are stored beside them, no stars are lost |

## Results by area

| Area | Result |
|---|---|
| Unit tests | 379 of 379 |
| Node checks (`npm run check`) and speed check | All pass |
| Browser suites | 24 suites, 355 checks, all pass |
| Your saves | All copies from 28 and 29 December load with everything in them, and races add to them correctly |
| Offline | Server stopped mid-race: nothing lost or paid twice |
| Frame rate, 1440x900 Retina, high | 60 fps on all 24 maps and in all 9 regions of Valmora, also in first person where measured |
| Memory | No growth after 16 more races or four more rounds of Valmora |
| Looks | The 12 new maps are clearly different from each other and from the old ones |
| Originality | Nothing seen that copies another game |

**Difficulty**, Quick Race on all 24 maps, starter car, average scripted driver: Beginner 24 wins, Easy 21, Normal 6th place on median, Hard 13th,
Expert 16th, Legend last. The best car with all upgrades and a perfect driver wins 11 of 24 on Legend.
Stunt Show on Legend is winnable too: 20 of 48 with the best car.

## Open, all minor

- Obsidyne's dashboard is too dark to read its speed well (the normal speed display is always there).
- A very short tug on the handbrake gives no boost, as described above.

## Not tested

- A person playing, sound, and a real gamepad.
- Safari, Firefox, Windows, phones and slower computers.
