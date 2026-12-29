# ALPENGLOW GP

An original low-poly 3D arcade racer for the browser: 12 maps, 12 cars, 6 race modes and a career.
All cars, maps, art, music and sounds are generated in code.

## Run it

You need Node.js 22.12 or newer (built and tested on 26) and a browser with WebGL 2.

```
npm install     # first time only
npm start       # then open http://localhost:5173
```

If the port is taken, use `PORT=5180 npm start`. Stop the game server with Ctrl+C.

Progress is saved in `data/`. If the server stops while you play, the game carries on in the browser and sends
your progress to the server when it returns.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate / brake | ↑ ↓ or W S | RT / LT |
| Steer | ← → or A D | Left stick or d-pad |
| Drift | Brake while turning in, then let go for a boost | LT + steer |
| Nitro | Space or Shift | A |
| Change camera | C | Y |
| Pause | Esc or P | Start |
| Menus | Arrows, Enter, Esc, or the mouse | D-pad, A, B |

Keys, auto accelerate, units, camera and graphics quality can be changed in Settings.

## Race modes

| Mode | What happens |
|---|---|
| Championship | A cup of several races; points decide the winner. Played from Career |
| Quick Race | One race against 19 rivals |
| Time Trial | Three laps alone against the saved best ghost |
| Elimination | 12 cars, last place is cut at intervals |
| Endurance | Twice the laps, and fuel runs out unless you collect cans |
| Boss Duel | One against one |

Stars earned in races open more cups, tracks and cars. Credits buy cars and upgrades (engine, tyres, nitro, tank).

## Maps

| Map | Region | Conditions | Lap | Difficulty |
|---|---|---|---|---|
| Rosenhorn Pass | High Alps | sunset, clear | 3.2 km | 3/5 |
| Blue Serac Run | Hvalis Glacier | day, snow | 3.1 km | 4/5 |
| Smaragd Lakes | Alpine Meadows | day, clear | 2.5 km | 1/5 |
| Kvitsund Fjord | Northern Fjords | dawn, fog | 2.6 km | 2/5 |
| Nordlys Mile | Polar Night | night, snow | 2.4 km | 3/5 |
| Cinder Crown | Isla Brasa | sunset, storm | 2.8 km | 5/5 |
| Copper Arches | Sundown Desert | day, clear | 2.7 km | 2/5 |
| Costa Marea | White Coast | day, clear | 2.5 km | 2/5 |
| Hanakaze Hills | Blossom Country | dawn, clear | 2.9 km | 2/5 |
| Neon Quay | Harbour City | night, rain | 3.2 km | 4/5 |
| Monsoon Canopy | Drowned Forest | day, storm | 2.6 km | 4/5 |
| Mirror Salt | Sky Flats | sunset, clear | 2.8 km | 1/5 |

## Project structure

| Folder | Contents |
|---|---|
| `server/` | Web server and save/leaderboard/ghost API (plain Node, listens on this computer only) |
| `shared/` | Track data and geometry, car and mode catalogue, career rules. Used by both server and browser |
| `public/js/physics/` | Handling, rivals, race rules. No graphics, so it also runs in Node |
| `public/js/world/` | Landscapes, roads, cars, cameras and effects (three.js) |
| `public/js/ui/`, `public/js/audio/` | Menus, race display, sound |
| `tests/` | Automated tests |
| `docs/` | `CONTRACT.md` (how the parts fit together), `QA.md` (test results) |

## Tests

```
npm test                              # rules, physics, tracks and server
npm run e2e                           # the whole game in headless Chrome
node tests/e2e.mjs tracks fps         # only some areas
node tests/helpers/sim.mjs            # every map in every mode, without graphics
```

The browser tests need Google Chrome (set `CHROME_PATH` if it is not in /Applications). They use port 5185 and a
temporary data folder, so your saves are not touched.

Handy address: `http://localhost:5173/?autostart=alpine-pass` goes straight into a race.
