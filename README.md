# ALPENGLOW GP

An original low-poly 3D arcade racer for the browser: 24 maps, 30 cars, 11 race types, a career in 8 phases,
and Valmora, an open world to drive around in. All cars, maps, people, art, music and sounds are generated in code.

## Run it

You need Node.js 22.12 or newer and a browser with WebGL 2.

```
npm install     # first time only
npm start       # then open http://localhost:5173
```

If the port is taken, use `PORT=5180 npm start`. Stop the game with Ctrl+C.

With Docker instead: `docker compose up -d --build`, then open http://localhost:5173. `docker compose down` stops it and keeps the saves.

**Sending it to a friend:** `npm run pack` makes `dist/alpenglow-gp.zip` without your saves in it. Send that file, not the game folder.
[docs/Instructions.md](docs/Instructions.md) explains what your friend has to do.

Progress is saved in `data/` (with Docker, in a Docker volume). If the server stops while you play, the game carries on in the
browser and sends your progress to the server when it returns.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate / brake | ↑ ↓ or W S | RT / LT |
| Steer | ← → or A D | Left stick or d-pad |
| Handbrake (easy drifts) | Hold Shift while steering, then let go for a boost | B |
| Nitro | Hold Space | A |
| Change camera, first person included | C | Y |
| Pause | Esc or P | Start |
| Menus | Arrows, Enter, Esc, or the mouse | D-pad, A, B |

In Valmora also:

| Action | Keyboard | Gamepad |
|---|---|---|
| Start what is offered | E | X |
| Map | M | Back |
| Taxi shift | T | Left stick click |
| Photo mode | F | Right stick click |
| Back to the road | R | D-pad up |
| Next radio station | N | D-pad down |
| Horn | H | LB |

Keys, auto accelerate, units, camera and graphics quality can be changed in Settings.

## Driving

- **Speed:** no car goes faster than 300 km/h. The slowest reach about 240 with everything on, the best nearly 300; dearer cars are above all quicker
  off the line and better in bends. Lap times from before this limit are kept and shown separately.
- **Drifting:** steer into the bend, hold the handbrake for about a second and let go for a boost. A tap on the brake while steering works too.
- **Nitro** is one bar. Hold the button to burn it, let go to keep the rest.
- **Pads** on the road refill it: a short one about a quarter, a long one the whole bar. A trail of coins leads to each.
- **Ramps** give 20% for a clean landing, barrel rolls 40%, drifts a little. Steering the other way catches a slide.
- **First person:** press C until you sit in the car. Every car has its own cockpit with working gauges.
- **Secret shortcuts** are hidden on every map. Once found, they appear on the small map.

## Race types

| Type | What happens |
|---|---|
| Championship | Race a full cup. Points decide who takes the trophy. |
| Quick Race | Pick a track, pick a car, go. |
| Time Trial | Just you, the road and your best ghost. |
| Elimination | Last place is cut at regular intervals. Stay ahead. |
| Endurance | Long race, thirsty engine. Do not miss the fuel cans. |
| Boss Duel | One rival. Nowhere to hide. |
| Frostbite | One car starts frozen and passes it on by touch. Stay warm the longest. |
| Relay | Three legs, three cars, one team. Hand over cleanly. |
| Checkpoint | Every gate buys a few more seconds. Do not run out. |
| Stunt Show | Ramps, rolls and drifts score. The finish line does not. |
| Lap Dash | A busy track, four laps, and only your best one counts. |

## Career

A phase opens when you finish the one before it in the top six and have enough stars. Every map belongs to one phase only.
Maps you have already raced can always be replayed. There are six difficulty levels, from Beginner to Legend.

