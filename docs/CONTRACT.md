# ALPENGLOW GP: team contract

An ORIGINAL low-poly 3D arcade racer for the browser. Genre: fast, bright, pick-up-and-play arcade racing.
Originality rule: do not copy names, cars, tracks, logos, UI layouts, art or music from any existing game,
and no real car brands. Everything is made in code (geometry, canvas textures, synthesised audio). No downloaded assets.

Art direction: "alpenglow". Flat-shaded faceted geometry, saturated graded skies, long warm light on cold land,
layered silhouette mountains, fog tinted to the horizon, crisp road edges. Aim for 60 fps on a laptop.
UI: confident, sporty, angular; ice white, deep indigo, ember orange/pink. Keyboard, mouse and gamepad.

## Stack
Plain ES modules, no build step. three.js from node_modules through an import map (`three`, `three/addons/`).
Node http server with no framework. `npm start` -> http://localhost:5173 (PORT env overrides).
Served: `/` -> public/, `/shared/*` -> shared/, `/vendor/three/*` -> node_modules/three/.
Units: metres, seconds, radians. Y up. Speeds in m/s; the UI shows km/h.
shared/ and public/js/physics/ must run in Node: no DOM and no three.js there. Vectors are plain {x,y,z}.

## Ownership (edit only your own files; message the owner to request a change)
| Agent | Files |
|---|---|
| frontend | public/index.html, public/css/, public/js/main.js, public/js/ui/, public/js/audio/, public/js/input.js, public/js/api.js |
| backend | server/, shared/catalog.js, shared/progression.js, tests/server.test.js, tests/progression.test.js |
| physics | shared/track.js, public/js/physics/, tests/physics.test.js |
| world | shared/tracks.js, public/js/world/, tests/tracks.test.js |
| qa | tests/e2e.mjs, tests/helpers/, docs/QA.md, README.md |
| lead (main) | package.json, docs/CONTRACT.md |

## shared/tracks.js (world)
`export const TRACKS = [TrackDef]`
TrackDef = { id, name, region, blurb, theme, difficulty:1..5, laps, width (road width, ~14-18),
  weather:'clear'|'snow'|'rain'|'fog'|'storm', timeOfDay:'dawn'|'day'|'sunset'|'night',
  points:[{x,y,z,bank?}] (closed loop, metres, no repeated last point), pickups:[{t:0..1, lane:-1..1, type:'coin'|'fuel'|'nitro'}],
  palette:{sky:[top,mid,horizon], fog, ground, groundAlt, road, roadAlt, edge, sun, accent} (hex strings) }
At least 10 tracks, 1.8-4 km per lap, no self-overlap closer than 40 m unless separated vertically by 10 m, grade under 14%.
Required: Alpine pass, glacier/ice field, fjord, and a snowy night with aurora. Others: volcano, desert canyon,
coastal cliffs, cherry-blossom hills, neon city night, rainforest storm (or better ideas). Each must look clearly different.

## shared/track.js (physics)
`buildTrack(def) -> Track` = { def, length, width, samples:[{s,pos,tangent,right,up,curvature}], sampleAt(s) -> interpolated sample,
  toWorld(s, d, h=0) -> {x,y,z}, project(pos, hintS) -> {s, d}, pickups:[{id,s,d,type}] }
s = distance along the lap (wraps), d = lateral offset, + is right. Samples about 2 m apart, C1-continuous over the seam.
curvature > 0 means turning right. right = tangent x up.

## shared/catalog.js (backend)
`CARS`: 10+ original cars { id, name, tagline, tier:1..4, price, body:'coupe'|'hatch'|'muscle'|'wedge'|'rally'|'gt'|'proto',
  stats:{topSpeed (m/s, 62-95), accel (m/s^2, 14-26), handling 0..1, grip 0..1, nitro (seconds per charge), fuel (litres)}, colors:[hex...] }
`UPGRADES`: engine, tyres, nitro, tank; 4 levels each, with cost and effect. `effectiveStats(car, upgrades) -> stats`
`MODES`: [{id,name,desc,rules}] for ids: championship, quickrace, timetrial, elimination (last place out at intervals),
  endurance (fuel matters, more laps), duel (1v1 boss)
