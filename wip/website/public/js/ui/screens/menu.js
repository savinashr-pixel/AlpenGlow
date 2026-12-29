import { h, svg, btn, fill, minimap, stars, fmtTime } from '../dom.js';
import { stepper, slider } from '../ui.js';
import { STATIONS } from '../roam/radio.js';
import { logo } from '../logo.js';
import { header, hints, NAV, trackDef, WEATHER, TIME, lockReason, ACHIEVEMENTS, progressOf } from './common.js';
import { TRACKS } from '/shared/tracks.js';
import { MODES, CARS, CUPS, DIFFICULTIES } from '/shared/catalog.js';
import { isUnlocked, trackBests } from '/shared/progression.js';
import { RULES } from '/shared/catalog.js';
import { Input, KEY_LABELS, keyName, DEFAULT_KEYS } from '../../input.js';

const bg = (g, id) => g.attract(id).catch((e) => console.error('backdrop', e));

export function title(g) {
  const go = () => g.ui.show(g.profile ? 'menu' : 'profile');
  return {
    el: h('section', {}, h('button.start', { type: 'button', 'data-action': 'start', onclick: go, 'aria-label': 'Start' }, logo(),
      h('span.press', {}, h('span.k', {}, 'Press Enter'), h('span.p', {}, 'Press A')))),
    action: (a) => { if (a === 'back') return true; if (a === 'start') { go(); return true; } },
    enter: () => bg(g),
  };
}

export function profile(g, { isNew } = {}) {
  const inp = h('input.nameinput', { type: 'text', maxlength: 16, 'data-action': 'name', 'aria-label': 'Driver name', autocomplete: 'off', spellcheck: 'false', value: '' });
  const names = ['Ridge', 'Serac', 'Ember', 'Fjord', 'Cirrus', 'Talus', 'Juniper', 'Comet', 'Marmot', 'Sable'];
  const err = h('p.err', { role: 'alert' });
  const submit = async () => {
    const name = inp.value.trim();
    if (!name) { err.textContent = 'Enter a name, or pick one for me.'; inp.focus(); return; }
    const p = await g.api.create(name);
    if (!p) { err.textContent = 'Use letters, digits and spaces, up to 16.'; return; }
    g.profile = p;
    g.saveSettings();
    if (g.api.offline) g.ui.toast('Playing offline: progress is saved in this browser');
    g.ui.show('menu');
  };
  return {
    el: h('section.panel-left', {}, h('div.stack', {}, h('h1', {}, isNew ? 'New driver' : 'Who is driving?'), h('p.lead', {}, g.web ? 'This name goes on your best times. It stays in this browser.' : 'This name goes on the leaderboards.'), inp, err,
      h('div.rowbtns', {}, btn('Start career', 'create', submit, { cls: 'primary' }), btn('Pick one for me', 'random', () => { inp.value = names[Math.random() * names.length | 0] + ' ' + (10 + Math.random() * 89 | 0); err.textContent = ''; })))),
    submit, back: () => g.ui.show(g.profile ? 'settings' : 'title'), enter: () => bg(g),
  };
}

export function menu(g) {
  const p = g.profile;
  const cup = p?.cup && CUPS.find((c) => c.id === p.cup.cupId);
  const items = [
    ['Career', 'career', cup ? `Continue the ${cup.name}` : 'Climb the range, cup by cup', () => g.ui.show('career')],
    ['Race', 'modes', `${MODES.length - 1} race types on every map you have opened`, () => g.ui.show('modes')],
    ['Free roam', 'freeroam', 'Drive anywhere in Valmora: taxi shifts, street races, football', () => g.startRoam()],
    ['Garage', 'garage', 'Cars, upgrades and paint', () => g.ui.show('garage')],
    ['Achievements', 'achievements', `${ACHIEVEMENTS.filter((a) => progressOf(a, p).done).length} of ${ACHIEVEMENTS.length} done. The special cars are earned here`, () => g.ui.show('achievements')],
    [g.web ? 'Best times' : 'Leaderboards', 'leaderboard', g.web ? 'Your fastest laps on every track' : 'Fastest laps on every track', () => g.ui.show('leaderboard')],
    ['Settings', 'settings', 'Sound, graphics, camera and controls', () => g.ui.show('settings')],
    ['Credits', 'credits', 'Who made this', () => g.ui.show('credits')],
  ];
  const note = h('p.note', {});
  return {
    el: h('section', {}, header(g, p?.name || 'Driver'), h('nav.mainmenu', {}, items.map(([l, id, d, f]) => btn(l, id, f, { cls: 'mm', onfocus: () => { note.textContent = d; } }))), note, hints(NAV[0], NAV[1])),
    back: () => g.ui.show('title'), enter: () => bg(g),
  };
}

