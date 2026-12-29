// Browser suites for Valmora and for version 3 screens. e2e.mjs passes its helpers in.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CARS, CUPS, TAXI_CAR } from '../../shared/catalog.js';
import { newProfile } from '../../shared/progression.js';
import { ROAM } from '../../shared/roam/map.js';
import { TRACKS } from '../../shared/tracks.js';
import { newPage, shot, sleep } from './harness.mjs';

export default (h) => {
  const { R, assert, open, go, click, enterCup, onward, start, drive, waitScreen, prof, noProblems, layoutOk, unreachable, reload, browser, runToResults, SIZES } = h;

  // ---------- helpers ----------
  const roam = async (page, opts = {}) => {
    await page.evaluate(async (o) => { __game.setInput(null); await __game.startRoam(o); }, opts);
    await waitScreen(page, 'roam', 60000);
  };
  /** Simulated driving with one fixed input. */
  const run = (page, sec, input) => page.evaluate((s, i) => { __game.setInput(i); __game.fastForward(s); __game.setInput(null); }, sec, input ?? { throttle: 1 });
  const tele = (page, x, z, a = 0) => page.evaluate((X, Z, A) => { __game.roam.teleport(X, Z, A); __game.fastForward(0.1); }, x, z, a);
  const carPos = (page) => page.evaluate(() => { const p = __game.roam.state.player.pos; return [p.x, p.z]; });
  /** The nearest road point to a place: [x, z, heading]. */
  const road = (x, z) => {
    let b = null, bd = Infinity;
    for (const r of ROAM.roads) for (let i = 0; i + 1 < r.points.length; i++) {
      const p = r.points[i], q = r.points[i + 1], d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; b = [p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z)]; }
    }
    return b;
  };
  /** Drives a taxi shift with the scripted driver, in simulated time, until a condition on the activity state A holds. */
  const pilot = (page, stop, max) => page.evaluate(async (cond, limit) => {
    const { createRoamAutopilot } = await import('/js/physics/path-driver.js');
    const g = __game, s = g.session, met = new Function('A', `return (${cond})`), ap = createRoamAutopilot(s.roam, { skill: 0.7, lane: 1.2 });
    let goal = null, asked = -1, t = 0;
    for (; t < limit && !met(s.act.state) && !s.paused; t += 1 / 30) {
      const A = s.act.state, me = s.player.pos, far = (m) => Math.hypot(m.x - me.x, m.z - me.z);
      const want = A.taxi?.fare ? A.markers.find((m) => m.type === 'taxi_drop') : A.taxi?.waiting.slice().sort((a, b) => far(a) - far(b))[0];
      if (want && (want.id !== goal || (ap.done && far(want) > 10 && Math.floor(t) !== asked))) {
        asked = Math.floor(t);
        const r = s.act.nav.route(me, want, { heading: s.player.heading });
        if (r) { ap.follow(r.points); goal = want.id; }
      }
      g.setInput({ ...ap(1 / 30) }); s.step(1 / 30);
    }
    g.setInput(null);
    return !!met(s.act.state);
  }, stop, max);

  return {
    async roam() {
      const s = await open(), { page } = s;
      await R.check('roam', 'opens from the main menu by mouse', async () => {
        await go(page, 'menu'); await sleep(1200); await click(page, 'freeroam'); await waitScreen(page, 'roam', 60000);
        await sleep(1500); await shot(page, 'roam-start'); await layoutOk(page);
      });
      if (!(await page.evaluate(() => !!__game.roam))) await roam(page);
      for (const r of ROAM.regions) {
        await R.check('roam', `region ${r.id}: drives, and the ground drawn is under the wheels`, async () => {
          await tele(page, ...road(r.center.x, r.center.z));
          for (let i = 1; i <= 3; i++) { await run(page, 3.5); await sleep(700); await shot(page, `region-${r.id}-${i}`); }
          const f = await page.evaluate(async () => {
            const T = await import('three'), { world, roam: q } = __game, p = q.state.player;
            const ray = new T.Raycaster(new T.Vector3(p.pos.x, p.pos.y + 60, p.pos.z), new T.Vector3(0, -1, 0)); ray.far = 200;
            const skip = (o) => { for (let k = o; k; k = k.parent) if (/car|player|sky|fx|cloud|marker|shadow|route/i.test(k.name)) return true; return false; };
            const list = [];
            world.scene.updateMatrixWorld(true);
            world.scene.traverse((o) => { if (o.isMesh && o.visible && !skip(o)) list.push(o); });
            const gaps = ray.intersectObjects(list, false).map((k) => Math.abs(k.point.y - p.pos.y));
            return { near: gaps.length ? Math.min(...gaps) : null, air: p.airborne };
          });
          assert(f.near !== null, 'nothing is drawn under the car');
          assert(f.air || f.near < 0.6, `the ground drawn is ${f.near.toFixed(2)} m from the wheels`);
        });
      }
      const skies = { night: { hour: 0.5 }, dawn: { hour: 6.5 }, noon: { hour: 12 }, dusk: { hour: 19 }, storm: { hour: 15, weather: 'storm' }, snow: { hour: 11, weather: 'snow' }, fog: { hour: 9, weather: 'fog' } };
      for (const [name, o] of Object.entries(skies)) {
        await R.check('roam', `${name} starts and is photographed`, async () => {
          await roam(page, { ...ROAM.spawn, ...o }); await run(page, 4); await sleep(900); await shot(page, `sky-${name}`);
        });
      }
      await R.check('roam', 'real keys drive, R recovers, the position is kept over a reload', async () => {
        await roam(page, { fresh: true });
        await page.keyboard.down('ArrowUp'); await sleep(3500); await page.keyboard.up('ArrowUp');
        assert(await page.evaluate(() => __game.roam.state.player.speed) > 12, 'holding Up does not drive');
        await tele(page, 900, -900); await page.keyboard.press('r'); await sleep(400);
        const off = await page.evaluate(async () => {
          const { nearestRoad } = await import('/js/physics/roam.js'), p = __game.roam.state.player.pos;
          return nearestRoad(__game.session.map, p.x, p.z).dist;
        });
        assert(off < 8, `R leaves the car ${off.toFixed(0)} m from a road`);
        const a = await carPos(page);
        await page.keyboard.press('Escape'); await waitScreen(page, 'roampause'); await shot(page, 'roam-pause'); await layoutOk(page);
        await click(page, 'quit'); await waitScreen(page, 'menu'); await sleep(800);
        await reload(page); await roam(page);
        const b = await carPos(page);
        assert(Math.hypot(a[0] - b[0], a[1] - b[1]) < 30, `left at ${a.map(Math.round)}, back at ${b.map(Math.round)}`);
      });
      await R.check('roam', 'no console errors', () => noProblems(s));
      await s.close();
    },

    async roamui() {
      const s = await open(), { page } = s;
      await roam(page, { fresh: true }); await run(page, 2);
      await R.check('roamui', 'map: open with M, zoom, pick, set a waypoint, see a route, clear it', async () => {
        await page.keyboard.press('m'); await waitScreen(page, 'roammap'); await sleep(500); await shot(page, 'roam-map');
        await page.keyboard.down('Equal'); await sleep(400); await page.keyboard.up('Equal');
        await page.keyboard.press('Enter'); await sleep(200); await click(page, 'waypoint'); await waitScreen(page, 'roam');
        await page.evaluate(() => { const t = __game.session.R.taxiStops.at(-1); __game.session.setWaypoint(t.x, t.z, t.name); });
        await run(page, 2.5, { throttle: 0.3 });
        assert(await page.evaluate(() => __game.activities.state.route.length) > 2, 'no route to the waypoint');
        await sleep(500); await shot(page, 'roam-route');
        await page.keyboard.press('m'); await waitScreen(page, 'roammap'); await click(page, 'clear'); await sleep(200);
        assert(!(await page.evaluate(() => __game.activities.state.waypoint)), 'the waypoint is still set');
        await page.evaluate(() => __game.session.resume()); await waitScreen(page, 'roam');
      });
      await R.check('roamui', 'the map filters change what is drawn, and stay as set', async () => {
        const look = () => page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return document.querySelector('.mapcv').toDataURL(); });
        const filters = () => page.evaluate(() => [...document.querySelectorAll('#ui [data-action="filter"]')].map((b) => [b.dataset.id, b.getAttribute('aria-pressed')]));
        await go(page, 'roammap'); await sleep(400); let last = await look(), changed = 0; const ids = (await filters()).map(([id]) => id);
        for (const id of ids) { await click(page, 'filter', id); await sleep(150); const now = await look(); if (now !== last) changed++; last = now; }
        assert((await filters()).every(([, on]) => on === 'false'), 'a filter did not switch off'); assert(changed >= 3, `only ${changed} of ${ids.length} filters changed the picture`); await shot(page, 'map-unfiltered');
        await go(page, 'roampause'); await go(page, 'roammap'); assert((await filters()).every(([, on]) => on === 'false'), 'the filters were forgotten');
        for (const id of ids) await click(page, 'filter', id);
        await page.evaluate(() => __game.session.resume()); await waitScreen(page, 'roam');
        return `${changed} of ${ids.length} changed the picture`;
      });
      await R.check('roamui', 'travel works to a place that was found', async () => {
        const p = ROAM.places[0], q = ROAM.places.at(-1);
        await tele(page, p.x, p.z); await run(page, 3, {}); await tele(page, q.x, q.z); await run(page, 2, {}); await sleep(600);
        assert((await prof(page)).roam.discovered.some((d) => d.includes(p.id)), `${p.id} was not discovered`);
        assert(await page.evaluate((id) => __game.session.travel(__game.session.R.places.find((k) => k.id === id)), p.id), 'travel was refused');
        const [x, z] = await carPos(page), d = Math.hypot(x - p.x, z - p.z);
        assert(d < 120, `arrived ${d.toFixed(0)} m away`);
      });
      await R.check('roamui', 'photo mode moves the camera, saves, and gives the camera back', async () => {
        const cam = () => page.evaluate(() => __game.world.camera.position.toArray());
        await page.keyboard.press('f'); await waitScreen(page, 'roamphoto'); await sleep(600); await shot(page, 'photo-1');
        const a = await cam();
        await page.keyboard.down('ArrowRight'); await sleep(900); await page.keyboard.up('ArrowRight');
        const b = await cam();
        assert(Math.hypot(...a.map((v, i) => v - b[i])) > 1, 'the camera did not move');
        await click(page, 'save'); await sleep(900); await shot(page, 'photo-2');
        await page.evaluate(() => __game.session.resume()); await waitScreen(page, 'roam');
      });
      await R.check('roamui', 'a garage changes the car', async () => {
        const g = ROAM.places.find((k) => k.kind === 'garage'), id = CARS[1].id;
        await page.evaluate(async (c) => { const r = await __game.app.api.buyCar(__game.profile, c); if (r.profile) __game.app.profile = r.profile; }, id);
        await tele(page, g.x, g.z); await run(page, 0.6, {});
        await page.keyboard.press('e'); await waitScreen(page, 'roamcars'); await shot(page, 'roam-garage'); await layoutOk(page);
        await click(page, 'car', id); await waitScreen(page, 'roam');
        assert(await page.evaluate(() => __game.roam.state.player.carId) === id, 'the car did not change');
      });
      for (const [w, hh] of SIZES) {
        for (const name of ['roampause', 'roammap', 'roamphoto', 'roamcars', 'footballsetup']) {
          await R.check('roamui', `${name} at ${w}x${hh}`, async () => {
            await page.setViewport({ width: w, height: hh }); await go(page, name); await sleep(350);
            await shot(page, `screen-${name}-${w}`); await layoutOk(page);
          });
        }
      }
      await R.check('roamui', 'no console errors', () => noProblems(s));
      await s.close();
    },

    async activities() {
      const s = await open(), { page } = s;
      await roam(page, { fresh: true });
      await R.check('activities', 'a street race from its prompt to its result, and it pays', async () => {
        const r = ROAM.sites.find((k) => k.type === 'race'), before = (await prof(page)).credits;
        await tele(page, r.x, r.z, r.heading); await run(page, 0.5, {});
        await page.keyboard.press('e'); await sleep(300);
        assert(await page.evaluate(() => __game.activities.state.active?.type) === 'race', 'E at the start does not begin the race');
        await sleep(700); await shot(page, 'street-race');
        await page.evaluate(async () => {
          const { createRoamAutopilot } = await import('/js/physics/path-driver.js'), g = __game, q = g.session, pts = q.act.state.route.slice(), cum = [0];
          for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
          // Piece by piece: a circuit passes its own end on lap 1, which the driver would take for arrival.
          const ap = createRoamAutopilot(q.roam, { skill: 0.8 }); let from = 0, len = 0;
          const load = (i) => { let j = i; while (j < pts.length - 1 && cum[j] - cum[i] < 700) j++; from = i; len = cum[j] - cum[i]; ap.follow(pts.slice(i, j + 1)); };
          load(0);
          for (let t = 0; t < 400 && !q.paused; t += 1 / 30) {
            if (ap.progress * len > 300 && cum.at(-1) - cum[from] > 700) { let i = from; while (cum[i] - cum[from] < ap.progress * len - 10) i++; load(i); }
            g.setInput(q.act.state.active?.phase === 'running' ? { ...ap(1 / 30) } : { throttle: 0 }); q.step(1 / 30);
          }
          g.setInput(null);
        });
        await waitScreen(page, 'roamresult'); await sleep(700); await shot(page, 'street-result'); await layoutOk(page);
        const got = (await prof(page)).credits - before; assert(got > 0, 'the race paid nothing');
        await click(page, 'continue'); await waitScreen(page, 'roam');
        return `+${got} credits`;
      });
      await R.check('activities', 'a speed trap and a collectible count, and survive a reload', async () => {
        const t = ROAM.sites.find((k) => k.type === 'speedtrap'), c = ROAM.sites.find((k) => k.type === 'collectible');
        await tele(page, t.x - Math.sin(t.heading) * 90, t.z - Math.cos(t.heading) * 90, t.heading);
        await page.evaluate(() => { __game.roam.vehicle.c.v = 45; }); await run(page, 5); await sleep(500); await shot(page, 'speedtrap');
        await tele(page, c.x, c.z); await run(page, 2, {}); await sleep(700);
        const p = await prof(page);
        assert(p.roam.sites[t.id] && p.roam.collectibles.includes(c.id), JSON.stringify(p.roam).slice(0, 300));
        await reload(page); const q = await prof(page);
        assert(JSON.stringify(q.roam.sites) === JSON.stringify(p.roam.sites) && q.credits === p.credits, 'changed over a reload');
      });
      await R.check('activities', 'no console errors', () => noProblems(s));
      await s.close();
    },

    async taxi() {
      const s = await open(), { page } = s;
      await roam(page, { fresh: true });
      await R.check('taxi', 'T starts a shift in the cab; two riders are delivered; the summary pays; my car comes back', async () => {
        const mine = () => page.evaluate(() => __game.roam.state.player.carId), own = await mine(), before = (await prof(page)).credits;
        await page.keyboard.press('t'); await sleep(500);
        assert(await mine() === TAXI_CAR, 'the shift is not in the cab');
        assert(await pilot(page, 'A.taxi && A.taxi.fare', 200), 'nobody got in within 200 s'); await sleep(900); await shot(page, 'taxi-ride');
        assert(await pilot(page, 'A.taxi && A.taxi.fares >= 2', 400), 'two riders were not delivered within 400 s'); await sleep(500); await shot(page, 'taxi-free');
        await page.evaluate(() => __game.activities.cancel()); await run(page, 0.5, {});
        await waitScreen(page, 'taxisummary'); await sleep(700); await shot(page, 'taxi-summary'); await layoutOk(page);
        const p = await prof(page);
        assert(p.roam.taxi.totalFares >= 2 && p.credits > before, `${before} -> ${p.credits} credits, ${JSON.stringify(p.roam.taxi)}`);
        await click(page, 'continue'); await waitScreen(page, 'roam');
        assert(await mine() === own, 'my own car did not come back');
        return `${p.roam.taxi.totalFares} rides, +${p.credits - before} credits`;
      });
      await R.check('taxi', 'no console errors', () => noProblems(s));
      await s.close();
    },

    async football() {
      const s = await open(), { page } = s, site = ROAM.sites.find((k) => k.type === 'football'), gate = site.gate || site;
      await roam(page, { fresh: true });
      await R.check('football', 'the pause menu leads to a match from anywhere', async () => {
        await page.keyboard.press('Escape'); await waitScreen(page, 'roampause'); await click(page, 'football'); await waitScreen(page, 'footballsetup');
        await click(page, 'kickoff'); await waitScreen(page, 'roam'); assert(await page.evaluate(() => !!__game.activities.state.football), 'no match began');
        await page.evaluate(() => { __game.session.stopActivity(); __game.fastForward(0.2); });
      });
      for (const size of [1, 2, 3]) {
        await R.check('football', `${size} against ${size}: from the gate to full time, and it pays`, async () => {
          const before = (await prof(page)).credits;
          await tele(page, gate.x, gate.z, gate.heading ?? 0); await run(page, 0.5, {});
          await page.keyboard.press('e'); await waitScreen(page, 'footballsetup'); await shot(page, 'football-setup'); await layoutOk(page);
          await page.evaluate((n) => Object.assign(__game.session.matchOpts, { size: n, difficulty: 'normal' }), size);
          await click(page, 'kickoff'); await waitScreen(page, 'roam');
          const cars = await page.evaluate(() => __game.activities.state.football?.cars.length);
          assert(cars === size * 2, `${cars} cars`);
          await run(page, 6); await sleep(700); await shot(page, `football-${size}`);
          await page.evaluate(() => {
            const g = __game, q = g.session;
            for (let t = 0; t < 500 && !q.paused && q.act.state.football; t += 1 / 30) {
              const b = q.act.state.football.ball, me = q.player, a = Math.atan2(b.x - me.pos.x, b.z - me.pos.z) - me.heading;
              g.setInput({ throttle: 1, steer: Math.max(-1, Math.min(1, -2 * Math.atan2(Math.sin(a), Math.cos(a)))) }); q.step(1 / 30);
            }
            g.setInput(null);
          });
          await waitScreen(page, 'footballresult'); await sleep(700); await shot(page, `football-result-${size}`); await layoutOk(page);
          const got = (await prof(page)).credits - before; assert(got > 0, 'the match paid nothing');
          await click(page, 'continue'); await waitScreen(page, 'roam');
          return `+${got} credits`;
        });
      }
      await R.check('football', 'no console errors', () => noProblems(s));
      await s.close();
    },

    /** improvements.md, second list: cops and robbers in free roam, from the menu to the result. */
    async pursuit() {
      const s = await open(), { page } = s; await roam(page, { fresh: true });
      const won = {};
      for (const [side, count, difficulty] of [['cop', 1, 'beginner'], ['cop', 3, 'normal'], ['robber', 1, 'beginner'], ['robber', 4, 'legend']]) {
        await R.check('pursuit', `${side} against ${count} on ${difficulty}: set up, chase, result, paid once`, async () => {
          const before = (await prof(page)).credits;
          await page.keyboard.press('Escape'); await waitScreen(page, 'roampause'); await click(page, 'pursuit'); await waitScreen(page, 'pursuitsetup'); await sleep(500);
          await shot(page, 'pursuit-setup'); await layoutOk(page); const miss = await unreachable(page); assert(!miss.length, `not reachable by keyboard: ${miss}`);
          await page.evaluate((o) => Object.assign(__game.session.chaseOpts, o), { side, count, difficulty }); await click(page, 'startchase'); await waitScreen(page, 'roam');
          const chase = (sec) => page.evaluate(async (limit) => {
            const { createRoamAutopilot } = await import('/js/physics/path-driver.js'), g = __game, q = g.session; const ap = (window.__chase = window.__chaseOf === q.act.state.pursuit ? window.__chase : createRoamAutopilot(q.roam, { skill: 0.85, lane: 1 })); window.__chaseOf = q.act.state.pursuit;
            let k = window.__chaseK || 0, i = 0; for (let t = 0; t < limit && !q.paused && q.act.state.pursuit; t += 1 / 30, i++) {
              const S = q.act.state.pursuit, me = q.player.pos, at = (c) => ({ x: c.x ?? c.pos.x, z: c.z ?? c.pos.z }), far = (c) => Math.hypot(at(c).x - me.x, at(c).z - me.z); let goal = null;
              if (S.side === 'cop') { if (i % 20 === 0) goal = S.cars.filter((c) => c.role === 'robber' && c.mode !== 'caught').sort((a, b) => far(a) - far(b))[0]; if (goal) goal = at(goal); } else if (ap.done || i % 1500 === 0) goal = q.R.taxiStops[(k += 19) % q.R.taxiStops.length];
              if (goal) { const w = q.act.nav.route(me, goal, { heading: q.player.heading }); if (w) ap.follow(w.points); }
              let inp = S.phase === 'running' ? { ...ap(1 / 30) } : { throttle: 0 };
              const c = S.side === 'cop' && S.phase === 'running' && S.cars.filter((y) => y.role === 'robber' && y.mode !== 'caught').sort((y, z) => far(y) - far(z))[0];
              if (c && far(c) < 90) { const e = Math.atan2(at(c).x - me.x, at(c).z - me.z) - q.player.heading, w = Math.atan2(Math.sin(e), Math.cos(e)); inp = { throttle: Math.abs(w) > 1.2 && q.player.speed > 15 ? 0 : 1, brake: Math.abs(w) > 1.2 && q.player.speed > 20 ? 1 : 0, steer: Math.max(-1, Math.min(1, -w * 2.2)), nitro: Math.abs(w) < 0.15 }; }
              g.setInput(inp); q.step(1 / 30);
            }
            window.__chaseK = k; g.setInput(null); return q.act.state.pursuit?.phase ?? 'over';
          }, sec);
          await chase(14); await sleep(700); await shot(page, `pursuit-${side}-${count}`);
          if (side === 'robber') {
            // The player must be able to tell the police from other cars.
            const plain = await page.evaluate(() => __game.roam.state.traffic.filter((c) => c.role === 'cop').map((c) => ({ id: c.id, body: c.body, look: c.look, carId: c.carId, police: c.police }))); assert(plain.length === count, `${plain.length} police cars`);
assert(plain.every((c) => c.body === 'patrol'), `the police cars look like ordinary ones: ${JSON.stringify(plain[0])}`);
          } await chase(900);
          await waitScreen(page, 'pursuitresult'); await sleep(800); await shot(page, `pursuit-result-${side}-${count}`); await layoutOk(page);
          const got = (await prof(page)).credits - before, none = await page.evaluate(() => /Stopped\s*0 of/.test(document.querySelector('#ui dl')?.textContent ?? ''));
          assert(none ? got === 0 : got > 0, `${none ? 'nobody was caught' : 'the chase was played'}, and it paid ${got}`);
          const text = await page.evaluate(() => document.querySelector('#ui h1').textContent); won[`${side}${count}`] = /win|caught them|free|away|clear/i.test(text);
          await click(page, 'continue'); await waitScreen(page, 'roam'); return `"${text}", +${got} credits`;
        });
      }
      await R.check('pursuit', 'no console errors', () => noProblems(s)); await s.close();
    },

    /** The reported unlock bug, as the player meets it. */
    async career() {
      const later = CUPS.slice(1).flatMap((c) => c.trackIds), cups = CUPS.map(({ id, trackIds }) => ({ id, trackIds }));
      for (const offline of [false, true]) {
        const tag = offline ? 'offline' : 'online', s = await newPage(browser), { page } = s, p = newProfile('Career', (offline ? 'a' : 'b').repeat(32));
        // The user's case: every map of phase 1 won, the cup itself never finished.
        for (const t of CUPS[0].trackIds) p.trackResults[t] = { bestPos: 1, bestLap: 60, bestTime: 200, stars: 3, coins: 0 };
        const dir = path.join(h.server().dataDir, 'profiles');
        await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, `${p.id}.json`), JSON.stringify(p));
        await page.evaluateOnNewDocument((id) => { if (!localStorage.getItem('agp.profileId')) localStorage.setItem('agp.profileId', JSON.stringify(id)); }, p.id);
        await page.goto(h.server().base); await page.waitForFunction(() => window.__game?.profile && __game.screen === 'title', { timeout: 60000 }); await sleep(500);
        if (offline) { await page.setRequestInterception(true); page.on('request', (r) => (r.url().includes('/api/') ? r.abort() : r.continue())); }
        const opened = async (n) => {
          const locks = await page.evaluate(async (list) => {
            const { isUnlocked } = await import('/shared/progression.js');
            return list.map((c) => [isUnlocked(__game.profile, 'cup', c.id), ...c.trackIds.map((t) => isUnlocked(__game.profile, 'track', t))]);
          }, cups);
          assert(locks.every((l, i) => l.every((x) => x === (i < n))), `wanted phases 1 to ${n} open, got ${JSON.stringify(locks)}`);
        };
        await R.check('career', `${tag}: all of phase 1 won, cup not finished: later phases stay closed, also when clicked`, async () => {
          await opened(1);
          await go(page, 'career'); await sleep(500); await shot(page, `career-locked-${tag}`); await layoutOk(page);
          await go(page, 'tracks', { mode: 'quickrace' }); await sleep(400); await shot(page, `tracks-locked-${tag}`);
          for (const t of later) {
            await page.evaluate((id) => document.querySelector(`#ui [data-action="track"][data-id="${id}"]`)?.click(), t); await sleep(40);
            const now = await page.evaluate(() => __game.screen); assert(now === 'tracks', `the closed map ${t} led to "${now}"`);
          }
        });
        await R.check('career', `${tag}: finishing cup 1 opens phase 2 and nothing else`, async () => {
          await page.evaluate(() => __game.app.applySettings({ difficulty: 'beginner' }));
          await go(page, 'career'); await enterCup(page, CUPS[0].id); await waitScreen(page, 'prerace'); await click(page, 'start-race');
          for (let i = 0; i < 3; i++) {
            await waitScreen(page, 'race', 40000); const r = await runToResults(page); assert(!r.error, `result: ${r.error}`);
            await sleep(400); await onward(page, 'cup'); await click(page, 'next');
          }
          await waitScreen(page, 'podium');
          const place = (await prof(page)).cupResults[CUPS[0].id]?.bestPos; assert(place <= 6, `the scripted driver came ${place}. in the cup`);
          await opened(2);
          await go(page, 'career'); await sleep(400); await shot(page, `career-after-${tag}`);
          return `cup place ${place}`;
        });
        await R.check('career', `${tag}: no console errors`, () => noProblems(s, (x) => offline && /ERR_FAILED|Failed to load resource|\/api\//.test(x.text)));
        await s.close();
      }
    },

    /** improvements.md, second list: "I am able to see through the sides". Two signs: the back of a one-sided surface, and sky where ground must be. */
    async seethrough() {
      const s = await open(), { page } = s; await roam(page, { ...ROAM.spawn, hour: 12, weather: 'clear' }); await sleep(1500);
      const spots = []; let left = 0;
      for (const r of ROAM.roads) for (let i = 0; i + 1 < r.points.length; i++) { const p = r.points[i], q = r.points[i + 1], L = Math.hypot(q.x - p.x, q.z - p.z); left -= L; if (left <= 0) { left = 300; spots.push({ x: p.x, z: p.z, a: Math.atan2(q.x - p.x, q.z - p.z), w: r.width, at: r.id }); } }
      const H = ROAM.size / 2 - 25; for (let i = 0; i < 24; i++) { const t = (i / 24) * 4, k = Math.floor(t), f = (t - k) * 2 - 1, [x, z] = [[f, -1], [1, f], [-f, 1], [-1, -f]][k]; spots.push({ x: x * H, z: z * H, a: Math.atan2(x, z), w: 0, at: `border ${i}` }); }
      const found = await page.evaluate(async (list) => {
        const T = await import('three'), g = __game, { world, renderer, session } = g, W = 192, HH = 108, rt = new T.WebGLRenderTarget(W, HH), cam = new T.PerspectiveCamera(70, W / HH, 0.25, 9000), px = new Uint8Array(W * HH * 4), out = [], made = new Map();
        const paint = (one, inst) => { const k = `${one}`; if (!made.has(k)) { const m = new T.MeshBasicMaterial({ side: T.DoubleSide, fog: false }); m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `gl_FragColor = (gl_FrontFacing || ${!one}) ? vec4(0., 1., 0., 1.) : vec4(1., 0., 0., 1.);`).replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', ''); }; m.customProgramCacheKey = () => `qa${k}`; made.set(k, m); } return made.get(k); };
        const name = (o) => { for (let k = o; k; k = k.parent) if (k.name) return k.name; return ''; }, skip = /sky|cloud|fx|marker|route|shadow|star|sun|moon|rain|snowfall|particle|car|player|wheel|brake|flame|driver|rider|beam|glow/i, ray = new T.Raycaster();
        const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
        session.paused = true;
        for (const p of list) {
          session.roam.teleport(p.x, p.z, p.a); session.roam.step(1 / 60, {}); await frames(6); const y = session.map.heightAt(p.x, p.z), swap = [], hid = [];
          world.scene.traverse((o) => { if ((o.isPoints || o.isLine) && o.visible) { hid.push(o); return; } if (!o.isMesh || !o.visible) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (skip.test(name(o)) || ((m.transparent || m.depthWrite === false) && !/water|sea/i.test(name(o)))) { hid.push(o); return; } swap.push([o, o.material]); });
          for (const o of hid) o.visible = false; for (const [o, m] of swap) { const k = Array.isArray(m) ? m[0] : m; o.material = paint(k.side === T.FrontSide); }
          const bg = world.scene.background, env = world.scene.fog; world.scene.background = null; world.scene.fog = null;
          for (const [hgt, off] of [[1, 0], [3.2, 0], [1.6, p.w / 2 + 2]]) for (let d = 0; d < 4; d++) {
            const h = p.a + (d * Math.PI) / 2, cx = p.x - Math.cos(p.a) * off, cz = p.z + Math.sin(p.a) * off, cy = Math.max(session.map.heightAt(cx, cz), off ? -1e9 : y) + hgt; if (cy < session.map.ROAM.waterLevel + 0.6) continue;       // nobody looks from under water
            cam.position.set(cx, cy, cz); cam.lookAt(cx + Math.sin(h) * 20, cy - 1.2, cz + Math.cos(h) * 20); cam.updateMatrixWorld();
            renderer.setRenderTarget(rt); renderer.setClearColor(0x0000ff, 1); renderer.clear(); renderer.render(world.scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, W, HH, px);
            let back = 0, hole = 0, bx = 0, by = 0; const lim = Math.floor(HH * 0.36);          // rows well below the horizon
            for (let k = 0; k < px.length; k += 4) { const row = Math.floor(k / 4 / W), col = (k / 4) % W; if (px[k] > 128) { back++; bx = col; by = row; } else if (px[k + 2] > 128 && row < lim) { hole++; bx = col; by = row; } }
            if (back > 60 || hole > 60) { ray.setFromCamera(new T.Vector2((bx / W) * 2 - 1, (by / HH) * 2 - 1), cam); const hit = ray.intersectObjects(swap.map(([o]) => o), false)[0]; out.push({ at: p.at, x: Math.round(cx), z: Math.round(cz), cam: hgt, dir: ['ahead', 'left', 'back', 'right'][d], back: back / (W * HH), hole: hole / (W * HH), what: hit ? name(hit.object) || hit.object.type : '' }); }
          }
          for (const [o, m] of swap) o.material = m; for (const o of hid) o.visible = true; world.scene.background = bg; world.scene.fog = env;
        }
        renderer.setRenderTarget(null); renderer.setClearColor(0x120c34, 1); rt.dispose(); session.paused = false; return out;
      }, spots);
      const views = spots.length * 12, pct = (v) => `${(v * 100).toFixed(1)}%`;
      for (const [title, key] of [['no wall is seen from behind', 'back'], ['no gap in the ground', 'hole']]) await R.check('seethrough', `${title} (${views} views along every road and the border)`, () => {
        const l = found.filter((f) => f[key] > 60 / (192 * 108)).sort((a, b) => b[key] - a[key]), by = {}; for (const f of l) by[f.what || '?'] = (by[f.what || '?'] || 0) + 1;
        assert(!l.length, `${l.length} views, by object ${JSON.stringify(by)}\n${l.slice(0, 7).map((f) => `${f.at} (${f.x}, ${f.z}), camera ${f.cam} m, looking ${f.dir}: ${pct(f[key])} ${f.what}`).join('\n')}`);
      });
      await R.check('seethrough', 'no console errors', () => noProblems(s)); await s.close();
    },

    /** improvements.md, second list: cars with different names must not look the same. Compares shapes only, in one colour. */
    async lookalikes() {
      const s = await open(), { page } = s; await go(page, 'credits');
      const r = await page.evaluate(async (cars) => {
        const T = await import('three'), { createCarMesh } = await import('/js/world/cars.js'), { renderer } = __game, W = 192, H = 108, rt = new T.WebGLRenderTarget(W, H), cam = new T.PerspectiveCamera(32, W / H, 0.1, 60), mat = new T.MeshNormalMaterial({ side: T.DoubleSide }), out = [];
        for (const c of cars) {
          const scene = new T.Scene(), m = createCarMesh(c.look ?? c.body, '#c0c0c0'); scene.add(m); scene.overrideMaterial = mat; const views = [];
          for (const a of [0.6, Math.PI / 2, 2.6]) { cam.position.set(Math.sin(a) * 9, 2.4, Math.cos(a) * 9); cam.lookAt(0, 0.7, 0); renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); const b = new Uint8Array(W * H * 4); renderer.readRenderTargetPixels(rt, 0, 0, W, H, b); views.push(b); }
          m.userData.dispose?.(); out.push(views);
        }
        renderer.setRenderTarget(null); renderer.setClearColor(0x120c34, 1); rt.dispose();
        const pairs = [];
        for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) { let d = 0, n = 0; for (let v = 0; v < 3; v++) { const a = out[i][v], b = out[j][v]; for (let k = 0; k < a.length; k += 4) if (a[k + 3] || b[k + 3]) { n++; d += (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2])) / 765; } } pairs.push([d / n, cars[i].id, cars[j].id]); }
        return pairs.sort((a, b) => a[0] - b[0]);
      }, CARS.map(({ id, body, look }) => ({ id, body, look })));
      await R.check('lookalikes', 'no two of the 30 cars have the same shape', () => {
        const same = r.filter(([d]) => d < 0.04); assert(!same.length, `${same.length} pairs look the same, ${new Set(same.flatMap((x) => x.slice(1))).size} cars involved: ${same.map(([d, a, b]) => `${a}=${b} (${(d * 100).toFixed(1)}%)`).join(', ')}`);
        return `closest: ${r.slice(0, 4).map(([d, a, b]) => `${a}/${b} ${(d * 100).toFixed(0)}%`).join(', ')}`;
      });
      console.log(`      nearest different shapes: ${r.filter(([d]) => d >= 0.04).slice(0, 5).map(([d, a, b]) => `${a}/${b} ${(d * 100).toFixed(1)}%`).join(', ')}`);
      await s.close();
    },

    /** improvements.md, second list: moving the mouse from a chosen car to Race or Buy must not choose another car. */
    async hover() {
      const s = await open(), { page } = s;
      const box = (sel) => page.evaluate((q) => { const e = [...document.querySelectorAll(q)].find((x) => x.offsetParent); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel);
      const chip = (id) => `#ui [data-action="car"][data-id="${id}"]`, title = () => page.evaluate(() => document.querySelector('#ui .spec h2')?.textContent);
      /** Click a car, then travel to a button the way a hand does: in small steps, across whatever lies between. */
      const pickThen = async (id, action) => {
        const a = await box(chip(id)); assert(a, `${id} is not on the screen`); await page.mouse.move(a.x, a.y, { steps: 5 }); await page.mouse.click(a.x, a.y); await sleep(250);
        const b = await box(`#ui [data-action="${action}"]`); assert(b, `no "${action}" button after choosing ${id}`); await page.mouse.move(b.x, b.y, { steps: 40 }); await sleep(250);
        return { x: b.x, y: b.y, shown: await title() };
      };
      const regular = CARS.filter((c) => !c.special);
      await page.evaluate(async (ids) => { for (const id of ids) { const r = await __game.app.api.buyCar(__game.profile, id); if (r.profile) __game.app.profile = r.profile; } }, regular.slice(1, 12).map((c) => c.id));
      for (const c of [regular[1], regular[4], regular[9], regular[11]]) {
        await R.check('hover', `race with the ${c.name}, chosen by mouse`, async () => {
          await go(page, 'prerace', { mode: 'timetrial', trackId: 'smaragd-lakes' }); await sleep(600);
          const b = await pickThen(c.id, 'start-race'); assert(b.shown === c.name, `on the way to the button the car became ${b.shown}`);
          await page.mouse.click(b.x, b.y); await waitScreen(page, 'race', 40000);
          const id = await page.evaluate(() => __game.race.state.cars.find((k) => k.isPlayer).carId); assert(id === c.id, `racing the ${id}`);
        });
      }
      for (const c of [regular[13], regular[19]]) {
        await R.check('hover', `buy the ${c.name}, chosen by mouse`, async () => {
          await go(page, 'garage'); await sleep(600); const had = (await prof(page)).ownedCars;
          const b = await pickThen(c.id, 'buy'); assert(b.shown === c.name, `on the way to the button the car became ${b.shown}`);
          await page.mouse.click(b.x, b.y); await sleep(1200); const got = (await prof(page)).ownedCars.filter((x) => !had.includes(x)); assert(got.join() === c.id, `bought ${got.join() || 'nothing'}`);
        });
      }
      await s.close();
    },

    /** improvements.md, third list: relay cars must really change, a handbrake, a first-person view, and an interior for every car. */
    async third() {
      const s = await open(), { page } = s;
      /** What is drawn where a car stands: its largest mesh. */
      const drawn = () => page.evaluate(() => {
        const c = __game.race.state.cars.find((k) => k.isPlayer); let best = null, n = 0; __game.world.scene.updateMatrixWorld(true);
        __game.world.scene.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || !o.visible) return; const e = o.matrixWorld.elements; if (Math.hypot(e[12] - c.pos.x, e[14] - c.pos.z) > 0.6) return; const t = o.geometry.index?.count ?? o.geometry.attributes.position.count; if (t > n) { n = t; best = o.geometry; } });
        return { leg: c.leg, carId: c.carId, tris: Math.round(n / 3), geometry: best?.uuid ?? null };
      });
      await R.check('third', 'relay: the car that is drawn changes at every hand-over, without a stop', async () => {
        await start(page, { trackId: 'smaragd-lakes', mode: 'relay', seed: 3 }); await drive(page, 6); await sleep(400); const seen = [await drawn()]; await shot(page, 'relay-1');
        for (const leg of [2, 3]) {
          for (let i = 0; i < 90 && (await drawn()).leg < leg; i++) await drive(page, 1);
          const gap = await page.evaluate(async () => { let last = performance.now(), worst = 0; for (let i = 0; i < 40; i++) { await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); worst = Math.max(worst, n - last); last = n; } return worst; });
          seen.push(await drawn()); await shot(page, `relay-${leg}`); assert(gap < 120, `the picture stood still for ${gap.toFixed(0)} ms at hand-over ${leg - 1}`);
        }
        assert(seen.every((x) => x.geometry), `no car found: ${JSON.stringify(seen)}`); assert(new Set(seen.map((x) => x.geometry)).size === 3 && new Set(seen.map((x) => x.carId)).size === 3, `drawn cars: ${JSON.stringify(seen)}`);
        return seen.map((x) => x.carId).join(', ');
      });
      for (const where of ['a race', 'Valmora']) await R.check('third', `the handbrake key starts a slide in ${where}`, async () => {
        const car = () => page.evaluate(() => { const c = __game.race ? __game.race.state.cars.find((k) => k.isPlayer) : __game.roam.state.player; return { v: c.speed, drift: Math.abs(c.drift), hand: !!c.handbrake, on: !!c.drifting }; });
        if (where === 'a race') { await start(page, { trackId: 'smaragd-lakes', mode: 'timetrial', seed: 3 }); await drive(page, 6); await page.keyboard.down('ArrowUp'); await page.waitForFunction(() => { const c = __game.race.state.cars[0]; return !c.airborne && !c.offroad && c.speed > 30; }, { timeout: 15000 }); await sleep(300); } else { await roam(page, { ...ROAM.spawn }); await page.keyboard.down('ArrowUp'); await sleep(3500); }
        await page.keyboard.down('ArrowUp'); await page.keyboard.down('ArrowRight'); await page.keyboard.down('ShiftLeft'); await sleep(450); const c = await car(); await shot(page, `handbrake-${where === 'a race' ? 'race' : 'valmora'}`);
        for (const k of ['ShiftLeft', 'ArrowRight', 'ArrowUp']) await page.keyboard.up(k); assert(c.hand, 'Shift does not pull the handbrake'); assert(c.on && c.drift > 0.15, `no slide: ${JSON.stringify(c)}`); return `slide ${c.drift.toFixed(2)} at ${(c.v * 3.6).toFixed(0)} km/h`;
      });
      await R.check('third', 'first person in Valmora: cockpit drawn, HUD readable', async () => { await page.evaluate(() => __game.app.applySettings({ camera: 'cockpit' })); await run(page, 3); await sleep(900); await shot(page, 'cockpit-valmora'); await layoutOk(page); });
      const looks = [];
      for (const c of CARS) await R.check('third', `${c.id}: races in first person with its own interior`, async () => {
        const before = s.problems.length; await start(page, { trackId: 'smaragd-lakes', mode: 'timetrial', carId: c.id, seed: 3 }); await page.evaluate(() => __game.app.applySettings({ camera: 'cockpit' })); await drive(page, 7); await sleep(500); await shot(page, `cockpit-${c.id}`);
          const view = await page.evaluate(() => { let inside = false; __game.world.scene.traverse((o) => { if (o.name === 'interior' && o.visible) inside = true; }); return { inside, camera: __game.app.settings.camera }; });
        // The interior alone, in one colour of paint, from the driver's eyes.
        looks.push([c.id, await page.evaluate(async (id) => {
          const T = await import('three'), { createInterior } = await import('/js/world/interiors.js'), I = createInterior(id, '#c94f3a'), sc = new T.Scene(), W = 192, H = 108, cam = new T.PerspectiveCamera(75, W / H, 0.03, 20), rt = new T.WebGLRenderTarget(W, H), px = new Uint8Array(W * H * 4), r = __game.renderer;
          sc.add(I.group, new T.HemisphereLight('#fff', '#667', 2)); I.update({ speed: 30, topSpeed: 60, nitro: 0.5, steer: 0, dt: 0.016 }); cam.position.set(I.eye.x, I.eye.y, I.eye.z); cam.lookAt(I.eye.x, I.eye.y - 0.25, I.eye.z + 1); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(null); r.setClearColor(0x120c34, 1); I.dispose(); rt.dispose(); return Array.from(px);
        }, c.id)]); const bad = s.problems.slice(before).filter((p) => p.kind !== 'warn'); assert(!bad.length, bad.slice(0, 2).map((p) => p.text).join('\n')); assert(looks.at(-1)[1].some((v, i) => i % 4 === 3 && v), 'the interior is empty'); assert(view.inside, `the race shows no interior (camera setting: ${view.camera})`);
      });
      await R.check('third', 'no two interiors are the same', () => {
        const pairs = []; for (let i = 0; i < looks.length; i++) for (let j = i + 1; j < looks.length; j++) { const a = looks[i][1], b = looks[j][1]; let d = 0, n = 0; for (let k = 0; k < a.length; k += 4) if (a[k + 3] || b[k + 3]) { n++; d += (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2])) / 765; } pairs.push([d / n, looks[i][0], looks[j][0]]); }
        pairs.sort((x, y) => x[0] - y[0]); const same = pairs.filter(([d]) => d < 0.02); assert(!same.length, `${same.length} pairs, ${new Set(same.flatMap((x) => x.slice(1))).size} cars: ${same.slice(0, 8).map(([d, a, b]) => `${a}=${b} (${(d * 100).toFixed(1)}%)`).join(', ')}`); return `closest: ${pairs.slice(0, 3).map(([d, a, b]) => `${a}/${b} ${(d * 100).toFixed(0)}%`).join(', ')}`;
      });
      await R.check('third', 'no console errors', () => noProblems(s)); await s.close();
    },

    /** Nothing is set by hand here: the shortcuts are found and the car is earned by driving. */
    async earned() {
      const s = await open(), { page } = s, list = TRACKS.filter((t) => t.shortcuts?.length === 2).slice(0, 4), special = CARS.find((c) => c.id === 'firnwolf');
      let total = 0, got = null;
      for (const t of list) {
        if (got) break;
        await R.check('earned', `${t.id}: a secret shortcut found by driving is kept`, async () => {
          assert(!(await prof(page)).ownedCars.includes(special.id), 'the special car is owned before it was earned');
          await start(page, { trackId: t.id, mode: 'timetrial', seed: 3 });
          await page.evaluate(async () => {
            const { createAutopilot } = await import('/js/physics/autopilot.js'), r = __game.race;
            window.__apRace = r; window.__ap = createAutopilot(r, __game.app.carStats(r.state.cars.find((c) => c.isPlayer).carId), { skill: 0.85, shortcuts: true });
          });
          const r = await runToResults(page); await sleep(700); if (!total) { await shot(page, 'shortcut-found'); await layoutOk(page); }
          const p = await prof(page), found = p.shortcuts?.[t.id] ?? []; assert(found.length, `the race reports ${JSON.stringify(r.result.shortcuts)}, the save has none`);
          total += found.length; got = p.ownedCars.includes(special.id) ? r : null;
          return `${found.length} here, ${total} in all`;
        });
      }
      await R.check('earned', `${total} shortcuts earn the ${special.name}, it is shown, and it can be driven after a reload`, async () => {
        assert(got, `not earned after ${total} shortcuts, 6 are needed`);
        await click(page, 'continue'); await waitScreen(page, 'unlock'); await sleep(900); await shot(page, 'special-earned'); await layoutOk(page);
        await reload(page); const p = await prof(page); assert(p.ownedCars.includes(special.id) && p.achievements.pathless, 'gone after a reload');
        await start(page, { trackId: 'smaragd-lakes', mode: 'quickrace', carId: special.id }); await drive(page, 9); await sleep(300); await shot(page, 'special-race');
        const c = await page.evaluate(() => { const x = __game.race.state.cars.find((k) => k.isPlayer); return { id: x.carId, v: x.speed }; }); assert(c.id === special.id && c.v > 30, JSON.stringify(c));
      });
      await R.check('earned', 'no console errors', () => noProblems(s));
      await s.close();
    },

    /** Lakes and sea were missing from every race track up to version 1, and nobody noticed: a mesh that exists proves nothing, so count pixels. */
    async water() {
      const MUST = ['smaragd-lakes', 'fjord-line', 'cliff-coast', 'neon-harbor', 'salt-mirror', 'coral-keys', 'drift-ice', 'larch-dam', 'geyser-basin', 'marble-quarry'];
      const s = await open(), { page } = s;
      for (const id of MUST.filter((t) => !process.env.E2E_TRACK || t === process.env.E2E_TRACK)) {
        await R.check('water', `${id}: water can be seen from the road`, async () => {
          await start(page, { trackId: id, mode: 'timetrial', seed: 3 }); await sleep(300);
          const v = await page.evaluate(async () => {
            const T = await import('three'), { world, renderer, race } = __game, tr = race.track, W = 160, H = 90, rt = new T.WebGLRenderTarget(W, H), cam = new T.PerspectiveCamera(65, W / H, 0.3, 4000);
            const list = []; world.scene.traverse((o) => { if (/^(water|sea|lake)/i.test(o.name) && !/fall/i.test(o.name)) list.push([o, o.visible]); });
            if (!list.some(([, on]) => on)) { rt.dispose(); return { meshes: 0 }; }
            const a = new Uint8Array(W * H * 4), b = new Uint8Array(W * H * 4), shares = [];
            const draw = (on, out) => { for (const [o, was] of list) o.visible = on && was; renderer.setRenderTarget(rt); renderer.render(world.scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, W, H, out); };
            for (let i = 0; i < 16; i++) for (const turn of [0, 1.1, -1.1]) {
              const at = (i / 16) * tr.length, p = tr.toWorld(at, 0, 3), q = tr.sampleAt(at).tangent, h = Math.atan2(q.x, q.z) + turn;
              cam.position.set(p.x, p.y, p.z); cam.lookAt(p.x + Math.sin(h) * 20, p.y - 1, p.z + Math.cos(h) * 20); cam.updateMatrixWorld();
              draw(true, a); draw(false, b); let n = 0; for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 12) n++;
              shares.push(n / (W * H));
            }
            for (const [o, was] of list) o.visible = was; renderer.setRenderTarget(null); rt.dispose();
            return { meshes: list.length, views: shares.filter((x) => x > 0.01).length, best: Math.max(...shares) };
          });
          assert(v.meshes, 'there is no water in the scene');
          const note = `in ${v.views} of 48 views, at most ${(v.best * 100).toFixed(0)}% of the picture`; assert(v.views >= 4 && v.best > 0.03, note); return note;
        });
      }
      await s.close();
    },

    async specials() {
      const s = await open(), { page } = s;
      await R.check('specials', 'the achievements screen shows everything and works by keyboard', async () => {
        await go(page, 'achievements'); await sleep(500); await shot(page, 'achievements'); await layoutOk(page);
        const miss = await unreachable(page); assert(!miss.length, `not reachable: ${miss}`);
      });
      for (const c of CARS.filter((x) => x.special)) {
        await R.check('specials', `${c.id}: in the garage, but not for sale`, async () => {
          await go(page, 'garage'); await sleep(250);
          await page.evaluate((id) => document.querySelector(`#ui [data-action="car"][data-id="${id}"]`).focus(), c.id); await sleep(700); await shot(page, `special-${c.id}`);
          assert(!(await page.evaluate(() => !!document.querySelector('#ui [data-action="buy"]')?.offsetParent)), 'a Buy button is shown');
          assert(!(await page.evaluate(async (id) => (await __game.app.api.buyCar(__game.profile, id)).ok, c.id)), 'the server sold it');
        });
      }
      await s.close();
    },

    async roammemory() {
      const s = await open(), { page } = s, cdp = await page.createCDPSession();
      const round = async () => {
        for (const r of ROAM.regions) { await tele(page, ...road(r.center.x, r.center.z)); await run(page, 4); await sleep(500); }
        await tele(page, ROAM.spawn.x, ROAM.spawn.z, ROAM.spawn.heading); await sleep(1200); await cdp.send('HeapProfiler.collectGarbage');
        const { usedSize } = await cdp.send('Runtime.getHeapUsage');
        return { heap: usedSize / 1e6, ...await page.evaluate(() => ({ geo: __game.renderer.info.memory.geometries, tex: __game.renderer.info.memory.textures })) };
      };
      await R.check('roammemory', 'four more rounds through all regions leave no growth', async () => {
        await roam(page, { fresh: true }); await round(); await round();
        const a = await round(); for (let i = 0; i < 3; i++) await round(); const b = await round();
        const note = `geometries ${a.geo}->${b.geo}, textures ${a.tex}->${b.tex}, heap ${a.heap.toFixed(1)}->${b.heap.toFixed(1)} MB`;
        assert(b.geo <= a.geo * 1.05 + 3 && b.tex <= a.tex + 2 && b.heap < a.heap * 1.1 + 3, note);
        return note;
      });
      await R.check('roammemory', 'leaving for a race and coming back five times leaves no growth', async () => {
        const seen = [];
        for (let i = 0; i < 5; i++) {
          await start(page, { trackId: 'smaragd-lakes', mode: 'timetrial' }); await sleep(300);
          await roam(page, { fresh: true }); await sleep(900); seen.push(await page.evaluate(() => __game.renderer.info.memory.geometries));
        }
        assert(seen.at(-1) <= seen[1] * 1.05 + 3, `geometries ${seen}`);
        return `geometries ${seen}`;
      });
      await R.check('roammemory', 'no console errors', () => noProblems(s));
      await s.close();
    },

    async roamfps() {
      const s = await open(), { page } = s;
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
      await roam(page, { fresh: true, hour: 11 });
      for (const r of ROAM.regions) {
        await R.check('roamfps', `${r.id} at 1440x900 x2 (Retina), high`, async () => {
          await tele(page, ...road(r.center.x, r.center.z)); await run(page, 1); await sleep(1500);
          await page.evaluate(() => { const a = __game.app; a.applySettings({ quality: 'high' }); a.scale = 1; a.fps = 1 / 60; a.adaptT = 0; a.resize(); });
          const f = await page.evaluate(async () => {
            const { createRoamAutopilot } = await import('/js/physics/path-driver.js'), g = __game, q = g.session, me = q.player.pos, ap = createRoamAutopilot(q.roam, { skill: 0.7, lane: 1.5 });
            const to = q.R.taxiStops.map((k) => [Math.hypot(k.x - me.x, k.z - me.z), k]).filter(([d]) => d > 500).sort((m, n) => m[0] - n[0])[0][1];
            const way = q.act.nav.route(me, to, { heading: q.player.heading }); if (way) ap.follow(way.points);
            const t = []; let last = performance.now(), calls = 0; const t0 = last;
            await new Promise((done) => {
              const fr = (now) => { t.push(now - last); last = now; calls = Math.max(calls, g.renderer.info.render.calls); g.setInput({ ...ap(1 / 60) }); now - t0 < 6000 ? requestAnimationFrame(fr) : done(); };
              requestAnimationFrame(fr);
            });
            g.setInput(null); t.splice(0, 5);
            const hitches = t.filter((k) => k > 50).length; t.sort((m, n) => m - n);
            return { fps: 1000 / (t.reduce((m, n) => m + n, 0) / t.length), p95: t[Math.floor(t.length * 0.95)], worst: t.at(-1), hitches, calls, scale: g.app.scale || 1 };
          });
          const note = `${f.fps.toFixed(0)} fps, p95 ${f.p95.toFixed(1)} ms, worst ${f.worst.toFixed(0)} ms, ${f.hitches} frames over 50 ms, ${f.calls} calls, scale ${f.scale.toFixed(2)}`;
          assert(f.fps > 55 && f.p95 < 25 && f.scale === 1 && f.hitches === 0 && f.calls < 330, note);
          return note;
        });
      }
      await s.close();
    },
  };
};
