import { h, btn, fill, meter, money, minimap } from '../dom.js';
import { stepper } from '../ui.js';
import { header, hints, NAV, ERR, trackDef, cupDef, cupMode, isSpecial, achievementFor, progressOf } from './common.js';
import { skillBox } from './achievements.js';
import { CARS, UPGRADES, MODES, DIFFICULTIES, MAX_UPGRADE_LEVEL, upgradeCost, effectiveStats } from '/shared/catalog.js';
import { isUnlocked, starsNeeded } from '/shared/progression.js';

const span = (k) => { const v = CARS.map((c) => c.stats[k]); return [Math.min(...v), Math.max(...v)]; };
const STAT = [['topSpeed', 'Top speed'], ['accel', 'Acceleration'], ['handling', 'Handling'], ['grip', 'Grip'], ['nitro', 'Nitro'], ['fuel', 'Tank']];
const RANGE = Object.fromEntries(STAT.map(([k]) => [k, span(k)]));
const norm = (k, v) => { const [a, b] = RANGE[k]; return 0.14 + 0.72 * (v - a) / (b - a || 1); };
const statBars = (now, next) => h('div.stats', {}, STAT.map(([k, l]) => meter(l, norm(k, now[k]), next && next[k] > now[k] ? norm(k, next[k]) : null)));
const owned = (g, id) => g.profile.ownedCars.includes(id);

async function stageCar(g, id, color) {
  const gar = await g.garage().catch((e) => { console.error('garage', e); return null; });
  gar?.setCar(g.car(id).body, color || g.carColor(id));
}
const select = async (g, id) => {
  if (g.profile.selectedCar === id) return;
  g.profile = { ...g.profile, selectedCar: id };
  const p = await g.api.saveSettings(g.profile, { selectedCar: id });
  if (p) g.profile = p;
};

// How a special car is earned, and how far along you are.
export function earnBox(g, c) {
  const a = achievementFor(c); if (!a) return h('div.earn', {}, h('b', {}, 'Earned through an achievement'));
  const q = progressOf(a, g.profile);
  return h('div.earn', {}, h('b', {}, `Earn it: ${a.name}`), h('span', {}, a.desc), h('div.ach-p', {}, h('div.bar', {}, h('i', { style: { width: `${q.k * 100}%` } })), h('b', {}, `${Math.floor(q.value).toLocaleString('en-US')} of ${q.target.toLocaleString('en-US')}`)));
}

