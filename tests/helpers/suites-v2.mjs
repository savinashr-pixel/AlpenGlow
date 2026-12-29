// Version 2 browser suites. e2e.mjs passes its helpers in, so that every suite can also run on its own.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CARS, CUPS, DIFFICULTIES } from '../../shared/catalog.js';
import { MAX_CREDITS } from '../../shared/progression.js';
import { TRACKS } from '../../shared/tracks.js';
import { ROOT, newPage, shot, sleep } from './harness.mjs';

const V1_CARS = ['nibbin', 'tarnhopper', 'velisk', 'drifthorn', 'bouldrun', 'lumeveer', 'halcyra', 'fjellwyn', 'cindermaw', 'quillonix', 'zephyrane', 'aurenzen'];
const V1_TRACKS = ['alpine-pass', 'glacier-run', 'smaragd-lakes', 'fjord-line', 'aurora-night', 'ember-caldera', 'red-canyon', 'cliff-coast', 'blossom-hills', 'neon-harbor', 'monsoon-jungle', 'salt-mirror'];

export default (h) => {
  const { R, assert, open, go, click, enterCup, onward, start, drive, runToResults, waitScreen, prof, noProblems, layoutOk, reload, browser } = h;
  return {
    async content() {
      const s = await open();
      const { page } = s;
      await R.check('content', '30 cars, 24 tracks, 6 difficulties; nothing from version 1 went missing', () => {
        assert(CARS.length === 30 && TRACKS.length === 24 && DIFFICULTIES.length === 6, `${CARS.length} cars, ${TRACKS.length} tracks, ${DIFFICULTIES.length} difficulties`);
        assert(DIFFICULTIES.map((d) => d.id).join() === 'beginner,easy,normal,hard,expert,legend', DIFFICULTIES.map((d) => d.id).join());
        const lost = [...V1_CARS.filter((i) => !CARS.some((c) => c.id === i)), ...V1_TRACKS.filter((i) => !TRACKS.some((t) => t.id === i))];
        assert(!lost.length, `missing: ${lost}`);
        const names = [...CARS, ...TRACKS].map((x) => x.name); assert(new Set(names).size === names.length, 'a name is used twice');
        const noCup = TRACKS.filter((t) => !CUPS.some((c) => c.trackIds.includes(t.id))).map((t) => t.id); assert(!noCup.length, `in no cup: ${noCup}`);
      });
      for (const c of CARS.filter((x) => !V1_CARS.includes(x.id))) {
        await R.check('content', `${c.id} (${c.body}): garage and race`, async () => {
          const before = s.problems.length;
          await go(page, 'garage'); await sleep(250);
          await page.evaluate((id) => document.querySelector(`#ui [data-action="car"][data-id="${id}"]`).focus(), c.id); await sleep(500);
          await shot(page, `car-${c.id}`);
          await start(page, { trackId: 'smaragd-lakes', mode: 'timetrial', carId: c.id }); const r = await drive(page, 9); await sleep(300);
          await shot(page, `car-${c.id}-race`);
          const v = await page.evaluate(() => { const x = __game.race.state.cars.find((k) => k.isPlayer); return { id: x.carId, v: x.speed }; });
          assert(v.id === c.id && v.v > 30, `after ${r.time.toFixed(0)} s: ${JSON.stringify(v)}`);
          const bad = s.problems.slice(before).filter((p) => p.kind !== 'warn'); assert(!bad.length, bad.map((p) => p.text).join('\n'));
        });
      }
      for (const d of DIFFICULTIES) {
        await R.check('content', `difficulty ${d.id}: race to results`, async () => {
          await start(page, { trackId: 'smaragd-lakes', mode: 'quickrace', difficulty: d.id, seed: 5 });
          const r = await runToResults(page); assert(r.rewards && !r.error && r.result.difficulty === d.id, JSON.stringify(r).slice(0, 300));
          return `P${r.result.position}/${r.result.totalCars}, +${r.rewards.credits} credits`;
        });
      }
      for (const cup of CUPS) {
        await R.check('content', `cup ${cup.id} opens from the career`, async () => {
          await go(page, 'career'); await enterCup(page, cup.id); await waitScreen(page, 'prerace'); await sleep(200);
          await page.keyboard.press('Escape'); await waitScreen(page, 'career'); await layoutOk(page);
        });
      }
      await R.check('content', 'no console errors', () => noProblems(s));
      await s.close();
    },

    async v1saves() {
      // A generated version 1 save, plus copies of any real ones. The originals are only ever read.
      const saves = [['generated', JSON.parse(await readFile(path.join(ROOT, 'tests/helpers/v1-profile.json')))]];
      const sets = (await readdir(path.join(ROOT, 'backups')).catch(() => [])).filter((d) => d.startsWith('saves-')).sort();
      for (const dir of sets.map((d) => `backups/${d}/profiles`)) for (const f of await readdir(path.join(ROOT, dir)).catch(() => [])) {
        const p = JSON.parse(await readFile(path.join(ROOT, dir, f)));
        // The same save in two folders is tested once per state.
        if (!saves.some(([, q]) => JSON.stringify(q) === JSON.stringify(p))) saves.push([`real save ${f.slice(0, 6)}${` (${dir.slice(14, -9)})`}`, p]);
      }
      const KEEP = ['name', 'credits', 'ownedCars', 'selectedCar', 'colors', 'upgrades', 'trackResults', 'cupResults', 'cup', 'stats'];
      await mkdir(path.join(h.server().dataDir, 'profiles'), { recursive: true });
      for (const [label, old] of saves) {
        const s = await newPage(browser), { page } = s, file = path.join(h.server().dataDir, 'profiles', `${old.id}.json`);
        await writeFile(file, JSON.stringify(old));
        await R.check('v1saves', `${label}: loads unchanged and gains free roam`, async () => {
          await page.evaluateOnNewDocument((id) => localStorage.setItem('agp.profileId', JSON.stringify(id)), old.id);
          await page.goto(h.server().base); await page.waitForFunction(() => window.__game?.screen === 'title', { timeout: 60000 });
          const now = await prof(page);
          // A cup in progress waits in pausedCup while its phase is closed under the version 3 rule.
          const saved = { ...now, cup: now.cup ?? now.pausedCup ?? null };
          for (const k of KEEP) assert(JSON.stringify(saved[k] ?? null) === JSON.stringify(old[k] ?? null), `${k}: ${JSON.stringify(old[k])?.slice(0, 150)} -> ${JSON.stringify(saved[k])?.slice(0, 150)}`);
          if (old.version >= 3) {
            // Everything that was in it is still there with the same value. A later build may add fields.
            const lost = (o, n, at) => (o && typeof o === 'object' ? (n && typeof n === 'object' ? Object.keys(o).flatMap((k) => lost(o[k], n[k], `${at}.${k}`)) : [at]) : o === n ? [] : [`${at}: ${o} -> ${n}`]);
            const gone = ['shortcuts', 'achievements', 'career', 'roam'].flatMap((k) => lost(old[k], now[k], k)); assert(!gone.length, gone.slice(0, 5).join(', '));
          }
          for (const [k, v] of Object.entries(old.settings)) assert(JSON.stringify(now.settings[k]) === JSON.stringify(v), `setting ${k}: ${v} -> ${now.settings[k]}`);
          for (const k of ['sites', 'collectibles', 'discovered', 'taxi']) assert(now.roam?.[k] !== undefined, `roam.${k} is missing`);
        });
        await R.check('v1saves', `${label}: a race and a reload add to it`, async () => {
          await start(page, { trackId: 'smaragd-lakes', mode: 'quickrace', difficulty: 'easy' });
          const r = await runToResults(page); assert(r.rewards && !r.error, `result: ${r.error}`);
          await reload(page); const now = await prof(page);
          assert(now.credits === Math.min(MAX_CREDITS, old.credits + r.rewards.credits), `credits ${old.credits} + ${r.rewards.credits} gave ${now.credits}`);
          assert(JSON.stringify(now.cup ?? now.pausedCup ?? null) === JSON.stringify(old.cup ?? null), 'the cup in progress changed');
        });
        if (old.cup) await R.check('v1saves', `${label}: the cup goes on where it was`, async () => {
          const cup = CUPS.find((c) => c.id === old.cup.cupId), before = CUPS[CUPS.indexOf(cup) - 1];
          if (!(await prof(page)).cup) {
            // Closed for now: finish the phase before it, and the old cup must come back by itself.
            await page.evaluate(() => __game.app.applySettings({ difficulty: 'beginner' }));
            await go(page, 'career'); await enterCup(page, before.id); await waitScreen(page, 'prerace'); await click(page, 'start-race');
            for (const _ of before.trackIds) { await waitScreen(page, 'race', 40000); await runToResults(page); await sleep(400); await onward(page, 'cup'); await click(page, 'next'); }
            await waitScreen(page, 'podium'); assert(JSON.stringify((await prof(page)).cup) === JSON.stringify(old.cup), `after finishing ${before.id} the cup in progress is ${JSON.stringify((await prof(page)).cup)?.slice(0, 120)}`);
          }
          await go(page, 'career'); await enterCup(page, cup.id); await waitScreen(page, 'prerace'); await click(page, 'start-race'); await waitScreen(page, 'race', 40000);
          const id = await page.evaluate(() => __game.race.track.def.id);
          assert(id === cup.trackIds[old.cup.results.length], `goes on with ${id}, wanted ${cup.trackIds[old.cup.results.length]}`);
          const r = await runToResults(page); assert(r.rewards?.cup?.racesDone === old.cup.results.length + 1, `races done: ${r.rewards?.cup?.racesDone}`);
        });
        await R.check('v1saves', `${label}: no console errors`, () => noProblems(s));
        await s.close();
      }
    },
  };
};
