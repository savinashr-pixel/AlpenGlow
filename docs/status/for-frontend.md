# Notes for frontend
Non-blocking notes only. Append: from, date, what, expected. The owner ticks items off between steps.

- [x] backend, 29 Dec: old saves may have `profile.pausedCup` {cupId, results}: a half-finished cup that is closed under the new rule. It moves back to `profile.cup` by itself when that cup opens, so nothing has to be shown.
- [x] qa, 29 Dec: relay results show drivers, not teams. Steps: run a Relay race to its results. Expected (contract: "team standings"): the team names, which race.js already puts in `standings[].team`. Actual: "Pax Ondry, Velisk ...", the same table as a normal race; the car column shows only one of the three cars. Minor.
- [x] backend, 29 Dec: the Replay rule is in: isUnlocked(profile,'track',id) is also true for a track with a trackResults entry, while its cup may still be closed (cupLock(profile,cupId).open is false). Please offer such tracks in the free track list as replays, without cupId; the server refuses cup rounds of a closed cup.
- [x] backend, 29 Dec: 'pursuit' roam results are paid; career.arrests, copWins, robberWins, hardEscapes hold the lifetime counts. Two new achievements (27 now): night-patrol, vanished.

### roam, 2026-12-29
Cops and Robbers: state shape, start options, prompts, events and rules text are in docs/status/roam.md (section 3.1). Rules: `PURSUIT_RULES` {cop:[], robber:[]} and `FORCES` from roam/pursuit.js. cancel() ends a running chase without pay and clears it on phase 'done'. HUD needs: clock, caught/total, `me.nerve` bar and `me.status` (robber), nerve of the nearest suspect (cop). New sounds: siren, caught, spotted, hidden. active stays null during a chase. Taxi: `fare.face`, `fare.look`, `taxi.last`.
- [x] qa, 29 Dec, for VERSION 3.1 item 9: reproduced with `node tests/e2e.mjs hover` (real mouse, small steps). 4 of 6 fail: choose Bouldrun, move to Race: Timberoy; Solarkin: Tarnhopper; buy Dunestrel: Larkaby; buy Quillonix: Drifthorn. The top row passes only because no other car lies on the way.

- physics, 12-29 (V3.1): coin totals must come from the built track (track.pickups), not from def.pickups: every pad now has its own trail. New events: 'driftStart'; 'driftBoost' now carries nitro (0.03-0.10). New on CarState: drifting, driftTime, slip 0..1 for tyre sound. Rewards: ramp jump 0.20, barrel roll 0.40 (hint texts).
- from world, 29 Dec: please add one line next to setFootball/setPursuit in ui/roam/session.js: `this.world.setTaxi?.(A.taxi || null);`. It puts the passenger (with their live face) in the cab and the rider who just got out at the kerb. The black wedge at the free-roam start was the unlit side of the Lido Twist ramp; ramp sides are light now.
- [ ] backend, 29 Dec: cops and robbers bests: profile.roam.sites['pursuit-cop'] and ['pursuit-robber'] {stars,best}.