// Shared by the garage and the pre-race screen: a grid of cars plus a spec panel.
// `team` (relay) turns the grid into a line-up picker: three legs, one car each.
function carPicker(g, { title, back, side, primary, team, carId, primaryFocus }) {
  let cur = team ? team.cars[0] : carId || g.profile.selectedCar, wait, leg = 0;
  const panel = h('div.spec'), strip = h('div.carstrip'), foot = h('div.act'), top = h('div'), legs = team && h('div.legpick');
  const useable = (id) => owned(g, id) || (team && team.loaners.includes(id));
  const draw = () => {
    const c = g.car(cur), have = useable(cur), open = isUnlocked(g.profile, 'car', cur), special = isSpecial(c);
    fill(panel, h('p.region', {}, special ? 'Special car' : `Tier ${c.tier}`), h('h2', {}, c.name), h('p.blurb', {}, c.tagline), statBars(effectiveStats(c, g.profile.upgrades[cur])), skillBox(c), special && !have && !team && earnBox(g, c));
    const n = starsNeeded(g.profile, 'car', cur);
    fill(foot, have || team ? primary(cur, have) : special ? btn('See achievements', 'achievements', () => g.ui.show('achievements'), { cls: 'primary' })
      : btn(open ? `Buy for ${money(c.price)}` : `Needs ${n} more star${n === 1 ? '' : 's'}`, 'buy', buy, { cls: 'primary', locked: !open || g.profile.credits < c.price }));
  };
  const buy = async () => {
    const c = g.car(cur);
    if (!isUnlocked(g.profile, 'car', cur)) { g.ui.toast(ERR.locked); return; }
    if (g.profile.credits < c.price) { g.ui.toast(`You need ${money(c.price - g.profile.credits)} more credits`); return; }
    const r = await g.api.buyCar(g.profile, cur);
    if (!r?.ok) { g.ui.toast(ERR[r?.error] || 'The purchase did not go through'); return; }
    g.profile = r.profile; g.audio.ui('buy');
    await select(g, c.id);
    g.ui.toast(`${c.name} is yours`);
    fill(top, header(g, title, back)); g.ui.refocus(() => { draw(); chips(); });
  };
  const drawLegs = () => legs && fill(legs, team.cars.map((id, i) => btn(g.car(id).name, 'leg', () => { leg = i; preview(id); g.ui.refocus(() => { drawLegs(); chips(); }); strip.querySelector(`[data-id="${id}"]`)?.focus(); }, { id: String(i), cls: `leg ${i === leg ? 'cur' : ''}`, sub: `Leg ${i + 1}`, icon: h('i.sw', { style: { background: g.carColor(id) } }) })));
  const chips = () => fill(strip, CARS.map((c) => {
    const have = useable(c.id), open = isUnlocked(g.profile, 'car', c.id), special = isSpecial(c), inTeam = team ? team.cars.indexOf(c.id) : -1;
    const sub = inTeam >= 0 ? `Leg ${inTeam + 1}` : have ? (owned(g, c.id) ? (!team && c.id === g.profile.selectedCar ? 'Driving' : 'Owned') : 'Loaner') : special ? h('i.star', { 'aria-label': 'Special, earned' }) : open ? money(c.price) : h('i.lock', { 'aria-label': 'Locked' });
    return btn(c.name, 'car', async () => {
      if (cur !== c.id) preview(c.id);
      if (team) {
        if (!have) { g.ui.toast(`${c.name} is not yours yet`); return; }
        const was = team.cars.indexOf(c.id); if (was >= 0) team.cars[was] = team.cars[leg];   // one car per leg: picking a car twice swaps them
        team.cars[leg] = c.id; team.save(); g.ui.toast(`${c.name} drives leg ${leg + 1}`); leg = Math.min(2, leg + 1); g.ui.refocus(() => { drawLegs(); chips(); }); return;
      }
      if (have) { await select(g, c.id); g.ui.refocus(chips); }
      foot.querySelector('button')?.focus();
    }, { id: c.id, cls: `chip ${have ? '' : 'unowned'} ${special ? 'special' : ''} ${team ? (inTeam >= 0 ? 'sel' : '') : c.id === g.profile.selectedCar ? 'sel' : ''}`, icon: h('i.sw', { style: { background: g.carColor(c.id) } }), sub, choice: true, focus: !team && !primaryFocus && c.id === cur, onfocus: () => preview(c.id) });
  }));
  const preview = (id) => { if (cur === id) return; cur = id; draw(); clearTimeout(wait); wait = setTimeout(() => stageCar(g, cur), 60); };
  fill(top, header(g, title, back)); chips(); drawLegs(); draw();
  return { el: h('section.garage', {}, top, h('div.leftcol', {}, panel, side, legs, foot), strip, hints(...NAV)), back, leave: () => clearTimeout(wait), enter: () => stageCar(g, cur),
    // Coming down from the buttons lands on the chosen car, not on whichever happens to be below.
    action(a) {
      if (a !== 'down' || strip.contains(document.activeElement) || !foot.contains(document.activeElement)) return false;
      const chip = strip.querySelector(`[data-id="${cur}"]`); if (!chip) return false;
      chip.focus({ preventScroll: true }); g.audio.ui('move'); return true;
    } };
}

export function garage(g, { carId } = {}) {
  return carPicker(g, {
    title: 'Garage', back: () => g.ui.show('menu'), carId,
    primary: (id) => [btn('Upgrade', 'shop', async () => { await select(g, id); g.ui.show('shop', { carId: id }); }, { cls: 'primary' }), btn('Paint', 'paint', async () => { await select(g, id); g.ui.show('paint', { carId: id }); })],
  });
}

const BRIEF = { elimination: () => 'Last place is cut at intervals', virus: () => 'Stay warm as long as you can', relay: () => 'Three legs, a car for each', checkpoint: () => 'Every gate adds time', stunt: () => 'Ramps, rolls and drifts score', lapdash: () => 'Best single lap wins', duel: (g, def) => `Against ${g.boss(def.id).name}` };
export function prerace(g, { mode = 'quickrace', trackId, cupId, fromCup }) {
  const cup = cupId && cupDef(cupId);
  const done = cup && g.profile.cup?.cupId === cupId ? g.profile.cup.results.length : 0;
  if (cup) mode = cupMode(cup, done);
  const def = trackDef(cup ? cup.trackIds[done] : trackId), m = MODES.find((x) => x.id === mode);
  // fromCup: replaying a finished cup map as a quick race; the way back is the career map.
  const back = () => g.ui.show(cup || fromCup ? 'career' : 'tracks', { mode, cupId: cupId || fromCup });
  const start = (id) => (cup ? g.startCup(cupId, id) : g.startRace({ trackId: def.id, mode, carId: id, fromCup }));
  const team = mode === 'relay' ? { cars: g.relayCars(), loaners: g.relayLoaners, save() { g.applySettings({ relayCars: this.cars.join(',') }, true); } } : null;
  const limit = m.rules.timeLimit, facts = [cup && `Race ${done + 1} of ${cup.trackIds.length}${mode === 'championship' ? '' : `, ${m.name}`}`, !cup && (limit && mode !== 'checkpoint' ? `${Math.round(limit)} seconds` : mode === 'relay' ? null : `${g.lapsFor(def, mode)} lap${g.lapsFor(def, mode) === 1 ? '' : 's'}`), BRIEF[mode]?.(g, def)].filter(Boolean);
  return carPicker(g, {
    title: cup ? cup.name : m.name, back, team, primaryFocus: true,
    side: h('div.brief', { style: { '--ac': def.palette.accent } }, h('div.br-t', {}, minimap(def), h('div', {}, h('b', {}, def.name), facts.map((f) => h('span', {}, f)))),
      mode !== 'timetrial' && stepper(mode === 'checkpoint' ? 'Difficulty' : 'Rivals', 'difficulty', DIFFICULTIES.map((d) => ({ value: d.id, label: d.name })), g.settings.difficulty, (v) => g.applySettings({ difficulty: v }, true))),
    primary: (id, have) => btn('Start race', 'start-race', async () => { if (team) { start(team.cars[0]); return; } await select(g, id); start(id); }, { cls: 'primary go', focus: !team || have }),
  });
}

