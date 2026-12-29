// End-to-end tests in a real Chrome, against our own server (port 5185) and a temporary data folder.
//   node tests/e2e.mjs                 everything
//   node tests/e2e.mjs tracks fps      only the named areas
// E2E_SHOTS=<folder> chooses where screenshots go. E2E_TRACK=<id> limits the per-track checks.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TRACKS } from '../shared/tracks.js';
import { CARS, CUPS, MODES, upgradeCost } from '../shared/catalog.js';
import { newProfile } from '../shared/progression.js';
import suitesV2 from './helpers/suites-v2.mjs';
import suitesRoam from './helpers/suites-roam.mjs';
import { launchBrowser, newPage, reporter, shot, shotDir, sleep, startServer } from './helpers/harness.mjs';

const only = process.argv.slice(2);
const wants = (a) => !only.length || only.includes(a);
const R = reporter();
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const SIZES = [[1280, 720], [1920, 1080], [1024, 640]];
const someTracks = TRACKS.filter((x) => !process.env.E2E_TRACK || x.id === process.env.E2E_TRACK);

let server = await startServer();
const browser = await launchBrowser();

// ---------- helpers ----------
/** A save with every track open and money to spend, written the way the server stores it. */
async function richProfile(name = 'Tester') {
  const p = newProfile(name, randomBytes(16).toString('hex'));
  p.credits = 500000;
  for (const t of TRACKS) p.trackResults[t.id] = { bestPos: 1, bestLap: 300, bestTime: 900, stars: 3, coins: 0 };
  for (const c of CUPS) p.cupResults[c.id] = { bestPos: 1, completed: 1 };      // a phase opens only when the one before is finished
  await mkdir(path.join(server.dataDir, 'profiles'), { recursive: true });
  await writeFile(path.join(server.dataDir, 'profiles', `${p.id}.json`), JSON.stringify(p));
  return p;
}
async function open({ rich = true, query = '', ...size } = {}) {
  const s = await newPage(browser, size);
  if (rich) {
    const p = await richProfile();
    s.profileId = p.id;
    await s.page.evaluateOnNewDocument((id) => { if (!localStorage.getItem('agp.profileId')) localStorage.setItem('agp.profileId', JSON.stringify(id)); }, p.id);
  }
  await s.page.goto(`${server.base}/${query}`, { waitUntil: 'load' });
  await s.page.waitForFunction(() => window.__game && __game.screen !== 'boot' && document.getElementById('loading').classList.contains('gone'), { timeout: 60000 });
  return s;
}
const screen = (page) => page.evaluate(() => __game.screen);
async function waitScreen(page, name, timeout = 20000) {
  await page.waitForFunction((n) => __game.screen === n, { timeout }, name)
    .catch(async () => { throw new Error(`expected screen "${name}", still on "${await screen(page)}"`); });
  await sleep(120);
}
async function go(page, name, params) { await page.evaluate((n, p) => __game.go(n, p), name, params); await waitScreen(page, name); }
/** Opens a cup by mouse. The first click on a peak shows its card; the second, or the button on the card, enters. */
async function enterCup(page, id) {
  await click(page, 'cup', id); await sleep(300);
  if (await screen(page) === 'career') await click(page, 'enter-cup');
}
/** Leaves the results, through the "unlocked" screens that may come first. */
async function onward(page, name) {
  await click(page, 'continue');
  for (let i = 0; i < 8; i++) {
    await page.waitForFunction((n) => [n, 'unlock'].includes(__game.screen), { timeout: 20000 }, name).catch(async () => { throw new Error(`expected "${name}" after the results, still on "${await screen(page)}"`); });
    await sleep(250); if (await screen(page) === name) return;
    await shot(page, 'unlock'); await layoutOk(page); await click(page, 'continue'); await sleep(250);
  }
  throw new Error('the unlock screens do not end');
}
async function reload(page) { await page.reload(); await page.waitForFunction(() => window.__game?.profile, { timeout: 60000 }); await sleep(1000); }
const prof = (page) => page.evaluate(() => structuredClone(__game.profile));
/** A real mouse click, which fails if something else covers the button. */
async function click(page, action, id) {
  const sel = `#ui [data-action="${action}"]${id ? `[data-id="${id}"]` : ''}`;
  const at = await page.evaluate((s) => {
    const e = [...document.querySelectorAll(s)].find((x) => x.offsetParent);
    if (!e) return { error: 'not on this screen' };
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return e.contains(top) ? { x, y } : { error: `covered by ${top ? `${top.tagName}.${top.className?.baseVal ?? top.className}` : 'nothing (off screen)'}` };
  }, sel);
  assert(!at.error, `${sel} on "${await screen(page)}": ${at.error}`);
  await page.mouse.click(at.x, at.y);
}
/** Which controls can not be reached with arrow keys alone, starting from the control that has focus? */
async function unreachable(page) {
  const key = () => page.evaluate(() => { const a = document.activeElement; return a?.dataset?.action ? `${a.dataset.action}|${a.dataset.id || ''}` : null; });
  const adjusts = new Map(await page.evaluate(() => __game.app.ui.items().map((e) => [`${e.dataset.action}|${e.dataset.id || ''}`, !!e.adjust])));
  const start = await key();
  if (!start) return ['(nothing has focus)'];
  // Focusing one control can swap others in and out (cup cards), so each control is revisited along the path that found it.
  const seen = new Set([start]), queue = [start], path = new Map([[start, [start]]]);
  while (queue.length) {
    const from = queue.shift();
    for (const k of ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft']) {
      if (adjusts.get(from) && (k === 'ArrowRight' || k === 'ArrowLeft')) continue; // changes a value instead
      await page.evaluate((p) => { for (const f of p) __game.app.ui.items().find((e) => `${e.dataset.action}|${e.dataset.id || ''}` === f)?.focus(); }, path.get(from));
      await page.keyboard.press(k);
      const to = await key();
      if (to && !seen.has(to)) { seen.add(to); queue.push(to); path.set(to, [...path.get(from), to]); }
    }
  }
  return [...adjusts.keys()].filter((k) => !seen.has(k));
}
/** Controls outside the window and text cut off by its own box. */
const layoutFaults = (page) => page.evaluate(() => {
  const out = [], W = innerWidth, H = innerHeight;
  if (document.documentElement.scrollWidth > W + 1) out.push(`page is ${document.documentElement.scrollWidth}px wide in a ${W}px window`);
  const root = document.querySelector('#ui > .screen');
  for (const e of root?.querySelectorAll('*') ?? []) {
    if (!e.offsetParent || e.closest('svg')) continue;
    const st = getComputedStyle(e), own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own && !e.matches('[data-action]')) continue;
    const label = `${e.tagName.toLowerCase()}.${String(e.className).split(' ').join('.')} "${e.textContent.trim().slice(0, 40)}"`;
    let sc = e.parentElement;
    while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowX + getComputedStyle(sc).overflowY)) sc = sc.parentElement;
    const r = e.getBoundingClientRect();
    if (!sc && r.width && (r.left < -2 || r.top < -2 || r.right > W + 2 || r.bottom > H + 2)) out.push(`outside the window: ${label} [${[r.left, r.top, r.right, r.bottom].map(Math.round)}]`);
    // The photo view fills the window on purpose, with its panel on top.
    if (e.matches('[data-action]:not([data-action="photo-area"])') && r.width && r.top >= 0 && r.bottom <= H) {
      // Probe near both ends and the middle: another element on top hides part of the control.
      for (const f of [0.08, 0.5, 0.92]) {
        const t = document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2);
        if (t && !e.contains(t) && !t.contains(e)) { out.push(`covered at ${f * 100}%: ${label} by ${t.tagName.toLowerCase()}.${t.className?.baseVal ?? t.className}`); break; }
      }
    }
    if (own && st.overflow !== 'visible' && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 4)) out.push(`cut off: ${label}`);
  }
  return [...new Set(out)];
});
async function layoutOk(page) { const f = await layoutFaults(page); assert(!f.length, f.join('\n')); }
const real = (problems) => problems.filter((p) => p.kind !== 'warn');
const show = (problems) => problems.slice(0, 5).map((p) => `${p.kind}: ${p.text}`).join('\n');
function noProblems(s, allow = () => false) { const bad = real(s.problems).filter((p) => !allow(p)); assert(!bad.length, `${bad.length} console/network problems\n${show(bad)}`); }