`CUPS`: 5+ cups { id, name, trackIds, tier, unlock:{stars}, prize }. trackIds must exist in TRACKS.
`DIFFICULTIES`: easy, normal, hard {id,name,aiSkill}

## shared/progression.js (backend, pure functions)
`newProfile(name)`, `applyRaceResult(profile, RaceResult) -> {profile, rewards:{credits,stars,unlocks:[]}}`,
`buyCar`, `buyUpgrade` -> {ok, profile, error?}, `isUnlocked(profile, kind, id)`, `cupStandings(results)`.
Profile = { version, id, name, credits, ownedCars:[], selectedCar, colors:{carId:hex}, upgrades:{carId:{engine,tyres,nitro,tank}},
  trackResults:{trackId:{bestPos,bestLap,bestTime,stars,coins}}, cupResults:{}, settings:{} }

## HTTP API (backend; JSON)
POST /api/profile {name} | GET /api/profile/:id | POST /api/profile/:id/result {RaceResult} | POST /api/profile/:id/buy {kind,itemId,carId?}
PUT /api/profile/:id/settings (also selectedCar, colors) | GET /api/leaderboard/:trackId?mode= | POST /api/ghost/:trackId | GET /api/ghost/:trackId
Server validates all input, writes atomically to data/, blocks path traversal, binds 127.0.0.1.
public/js/api.js falls back to localStorage + shared/progression.js when the API is unreachable.

## public/js/physics/race.js (physics)
`createRace({track, mode, laps, difficulty, player:{carId,stats,color}, opponents:[{carId,stats,color,name}], seed}) -> Race`
Race.step(dt, input): fixed 1/120 s substeps inside, deterministic for a given seed.
input = {throttle:0..1, brake:0..1, steer:-1..1 (+ right), nitro:bool}
Race.state = { phase:'countdown'|'racing'|'finished', countdown, time, cars:[CarState], pickups:[{id,active}], events:[] }
CarState = { id, isPlayer, name, carId, color, s, d, lap (1-based), pos:{x,y,z}, heading (yaw), pitch, roll, speed, steer, drift,
  nitroActive, nitroCharges, nitroLeft, fuel, coins, offroad, airborne, place, finished, eliminated, lapTimes:[], bestLap, totalTime }
heading: yaw such that forward = (sin h, 0, cos h).
events, cleared at the start of each step call: {type:'countdown'|'go'|'lap'|'finalLap'|'pickup'|'nitro'|'collision'|'offroad'|'overtake'|'eliminated'|'fuelLow'|'finish', carId, ...}
Race.result() -> RaceResult = { trackId, mode, difficulty, carId, position, totalCars, totalTime, bestLap, lapTimes, coins, allCoins:bool, finished:bool, cupId? }
Feel: easy to hold flat out, outward push in curves scaled by grip and speed, slides that reward timing, slipstream, satisfying nitro,
soft bumps not spins, 19 AI rivals with different personalities and light rubber-banding, catch-up that never feels unfair.
opponents default to 11-19 depending on mode.

## public/js/world/index.js (world)
`createWorld({renderer, track, raceState, quality:'low'|'medium'|'high'}) -> World`
World.update(raceState, dt, {alpha?}) moves cars, camera and effects; World.render(); World.resize(w,h); World.dispose() (free all GPU memory);
World.setCamera('chase'|'close'|'hood'|'cinematic').
`createCarMesh(body, color) -> THREE.Group` (y=0 on the ground, +Z forward) from public/js/world/cars.js.
`createGarage({renderer}) -> {setCar(body,color), update(dt), render(), resize(w,h), dispose()}` from public/js/world/garage.js.
Use instancing for scenery and dynamic quality.

## frontend
Screens: title, main menu, career map (cups), mode select, track select (with minimap drawn from the points), car select/garage with 3D preview,
upgrade shop, paint, leaderboard, settings (volume, quality, camera, units, keys), pre-race, HUD, pause, results, cup podium, credits.
HUD: place, lap, speedo, nitro pips, fuel, coins, minimap, timer, gaps, messages. Audio: WebAudio engine, wind, nitro, bumps, UI sounds
and original synthesised music, a different mood by region. Keys: arrows/WASD, Space or Shift nitro, C camera, Esc pause.
Test hook: `window.__game = { screen, race, world, startRace(opts), setInput(input|null) }`. `?autostart=<trackId>` jumps into a race.