export function shop(g, { carId = g.profile.selectedCar }) {
  const car = g.car(carId);
  const back = () => g.ui.show('garage');
  let hover = null;
  const top = h('div'), list = h('div.upgrades'), spec = h('div.spec');
  const lv = (k) => g.profile.upgrades[carId]?.[k] || 0;
  const drawSpec = () => {
    const now = g.profile.upgrades[carId] || {};
    fill(spec, h('p.region', {}, 'Upgrades'), h('h2', {}, car.name), statBars(effectiveStats(car, now), hover && lv(hover) < MAX_UPGRADE_LEVEL ? effectiveStats(car, { ...now, [hover]: lv(hover) + 1 }) : null));
  };
  const buy = async (k) => {
    if (lv(k) >= MAX_UPGRADE_LEVEL) { g.ui.toast(ERR.max_level); return; }
    const cost = upgradeCost(car, k, lv(k) + 1);
    if (g.profile.credits < cost) { g.ui.toast(`You need ${money(cost - g.profile.credits)} more credits`); return; }
    const r = await g.api.buyUpgrade(g.profile, carId, k);
    if (!r?.ok) { g.ui.toast(ERR[r?.error] || 'The purchase did not go through'); return; }
    g.profile = r.profile; g.audio.ui('buy'); draw();
  };
  const draw = () => {
    fill(top, header(g, 'Upgrades', back));
    g.ui.refocus(() => fill(list, Object.values(UPGRADES).map((u) => {
      const n = lv(u.id), max = n >= MAX_UPGRADE_LEVEL, cost = max ? 0 : upgradeCost(car, u.id, n + 1);
      return btn(u.name, 'upgrade', () => buy(u.id), { id: u.id, cls: 'up', locked: max || g.profile.credits < cost, onfocus: () => { hover = u.id; drawSpec(); }, choice: true, onpointerenter: () => { hover = u.id; drawSpec(); },
        sub: [h('small', {}, u.desc), h('span.lv', { 'aria-label': `Level ${n} of 4` }, [0, 1, 2, 3].map((i) => h('i', { class: i < n ? 'on' : '' }))), h('b.cost', {}, max ? 'Max' : [h('i.coin'), money(cost)])] });
    })));
    drawSpec();
  };
  const el = h('section.garage', {}, top, h('div.leftcol', {}, spec, list, h('div.act', {}, btn('Paint', 'paint', () => g.ui.show('paint', { carId })))), hints(...NAV));
  draw();
  return { el, back, enter: () => stageCar(g, carId) };
}

const EXTRA = ['#0f1226', '#5a6b8c', '#c9d6ea', '#7a1f2b', '#ff9ac1', '#8e5cff', '#0e7c86', '#8fe388', '#c46a2b', '#f6e7c8'];
export function paint(g, { carId = g.profile.selectedCar }) {
  const car = g.car(carId), all = [...new Set([...car.colors, ...EXTRA])];
  let cur = g.carColor(carId);
  const back = () => g.ui.show('garage');
  const grid = h('div.swatches', {}, all.map((c, i) => btn('', 'color', async () => {
    cur = c; mark();
    g.profile = { ...g.profile, colors: { ...g.profile.colors, [carId]: c } };
    const p = await g.api.saveSettings(g.profile, { colors: { [carId]: c } });
    if (p) { g.profile = p; g.ui.toast('Painted'); } else g.ui.toast('That colour could not be saved');
  }, { id: c, choice: true, cls: 'swatch', focus: c === cur, style: { '--c': c }, 'aria-label': `Colour ${i + 1}`, onfocus: () => stageCar(g, carId, c) })));
  const mark = () => [...grid.children].forEach((b) => b.classList.toggle('sel', b.dataset.id === cur));
  mark();
  return { el: h('section.garage', {}, header(g, 'Paint', back), h('div.leftcol', {}, h('div.spec', {}, h('p.region', {}, 'Paint shop'), h('h2', {}, car.name), h('p.blurb', {}, 'Pick a colour to paint the car.')), grid,
    h('div.act', {}, btn('Done', 'done', back, { cls: 'primary' }), btn('Upgrades', 'shop', () => g.ui.show('shop', { carId })))), hints(...NAV)), back, enter: () => stageCar(g, carId, cur) };
}
