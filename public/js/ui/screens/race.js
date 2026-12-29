import { h, btn, fmtTime, ord, money, minimap } from '../dom.js';
import { hints, NAV, trackDef, cupDef, unlockLines, bigUnlocks } from './common.js';
import { MODES, CARS } from '/shared/catalog.js';
import { keyName } from '../../input.js';
import { trackBests } from '/shared/progression.js';

const TIPS = ['Top speed is limited for everyone. Grip, acceleration and a clean line win races.', 'Steer in and hold the handbrake ({handbrake}) through the bend, then let go for a boost. Steering the other way catches the slide.', 'Tuck in behind a rival to pick up their slipstream.', 'Coins in a line usually mark a good way through the corner.', 'Nitro is one bar: hold to burn, let go to keep the rest.', 'Long nitro pads can fill the whole bar. The best ones sit off the racing line.', 'Corkscrew ramps send you into a barrel roll. Land straight for a big refill.', 'Every map hides at least one shortcut. Look for gaps that seem too narrow.', 'Hold the throttle just before “Go” for a perfect start.', 'Press {camera} to change the camera while you drive.'];
// {action} becomes the key it is bound to, or the gamepad button.
const PAD = { handbrake: 'B', camera: 'Y' };
const tip = (g, list) => list[Math.random() * list.length | 0].replace(/\{(\w+)\}/g, (_, a) => (g.input.usingPad ? PAD[a] : keyName(g.input.keys[a][0])));
const ROAM_TIPS = ['The handbrake ({handbrake}) turns the car on the spot in tight streets.', 'Open the map and pick a spot to see the way there painted on the road.', 'Marmot Cabs lends you a cab. Start a shift anywhere.', 'Garages let you change car on the road.', 'The stadium runs football matches from one to three a side.'];
export function loading(g, { track, mode, roam }) {
  if (roam) return { el: h('section', { style: { '--a': '#1b1249', '--b': '#6a3d97', '--c': '#ffab73', '--ac': '#ffc857' } }, h('div.ld', {}, h('div', {}, h('p.region', {}, 'Free roam'), h('h1', {}, 'Valmora'), h('p.lead', {}, tip(g, ROAM_TIPS)), h('div.ldbar', {}, h('i'))))) };
  const m = MODES.find((x) => x.id === mode);
  return { el: h('section', { style: { '--a': track.palette.sky[0], '--b': track.palette.sky[1], '--c': track.palette.sky[2], '--ac': track.palette.accent } }, h('div.ld', {}, minimap(track), h('div', {}, h('p.region', {}, `${m?.name || ''}, ${track.region}`), h('h1', {}, track.name), h('p.lead', {}, tip(g, TIPS)), h('div.ldbar', {}, h('i'))))) };
}
export function race() { return { el: h('section') }; }

export const K = (g, a) => g.input.keys[a].map(keyName).join(' / ');
export function pause(g) {
  const o = g.stage?.opts || {};
  return {
    el: h('section', {}, h('div.pausebox', {}, h('p.region', {}, trackDef(o.trackId)?.name), h('h1', {}, 'Paused'),
      btn('Resume', 'resume', () => g.resume(), { cls: 'mm', focus: true }), btn('Restart race', 'restart', () => g.restartRace(), { cls: 'mm' }), btn('Settings', 'settings', () => g.ui.show('settings', { from: 'pause' }), { cls: 'mm' }),
      btn(g.cup ? 'Leave cup race' : 'Quit race', 'quit', () => g.quitRace(), { cls: 'mm' })),
      h('table.controls', {}, h('tbody', {}, [['Steer', '← →', 'Left stick'], ['Accelerate / brake', '↑ ↓', 'RT / LT'], ['Handbrake (drift)', K(g, 'handbrake'), 'B'], ['Nitro (hold)', K(g, 'nitro'), 'A'], ['Camera', K(g, 'camera'), 'Y'], ['Pause', 'Esc', 'Start']].map(([a, k, p]) => h('tr', {}, h('td', {}, a), h('td', {}, h('kbd.k', {}, k), h('kbd.p', {}, p)))))), hints(...NAV)),
    back: () => g.resume(), start: () => g.resume(),
  };
}