## Working together
- Talk directly with SendMessage to frontend, backend, physics, world, qa, or main (lead). Ask the owner rather than guessing.
- Publish a working stub of your exports FIRST, then message those who depend on it, then deepen it.
- Interface changes: agree with those affected and tell main, who updates this file.
- Test your work before reporting. QA sends bugs to owners; owners fix and reply.
- No commits, no edits outside this folder, no package installs (ask main). Stop any process you start; use your own port:
  frontend 5181, backend 5182, physics 5183, world 5184, qa 5185.

## Addenda (agreed during the build)
- race.js imports shared/catalog.js and relies on `id`, `tier`, `stats`, `colors` of CARS.
- `event.carId` is the race id (`player`, `ai1`, ...), not the catalogue id.
- `phase` becomes `finished` when the player is done; `state.allDone` means the whole field is done.
- Extra fields. state: `laps`, `mode`, `nextElimination`, `allDone`. CarState: `dist`, `fuelMax`, `nitroDuration`, `boost`, `slipstream`, `height`, `currentLapTime`. RaceResult: `standings`, `resultId`.
- A car's centre stops 5 m past the road edge, or 0.5 m on bridges and in tunnels and caves.
- `POST /api/profile/:id/buy` accepts an optional `requestId`; a repeat returns `duplicate: true` and does not charge again.
- `ALPENGLOW_DATA_DIR` overrides the server's data folder.

# VERSION 2: free roam, taxi, more of everything
The originality rule still holds. Free roam and the taxi game are OUR designs: own map, place names, characters, company, UI, art, sounds.
Do not reuse names, layouts, maps, liveries, characters, catchphrases, slogans or signature UI from any existing open-world or taxi game.
Existing saves must keep working. Existing ids never change. Never touch `data/`, `backups/` or port 5173 (the user is playing there).

## Content targets
- Cars (backend + world): 12 -> 24, invented names. New body types: 'suv','pickup','buggy','roadster','van','cab' (seven old ones stay). `cab` is the taxi car.
- Tracks (world): 12 -> 18, each clearly unlike the others and those already there. At least two more snow/ice/high-mountain ones.
- Difficulties (backend + physics): six, ids `beginner`,`easy`,`normal`,`hard`,`expert`,`legend`. easy/normal/hard keep their feel. Bands are enforced by simulation.
- Cups (backend): new cups so every new track can be unlocked, with no dead ends.

## The open world: VALMORA (world owns shared/roam/map.js; must run in Node)
One seamless region about 4 x 4 km, no loading while driving. Required areas: high Alps with a pass road, a drivable glacier, a lake with an old town,
a harbour city with a street grid, vineyard or farm hills, a pine forest with dirt tracks, a dry canyon, a coast. Roads link all of them; off-road driving is allowed nearly everywhere.
`export const ROAM = { id:'valmora', name, size, waterLevel, spawn:{x,z,heading}, regions:[{id,name,center:{x,z},radius}],
  roads:[{id,name,kind:'highway'|'street'|'mountain'|'dirt',width,oneWay?,points:[{x,y,z}]}],
  nodes:[{id,x,z}], edges:[{a,b,roadId,length,from,to}]  (road graph; from/to index into road points),
  places:[{id,name,kind:'landmark'|'garage'|'viewpoint',x,z}], taxiStops:[{id,name,x,z,heading,region}] (40+, on road edges),
  sites:[{id,type:'speedtrap'|'driftzone'|'jump'|'race'|'collectible',x,z,heading,...}] (positions; roam agent sets the rules) }`
`heightAt(x,z)`, `normalAt(x,z)`, `surfaceAt(x,z) -> 'asphalt'|'dirt'|'grass'|'snow'|'ice'|'sand'|'rock'|'water'`,
`collidersNear(x,z,r,out) -> [{kind:'circle'|'box',x,z,r?,hx?,hz?,rot?,h}]` (buildings, trees, rocks; no per-call allocation). heightAt must match the rendered ground to 0.1 m near roads.
Bridges/tunnels: only where heightAt stays single-valued, or agree a deck API with physics.