| Phase | Map | Region | Conditions | Lap | Difficulty |
|---|---|---|---|---|---|
| 1. First Light Cup | Smaragd Lakes | Alpine Meadows | day, clear | 2.5 km | 1/5 |
| 1. First Light Cup | Hanakaze Hills | Blossom Country | dawn, clear | 2.9 km | 2/5 |
| 1. First Light Cup | Rosenhorn Pass | High Alps | sunset, clear | 3.2 km | 3/5 |
| 2. Coldwater Cup | Kvitsund Fjord | Northern Fjords | dawn, fog | 2.6 km | 2/5 |
| 2. Coldwater Cup | Costa Marea | White Coast | day, clear | 2.5 km | 2/5 |
| 2. Coldwater Cup | Blue Serac Run | Hvalis Glacier | day, snow | 3.1 km | 4/5 |
| 3. Golden Road Cup | Petalmeer Dyke | Low Country | day, clear | 2.8 km | 1/5 |
| 3. Golden Road Cup | Parrotfish Keys | Warm Shallows | day, clear | 3.2 km | 2/5 |
| 3. Golden Road Cup | Amber Plain | Thorntree Country | sunset, clear | 3.1 km | 2/5 |
| 4. Heat Haze Cup | Mirror Salt | Sky Flats | sunset, clear | 2.8 km | 1/5 |
| 4. Heat Haze Cup | Copper Arches | Sundown Desert | day, clear | 2.7 km | 2/5 |
| 4. Heat Haze Cup | Cinder Crown | Isla Brasa | sunset, storm | 2.8 km | 5/5 |
| 5. Night Shift Cup | Nordlys Mile | Polar Night | night, snow | 2.4 km | 3/5 |
| 5. Night Shift Cup | Neon Quay | Harbour City | night, rain | 3.2 km | 4/5 |
| 5. Night Shift Cup | Glowcap Hollow | Lantern Woods | night, clear | 3.0 km | 3/5 |
| 6. High Stone Cup | Goldlarch Dam | High Reservoir | day, clear | 2.8 km | 3/5 |
| 6. High Stone Cup | Biancara Steps | White Quarries | sunset, clear | 3.5 km | 4/5 |
| 6. High Stone Cup | Moonwake Dunes | Silent Erg | night, clear | 3.3 km | 3/5 |
| 7. Wild Weather Cup | Monsoon Canopy | Drowned Forest | day, storm | 2.6 km | 4/5 |
| 7. Wild Weather Cup | Steamglass Basin | Painted Springs | day, fog | 2.8 km | 3/5 |
| 7. Wild Weather Cup | Thunderhorn Col | Slate Range | dawn, storm | 3.1 km | 4/5 |
| 8. Alpenglow Grand Prix | Packdrift Sound | Outer Ice | dawn, fog | 2.8 km | 4/5 |
| 8. Alpenglow Grand Prix | Stillwater Icefall | Violet Gorge | sunset, snow | 3.0 km | 5/5 |
| 8. Alpenglow Grand Prix | Overcloud Ridge | Roof of the Range | dawn, clear | 3.1 km | 5/5 |

## Special cars

These six cannot be bought. Each has a skill and is earned with one achievement; the harder it is, the stronger the car.
Skills are switched off in Time Trial.

| Car | Skill | How to earn it |
|---|---|---|
| Firnwolf | Loses no speed off the road | Find 6 secret shortcuts |
| Bulwarrick | Shrugs off the first hard bump of every race | Win 6 races against 7 or more rivals with at most 3 bumps |
| Slipsilver | Slipstreams pull half as hard again | Win 10 races on Hard or above against 5 or more rivals |
| Cometine | Nitro pads fill the bar half as fast again | Win on Expert or above on 8 different tracks |
| Mantelune | More control in the air and softer landings | Land 150 clean barrel rolls and win 6 Stunt Shows on Hard or above |
| Aurelion | The nitro bar slowly refills by itself | Win all 8 cups, and win on Legend on 12 different tracks |

## Valmora

Free Roam is open from the start. Alps, a glacier, a lake, a forest, a canyon, a harbour city, vineyards and a coast, without loading screens:

- **Taxi shifts:** pick people up, get them there in time, earn tips for good driving
- **Car football:** one against one up to three against three; in the pause menu, or drive to the stadium
- **Cops and Robbers:** chase the Magpies as a Warden, or stay free until time runs out
- Street races, speed gates, drift zones, jumps, hidden collectibles, places to discover, and a photo mode

## Project structure

| Folder | Contents |
|---|---|
| `server/` | Web server and save/leaderboard/ghost API (plain Node; only this computer can connect) |
| `shared/` | Maps, cars, race types, career rules and achievements. Used by both server and browser |
| `shared/roam/` | The land, roads and places of Valmora |
| `public/js/physics/` | Handling, rivals, race rules, football ball. No graphics, so it also runs in Node |
| `public/js/roam/` | Traffic, taxi, football, chases and street races in Valmora |
| `public/js/world/` | Landscapes, roads, cars, people, cameras and effects (three.js) |
| `public/js/ui/`, `public/js/audio/` | Menus, race display, sound |
| `tests/` | Automated tests |
| `docs/` | `Instructions.md` (sending the game), `QA.md` (test results), `CONTRACT.md` (how the parts fit together) |

## Tests

```
npm test                                  # unit tests
npm run check                             # career locks, Valmora, race rules and activities, played by scripted drivers
npm run e2e                               # the whole game in headless Chrome
node tests/helpers/parallel.mjs           # the same, two browsers side by side
node tests/e2e.mjs career hover           # only some suites
docker compose --profile e2e run --rm --build e2e     # browser suites inside Docker
```

The browser tests need Google Chrome (set `CHROME_PATH` if it is not in /Applications). They use their own ports and temporary
data folders, so your saves are not touched.

Handy addresses: `http://localhost:5173/?autostart=alpine-pass` goes straight into a race, `http://localhost:5173/?roam=1` into Valmora.
