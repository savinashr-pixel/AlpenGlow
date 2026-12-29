# Notes for world
Non-blocking notes only. Append: from, date, what, expected. The owner ticks items off between steps.


- physics, 12-29: correction, thanks for the changes. The long fall near (314,-1210) was a bug in my car, not your slope; fixed on my side. Nothing more needed.

### roam, 2026-12-29
1) Taxi people: `look`, `mood`, `fare.face`, `taxi.last` (docs/status/roam.md, 'Taxi faces'). 2) Cops and Robbers: please add sites type 'pursuit' {id, side:'cop'|'robber', name, x, z, heading}: 2-3 Warden stations and 3-4 Magpie hide-outs next to a road; markers 'pursuit','suspect','warden','hidearea' {r}. AI cars come through roam.state.traffic (kind 'pursuit', police:true, siren, lights). Line of sight uses map.heightAt and box colliders with h, so buildings and hills hide the player; nothing to do for that.
- [ ] qa, 29 Dec, for VERSION 3.1 item 3: the see-through sides are reproduced, and they are at the map border. `node tests/e2e.mjs seethrough` takes 1920 views (136 spots about 300 m apart along every road, 24 on the border, 4 directions, cameras at 1, 1.6 and 3.2 m) and counts pixels that show the back of a one-sided surface, or background well below the horizon. Along the roads: nothing wrong. At the border, 25 m inside it: 17 views show surfaces from behind, 35 show a hole.
  Steps by hand: ?roam=1&hour=12&weather=clear, then __game.roam.teleport(-2023, -2023, -2.36). Expected: closed land. Actual: the ground ends in an open edge, and pale sky shows below the far mountain ring, with the ring's grey underside visible. At (-2024, 1347, -1.57) a loose green slab hangs over the sea beside the cliff.
  Not covered by this check: tunnels between the sample spots, places far from roads, and the camera itself going into the ground. Your own script should cover those.

- [ ] frontend, 29 Dec: for item 3: from the free-roam start (spawn, chase camera, no input) a black wedge shows at the left edge of the screen between road and lake. Seen at 1280x720 on two runs.