## Free-roam physics (physics owns public/js/physics/roam.js; Node-safe, deterministic)
`createRoam({map, player:{carId,stats,color}, seed}) -> Roam`; Roam.step(dt,input) (same input as races, plus reverse when braking at rest);
Roam.state = { time, player:CarState (pos, heading, pitch, roll, speed, steer, drift, airborne, surface, nitro...), traffic:[CarState-like], events:[] };
Roam.teleport(x,z,heading), Roam.setCar(...), Roam.recover() (back to the nearest road), Roam.setTraffic(cars). Handling varies by surface. Water resets the car.
Feel stays in the family of the race handling. No fuel use in free roam.

## Activities (roam owns public/js/roam/ and tests/roam.test.js; Node-safe, no DOM or three.js)
`createActivities({map, roam, profile, seed}) -> Activities`; .step(dt) after Roam.step; .state = { active, prompts:[], markers:[{id,type,x,z}], route:[{x,z}], taxi, messages:[] }; .start(id), .cancel(), .setWaypoint(x,z)|null.
- Traffic: 20-40 cars near the player on the road graph, obeying lanes and avoiding pile-ups, despawning out of sight.
- navigation.js: shortest route over the graph, used by waypoints, taxi and point-to-point races.
- Speed traps, drift zones, jumps, point-to-point and circuit street races with AI rivals, hidden collectibles, discoverable places and roads. 1-3 star ratings.
- Taxi (taxi.js): a shift you start at any time in the cab. Waiting passengers with distance bands and fares, time per fare, tips for near misses, drifts, jumps and speed,
  loss of tips for crashes, combo chain, passenger personalities with original short lines, shift grade, persistent best shift, company ranks. Design our own guidance (for example a route painted on the road), not a copy of another game's.
- Rewards go through backend: `applyRoamResult(profile, RoamResult) -> {profile,rewards}`; RoamResult = {type:'speedtrap'|'driftzone'|'jump'|'race'|'collectible'|'discover'|'taxi', id, score, stars, details, resultId}. The server validates and caps everything.
- Profile gains `roam:{ sites:{id:{stars,best}}, collectibles:[], discovered:[], taxi:{bestShift,totalFares,totalEarned,rank}, lastPos }`; missing fields are filled in for old saves.

## Rendering (world owns public/js/world/roam*.js)
`createRoamWorld({renderer, map, roamState, quality}) -> same interface as createWorld` plus setMarkers(markers), setRoute(points), setTimeOfDay(h), setWeather(w), setPhotoCamera(...).
Chunked terrain with LOD, streamed scenery, day/night cycle, weather by region (snow on the heights). 60 fps on this Mac at high, under about 300 draw calls, no visible holes, no build hitch above 50 ms while driving.

## Screens (frontend)
Free Roam in the main menu, opened from the start of the career. Roam HUD (speed, minimap with heading, objective, prompts, combo), full-screen map with waypoint, zoom, filters and fast travel to discovered places,
activity prompts and results, taxi HUD and shift summary, change car at garages, photo mode, radio with the original music, pause with "recover car". All six difficulties and 24 cars laid out well. Keyboard, mouse, gamepad.
`?roam=1` jumps straight in; `window.__game.roam`, `.activities`, `.startRoam(opts)` for tests.

## Ownership additions
| roam | public/js/roam/, tests/roam.test.js |
| world | shared/roam/map.js, tests/map.test.js |
| physics | public/js/physics/roam.js, tests/roam-physics.test.js |
| backend | applyRoamResult and roam API, tests/roam-api.test.js |
Roam's dev port is 5186. Tests: split suites and run the independent parts side by side (e2e takes suite names and E2E_PORT), at most three browsers at once across your own work, and keep single measuring scripts to about a minute.

# VERSION 3: the user's improvements.md (read that file too). Where it differs from above, this section wins
Still an ORIGINAL game: own names, look, arena, rules text and art for every new mode. Copy nothing from existing games.