const GLYPH = {
  quickrace: 'M4 52 24 8h10L22 34h14L18 58l5-18H12z', timetrial: 'M30 6h12v6h-3v4a22 22 0 1 1-6 0v-4h-3zM34 24v16h12v-6h-6V24z',
  elimination: 'M10 12 30 32 10 52l8 8 20-20 20 20 8-8-20-20 20-20-8-8-20 20L18 4z', endurance: 'M8 32c0-14 18-18 28 0s28 14 28 0-18-18-28 0S8 46 8 32zm8 0c0 6 8 8 14 0-6-8-14-6-14 0zm26 0c6 8 14 6 14 0s-8-8-14 0z', duel: 'M6 8l24 24-6 6L6 20zM66 8 42 32l6 6 18-18zM36 30l24 24-6 6-18-18-18 18-6-6z',
  virus: 'M33 2h6v12l7-5 3 5-10 7v6l5-3 1-12h6l-1 9 10-6 3 5-10 6 8 4-3 5-11-5-5 3 5 3 11-5 3 5-8 4 10 6-3 5-10-6 1 9h-6l-1-12-5-3v6l10 7-3 5-7-5v12h-6V50l-7 5-3-5 10-7v-6l-5 3-1 12h-6l1-9-10 6-3-5 10-6-8-4 3-5 11 5 5-3-5-3-11 5-3-5 8-4-10-6 3-5 10 6-1-9h6l1 12 5 3v-6l-10-7 3-5 7 5z',
  relay: 'M4 44 26 22l6 6-22 22zM40 14h10V4l18 15-18 15V24H40zM34 36h8v8h-8zM46 44h8v8h-8zM58 52h8v8h-8z',
  checkpoint: 'M8 60V6h8v6h40V6h8v54h-8V24H16v36zM30 40l6 6 14-14 5 5-19 19-11-11z',
  stunt: 'M4 56 40 40V56zM22 24a18 18 0 0 1 34 8h8L52 46 40 32h8a10 10 0 0 0-19-4z',
  lapdash: 'M44 2 14 36h16L24 62 58 24H40z',
};
export function modes(g) {
  return {
    el: h('section', {}, header(g, 'Choose a race', () => g.ui.show('menu')), h('div.modes', {}, MODES.filter((m) => m.id !== 'championship').map((m) =>
      btn(m.name, 'mode', () => g.ui.show('tracks', { mode: m.id }), { id: m.id, cls: 'mode', sub: m.desc, icon: svg('svg', { viewBox: '0 0 72 64' }, svg('path', { d: GLYPH[m.id], 'fill-rule': 'evenodd' })) }))), hints(...NAV)),
    back: () => g.ui.show('menu'), enter: () => bg(g),
  };
}

