# frontend status
Done and checked: nitro bar (ui/gauge.js), stunt messages, HUD + results for the race types, mode select, 24 tracks by phase, career map, 30-car grid, special cars,
relay line-up, achievements, unlock screen, found shortcuts, taxi leaderboard, all Valmora screens (HUD, map, pause, photo, garage, taxi, street race, football), audio, 12 music moods.
Checked how: headless Chrome with screenshots; 1024x640, 1280x720, 2560x1440; arrow-key reach on 11 menu screens; first cup to the podium; simulated gamepad; v1 save offline.
Not done: sound was never listened to; no real gamepad; no frame-rate measurement with finished scenery; football arena and final frame rate wait for world.
Replay rule: career and track screens ask isUnlocked(profile,'track',id); Replay appears on raced maps of closed cups, checked against backend's live rule.
Next: fix what qa reports.

## 3.1
Done: item 9 (hover highlights only; `data-choice` in ui/dom.js and ui/ui.js; qa's hover suite 6 of 6), item 10 screens (setup, HUD, minimap and map pins, result, siren and chase sounds), relay results list teams.
Item 6: no fixed nitro numbers in any text; the HUD shows the value physics sends.
Not done: a win as Cop has not been seen on screen; sirens not listened to; Cops and Robbers not tried with a gamepad.

## 3.2
Live since 29 Dec afternoon: handbrake on Shift and gamepad B (races and Valmora), Space = nitro only, old saved keys carried over, pause tables show the driver's own keys, tips, best results in the Cops and Robbers setup. Valmora horn on the gamepad moved from B to LB.
Prepared: `cockpit` in the C cycle and settings appears by itself when world/index.js and world/roam.js export CAMERAS with it. Next: check the HUD in that view.

3.2 finished on my side. Valmora cockpit is live; races follow when artist installs the staged interiors (tested against that stage).
## 3.3
Ready in scratchpad/frontend/v33 (seven files listed in for-physics.md), waits for the joint installation by physics. Speedometer range, sound and minimap range, records before and after the limit, separate boards and ghosts, texts.

## WEBSITE (work copy: scratchpad/frontend/web; live folder untouched since web-base)
- [x] step 1 written: api-web.js (saves in localStorage), save-file.js (validated import), export/import/start over in settings, relative paths in index.html. Next: build and test it, then home page.
- [~] step 2: website/ written (mkhome.mjs makes index.html from the catalogue; home.css). Real pictures taken with pics.mjs and pics2.mjs into scratchpad/frontend/pics; next: choose, convert to webp, look at 360 to 2560 px.
- Plan for touch: public/js/device.js (choice kept per device), touch.js (data-touch buttons), body.mobile layouts at the end of style.css.