## Extra ownership
| artist | public/js/world/cars.js, garage.js, shared/tracks.js, the race-track scene (all public/js/world/ files that are not roam*), tests/tracks.test.js |
| world | ONLY Valmora: shared/roam/, public/js/world/roam*.js, tests/map.test.js |
| backend | also Dockerfile, compose.yaml, .dockerignore, docs/SHARING.md |
| roam | also public/js/roam/football.js |
Every agent keeps docs/status/<name>.md current (done, in progress, next), updated after each finished step, so a usage limit never loses work.

## Cars: less blocky (artist)
Redesign all bodies: smooth curved shells with rounded edges, shaped roofs, wheel arches, lights, mirrors, spoilers, smooth normals on panels and crisp creases where wanted.
Stylised, not realistic; still clean at speed. 30 cars in total: 24 regular and 6 special. Same function signatures. Use LOD or instancing so 20 cars stay cheap.

## Nitro: one continuous bar (physics, artist, frontend)
- CarState: `nitro` 0..1 (the bar) and `nitroActive`. Hold to burn, release to keep the rest. The car stat `nitro` = seconds a full bar lasts. nitroCharges/nitroLeft and bottle pickups go away.
- Refill from road pads, ramps, barrel rolls, drifts (small) and slipstream (small).
- TrackDef.pads: [{t, lane:-1..1, length (m), width}]. Filling is proportional to distance driven on the pad: about 12 m = a quarter, 25 m = half, 50 m = full. A mix of lengths, 8-14 per lap, some on risky lines. A pad works for every car and never runs out.
- Rivals use pads and nitro sensibly. Valmora has pads too (sites type 'pad').

## Ramps and stunts (physics, artist)
TrackDef.ramps: [{t, lane, width, length, height, twist:-1|0|1}]. twist 0 = jump; +-1 = corkscrew ramp that sends the car into a barrel roll. Clean landings refill nitro
(jump about 0.15, barrel roll about 0.35) and raise a 'stunt' event {kind, clean, nitro}. A bad landing costs speed, never the race. At least 2 ramps per track, one of them a barrel roll where it fits. Valmora has more.

## Secret shortcuts (physics, artist)
TrackDef.shortcuts: [{id, from:t, to:t, width, points:[{x,y,z}], surface, hint}]. 1-2 per track, hidden but findable (a gap in trees, an ice cave, an alley). Faster only when driven well. Laps, places, progress and minimap stay right.
A few rivals use them on hard and above. Not drawn on the minimap until found; found ones are saved (profile.shortcuts).

## Race types: eleven (physics rules, backend catalogue, frontend screens)
The six existing ones, plus: `virus` (one car starts infected and spreads it by contact; survivors score by time clean; infected cars get a small boost; our own look and names),
`relay` (three legs, each with a different car of yours or a loaner, hand-over zone, team standings), `checkpoint` (beat the clock from gate to gate), `stunt` (points from ramps, rolls and drifts), `lapdash` (timed laps, best single lap in a live field).
Cup rounds may use different race types for variety.

## Phases (backend)  -- fixes the reported unlock bug
- 24 race tracks (12 new) and 8 cups of 3. EVERY TRACK BELONGS TO EXACTLY ONE CUP. A cup opens only when the previous cup is FINISHED (top 6 overall) and its star need is met.
- A track is open only when its own cup is open. No result in one cup may open anything in a later one early. Add a test that walks all paths.
- `firstlight` keeps its three tracks. Existing saves lose no credits, cars, stars, lap times or cup results; tell main exactly what changes for an old save.

## Special cars (backend rules, physics skills, artist looks, frontend display)
6 cars that cannot be bought. Each comes from one achievement and has one skill; the harder the achievement, the stronger the car. `ACHIEVEMENTS` in shared/achievements.js: {id,name,desc,difficulty,progress(profile),reward:{carId}}, 20+ in total, server-checked.
Skill examples to design from: pads fill faster, no speed loss off road, stronger slipstream, longer air control, one-time shield against a bump. Skills are switched off in leaderboard time trials.

## Car football in Valmora (roam rules, physics ball, world arena, frontend HUD)
A stadium site in Valmora: cars push a big ball into goals, 1v1 to 3v3 with AI team-mates and rivals, six difficulties, 3-minute matches with extra time, kick-off resets, ball physics with bounce and walls, a clear ball marker, rewards with a cap. Own arena, team names and rules text.