export function tracks(g, { mode = 'quickrace' }) {
  const m = MODES.find((x) => x.id === mode);
  const detail = h('div.trackinfo');
  let timer;
  // `peek`: the mouse is only passing, so show the facts and leave the backdrop alone.
  const show = (t, peek) => {
    const best = trackBests(g.profile, t.id);
    const len = g.track(t.id).length;
    fill(detail, h('div.ti-map', {}, minimap(t)), h('div', {}, h('p.region', {}, t.region), h('h2', {}, t.name), h('p.blurb', {}, t.blurb),
      h('dl.facts', {}, [['Length', `${(len / 1000).toFixed(2)} km`], ['Laps', g.lapsFor(t, mode)], ['Sky', `${TIME[t.timeOfDay]}, ${WEATHER[t.weather].toLowerCase()}`], ['Best lap', fmtTime(best.bestLap)], ...(best.before?.bestLap ? [['Before the speed limit', fmtTime(best.before.bestLap)]] : []), ...(t.shortcuts?.length ? [['Shortcuts', `${(g.profile?.shortcuts?.[t.id] || []).length} of ${t.shortcuts.length} found`]] : [])].map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b))),
        h('div', {}, h('dt', {}, 'Challenge'), h('dd.diff', { 'aria-label': `${t.difficulty} of 5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: i <= t.difficulty ? 'on' : '' })))))));
    detail.style.setProperty('--ac', t.palette.accent);
    if (peek) return;
    clearTimeout(timer); timer = setTimeout(() => bg(g, t.id), 450);
  };
  const cell = (t, cup) => {
    const open = isUnlocked(g.profile, 'track', t.id);
    return btn(t.name, 'track', () => (open ? g.ui.show('prerace', { mode, trackId: t.id }) : g.ui.toast(cup ? lockReason(g.profile, cup) : 'This map is still closed')),
      { id: t.id, cls: 'track', locked: !open, focus: g.attractId === t.id, icon: minimap(t), sub: open ? [stars(g.profile?.trackResults?.[t.id]?.stars || 0), cup && !isUnlocked(g.profile, 'cup', cup.id) && h('b.again', {}, 'Replay')] : h('i.lock', { 'aria-label': 'Locked' }), choice: true, onfocus: () => show(t), onpointerenter: () => show(t, true), onpointerleave: () => { const f = document.activeElement?.dataset; if (f?.action === 'track') show(trackDef(f.id), true); }, style: { '--ac': t.palette.accent } });
  };
  // One row per phase, in the order the career opens them.
  const loose = TRACKS.filter((t) => !CUPS.some((c) => c.trackIds.includes(t.id)));
  const rows = [...CUPS.map((c, i) => [c, c.trackIds.map(trackDef).filter(Boolean), i + 1]), ...(loose.length ? [[null, loose, '']] : [])];
  const list = h('div.tracklist', {}, rows.map(([c, ts, n]) => h('div.trow', { class: c && !isUnlocked(g.profile, 'cup', c.id) ? 'shut' : '' }, h('p', {}, h('b', {}, n), h('span', {}, c?.name || 'More maps')), ts.map((t) => cell(t, c)))));
  return { el: h('section', {}, header(g, m.name, () => g.ui.show('modes')), list, detail, hints(...NAV)), back: () => g.ui.show('modes'), leave: () => clearTimeout(timer), enter: () => bg(g) };
}

export function leaderboard(g, params) {
  let track = params.trackId || g.attractId || TRACKS[0].id, mode = params.mode || 'quickrace', rules = RULES, n = 0;
  const body = h('div.board'), map = h('div.lb-map');
  const load = async () => {
    const my = ++n;
    fill(map, minimap(trackDef(track)));
    fill(body, h('p.empty', {}, 'Loading times'));
    const rows = await g.api.leaderboard(track, mode, rules);
    if (my !== n) return;
    if (mode === 'taxi') { fill(map); fill(body, rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ['', 'Driver', 'Rides', 'Best shift'].map((x) => h('th', {}, x)))), h('tbody', {}, rows.slice(0, 10).map((r, i) => h('tr', { class: r.isYou ? 'me' : '' }, h('td.pos', {}, i + 1), h('td', {}, r.name), h('td.t', {}, r.fares), h('td.t', {}, Math.round(r.score).toLocaleString('en-US')))))) : h('p.empty', {}, 'No shifts yet. Start one in Valmora.')); return; }
    fill(body, rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ['', 'Driver', 'Car', ...(mode === 'stunt' ? ['Points', 'Best lap'] : ['Best lap', 'Race'])].map((x) => h('th', {}, x)))), h('tbody', {}, rows.slice(0, 10).map((r, i) => h('tr', { class: r.isYou ? 'me' : '' },
      h('td.pos', {}, i + 1), h('td', {}, r.name), h('td', {}, CARS.find((c) => c.id === r.carId)?.name || '–'), (mode === 'stunt' ? [Math.round(r.score || 0).toLocaleString('en-US'), fmtTime(r.bestLap)] : [fmtTime(r.bestLap), fmtTime(r.totalTime)]).map((x) => h('td.t', {}, x))))))
      : h('p.empty', {}, rules === RULES ? 'No times under the speed limit yet. Finish a race here to set the first one.' : 'No times from before the speed limit.'));
  };
  const el = h('section', {}, header(g, g.web ? 'Best times' : 'Leaderboards', () => g.ui.show('menu')), h('div.lb', {}, h('div.lb-side', {},
    stepper('Track', 'lb-track', TRACKS.map((t) => ({ value: t.id, label: t.name })), track, (v) => { track = v; load(); }),
    stepper('Mode', 'lb-mode', MODES.filter((x) => x.id !== 'virus').map((x) => ({ value: x.id, label: x.name })).concat({ value: 'taxi', label: 'Taxi shifts' }), mode, (v) => { mode = v; load(); }),
    stepper('Times', 'lb-rules', [{ value: RULES, label: 'Current' }, { value: 1, label: 'Before the limit' }], rules, (v) => { rules = v; load(); }),
    map, btn('Race this track', 'race-track', () => { if (mode === 'taxi') { g.startRoam(); return; } const t = trackDef(track); if (isUnlocked(g.profile, 'track', t.id)) g.ui.show('prerace', { mode: mode === 'championship' ? 'quickrace' : mode, trackId: track }); else g.ui.toast('This track is still locked'); }, { cls: 'primary' })), body), hints(['← →', '← →', 'Change'], ...NAV.slice(1)));
  return { el, back: () => g.ui.show('menu'), enter: () => { load(); bg(g); } };
}

function exportSave(g) {
  const { name, text } = g.api.exportSave(), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  g.ui.toast('Save exported to your downloads');
}
function importSave(g) {
  const pick = h('input', { type: 'file', accept: '.json,application/json' });
  pick.addEventListener('change', async () => {
    const file = pick.files[0]; if (!file) return;
    const got = file.size > 8e6 ? { error: 'That file is too large to be a save.' } : g.api.readImport(await file.text().catch(() => ''));
    if (got.error) { g.audio.ui('deny'); g.ui.toast(got.error); return; }
    g.ui.show('importsave', { got });
  });
  pick.click();
}
// Both of these replace the present save, so they ask first and offer a way to keep it.
const replaceScreen = (g, { title: t, text, yes, go, id }) => {
  const back = () => g.ui.show('settings');
  return { el: h('section.panel-left', {}, h('div.stack', {}, h('h1', {}, t), h('p.lead', {}, text), h('div.rowbtns', {}, btn('Keep my save', 'back', back, { cls: 'primary', focus: true }), btn(yes, id, go), btn('Export it first', 'export-save', () => exportSave(g))))), back, enter: () => bg(g) };
};
const summary = (p) => `${p.name}: ${Object.values(p.trackResults).reduce((a, r) => a + (r.stars || 0), 0)} stars, ${p.ownedCars.length} car${p.ownedCars.length === 1 ? '' : 's'}, ${p.credits.toLocaleString('en-US')} credits`;
export function importsave(g, { got }) {
  return replaceScreen(g, { title: 'Import this save?', text: `The file holds ${summary(got.profile)}. It replaces your present save, ${summary(g.profile)}.`, id: 'import-ok', yes: 'Replace my save', go: () => { g.profile = g.api.applyImport(got); g.applySettings({ ...g.defaults, ...g.profile.settings }); g.ui.toast('Save imported'); g.ui.show('menu'); } });
}
export function startover(g) {
  return replaceScreen(g, { title: 'Start over?', text: `A new driver replaces your present save, ${summary(g.profile)}. Export it first if you may want it back.`, id: 'startover-ok', yes: 'New driver', go: () => g.ui.show('profile', { isNew: true }) });
}

export function settings(g, { from } = {}) {
  const s = g.settings, set = (k) => (v) => g.applySettings({ [k]: v }, true);
  const back = () => g.ui.show(from || 'menu');
  const opt = (...l) => l.map(([value, label]) => ({ value, label }));
  const keys = h('div.keys');
  const paint = () => fill(keys, Object.keys(DEFAULT_KEYS).map((a) => {
    const b = btn(KEY_LABELS[a], 'rebind', () => {
      b.classList.add('listening'); b.querySelector('.sub').textContent = 'Press a key';
      g.input.capture = (code) => {
        if (code) {
          const k = structuredClone(g.input.keys);
          for (const o in k) k[o] = k[o].filter((c) => c !== code);
          k[a] = [code, ...k[a]].slice(0, 2);
          const bare = Object.keys(k).find((o) => !k[o].length);
          if (bare) g.ui.toast(`${keyName(code)} is the only key for “${KEY_LABELS[bare]}”`);
          else g.applySettings({ keys: Input.pack(k) }, true);
        }
        g.ui.refocus(paint);
      };
    }, { id: a, cls: 'key', sub: g.input.keys[a].map(keyName).join(' / ') });
    return b;
  }));
  paint();
  return {
    el: h('section', {}, header(g, 'Settings', back), h('div.settings', {},
      h('div.col', {}, h('h2', {}, 'Sound'), slider('Master', 'master', s.master, set('master')), slider('Music', 'music', s.music, set('music')), slider('Effects', 'sfx', s.sfx, (v) => { set('sfx')(v); }),
        h('h2', {}, 'Display'), stepper('Quality', 'quality', opt(['low', 'Low'], ['medium', 'Medium'], ['high', 'High']), s.quality, set('quality'), { hint: from ? 'Applies fully next race' : null }),
        stepper('Camera', 'camera', g.views.map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })), s.camera, set('camera')),
        stepper('Radio in Valmora', 'radio', STATIONS.map((x) => ({ value: x.id, label: x.name })), s.radio || 'auto', set('radio')),
        stepper('Speed', 'units', opt(['kmh', 'km/h'], ['mph', 'mph']), s.units, set('units'))),
      h('div.col', {}, h('h2', {}, 'Driving'), stepper('Difficulty', 'difficulty', DIFFICULTIES.map((d) => ({ value: d.id, label: d.name })), s.difficulty, set('difficulty')),
        stepper('Auto accelerate', 'auto', opt([false, 'Off'], [true, 'On']), !!s.autoThrottle, set('autoThrottle')),
        h('h2', {}, 'Keys'), keys, btn('Reset keys', 'reset-keys', () => { g.applySettings({ keys: null }, true); g.ui.refocus(paint); g.ui.toast('Keys reset'); }, { cls: 'small' }),
        !from && !g.web && btn('New driver', 'new-driver', () => g.ui.show('profile', { isNew: true }), { cls: 'small' }),
        g.web && [h('h2', {}, 'Save'), h('p.fine', {}, 'Your progress is kept in this browser only. Clearing the browser data deletes it, so export a copy now and then.'),
          btn('Export save', 'export-save', () => exportSave(g), { cls: 'small' }), !from && btn('Import save', 'import-save', () => importSave(g), { cls: 'small' }), !from && btn('Start over', 'new-driver', () => g.ui.show('startover'), { cls: 'small' })])),
      hints(['← →', '← →', 'Change'], ...NAV)),
    back, enter: () => (from ? undefined : bg(g)),
  };
}

export function credits(g) {
  const team = [['Direction', 'The lead'], ['Screens, input and sound', 'Frontend'], ['Handling, rivals and race rules', 'Physics'], ['Cars, race tracks and landscapes', 'Artist'], ['Valmora, the open world', 'World'], ['Taxi, traffic, football and street races', 'Roam'], ['Career, garage economy and records', 'Backend'], ['Test driving', 'QA']];
  return {
    el: h('section', {}, header(g, 'Credits', () => g.ui.show('menu')), h('div.credits', {}, logo(), h('p.lead', {}, 'An original game. Every mountain, car, engine note and tune is generated by code, built by a team of Claude agents working together.'),
      h('dl', {}, team.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))), h('p.fine', {}, 'Rendered with three.js (MIT licence). All names, places and cars are invented.')), hints(NAV[2])),
    back: () => g.ui.show('menu'), enter: () => bg(g),
  };
}
