# world: status (second agent; took over 29 Dec)
Done: map data (shared/roam/*), createRoamWorld (public/js/world/roam.js) with terrain LOD, roads, pads, ramps, ice tunnels, day/night, weather, cars, cameras, photo camera.
Done: scenery streaming (roam-scenery.js), buildings (roam-buildings.js), plants and landmarks (roam-models.js), markers, passengers, brass hares, route (roam-marks.js), football ground and ball (roam-arena.js).
Dev viewer: public/js/world/roam-viewer.html (window.look({x,z,heading,hour,weather,marks,route,ball})).
Done: physics' map notes (pads off brows, rails on drops, rp-ice3 moved), warm-up so no shader compiles while driving, dispose frees all (0 geometries left).
Measured 29 Dec: every road driven; 93-213 draw calls, 0.5-1.1 M triangles, frame 9-13 ms median with a forced GPU wait, update under 5 ms; road ribbon within 0.1 m of heightAt (p99). Build 1.7 s.
VERSION 3.1 done: see-through gaps closed and checked by script (scratchpad world/gaps.js with roam-viewer.html?gaps=1): 1896 views along all roads, 632 off road, 384 at the border, 0 with sky showing under the horizon. Land rises under high bridges.
Done: public/js/world/people.js (12 people, police, 5 moods, drivers).
Done: drivers in all Valmora cars (instanced, within 60 m), passenger in the cab with live face, waiting and dropped-off people (roam-people.js), Warden posts, hide-outs, beacons, pursuit markers. setTaxi, setPursuit on the world.
Close-ups: scratchpad world/closeups/{passenger-*,driver,rider-*}.jpg.
Done: checked in the real game (drive, taxi with rider and drop-off, football, both sides of the pursuit) at 60 fps; fog, sea and start point fixed; dispose leaves 0 geometries.
Open: ui/roam/session.js must call world.setTaxi(A.taxi || null) each frame (asked in for-frontend.md); until then no rider shows in the cab and nobody at the drop-off.
Next: only fixes from qa.
VERSION 3.2 done and live (15:49, 29 Dec): `cockpit` camera (roam-cockpit.js, roam-camera.js; CAMERAS exported from roam.js), artist's interiors drawn in a second pass on layer 1, taxi rider beside you, patrol car, garage change; brake lights and rear smoke on `handbrake`. Files replaced are kept in scratchpad world/before32.
Next: look again at all cars once artist's own interiors for them are drawn.
3.3, my part, live 20:27 on 29 Dec: field of view, streaks and shake scale to LIMIT = 300/3.6 m/s (roam-camera.js); taxi rider in first person sits in the right fifth (people.js `near`, roam-people.js). All interiors seen in Valmora: patrol, cab and nine very different cars. Files replaced: scratchpad world/before33.