// Replays a cup map as a quick race. The cup itself is saved in the profile and carries on from the same round.
const replayMap = (g, trackId, cupId) => g.startRace({ trackId, mode: 'quickrace', fromCup: cupId });

export function results(g, { result: r, rows, rewards: w, before, opts, track, error }) {
  const me = rows.find((x) => x.isPlayer), lead = rows[0];
  const cup = opts.cup && g.cup, mode = opts.mode;
  const solo = rows.length === 1;
  const pts = (v) => Math.round(v || 0).toLocaleString('en-US');
  const timeCell = (x) => (mode === 'stunt' ? `${pts(x.score)} pts` : mode === 'virus' ? `${(x.cleanTime ?? 0).toFixed(1)} s warm` : mode === 'lapdash' ? (x.bestLap ? fmtTime(x.bestLap) : 'No lap') : x.eliminated ? 'Out' : x === lead ? fmtTime(x.totalTime) : !x.totalTime ? '–' : `${x.estimated ? '≈ ' : ''}+${Math.max(0, x.totalTime - lead.totalTime).toFixed(x.estimated ? 1 : 3)}`);
  const idx = rows.indexOf(me), show = rows.length <= 9 ? rows : idx < 9 ? rows.slice(0, 9) : [...rows.slice(0, 6), null, ...rows.slice(Math.max(6, idx - 1), idx + 1)];
  const prev = before ? trackBests(before, track.id) : null;
  const out = me.eliminated;
  const head = mode === 'checkpoint' ? (r.finished ? 'All gates cleared' : 'Out of time') : opts.mode === 'timetrial' ? (r.finished ? fmtTime(r.bestLap) : 'Did not finish') : out ? `Out in ${ord(r.position)}` : r.position === 1 ? 'You win' : r.finished ? `${ord(r.position)} place` : 'Did not finish';
  const starRow = h('div.bigstars', {}, [0, 1, 2].map(() => h('i')));
  const earned = w?.stars ?? 0, credit = h('b', {}, '0'), b = w?.breakdown || {};
  const after = () => { if (cup) g.ui.show('cup', { rewards: w }); else if (opts.fromCup) g.ui.show('career', { cupId: opts.fromCup }); else g.ui.show('tracks', { mode: opts.mode }); };
  const next = () => { const big = bigUnlocks(w?.unlocks); if (big.length) g.ui.show('unlock', { items: big, next: after }); else after(); };
  const extra = [['Points', mode === 'stunt' && pts(r.score ?? me.score)], ['Warm for', mode === 'virus' && `${(r.cleanTime ?? me.cleanTime ?? 0).toFixed(1)} s`], ['Time left', mode === 'checkpoint' && r.finished && r.timeLeft != null && `${r.timeLeft.toFixed(1)} s`], ['Gates', mode === 'checkpoint' && !r.finished && r.gates != null && `${r.gates} of ${r.gatesTotal ?? '?'}`]].filter((x) => x[1]);
  const oldCuts = before?.shortcuts?.[track.id] || [], cuts = [...new Set(r.shortcuts || [])].filter((id) => !oldCuts.includes(id));
  const soloRows = mode === 'checkpoint' && !r.lapTimes.length ? [] : r.lapTimes;
  let t = 0, lit = 0;
  return {
    el: h('section', { style: { '--ac': track.palette.accent } }, h('div.res-head', {}, h('p.region', {}, `${track.name}, ${MODES.find((m) => m.id === opts.mode).name}`), h('h1', { class: r.position === 1 && !solo ? 'win' : '' }, head)),
      h('div.res', {}, solo ? h('table.standings', {}, h('tbody', {}, soloRows.map((x, i) => h('tr', { class: x === r.bestLap ? 'me' : '' }, h('td.pos', {}, i + 1), h('td', {}, x === r.bestLap ? 'Best lap' : 'Lap'), h('td.t', {}, fmtTime(x))))))
        : h('table.standings', {}, h('tbody', {}, show.map((x) => (x ? h('tr', { class: x.isPlayer ? 'me' : '' }, h('td.pos', {}, x.place), h('td', {}, h('i.sw', { style: { background: x.color } }), mode === 'relay' && x.team ? x.team : x.name), h('td.car', {}, mode === 'relay' && x.team ? (x.isPlayer ? (opts.legs || []).map((id) => CARS.find((c) => c.id === id)?.name).join(', ') : `Anchor: ${x.name}`) : CARS.find((c) => c.id === x.carId)?.name || ''), h('td.t', {}, timeCell(x))) : h('tr.gap', {}, h('td', { colspan: 4 }, '⋯')))))),
        h('aside.rew', {}, opts.mode !== 'timetrial' && starRow, h('div.cr', {}, h('i.coin'), credit),
          h('dl', {}, [['Race', b.race], ['Coins', b.coins], ['New stars', b.stars], ['Cup prize', b.cup], ['Achievements', b.achievements]].filter((x) => x[1]).map(([a, v]) => h('div', {}, h('dt', {}, a), h('dd', {}, `+${money(v)}`))), extra.map(([a, v]) => h('div', {}, h('dt', {}, a), h('dd', {}, v))), !solo && r.bestLap > 0 && mode !== 'lapdash' && h('div', {}, h('dt', {}, 'Best lap'), h('dd', {}, fmtTime(r.bestLap)))),
          w?.isLapRecord && h('p.flag', {}, prev?.bestLap ? `New best lap, ${(prev.bestLap - r.bestLap).toFixed(3)} s quicker` : prev?.before?.bestLap ? 'First lap time here under the speed limit' : 'First lap time on this track'),
          cuts.map((id) => h('p.flag', {}, `Shortcut found${track.shortcuts?.find((x) => x.id === id)?.hint ? `: ${track.shortcuts.find((x) => x.id === id).hint}` : ''}`)),
          h('div.unlist', {}, unlockLines(w?.unlocks).map((x) => h('p.flag', {}, x))),
          !w && h('p.err', {}, error === 'locked' ? 'Practice only: this track is still locked, so nothing was earned.' : error === 'not_owned' ? 'Practice only: you do not own this car.' : 'This result could not be saved.'),
          h('div.rowbtns', {}, btn(cup ? 'Standings' : 'Continue', 'continue', next, { cls: 'primary', focus: true }), !cup && btn('Race again', 'retry', () => g.startRace({ ...opts, seed: undefined })),
            cup && !w?.cup?.complete && btn('Replay this map', 'replay', () => replayMap(g, track.id, cup.id)), !cup && btn('Main menu', 'menu', () => g.ui.show('menu'))))), hints(...NAV)),
    back: next,
    tick(dt) {
      t += dt;
      const k = Math.min(1, t / 1.1); credit.textContent = `+${money((w?.credits || 0) * (1 - (1 - k) ** 3))}`;
      while (lit < earned && t > 0.35 + lit * 0.32) { starRow.children[lit].classList.add('on'); lit++; g.audio.ui('star'); }
    },
  };
}