## Docker (backend)
Multi-stage Dockerfile, non-root user, health check, small image; compose.yaml with a named volume for saves, published on 127.0.0.1:5173 only by default. `HOST` env (default 127.0.0.1; 0.0.0.0 inside the container) with the Host-header check still sensible.
A `test` service runs the unit tests; an `e2e` profile runs the browser suites with Chromium (software rendering: no frame-rate checks there). .dockerignore keeps out data/, backups/, node_modules, .claude, .git.
docs/SHARING.md: how to send the game to a friend, with and without Docker, without the user's saves in it. `npm run pack` makes a clean zip. Tell main what package.json needs.

## Milestones. Message main at each one
M1: map.js loads; new track, car, mode and cup ids published; continuous nitro and pads running on one track; stubs for football and shortcuts. M2: everything playable end to end. M3: looks, balance, all tests, Docker.

## Messages: blocking only (added 2026-12-29)
An incoming message can cancel the file a teammate is writing. Use SendMessage only for something that stops work now.
Everything else goes in docs/status/for-<name>.md (append only; anyone may add). Read your own file between steps. Write large files in smaller pieces.

## Replay rule (lead decision, 2026-12-29)
A track the driver has already finished (it has an entry in trackResults) stays playable as a replay even when its cup is closed. This never opens the cup, the phase, or any other track.

## Restart after the usage limit (2026-12-29)
- The user has played version 3 with the real saves; data/ now holds a version 3 profile (two cups, a taxi shift). It must load unchanged in every later build. Copy for tests: backups/saves-2026-12-29-morning.
- Use your own subfolder of the scratchpad (scratchpad/<name>/): agents have overwritten each other's scripts there.
- The machine was overloaded (load 26-40). One heavy job per agent at a time; one browser per agent (qa two).
- Originality still applies to every car, map, landmark, arena, name and sound: our own designs only.

# VERSION 3.1: the user's playtest, "Urgent" section of improvements.md (read it). Before all other remaining work
Everything stays our own original design: name, look, characters, rules text and sounds.
1. LOOKALIKE CARS (artist): halovex and aurenzen look the same. Every one of the 30 cars needs its own recognisable silhouette, not just another colour: own proportions, roof, nose, tail, lights, wing, wheels. Compare all 30 side by side, same colour, front-side and rear; no two may be mistaken for each other.
2. TYRES (artist): the inside of the player's tyres is visible. Close the inner side, fill the arches, check backfaces from every camera, while steering and mid-roll.
3. VALMORA SEE-THROUGH (world): the user can see through the sides of the map. Find and close every gap: tile skirts, cliff and road edges, tunnels, bridges, buildings, map border, camera clipping into terrain. Check by script from low, chase and photo cameras along every road and off-road, plus the border.
4. PEOPLE (world owns public/js/world/people.js): low-poly original people with real faces (eyes, brows, mouth, hair, skin tones, clothes) and expressions. Taxi passengers show mood: waiting, happy, scared, angry, delighted. `createDriver(style)` gives a seated driver with hands on the wheel who leans and turns the head. artist mounts a driver in EVERY car (player, rivals, traffic, police), with cabins and glass that let you see them, and a passenger in the cab during a fare. Cheap: instanced or LOD, no driver at far distance.
5. TAXI (roam): the next passenger is never at the place of the last drop-off: at least about 120 m away, a different stop, and not the same person.
6. NITRO REWARDS (physics): ramp jump 0.20, barrel roll 0.40. Landing windows more forgiving, gentle self-righting, so a newcomer manages most of them. Drifts give a little: about 0.03-0.10 by length. Same values in Valmora.
7. HANDLING (physics): "a bit better": the user already likes it, so refine: smoother steering response, clearer drift start and exit, better grip feedback, less floaty landings, stable at top speed. Compare before and after with numbers; keep lap times within about 3% and the difficulty bands.
8. COINS AT PADS (physics): buildTrack adds a coin trail along or leading into EVERY nitro pad on all tracks. Existing trails stay. Tell backend if coin totals change the payouts.
9. HOVER CHANGES THE CAR (frontend): moving the mouse to Race or Buy passes over other cars and switches the selection. Hover may highlight only; a car (or track, colour, cup, upgrade) is chosen by click, or by keyboard/gamepad focus. Check every screen with the same pattern. Race and Buy always use the chosen car.
10. NEW: COPS AND ROBBERS in Valmora (roam rules, physics contact, world visuals, artist police car livery, frontend screens and HUD, backend rewards). Play either side against the clock. Cop: catch all fleeing cars in time (by contact that wears them down, or boxing them in). Robber: stay free until time runs out; police spot, chase, block and lose sight; hiding works. Six difficulties, 1-6 opponents, started from the map or a police station and a hide-out site. Own force name, livery, sirens, lights and text; no real police marks, no weapons, nobody hurt.
RoamResult type 'pursuit': {id, score, stars, details:{side,caught,total,timeLeft,escaped,difficulty}}.

