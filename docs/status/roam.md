# roam: status

## State shapes (published; stable names, additions possible)
`createActivities({map, roam, profile, seed, difficulty})` -> `{state, step(dt), start(id, opts?), cancel(), setWaypoint(x,z)|null, setProfile(p), setDifficulty(id), dispose()}`
`start` returns `{ok, error?}`. `start('taxi')` begins a shift; `start(raceSiteId)` a street race; `start('football', {size:1..3, difficulty})` a match (the site id works too).
Call `step(dt)` once after every `Roam.step`. It owns `Roam.setTraffic(...)`: traffic, rivals and football cars are all in `roam.state.traffic` (kind 'traffic'|'rival'|'football').

state = {
  time, events: [], prompts: [{id,type,title,text,stars?}], waypoint: {x,z}|null,
  markers: [{id,type,x,z,name,stars?,discovered?,color?,heading?}],
  route: [{x,y,z}], routeVersion (changes when route does), routeLength (metres left),
  active: null | {id,type,title,phase:'countdown'|'running',countdown,score,unit:'m/s'|'pts'|'m'|'s',place,total,lap,laps,checkpoint:[i,n],
                  timeLeft,elapsed,distanceLeft,targets:[1*,2*,3*],stars,wrongWay,combo},
  taxi: null | Taxi, football: null | Football }
events (cleared at the start of each step): {type:'message',text,kind:'info'|'good'|'bad'|'big'}, {type:'sound',name},
  {type:'result', result:RoamResult, title, lines:[[label,value]], markerType?}, plus {type:'nearmiss'|'goal'|'kickoff'|'touch'|'save',...}.
marker types: speedtrap driftzone jump race collectible garage viewpoint landmark football taxi_waiting taxi_drop waypoint checkpoint finish.

Taxi = { phase:'free'|'riding'|'summary', shiftLeft, shiftTime, earned, fares, lost, combo, comboMult, chainLeft, chainMax, company, rank:{id,name},
  waiting:[{id,x,z,name,passenger,band:'short'|'medium'|'long',color,distance,pay}],
  fare: null | {passenger, personality, line, destId, destName, band, color, timeLeft, timeTotal, distance, base, tips, mood 0..1,
                wish: null|{id,text,progress,goal,done}},
  summary: null | {earned, fares, lost, bestCombo, grade, stars, shiftTime, tips, best, isBest, rank, line, lines:[[label,value]]} }

Football = { phase:'kickoff'|'play'|'goal'|'overtime'|'done', countdown, timeLeft, overtime:bool,
  size, difficulty, siteId, teams:[{id,name,short,color},{...}] (0 = the player's, attacks +z of the arena's local frame), score:[us,them],
  ball:{x,y,z,vx,vy,vz,r, qx,qy,qz,qw (spin), landing:{x,z,t}|null}, cars:[{id,team,isPlayer,name,x,z,heading,...}], goals:[{x,z} (ours),{x,z} (theirs)],
  arena:{x,z,hx,hz,rot}, lastTouch:{id,team}|null, lastScorer:{name,team,own,points,speed}|null, possession:[a,b], stats:{shots:[a,b],saves:[a,b]}, summary:null|{...} }

## RoamResult additions (backend)
- {type:'football', id:<site id>, score:<our goals>, stars:0..3, details:{goalsFor,goalsAgainst,won,size,difficulty,duration,overtime}, resultId}
- jump sites with `twist` (+-1) are barrel-roll spots: same type 'jump', score in metres.

## Football arena (world)
site {id, type:'football', name, x, z, heading, gate:{x,z,heading}, arena:{length, width, corner, wallH, goalW, goalH, goalDepth, y}}: flat floor at height y,
local +z = (sin heading, cos heading) = team 0 attacks this way; origin at the centre spot. Walls, corners (45 degree cuts of size `corner`) and goal boxes are in collidersNear.
Wanted size: length 110, width 74, corner 12, wallH 9, goalW 18, goalH 7, goalDepth 6.

