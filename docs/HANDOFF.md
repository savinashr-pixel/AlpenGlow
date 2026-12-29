# Handoff: stopped at the user's request on 30 December 2026 (usage limit)
## Finished
The game, version 3.3 (300 km/h limit), is complete and tested: 379 unit tests, 355 browser checks (docs/QA.md). Run: `npm start`, http://localhost:5173. Since then only brighter Obsidyne/Mantelune dashboards and a `phone` quality level for race worlds and the garage went in.
## Next steps, in order
1. Zip and Docker for friends: `npm run pack` and `docker compose build game` again (the files from 29 Dec 20:56 lack the brighter dashboards), then `node tests/helpers/zip-check.mjs`. Do not tell the user it is ready before this passes.
2. Static mode (frontend): wip/website/public/js (api-web.js, save-file.js, main.js, api.js). Written, to be tested and installed.
3. Home page: wip/website/website (index.html, home.css, img/). Finish, look at it from 360 to 2560 px, move to website/.
4. PC or Mobile choice and touch controls for Android: not started; plan in docs/status/frontend.md and docs/CONTRACT.md ("WEBSITE").
5. `phone` quality for Valmora: already in the live folder (public/js/world/roam-quality.js and most roam*.js, 30 Dec), but world was stopped before reporting. Verify it: qa's roam, seethrough and frame-rate suites on low, medium, high and phone. The files from before are in backups/scratch-2026-12-30/world/before-web.
6. Build: tools/build-web.mjs and preview-web.mjs exist; the `--lan` option for the phone test is to be confirmed. Then tests/helpers/web-check.mjs.
7. Lead looks at everything, the user tries it on an ANDROID phone, and only after the user's approval does anything go online.
## Rules
Original design only. Never touch data/ or backups/; port 5173 is the user's. The old driver 617275 was deleted at the user's request: never restore it. Agents work in scratch copies and install in one go. Full scratch copy (this Mac only): backups/scratch-2026-12-30.
Usage: the lead cannot see the percentage. Stop when the user says so, push after each finished piece, and prefer one or two agents at a time.
