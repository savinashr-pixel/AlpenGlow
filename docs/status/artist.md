# artist status: finished, 29 Dec evening
## Done (VERSION 3.2 and notes)
- Relay: body, wheels, driver, colour and far model change at the hand-over, for player and rivals; all legs are built while loading (18 ms frame at the change).
- interiors.js + interior-parts.js + interior-specs.js + interior-specs2.js: 30 cars and patrol, each its own dash, wheel, gauges, colours, gloves and personal detail. Gauges show the true speed (faces to 260-320 km/h) and nitro.
- `cockpit` view in races: small slow head movement, barrel rolls become a gentle sway, no rain or snow inside the car. index.js exports CAMERAS.
- Handbrake lights the brake lights and makes tyre smoke.
- 3.3, my part: field of view and speed streaks follow the new range (streaks from 48 m/s, widest view at 83.3 m/s).
- marble-quarry: water off the road, now a green lake in the open pit.
- Nibbin and Larkaby changed after qa's originality note.
- 30 Dec: Obsidyne and Mantelune dashboards readable; quality level `phone` for race worlds and the garage (terrain in tiles, 340 m of scenery, no shadows, few detailed cars, simple wheels, cheap sky). No real phone tested.
## Done earlier
- 24 tracks, 30 car designs + patrol, tyres, drivers, water, pads, ramps, shortcuts, 12 new maps.
## Known gaps
- Pressing C into the cockpit builds the interior then: one longer frame the first time.
- Mirrors in the cockpit are painted, they do not show the road behind.
- Interior gauges always read km/h, also when the player has chosen mph.
- Tunnel portals stand 4 m outside the road edge; a car on the verge can brush one visually.
- Work copy: scratchpad/artist/stage; install.sh there puts checked files in place.
