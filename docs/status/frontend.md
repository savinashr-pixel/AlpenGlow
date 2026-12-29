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