## Taxi faces (3.1)
waiting[i] and the taxi_waiting markers: `passenger`, `look:{style:'baker'|'climber'|'clerk'|'cellist'|'granny'|'birder'|'student'|'angler', seed:int}`, `mood:'waiting'`.
fare: `look`, `face:'happy'|'scared'|'angry'|'delighted'` (live). `taxi.last`: null | {passenger, look, mood:'happy'|'delighted'|'angry', x, z, t}: the rider who just got out, for 6 s (t counts up): draw them at the kerb.

## Cops and Robbers (3.1): "Wardens and Magpies"
The force is the Valmora Road Wardens; the runaways are the Magpies (they borrow shiny things). No weapons, nobody hurt: a car that is worn down rolls to a stop.
`start('pursuit', {side:'cop'|'robber', count:1..6, difficulty})`. Side cop: count = Magpies to stop. Side robber: count = Warden cars after you. Sites (world): type 'pursuit' with side:'cop' (warden station) or 'robber' (hide-out), id 'ps-...' / 'ho-...', name, x, z on the road edge, heading.
Starting from the map is fine too: the player is taken to the nearest site of that side (or stays where they are when there is none).
prompt: {id:'pursuit:cop'|'pursuit:robber', type:'pursuit', title, text, side}. Marker type 'pursuit' (site), 'suspect' (a Magpie; `seen` false = last known position), 'warden' (a police car the player can see), 'hidearea' {x,z,r} (where the police search).

(The frontend's proposal is what is built.)
state.pursuit = null | {
  phase:'countdown'|'running'|'done', countdown, timeLeft, timeTotal, side, difficulty, caught, total, siteId, force:{name,short,color}, crew:{name,short,color},
  units:[{id,name,role,isPlayer,x,z,heading,state:'free'|'chased'|'hiding'|'boxed'|'caught',worn 0..1,boxed 0..1,seen, mode:'chase'|'cutoff'|'search'|'flee'|'cruise'|'caught', police, siren, lights}],
  targetId, worn 0..1, boxed 0..1, sight 0..1, status:'seen'|'hunted'|'hidden'|'clear', hidden, lastSeen:{x,z}, search:{x,z,r}|null, hideouts, bonus, score,
  summary: null | {won, side, caught, total, timeLeft, escaped, stars, score, title, line, lines} }
Traffic kinds 'police' | 'robber'. Prompt types 'police' | 'hideout' (id = site id). Markers: 'warden', 'suspect' {seen,worn}, 'hidearea' {r}.
events {type:'pursuit', kind:'spotted'|'hidden'|'hint'|'bump'|'boxed'|'caught', unitId, name}. Sounds: siren, spotted, hidden, caught.
Result {type:'pursuit', id:<site id>, score 0..3600, stars, details:{side, caught, total, timeLeft, duration, escaped, difficulty}}; side robber: total = number of Wardens.

## VERSION 3.3, speed limit (29 Dec evening): READY, waiting for the joint installation by physics
Files: scratchpad/roam/v33-ready (public/js/roam + tests/roam.test.js, 27 of 27 against physics/v33). The live folder still has the 3.2 version.
- Everything reads car stats; computer cars are capped at MAX_SPEED, the 1.18 catch-up speed too. Fastest seen: AI 266 km/h, player 294 km/h (best car, fully upgraded, endless nitro).
- Results carry `rules: 2`; a best from before the limit is not compared with, stars stay.
- Targets reset: speed traps (3 stars 175-215 km/h), jumps (plain ramp 18/29/39 m, roll 14/26/36 m). Drift targets and taxi rules unchanged: they still fit.
- Football: drivers steer better, never bump the ball home, kick-off is a drop ball. Own goals: 39 of 551 goals (7%: 1v1 4%, 2v2 19%, 3v3 8%). Before: 50 own goals to 210 points scored, so about a quarter or more; both earlier figures (1 in 5, 1 in 10) were too low.
Known gaps: checked by scripts only; race rivals can overlap for a moment on hard and above; jr-mesa needs a straight run-up of about 30 m.
