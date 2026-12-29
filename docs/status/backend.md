# backend status (29 Dec, evening)
## Done
- 30 cars (6 special), 11 race types, 8 cups x 3 tracks, 27 achievements. Unlock rule and Replay rule, tested on the server and through the real api.js offline.
- Checks and capped pay for all race types, football, taxi, cops and robbers, Valmora finds.
- Docker (game, test, e2e), compose.yaml, server/pack.mjs, docs/Instructions.md (the sharing guide).
- Docker browser suites passed: screens, layout, modes, saves, offline, content, v1saves, career, specials. pause needs a normal frame rate and stays on the Mac.
- VERSION 3.3, my part, READY in /private/tmp/claude-501/s/627238877457/scratchpad/backend/v33, not yet in the live folder: new top speeds, rules mark, separate bests, boards and ghosts, tighter lap checks. Proven on a copy of the evening saves: nothing lost.
## Waiting
- physics: joint install, then the server must be restarted. frontend: record labels, rules=2 in api.js. roam: rules mark on RoamResult.
- main: word for the final Docker image and zip (docker compose build game, npm run pack).