# VERSION 3.2: the user's third list (29 Dec, afternoon)
The user is PLAYING the project folder live on port 5173 now. Keep the game runnable at every save: finish and check a change in a scratch copy, then put it in place in one go.
Everything stays our own original design, interiors included: no real makes, badges, dashboards or logos.
1. RELAY CAR SWAP (artist, public/js/world/index.js): the race scene builds one mesh per car at the start (bodyOf(c.carId), about line 48) and never reacts when physics changes c.carId at the hand-over. When a car's carId (or color) changes, swap its body, wheels, driver, lights and shadow, for the player and all rivals, near and far models. No hitch: build all legs' cars while loading. physics: publish carId AND color of the new leg. A short hand-over flourish is welcome.
2. HANDBRAKE (physics, frontend): input gains `handbrake: boolean` (missing = false) in races and Valmora. Pulling it while steering breaks the rear loose at once into an easily held slide, countersteer catches it, letting go gives the usual drift boost and nitro. Held straight it slows the car, less than the brake. Works at low speed for tight turns. Must be clearly easier than brake-drifting for a newcomer, not a faster way round every bend: lap times stay within about 2% and difficulty bands hold. Rivals may use it. Determinism stays.
   Keys: Space = nitro (as now), Left/Right Shift = HANDBRAKE (was a second nitro key), rebindable; a saved custom key setup is kept, with the handbrake on a free key. Gamepad: B / circle in races and Valmora, if free. Show it in the pause table, settings, tips and README. Brake lights and tyre smoke react.
3. FIRST PERSON (artist: races and interiors; world: Valmora; frontend: selection): new camera id `cockpit`, in the C cycle after `hood` and in settings, in races and Valmora. Seen from the driver's eyes: dashboard, turning steering wheel with the driver's hands, pillars, mirrors, bonnet; slight head movement, none that causes nausea; the HUD stays readable. The driver's own head is hidden; rain and glass stay see-through. Stunts and rolls must be comfortable: damp the camera's roll.
4. CUSTOM INTERIORS (artist, new file public/js/world/interiors.js): each of the 30 cars and the patrol car has its own: dash shape, wheel, gauges, colours, trim, seats and a personal detail (a taximeter in the cab, a radio in the patrol car, bare tubes in the buggies, and so on). `createInterior(carId, color) -> { group, wheel, eye:{x,y,z}, update({speed, topSpeed, nitro, steer, dt}), dispose() }` with live speed and nitro gauges. Built only for the player's car and only in cockpit view. world uses the same function in Valmora. The relay swap changes the interior too.

# VERSION 3.3: SPEED LIMIT, about 300 km/h (user, 29 Dec: the fast cars are "practically uncontrollable")
Measured: fully upgraded cars reach 254-383 km/h before nitro x1.2, drift boost x1.07 and slipstream x1.055, which multiply to over 500.
- HARD CEILING 83.3 m/s (300 km/h) for every car, player or AI, races and Valmora, with nitro, boosts, slipstream, skills and downhill all included. Approach it smoothly, never as a wall. Boosts must not simply multiply.
- Guide, without nitro and fully upgraded: slowest tier-1 cars about 200-215 km/h, best tier-4 and special cars about 255-265. Nitro adds roughly 30-40 and takes only the best cars to 300. The order of the cars stays. Differences between cars move towards acceleration, grip, handling and nitro, so upgrades and dear cars stay worth buying.
- The aim is CONTROL: at top speed on every track a newcomer script must stay on the road and take bends calmly. Retune steering at speed, AI speeds, difficulty bands, checkpoint clocks, stunts and jump lengths (all ramps must still be landable), shortcuts, Frostbite, stunt targets.
- Sense of speed stays: camera, field of view, wind and streaks scale to the new range (artist, world, frontend: read stats, do not hard-code old speeds).
- OLD RECORDS: lap times set at the old speeds would be unbeatable. Never delete or change them. Results get a `rules: 2` mark; best laps, ghosts and leaderboards compare only within the same rules, and old bests stay stored and shown as "before the speed limit". Stars, credits, cars, cups and unlocks are untouched.
Owners: physics (speeds, handling, AI, all rebalancing), backend (catalogue stats, records, validation, saves), roam (speed traps, jumps, drift zones, street races, taxi times, chases, football), frontend (speedometer range, record labels, texts). Install all parts TOGETHER: agree in for-<name>.md, build in scratch copies, and physics puts the set in place once all tests pass.