/** Drives the race with the scripted driver, in simulated time. */
const drive = (page, seconds, skill = 0.6) => page.evaluate(async (sec, sk) => {
  const { createAutopilot } = await import('/js/physics/autopilot.js');
  const g = __game, race = g.race;
  if (window.__apRace !== race) { window.__apRace = race; window.__ap = createAutopilot(race, g.app.carStats(race.state.cars.find((c) => c.isPlayer).carId), { skill: sk }); }
  for (let t = 0; t < sec && g.race === race && g.screen === 'race' && race.state.phase !== 'finished'; t += 1 / 30) { g.setInput({ ...window.__ap() }); g.fastForward(1 / 30); }
  g.setInput(null);
  return { phase: race.state.phase, time: race.state.time, lap: race.state.cars.find((c) => c.isPlayer).lap };
}, seconds, skill);
async function runToResults(page) {
  const end = await drive(page, 1500);
  assert(end.phase === 'finished', `race not over after ${end.time.toFixed(0)} s, lap ${end.lap}`);
  await page.evaluate(() => __game.fastForward(6));
  await waitScreen(page, 'results');
  return page.evaluate(() => { const p = __game.app.ui.params; return { result: { ...p.result, standings: undefined }, rows: p.rows.length, rewards: p.rewards, error: p.error }; });
}
const start = (page, opts) => page.evaluate(async (o) => { __game.setInput(null); await __game.startRace(o); return __game.screen; }, opts).then((s) => assert(s === 'race', `startRace ended on "${s}"`));
/** Frame times of the page as it really runs, with the scripted driver on. */
const measureFps = (page, ms = 4000) => page.evaluate(async (dur) => {
  const { createAutopilot } = await import('/js/physics/autopilot.js');
  const g = __game, ap = createAutopilot(g.race, {}, { skill: 0.6 }), t = [];
  let last = performance.now(); const t0 = last;
  await new Promise((done) => { const f = (now) => { t.push(now - last); last = now; g.setInput({ ...ap() }); now - t0 < dur ? requestAnimationFrame(f) : done(); }; requestAnimationFrame(f); });
  g.setInput(null);
  t.splice(0, 5); t.sort((a, b) => a - b);
  const calls = g.renderer.info.render.calls, tris = g.renderer.info.render.triangles;
  // Cost of one whole frame including the GPU, which is not capped by the display: a pixel read waits for the drawing.
  const gl = g.renderer.getContext(), px = new Uint8Array(4), w0 = performance.now();
  for (let i = 0; i < 60; i++) { g.world.update(g.race.state, 1 / 60, {}); g.world.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  return { fps: 1000 / (t.reduce((a, b) => a + b, 0) / t.length), p95: t[Math.floor(t.length * 0.95)], worst: t.at(-1), frame: (performance.now() - w0) / 60, scale: g.app.scale || 1, calls, tris };
}, ms);

// ---------- areas ----------
const areas = {
  async screens() {
    let s = await open({ rich: false });
    let { page } = s;
    await R.check('screens', 'first run by keyboard: title, name, menu', async () => {
      assert(await screen(page) === 'title', `boots to ${await screen(page)}`);
      await sleep(1500); await shot(page, 'title');
      await page.keyboard.press('Enter'); await waitScreen(page, 'profile');
      await page.keyboard.press('Enter');
      assert(await screen(page) === 'profile', 'an empty name was accepted');
      await page.keyboard.type('Ada Wasp'); await shot(page, 'profile');
      await page.keyboard.press('Enter'); await waitScreen(page, 'menu');
      assert(await page.evaluate(() => __game.profile.name) === 'Ada Wasp', 'typing W, A, S or D in the name went wrong');
    });
    await s.close();
    s = await open(); page = s.page;
    await page.keyboard.press('Enter'); await waitScreen(page, 'menu');
    for (const to of ['career', 'modes', 'garage', 'leaderboard', 'settings', 'credits']) {
      await R.check('screens', `${to}: open and leave by keyboard, then by mouse`, async () => {
        await page.evaluate((a) => document.querySelector(`#ui [data-action="${a}"]`).focus(), to);
        await page.keyboard.press('Enter'); await waitScreen(page, to);
        await page.keyboard.press('Escape'); await waitScreen(page, 'menu');
        await click(page, to); await waitScreen(page, to);
        await click(page, 'back'); await waitScreen(page, 'menu');
      });
    }
    await R.check('screens', 'modes, tracks, prerace, race by mouse, and back out', async () => {
      await click(page, 'modes'); await waitScreen(page, 'modes');
      await click(page, 'mode', 'quickrace'); await waitScreen(page, 'tracks');
      await click(page, 'track', TRACKS.at(-1).id); await waitScreen(page, 'prerace');
      await click(page, 'start-race'); await waitScreen(page, 'race', 40000);
      await page.keyboard.press('Escape'); await waitScreen(page, 'pause');
      await click(page, 'quit'); await waitScreen(page, 'menu');
    });
    const visits = [['menu'], ['career'], ['modes'], ['tracks', { mode: 'quickrace' }], ['prerace', { mode: 'quickrace', trackId: TRACKS[0].id }],
      ['garage'], ['shop'], ['paint'], ['leaderboard'], ['settings'], ['credits']];
    for (const [name, params] of visits) {
      await R.check('screens', `${name}: every control reachable with arrow keys`, async () => {
        await go(page, name, params); await sleep(700);
        const miss = await unreachable(page);
        assert(!miss.length, `cannot reach: ${miss.join(', ')}`);
      });
      for (const [w, h] of SIZES) {
        await R.check('layout', `${name} at ${w}x${h}`, async () => {
          await page.setViewport({ width: w, height: h }); await go(page, name, params); await sleep(900);
          await shot(page, `screen-${name}-${w}`);
          await layoutOk(page);
        });
      }
      await page.setViewport({ width: 1280, height: 720 });
    }
    await R.check('screens', 'no console errors in the menus', () => noProblems(s));
    await s.close();
  },

  async tracks() {
    const s = await open();
    const { page } = s;
    for (const t of someTracks) {
      const before = s.problems.length;
      await R.check('tracks', `${t.id}: loads and races`, async () => {
        await start(page, { trackId: t.id, mode: 'quickrace', difficulty: 'normal', seed: 3 });
        await sleep(400); await shot(page, `track-${t.id}-0`);
        for (let i = 1; i <= 7; i++) {
          await drive(page, i === 1 ? 9 : 6.5);
          await sleep(350);                       // let the camera settle in real frames
          await shot(page, `track-${t.id}-${i}`);
        }
        const car = await page.evaluate(() => { const c = __game.race.state.cars.find((x) => x.isPlayer); return { speed: c.speed, y: c.pos.y }; });
        assert(Number.isFinite(car.y) && car.speed > 15, `car is at ${car.speed} m/s after 7 stretches`);
      });
      await R.check('tracks', `${t.id}: road is clear`, async () => {
        const faults = await page.evaluate(async () => {
          const THREE = await import('three');
          const { world, race } = __game, tr = race.track, ray = new THREE.Raycaster(), hits = new Map(), targets = [];
          if (!world.scene || !world.camera) return ['world.scene or world.camera is missing'];
          world.scene.updateMatrixWorld(true);
          const named = (o) => { for (let x = o; x; x = x.parent) if (x.name) return x.name; return '(no name)'; };
          const skip = /^(car|wheel|brake|flame|ghost|shadow|pickup|sky|fx|mirror)/i;
          world.scene.traverse((o) => { if (o.isMesh && o.visible && !skip.test(named(o))) targets.push(o); });
          // Ramps and pads belong on the road, but only where the map says so (with their posts and lamps, up to 3 m around).
          const planned = (n, s, d) => (/^ramp/.test(n) ? tr.ramps : tr.pads).some((o) => { const x = (((s - o.s) % tr.length) + tr.length) % tr.length; return (x < o.length + (/marks/.test(n) && o.twist ? 30 : 3) || x > tr.length - (/marks/.test(n) ? 40 : 3)) && Math.abs(d - o.d) < o.width / 2 + 3; });
          const add = (k, s) => hits.set(k, [...(hits.get(k) ?? []), Math.round(s)]);
          let n = 0;
          for (let s = 0; s < tr.length; s += 12) for (const f of [-0.45, 0, 0.45]) {
            const p = tr.toWorld(s, f * tr.width); n++;
            ray.set(new THREE.Vector3(p.x, p.y + 40, p.z), new THREE.Vector3(0, -1, 0)); ray.far = 60;
            const list = ray.intersectObjects(targets, false).map((h) => ({ n: named(h.object), up: h.point.y - p.y }));
            if (!list.some((h) => /road/i.test(h.n) && Math.abs(h.up) < 0.6)) add('no road surface under the racing line', s);
            for (const h of list) {
              if (/^over:/.test(h.n)) { if (h.up < 5 && h.up > 0.3) add(`${h.n} less than 5 m above the road`, s); }
              else if (h.n === 'terrain' && h.up > 5 && list.some((o) => /^over:/.test(o.n))) continue;       // the hill a tunnel goes through
              else if (/^(ramps|rampmarks|pads|padlights)$/.test(h.n) && planned(h.n, s, f * tr.width)) continue;        // meant to be here
              else if (!/road/i.test(h.n) && h.up > 0.05) add(`${h.n} over the road`, s);
            }
          }
          return [...hits].map(([k, v]) => `${k}: ${v.length} hits in ${n} samples, first at s=${v.slice(0, 6).join(', ')}`);
        });
        assert(!faults.length, faults.slice(0, 12).join('\n'));
      });
      await R.check('tracks', `${t.id}: no console errors`, () => { const bad = real(s.problems.slice(before)); assert(!bad.length, show(bad)); });
    }
    await s.close();
  },

  async modes() {
    const s = await open();
    const { page } = s;
    for (const [i, m] of MODES.entries()) {
      await R.check('modes', `${m.id}: runs to results`, async () => {
        const t = TRACKS[(i * 2) % TRACKS.length];
        await start(page, { trackId: t.id, mode: m.id, difficulty: 'normal', seed: 11 });
        await drive(page, 12); await sleep(300); await shot(page, `mode-${m.id}-hud`);
        const r = await runToResults(page);
        await sleep(900); await shot(page, `mode-${m.id}-results`);
        assert(!r.error, `results show error ${r.error}`);
        assert(r.rewards, 'no rewards came back');
        assert(r.result.mode === m.id && r.result.trackId === t.id, `wrong result ${JSON.stringify(r.result)}`);
        await layoutOk(page);
        await page.keyboard.press('Escape'); await sleep(500);
        assert(await screen(page) !== 'results', 'Escape does not leave the results');
        return `P${r.result.position}/${r.result.totalCars}, +${r.rewards.credits} credits`;
      });
    }
    await R.check('modes', 'fuel cans are on the road only in endurance', async () => {
      const cans = {};
      for (const m of ['quickrace', 'endurance']) {
        await start(page, { trackId: TRACKS[0].id, mode: m, seed: 4 }); await sleep(400);
        cans[m] = await page.evaluate(async () => {
          const T = await import('three'), M = new T.Matrix4(); let n = 0;
          const im = __game.world.scene.getObjectByName('pickup:fuel');
          for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, M); if (im.visible && Math.abs(M.determinant()) > 1e-6) n++; }
          return n;
        });
      }
      assert(cans.quickrace === 0 && cans.endurance > 0, `cans drawn: ${JSON.stringify(cans)}`);
      return JSON.stringify(cans);
    });
    await R.check('modes', 'first cup runs to the podium by mouse', async () => {
      const cup = CUPS[0];
      await go(page, 'career'); await enterCup(page, cup.id); await waitScreen(page, 'prerace');
      await click(page, 'start-race');
      for (let i = 0; i < cup.trackIds.length; i++) {
        await waitScreen(page, 'race', 40000);
        const id = await page.evaluate(() => __game.race.track.def.id);
        assert(id === cup.trackIds[i], `race ${i + 1} is on ${id}, wanted ${cup.trackIds[i]}`);
        const r = await runToResults(page); assert(!r.error && r.result.cupId === cup.id, `result ${JSON.stringify(r).slice(0, 300)}`);
        await sleep(400); await onward(page, 'cup'); await sleep(600); await shot(page, `cup-${i + 1}`);
        await layoutOk(page);
        await click(page, 'next');
      }
      await waitScreen(page, 'podium');
      await sleep(1200); await shot(page, 'podium'); await layoutOk(page);
      await click(page, 'done'); await waitScreen(page, 'career');
      assert(await page.evaluate((c) => __game.profile.cupResults[c]?.completed === 2, cup.id), 'the cup is not in the save');
    });
    await R.check('modes', 'finished cup maps can be replayed without losing the cup', async () => {
      const cup = CUPS[0], map = cup.trackIds[0];
      const now = () => page.evaluate(() => ({ track: __game.race.track.def.id, mode: __game.app.stage.opts.mode }));
      const cupRaces = async () => (await prof(page)).cup?.results.length ?? 0;
      const isReplay = async (where) => { const r = await now(); assert(r.track === map && r.mode === 'quickrace', `${where} started ${JSON.stringify(r)}`); };
      await go(page, 'career'); await enterCup(page, cup.id); await waitScreen(page, 'prerace'); await click(page, 'start-race');
      await waitScreen(page, 'race', 40000); await runToResults(page); await sleep(400);
      assert(await cupRaces() === 1, 'the cup race was not recorded');
      await shot(page, 'replay-results'); await layoutOk(page);
      await click(page, 'replay'); await waitScreen(page, 'race', 40000); await isReplay('results');
      await runToResults(page); await sleep(400); await onward(page, 'career');
      assert(await cupRaces() === 1, 'the replay changed the cup');
      await shot(page, 'replay-career'); await layoutOk(page);
      const missed = await unreachable(page); assert(!missed.length, `not reachable by keyboard: ${missed}`);
      await page.evaluate((c) => __game.app.ui.items().find((e) => e.dataset.id === c)?.focus(), cup.id);
      await click(page, 'replay', map); await waitScreen(page, 'prerace');
      await page.keyboard.press('Escape'); await waitScreen(page, 'career');
      await click(page, 'replay', map); await waitScreen(page, 'prerace'); await click(page, 'start-race');
      await waitScreen(page, 'race', 40000); await isReplay('career');
      await page.keyboard.press('Escape'); await waitScreen(page, 'pause'); await click(page, 'quit'); await waitScreen(page, 'career');
      await enterCup(page, cup.id); await waitScreen(page, 'prerace'); await click(page, 'start-race'); await waitScreen(page, 'race', 40000);
      const r = await now(); assert(r.track === cup.trackIds[1] && r.mode === 'championship', `the cup went on with ${JSON.stringify(r)}`);
      await runToResults(page); await sleep(400); await onward(page, 'cup'); await sleep(300);
      await shot(page, 'replay-standings'); await layoutOk(page);
      await click(page, 'replay', map); await waitScreen(page, 'race', 40000); await isReplay('standings');
      assert(await cupRaces() === 2, 'the cup lost a race');
    });
    await R.check('modes', 'no console errors', () => noProblems(s));
    await s.close();
  },

  async saves() {
    const s = await open();
    const { page } = s;
    await R.check('saves', 'car, upgrade, paint and settings survive a reload', async () => {
      const buy = CARS[1], before = await prof(page);
      await go(page, 'garage'); await sleep(600);
      await click(page, 'car', buy.id); await sleep(300);
      if (!(await prof(page)).ownedCars.includes(buy.id)) await click(page, 'buy');
      await page.waitForFunction((id) => __game.profile.ownedCars.includes(id), { timeout: 8000 }, buy.id);
      assert((await prof(page)).credits === before.credits - buy.price, `credits ${before.credits} -> ${(await prof(page)).credits}, car costs ${buy.price}`);
      await go(page, 'shop'); await sleep(400); await click(page, 'upgrade', 'engine');
      await page.waitForFunction((id) => __game.profile.upgrades[id]?.engine === 1, { timeout: 8000 }, buy.id);
      assert((await prof(page)).credits === before.credits - buy.price - upgradeCost(buy.id, 'engine', 1), 'upgrade price is wrong');
      await go(page, 'paint'); await sleep(400); await click(page, 'color', buy.colors[2]);
      await go(page, 'settings'); await click(page, 'units');
      await page.waitForFunction(() => __game.profile.settings.units === 'mph', { timeout: 20000 });   // saved, and the answer is back
      const a = await prof(page); await reload(page); const b = await prof(page);
      for (const k of ['credits', 'ownedCars', 'selectedCar', 'colors', 'upgrades', 'settings']) assert(JSON.stringify(a[k]) === JSON.stringify(b[k]), `${k} changed over a reload: ${JSON.stringify(a[k])} -> ${JSON.stringify(b[k])}`);
      assert(b.colors[buy.id]?.toLowerCase() === buy.colors[2], `paint is ${b.colors[buy.id]}`);
      assert(b.settings.units === 'mph', `units are ${b.settings.units}`);
    });
    await R.check('saves', 'race progress and leaderboard survive a reload', async () => {
      const id = TRACKS[2].id;
      await start(page, { trackId: id, mode: 'timetrial' });
      const r = await runToResults(page), a = await prof(page);
      await reload(page); const b = await prof(page);
      assert(a.credits === b.credits && Math.abs(b.trackResults[id].bestLap - r.result.bestLap) < 1e-6, `saved ${JSON.stringify(b.trackResults[id])}`);
      await go(page, 'leaderboard', { trackId: id, mode: 'timetrial' }); await sleep(800); await shot(page, 'leaderboard-row');
      assert(await page.evaluate(() => document.querySelectorAll('#ui tr.me').length) === 1, 'my own row is not marked');
    });
    await R.check('saves', 'no console errors', () => noProblems(s));
    await R.check('saves', 'cannot spend more than the balance', async () => {      // after the console check: the refusal logs a 409
      const f = path.join(server.dataDir, 'profiles', `${s.profileId}.json`);
      const p = JSON.parse(await readFile(f)); p.credits = 10; await writeFile(f, JSON.stringify(p));
      await reload(page);
      const r = await page.evaluate(async (id) => { const o = await __game.app.api.buyCar(__game.profile, id); return { ok: o.ok, error: o.error }; }, CARS.filter((c) => !c.special).at(-1).id);
      assert(!r.ok, 'the purchase went through'); assert(r.error === 'not_enough_credits', `refused for another reason: ${r.error}`);
      await reload(page); assert((await prof(page)).credits === 10, `credits are now ${(await prof(page)).credits}`);
      return r.error;
    });
    await s.close();
  },

  async offline() {
    const s = await open();
    const { page } = s, { dataDir } = server;
    const gone = (p) => /ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_EMPTY_RESPONSE|Failed to load resource/.test(p.text);
    let after;
    await R.check('offline', 'server stops mid-session: race, rewards and purchase still work', async () => {
      const before = await prof(page);
      await start(page, { trackId: TRACKS[0].id, mode: 'quickrace', difficulty: 'easy' });
      await drive(page, 1);                       // the page itself, autopilot included, comes from the server
      await server.stop({ keepData: true });
      const r = await runToResults(page);
      await sleep(500); await shot(page, 'offline-results');
      assert(r.rewards && !r.error, `offline result: ${r.error}`);
      assert((await prof(page)).credits === before.credits + r.rewards.credits, 'offline credits are wrong');
      const buy = await page.evaluate(async (id) => { const o = await __game.app.api.buyCar(__game.profile, id); if (o.profile) __game.app.profile = o.profile; return { ok: o.ok, error: o.error }; }, CARS[2].id);
      assert(buy.ok, `offline purchase failed: ${buy.error}`);
      after = await prof(page);
    });
    await server.stop({ keepData: true });        // in case the check above failed before stopping it
    server = await startServer({ dataDir });
    await R.check('offline', 'server returns, page reloads: nothing is lost or paid twice', async () => {
      await reload(page); await sleep(1500);
      const now = await prof(page);
      assert(now.credits === after.credits, `credits ${after.credits} offline, ${now.credits} after the server came back`);
      assert(now.ownedCars.includes(CARS[2].id), 'the car bought offline is gone');
      const disk = JSON.parse(await readFile(path.join(dataDir, 'profiles', `${s.profileId}.json`)));
      assert(disk.credits === after.credits && disk.ownedCars.includes(CARS[2].id), `the server's save has ${disk.credits} credits, cars ${disk.ownedCars}`);
    });
    await R.check('offline', 'no errors apart from refused connections', () => noProblems(s, gone));
    await s.close();
    const s2 = await newPage(browser), q = s2.page;
    await q.setRequestInterception(true);
    q.on('request', (r) => (r.url().includes('/api/') ? r.abort() : r.continue()));
    await R.check('offline', 'first run with no API at all: play and keep progress locally', async () => {
      const ready = () => q.waitForFunction(() => window.__game && __game.screen === 'title', { timeout: 60000 });
      await q.goto(server.base); await ready();
      await q.keyboard.press('Enter'); await waitScreen(q, 'profile'); await q.keyboard.type('Nomad'); await q.keyboard.press('Enter'); await waitScreen(q, 'menu');
      await start(q, { trackId: 'alpine-pass', mode: 'quickrace', difficulty: 'easy' });
      const r = await runToResults(q); assert(r.rewards, `no rewards: ${r.error}`);
      const a = (await prof(q)).credits;
      await q.reload(); await ready();
      const b = await prof(q);
      assert(b?.name === 'Nomad' && b.credits === a, `after reload: ${b?.name} with ${b?.credits}, wanted Nomad with ${a}`);
    });
    await s2.close();
  },

  async pause() {
    const s = await open();
    const { page } = s;
    const t = () => page.evaluate(() => __game.race.state.time);
    await R.check('pause', 'Escape freezes the race; resume continues it', async () => {
      await start(page, { trackId: TRACKS[0].id }); await drive(page, 8);
      await page.keyboard.press('Escape'); await waitScreen(page, 'pause'); await sleep(300); await shot(page, 'pause'); await layoutOk(page);
      const a = await t(); await sleep(1200); assert(await t() === a, 'time runs on while paused');
      await page.keyboard.press('Escape'); await waitScreen(page, 'race'); await sleep(1000);
      const b = await t(); assert(b - a > 0.5 && b - a < 2, `time moved ${(b - a).toFixed(2)} s after resuming for about 1 s`);
    });
    await R.check('pause', 'settings from pause return to pause', async () => {
      await page.keyboard.press('Escape'); await waitScreen(page, 'pause');
      await click(page, 'settings'); await waitScreen(page, 'settings'); await page.keyboard.press('Escape'); await waitScreen(page, 'pause');
      await click(page, 'resume'); await waitScreen(page, 'race');
    });
    await R.check('pause', 'losing window focus pauses', async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await waitScreen(page, 'pause');
    });
    await R.check('pause', 'restart begins a new race', async () => {
      await page.evaluate(() => { window.__before = __game.race; }); assert(await t() > 5, `the old race is only at ${await t()} s`);
      await click(page, 'restart');
      // Read the clock the moment the new race is there: on a busy machine a later look finds it well under way.
      const at = await page.waitForFunction(() => (__game.screen === 'race' && __game.race && __game.race !== window.__before ? { t: __game.race.state.time } : null), { timeout: 40000, polling: 50 }).then((h) => h.jsonValue());
      assert(at.t < 1, `the new race is already at ${at.t} s`);
    });
    await R.check('pause', 'real arrow keys drive the car and right means right', async () => {
      await page.keyboard.down('ArrowUp'); await sleep(7500);
      const d = () => page.evaluate(() => { const c = __game.race.state.cars.find((x) => x.isPlayer); return { d: c.d, v: c.speed }; });
      assert((await d()).v > 20, `holding Up gives ${(await d()).v.toFixed(1)} m/s`);
      const side = await page.evaluate(async () => {   // where is +d on the screen?
        const T = await import('three'), g = __game, c = g.race.state.cars.find((x) => x.isPlayer), tr = g.race.track;
        const px = (dd) => { const p = tr.toWorld(c.s + 15, dd); return new T.Vector3(p.x, p.y, p.z).project(g.world.camera).x; };
        return px(4) - px(-4);
      });
      assert(side > 0, 'positive d is on the left of the screen');
      const a = await d(); await page.keyboard.down('ArrowRight'); await sleep(500); await page.keyboard.up('ArrowRight'); const b = await d();
      await page.keyboard.up('ArrowUp');
      assert(b.d > a.d + 0.3, `d went ${a.d.toFixed(2)} -> ${b.d.toFixed(2)} while holding Right`);
    });
    await R.check('pause', 'C steps through the cameras', async () => {
      const seen = new Set();
      for (let i = 0; i < 5; i++) { seen.add(await page.evaluate(() => __game.app.settings.camera)); await sleep(700); await shot(page, `camera-${[...seen].at(-1)}`); await page.keyboard.press('c'); await sleep(100); }
      assert(seen.size === 5 && seen.has('cockpit'), `saw ${[...seen]}`);
    });
    await R.check('pause', 'no console errors', () => noProblems(s));
    await s.close();
  },

  async options() {
    const s = await open();
    const { page } = s;
    for (const q of ['low', 'medium', 'high']) {
      await R.check('options', `quality ${q} races on a snow, a rain and a salt map`, async () => {
        for (const id of ['glacier-run', 'neon-harbor', 'salt-mirror']) {
          await page.evaluate((v) => __game.app.applySettings({ quality: v }), q);
          await start(page, { trackId: id, seed: 3 }); await drive(page, 14); await sleep(350); await shot(page, `quality-${q}-${id}`);
        }
      });
    }
    await R.check('options', 'time trial shows the saved ghost on the next run', async () => {
      await start(page, { trackId: 'smaragd-lakes', mode: 'timetrial' }); await runToResults(page); await sleep(800);
      await start(page, { trackId: 'smaragd-lakes', mode: 'timetrial' });
      // The ghost replays a flying lap, so on lap 1 it is far ahead of a standing start. Compare on lap 2.
      while ((await drive(page, 1)).lap < 2);
      await drive(page, 3); await sleep(300); await shot(page, 'ghost');
      const g = await page.evaluate(() => { const o = __game.world.scene.getObjectByName('ghost'), c = __game.race.state.cars[0]; return o?.visible ? Math.hypot(o.position.x - c.pos.x, o.position.z - c.pos.z) : null; });
      assert(g !== null && g < 150, `ghost distance on lap 2: ${g}`);
      return `${g.toFixed(0)} m away on lap 2`;
    });
    await R.check('options', 'no console errors', () => noProblems(s));
    await s.close();
  },

  async resize() {
    const s = await open();
    const { page } = s;
    await start(page, { trackId: TRACKS[1].id }); await drive(page, 10);
    for (const [w, h] of [...SIZES, [800, 600], [2200, 900], [600, 900]]) {
      await R.check('resize', `race at ${w}x${h}`, async () => {
        await page.setViewport({ width: w, height: h }); await sleep(700);
        await shot(page, `resize-${w}x${h}`);
        const r = await page.evaluate(() => { const c = document.getElementById('gl').getBoundingClientRect(); return { w: c.width, h: c.height, aspect: __game.world.camera.aspect, screen: __game.screen, buf: __game.renderer.domElement.width / __game.renderer.domElement.height }; });
        assert(r.screen === 'race', `resizing left the race for ${r.screen}`);
        assert(Math.abs(r.w - w) < 2 && Math.abs(r.h - h) < 2, `canvas is ${r.w}x${r.h}`);
        assert(Math.abs(r.aspect - w / h) < 0.02 && Math.abs(r.buf - w / h) < 0.02, `camera aspect ${r.aspect}, buffer ${r.buf}, window ${w / h}`);
        // A text box has empty space above and below the glyphs (about 12% each), which may stick out.
        const out = await page.evaluate(() => [...document.querySelectorAll('#hud *')]
          .filter((e) => e.offsetParent && !e.closest('svg') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
          .map((e) => { const g = document.createRange(); g.selectNodeContents(e); return [e, g.getBoundingClientRect()]; }).filter(([, q]) => q.width && (q.left < -2 || q.right > innerWidth + 2 || q.top < -q.height * 0.12 || q.bottom > innerHeight + q.height * 0.12))
          .map(([e, q]) => `${e.className} "${e.textContent.trim().slice(0, 20)}" [${[q.left, q.top, q.right, q.bottom].map(Math.round)}]`));
        assert(!out.length, `HUD outside the window: ${out.join('; ')}`);
      });
    }
    await R.check('resize', 'no console errors', () => noProblems(s));
    await s.close();
  },

  async memory() {
    const s = await open();
    const { page } = s;
    const cdp = await page.createCDPSession();
    const cycle = async (n) => {
      for (let i = 0; i < n; i++) { await start(page, { trackId: TRACKS[i % 4].id, mode: 'quickrace' }); await drive(page, 6); await sleep(150); }
      await start(page, { trackId: TRACKS[0].id, mode: 'quickrace', seed: 1 }); await sleep(500);
      await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize } = await cdp.send('Runtime.getHeapUsage');
      return { heap: usedSize / 1e6, ...await page.evaluate(() => ({ geo: __game.renderer.info.memory.geometries, tex: __game.renderer.info.memory.textures, prog: __game.renderer.info.programs.length, nodes: document.getElementsByTagName('*').length })) };
    };
    await R.check('memory', '16 more races leave no growth', async () => {
      await cycle(4);                                       // warm caches
      const a = await cycle(8), b = await cycle(8);
      const note = `geometries ${a.geo}->${b.geo}, textures ${a.tex}->${b.tex}, programs ${a.prog}->${b.prog}, heap ${a.heap.toFixed(1)}->${b.heap.toFixed(1)} MB, DOM nodes ${a.nodes}->${b.nodes}`;
      assert(b.geo <= a.geo + 2 && b.tex <= a.tex + 1 && b.prog <= a.prog + 2 && b.heap < a.heap * 1.1 + 2 && b.nodes <= a.nodes + 5, note);
      return note;
    });
    await R.check('memory', 'garage and menu visits leave no growth', async () => {
      const n = [];
      for (let i = 0; i < 5; i++) { await go(page, 'garage'); await sleep(900); n.push(await page.evaluate(() => __game.renderer.info.memory.geometries)); await go(page, 'menu'); await sleep(900); }
      assert(n.at(-1) <= n[1] + 2, `geometries in the garage over 5 visits: ${n}`);
      return `garage geometries ${n}`;
    });
    await R.check('memory', 'no console errors', () => noProblems(s));
    await s.close();
  },

  async fps() {
    const s = await open();
    const { page } = s;
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
    const gpu = await page.evaluate(() => { const g = __game.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
    const soft = /swiftshader|llvmpipe|software/i.test(gpu);
    console.log(`GPU: ${gpu}${soft ? '  ** SOFTWARE RENDERING: these figures say little about a real laptop **' : ''}`);
    for (const t of someTracks) {
      await R.check('fps', `${t.id} at 1440x900 x2 (Retina), high`, async () => {
        await start(page, { trackId: t.id, mode: 'quickrace', seed: 3 }); await drive(page, 6);
        // Simulating ahead blocks the page, which the game's automatic resolution takes for a slow GPU. Start from full size.
        await page.evaluate(() => { const a = __game.app; a.applySettings({ quality: 'high' }); a.scale = 1; a.fps = 1 / 60; a.adaptT = 0; a.resize(); });
        const f = await measureFps(page);
        const note = `${f.fps.toFixed(0)} fps, p95 ${f.p95.toFixed(1)} ms, worst ${f.worst.toFixed(0)} ms, uncapped ${f.frame.toFixed(1)} ms/frame, scale ${f.scale.toFixed(2)}, ${f.calls} calls, ${(f.tris / 1000).toFixed(0)}k tris`;
        if (!soft) assert(f.fps > 55 && f.p95 < 25 && f.scale === 1, note);
        return note;
      });
    }
    await s.close();
  },
};

const kit = { R, assert, browser, server: () => server, richProfile, open, screen, waitScreen, go, enterCup, onward, reload, prof, click, unreachable, layoutOk, noProblems, real, show, drive, runToResults, start, measureFps, SIZES };
Object.assign(areas, suitesV2(kit), suitesRoam(kit));
const unknown = only.filter((a) => !areas[a]);
if (unknown.length) R.check('suites', 'known names', () => { throw new Error(`unknown: ${unknown}`); });

try {
  for (const name of Object.keys(areas)) {
    if (!wants(name)) continue;
    console.log(`\n== ${name}`);
    try { await areas[name](); } catch (e) { await R.check(name, 'the test area itself ran', () => { throw e; }); }
  }
} finally {
  await browser.close().catch(() => {});
  await server.stop().catch(() => {});
}
console.log(`\nScreenshots: ${shotDir}`);
const failed = R.summary();
console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
