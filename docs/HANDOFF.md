# Handoff: version 2 paused on 2026-12-28

## Where things are
- `backups/v1/`: the finished version 1 the user likes (with Replay buttons). Play it with the real save:
  `cd /Users/srinivas/testfile/backups/v1 && ALPENGLOW_DATA_DIR=/Users/srinivas/testfile/data npm start`, then http://localhost:5173
- Project root: version 2, UNFINISHED. Do not give it to the user or run it on `data/` until it is checked.
- `backups/v2-wip-2026-12-28/`: copy of the unfinished work, plus a copy of the user's saves in `data-snapshot/`.
- Plan and interfaces: docs/CONTRACT.md, section "VERSION 2".

## What the user asked for (version 2)
Free roam in an open world, a taxi minigame, more cars, more maps, more difficulties, built by the agent team (six agents: frontend, backend, physics, world, qa, roam).
The user named existing games as inspiration. Everything must stay our own original design (see the originality rule in the contract).

## State when stopped (checked by the lead; agents gave no final reports)
| Area | State |
|---|---|
| backend | 24 cars and 6 difficulties in the catalogue; roam API code and tests exist. Still 6 cups: the new ones need the new track ids. |
| physics | roam.js, vehicle.js and path-driver.js written, developed against fake-map.js. Free-roam tests not written. Six-difficulty bands not confirmed. |
| world | shared/roam/map.js started but does NOT load: it imports shared/roam/objects.js, which does not exist yet. No roam renderer, no new tracks (still 12), new car bodies not confirmed. |
| roam | public/js/roam/index.js is still a stub; see the other files there for traffic/navigation/taxi progress. |
| frontend | roam UI started in public/js/ui/roam/; api.js, input.js and audio.js changed. Not tested. |
| qa | version 2 suites drafted (tests/helpers/suites-v2.mjs, roam-check.mjs, map-check.mjs). Not run against real modules. |

`npm test`: 129 of 130 pass. Failing: "npm start entry: uses the env vars, listens on 127.0.0.1 only, stops cleanly" (tests/server.test.js). Cause: the server cannot load shared/roam/map.js because objects.js is missing (step 1), so it prints an error at start-up. Rerun after step 1.
Browser suites were not run on this state.

## Next steps, in order
1. world: finish objects.js so map.js loads, and publish it. It blocks everyone else.
2. physics and roam: switch from the fake map to the real one. roam: replace the stub.
3. world: roam renderer, six new tracks, new bodies. backend: cups for the new tracks.
4. frontend: finish roam and taxi screens. qa: run all suites, including version 1 saves on a COPY of data/.
5. backend: confirm the server test passes once the map loads.
6. lead: run and look at everything, then switch the user from backups/v1 to the new version.

Resume the agents by name with SendMessage if they still exist; otherwise start new ones and point them to this file and the contract.
Rules: never edit `data/` or `backups/`; port 5173 is the user's.
