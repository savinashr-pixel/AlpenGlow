# QA results, 28 December 2026

Everything automated passes on the final code, and no blocking faults are open.

Tested on a MacBook with an Apple M2, Node 26 and headless Google Chrome. Chrome used the real GPU, not software
rendering. Browser runs used a frozen copy of the project, their own server (port 5185) and temporary data.

## Results

| Area | Checks | Result | What was covered |
|---|---|---|---|
| Rules, physics, tracks, server (`npm test`) | 115 | Pass | Unit tests by the module owners |
| Menus | 20 | Pass | First run by keyboard, every menu screen in and out by keyboard and mouse, every control reachable with arrows |
| Layout | 33 | Pass | 11 screens at 1024x640, 1280x720 and 1920x1080: nothing cut off or covered |
| Maps | 36 | Pass | All 12 load, race and log no errors; rays cast down every 12 m found nothing on the road |
| Modes | 9 | Pass | All 6 run to results; a full cup to the podium; fuel cans appear only in endurance |
| Saves | 4 | Pass | Car, upgrade, paint, settings, race progress and leaderboard survive a reload; overspending refused |
| Offline | 4 | Pass | Server stopped mid-race, progress kept and synced once on return; first run with no API at all |
| Pause and driving | 7 | Pass | Pause, resume, restart, focus loss, settings from pause, real arrow keys, 4 cameras |
| Options | 5 | Pass | Low, medium and high quality on 3 maps; time trial ghost |
| Window size | 7 | Pass | 6 sizes during a race, including portrait and ultra-wide |
| Memory | 3 | Pass | 16 more races: 47 geometries before and after, page memory 9.8 to 9.9 MB |
| Frame rate | 12 | Pass | See below |

The browser suite (`npm run e2e`) has 140 checks. All passed in one full run; `camera.js` changed during that run, so
maps, pause, options, memory and frame rate were run again on the final code and passed.

**Frame rate:** 60 fps on all 12 maps at 1440x900 with Retina density, high quality, 20-car quick races,
measured for 4 seconds per map. Chrome caps at 60. Without the cap a frame took 8 to 16 ms; 16.7 ms is the limit for 60 fps,
so slower machines may not hold 60 on high. The game then lowers its resolution by itself.

**Every map in every mode without graphics** (`node tests/helpers/sim.mjs`): 72 of 72 finished with results the server accepts.

**Difficulty**, starter car without upgrades, scripted driver of medium skill, 24 races per level. Easy: 24 wins.
Normal: 0 wins, average place 4.3. Hard: strongest scripted driver averages 9th. Duels won: 24, 15 and 2 of 24.
Physics later raised Normal rivals by 0.4% and measured a median of 5th; QA did not repeat the table after that.

## Bugs found and fixed

| Bug | Owner |
|---|---|
| Easy, Normal and duels were almost impossible to lose | physics |
| Offline progress was dropped when the server came back | frontend |
| Own row was not marked on the leaderboard | frontend |
| Two maps were in no cup, so they could never be unlocked | backend |
| Elimination screen promised a first cut at 25 s; the race used another schedule | frontend, backend |
| Info panel covered part of the track list at 1024x640 | frontend |
| Fuel cans and "Fuel +" appeared in modes without fuel | physics, frontend |
| Speed, coins, gaps and "Slipstream" were hard to read or overlapped | frontend |
| A rival behind the player hid the player's car (now see-through, without blinking) | world |
| Cinematic camera was blocked for up to 2.5 s (now 0.25 s at most in one lap per map) | world |

## Open, all minor

- On lap 1 of a time trial the ghost is about 200 m ahead, because it replays a flying lap and you start from standstill.
  It is a fair comparison from lap 2.
- If the server's `data/` folder is deleted, an existing driver keeps playing in the browser but no longer syncs.
- Two tabs playing the same driver while offline are not merged.

## Not tested

- A person actually playing: feel, fun and difficulty were judged by scripted drivers.
- Sound was not listened to. QA did not test a gamepad.
- Safari, Firefox, Windows, phones and slower computers.
