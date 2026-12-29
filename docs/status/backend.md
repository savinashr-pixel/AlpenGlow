# backend status
## Done
- Catalogue: 30 cars (6 special), 11 modes, 8 cups x 3 tracks, 25 achievements (counts checked against the user's real driving).
- Unlock rule and Replay rule, tested on the server and through the real api.js offline (tests/career.test.js).
- Server checks for new race types, feats, shortcuts, football, Valmora secrets. HOST and ALPENGLOW_ALLOWED_HOSTS env.
- Dockerfile (game, test, e2e), compose.yaml, .dockerignore, server/pack.mjs, docs/SHARING.md. Built and run; saves survive restarts.
- Pursuit (cops and robbers) results, pay caps, two achievements (27 in total). Coins at pads: counted from buildTrack, payouts stay capped.
- User's newest saves (copy of 2026-12-29-morning): load unchanged, nothing lost. The 9,999,999 credits were not earned by play (13 races, 436,600 spent, no way above the cap in the code); left alone. The cap now never cuts a balance.
## In progress
- Full browser list inside Docker.
## Next
- Final image and zip when physics, artist and roam are finished: `docker compose build game`, `npm run pack`.