// Standings between cup races, and after the last one the way to the podium.
export function cup(g, { rewards }) {
  const c = rewards?.cup || null, id = c?.cupId || g.cup?.id, def = cupDef(id);
  if (!def) return { el: h('section', {}, h('div.pausebox', {}, h('h1', {}, 'No cup running'), btn('Career map', 'career', () => g.ui.show('career'), { cls: 'mm' }))), back: () => g.ui.show('career') };
  const table = c?.standings || [], done = c?.racesDone ?? g.profile.cup?.results.length ?? 0;
  const me = table.find((x) => x.isPlayer), rows = table.slice(0, 8); if (me && !rows.includes(me)) rows.push(me);
  const next = () => { if (c?.complete) g.ui.show('podium', { cup: c }); else if (c && g.cup) { const m = def.modes?.[done]; if (m === 'relay') g.ui.show('prerace', { mode: 'championship', cupId: id }); else g.nextCupRace(); } else g.ui.show('prerace', { mode: 'championship', cupId: id }); };
  const leave = () => { g.cup = null; g.ui.show('career'); };
  return {
    el: h('section', {}, h('div.res-head', {}, h('p.region', {}, `After race ${done} of ${def.trackIds.length}`), h('h1', {}, def.name)),
      h('div.res', {}, h('table.standings', {}, h('tbody', {}, rows.map((x) => h('tr', { class: x.isPlayer ? 'me' : '' }, h('td.pos', {}, x.place), h('td', {}, x.name), h('td.car', {}, CARS.find((k) => k.id === x.carId)?.name || ''), h('td.t', {}, `${x.points} pts`))))),
        h('aside.rew', {}, h('ol.rounds', {}, def.trackIds.map((t, i) => h('li', { class: i < done ? 'done' : i === done ? 'next' : '' }, minimap(trackDef(t)), h('span', {}, trackDef(t).name),
            i < done && !c?.complete && btn('Replay', 'replay', () => replayMap(g, t, id), { id: t, cls: 'small', 'aria-label': `Replay ${trackDef(t).name}` })))),
          !c && h('p.err', {}, 'This race did not count towards the cup.'),
          h('div.rowbtns', {}, btn(c?.complete ? 'To the podium' : 'Next race', 'next', next, { cls: 'primary', focus: true }), !c?.complete && btn('Finish later', 'later', leave)))), hints(...NAV)),
    back: c?.complete ? next : leave,
  };
}