# WEBSITE (user, 29 Dec evening). Build privately; NOTHING goes online until the user approves it
Goal: a real website: a home page with a Play button, then the full game, as plain static files that any host can serve, also from a subfolder. No server: saves live in the visitor's browser, leaderboards are personal.
Everything is our own original work: name, text, pictures (taken from our own game), icons, sounds. No other game's or maker's names, logos, art or wording, and no "like game X" lines. No trackers, no outside fonts or scripts, no invented reviews, player numbers or awards.
The local version (npm start), Docker and the zip must keep working exactly as now. The user plays on 5173: work in a scratch copy and install checked changes in one go.
1. BUILD (backend): `tools/build-web.mjs`, run by `npm run web`, writes `web-dist/`: index.html (home), play/ (game), shared/, vendor/three/ (only the files needed, with licence). All paths relative. `npm run web:preview` serves it on port 5195 under a subfolder, to prove it. No saves, notes, tests, usernames or local paths inside. A strict content security policy. List any size worth cutting.
2. STATIC MODE (frontend, api.js): when built for the web the game never calls /api and shows no "offline" warnings; saves in localStorage survive reloads and updates; settings get "Export save" and "Import save" (validated file). Shared leaderboard wording becomes personal bests.
3. HOME PAGE (frontend, website/): in the game's own look. Title and Play first, then real screenshots, race maps, Valmora, cars, race types, mini-games, controls for both devices, and a short line on where saves are kept. Works from 360 px to wide screens, keyboard and screen reader friendly, fast to load, respects reduced motion, has a share picture and page description.
4. DEVICE CHOICE (frontend): before the game starts, the visitor picks PC or Mobile, with the detected one preselected; it is remembered and can be changed in settings.
5. MOBILE (frontend; artist and world for speed): on-screen steering (buttons, with tilt as an option), gas (automatic by default), brake, nitro, handbrake, camera, pause; all roam actions; map by touch; landscape prompt; safe areas and notches; menus and HUD usable at 667x375 to 932x430 and on tablets; no zooming or page scrolling by accident; several fingers at once. A `phone` quality level: fewer cars drawn in detail, shorter view, less scenery and effects, lower resolution, aiming at 60 and never below 30 fps on a mid-range phone. Real phones cannot be tested here: use emulation and CPU throttling, and say so.
6. SMALL FIXES first (artist): Obsidyne and Mantelune dashboards are too dark to read.

## Website: the user's test phone is ANDROID (30 Dec)
- Main mobile target: Chrome on Android, landscape. Also keep Samsung Internet and Firefox in mind; iPhone Safari must still load and play, but comes second.
- Use Android's strengths where present, with a fallback: full screen and landscape lock on the Play tap, wake lock while driving, light vibration for bumps and landings (can be switched off), Back button = pause or back, never a lost race. Test address bar changes, gesture navigation at the edges, and screens around 800x360, 915x412 and 1280x800.
- Private test before anything is public: `npm run web:preview -- --lan` serves web-dist/ on the home Wi-Fi and prints the address to type into the phone. Off by default (without it: this computer only), serves web-dist/ only, never saves or other project files, and says how to stop it.
- Over plain http on Wi-Fi, browsers withhold tilt, wake lock and possibly more. The page must work without them and hide or explain the tilt option there. State which features need the final https address.