export function podium(g, { cup: c }) {
  const def = cupDef(c.cupId), top = c.standings.slice(0, 3);
  const cv = h('canvas.confetti', { 'aria-hidden': 'true' });
  const cols = ['#ff6a3d', '#ff3d7f', '#ffc857', '#f1f6ff', '#6fd3ff'];
  const bits = c.position <= 3 ? Array.from({ length: 130 }, () => ({ x: Math.random(), y: -Math.random() * 1.2, v: 0.12 + Math.random() * 0.2, w: Math.random() * 6, c: cols[Math.random() * 5 | 0], s: 5 + Math.random() * 8 })) : [];
  const done = () => { g.cup = null; g.ui.show('career'); };
  const block = (x, i) => x && h('div', { class: `pod p${i + 1} ${x.isPlayer ? 'me' : ''}` }, h('b', {}, x.name), h('span', {}, `${x.points} pts`), h('div.step', {}, h('i', {}, i + 1)));
  return {
    el: h('section', {}, cv, h('div.res-head', {}, h('p.region', {}, def.name), h('h1', { class: c.position === 1 ? 'win' : '' }, c.position === 1 ? 'Champion' : c.position <= 3 ? `${ord(c.position)} overall` : `Finished ${ord(c.position)}`)),
      h('div.podium', {}, block(top[1], 1), block(top[0], 0), block(top[2], 2)), h('div.podfoot', {}, h('p.lead', {}, h('i.coin'), ` Prize ${money(c.prize)}`), btn('Back to the map', 'done', done, { cls: 'primary', focus: true }))),
    back: done,
    enter: () => g.garage().then((gar) => gar?.setCar(g.car(g.profile.selectedCar).body, g.carColor(g.profile.selectedCar))).catch((e) => console.error('garage', e)),
    tick(dt) {
      const W = cv.width = cv.clientWidth, H = cv.height = cv.clientHeight, x = cv.getContext('2d');
      for (const b of bits) { b.y += b.v * dt; b.w += dt * 5; if (b.y > 1.05) b.y = -0.05; x.fillStyle = b.c; x.save(); x.translate((b.x + Math.sin(b.w) * 0.01) * W, b.y * H); x.rotate(b.w); x.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2 * Math.abs(Math.cos(b.w)) + 1); x.restore(); }
    },
  };
}
