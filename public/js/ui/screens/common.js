import { h, btn, money } from '../dom.js';
import { CUPS, CARS, MODES, CUP_FINISH_PLACE as PASS_PLACE } from '/shared/catalog.js';
import { TRACKS } from '/shared/tracks.js';
import { isUnlocked, cupLock, cupFinished } from '/shared/progression.js';
import { ACHIEVEMENTS } from '/shared/achievements.js';

export const trackDef = (id) => TRACKS.find((t) => t.id === id);
export const modeDef = (id) => MODES.find((m) => m.id === id);
export const totalStars = (p) => Object.values(p?.trackResults || {}).reduce((a, r) => a + (r.stars || 0), 0);
export const maxStars = TRACKS.length * 3;
export const cupPos = (p, id) => { const r = p?.cupResults?.[id]; return typeof r === 'number' ? r : r?.bestPos ?? r?.position ?? null; };
export const cupDef = (id) => CUPS.find((c) => c.id === id);
export const cupMode = (c, i) => c.modes?.[i] || 'championship';
export const WEATHER = { clear: 'Clear', snow: 'Snow', rain: 'Rain', fog: 'Fog', storm: 'Storm' };
export const TIME = { dawn: 'Dawn', day: 'Day', sunset: 'Sunset', night: 'Night' };

// What opens a cup, line by line: [{text, done, now}]
export function cupNeeds(p, c) {
  const { stars: { have, need }, after: blocker } = cupLock(p, c.id), after = blocker?.cupId ?? c.unlock.after, out = [];
  if (after) { const pos = cupPos(p, after), done = cupFinished(p, after); out.push({ text: `Finish the ${cupDef(after)?.name} in the top ${PASS_PLACE}`, done, now: pos ? `best ${pos}` : 'not finished' }); }
  if (need > 0) out.push({ text: `Collect ${need} stars`, done: have >= need, now: `${Math.min(have, need)}/${need}` });
  return out;
}
export const lockReason = (p, c) => { const n = cupNeeds(p, c).filter((x) => !x.done); return `${c.name} is closed. ${n.map((x) => `${x.text} (${x.now})`).join('. ') || 'Keep racing'}.`; };

// Special cars are earned, never bought.
export const isSpecial = (c) => !!(c && (c.special || c.achievementId || c.achievement));
export const achievementFor = (c) => ACHIEVEMENTS.find((a) => a.id === (c.achievementId || c.achievement)) || ACHIEVEMENTS.find((a) => a.reward?.carId === c.id) || null;
export function progressOf(a, p) {
  let r; try { r = a.progress(p); } catch (e) { console.error('achievement', a.id, e); r = 0; }
  if (typeof r === 'number') r = { value: r, target: 1 };
  const target = r.target ?? r.goal ?? r.of ?? 1, value = Math.min(target, r.value ?? r.have ?? 0), got = p?.achievements;
  const done = !!(r.done || value >= target || (Array.isArray(got) ? got.includes(a.id) : got?.[a.id]));
  const paid = Array.isArray(got) ? got.includes(a.id) : !!got?.[a.id];
  return { value: done ? target : value, target, done, paid, k: done ? 1 : Math.max(0, value / (target || 1)) };
}
export const HARD = { 1: 'Easy', 2: 'Moderate', 3: 'Hard', 4: 'Very hard', 5: 'Extreme', easy: 'Easy', medium: 'Moderate', hard: 'Hard', expert: 'Very hard', extreme: 'Extreme' };
export const cars = CARS;

export function wallet(p) {
  return h('div.wallet', {}, h('span', { title: 'Stars' }, h('i.star'), h('b', {}, `${totalStars(p)}/${maxStars}`)), h('span', { title: 'Credits' }, h('i.coin'), h('b', {}, money(p?.credits))));
}
export function header(g, title, back, extra) {
  return h('header.top', {}, back && btn('Back', 'back', back, { cls: 'back', icon: h('i.arr.l') }), h('h1', {}, title), extra, wallet(g.profile));
}
export function hints(...pairs) {
  return h('footer.hints', {}, pairs.map(([kb, pad, t]) => h('span', {}, h('kbd.k', {}, kb), h('kbd.p', {}, pad), t)));
}
export const NAV = [['Arrows', 'D-pad', 'Move'], ['Enter', 'A', 'Select'], ['Esc', 'B', 'Back']];
// Refused purchase / lock codes in plain words
export const ERR = { not_enough_credits: 'Not enough credits', already_owned: 'You already own this car', locked: 'Still locked: earn more stars', max_level: 'Fully upgraded', not_owned: 'Buy this car first', not_for_sale: 'This car is earned, not bought' };

const NAMES = { cup: 'Cup open', track: 'Track open', car: 'Car available', achievement: 'Achievement', taxiRank: 'Promoted' };
export const unlockText = (u) => `${u.kind === 'car' && isSpecial(CARS.find((c) => c.id === u.id)) ? 'Special car earned' : NAMES[u.kind] || 'Unlocked'}: ${u.name || (u.kind === 'track' ? trackDef(u.id)?.name : u.kind === 'car' ? CARS.find((c) => c.id === u.id)?.name : null) || u.id}`;
// One line each, except that a tier of cars going on sale is a single line, and a cup already says its maps are open.
export function unlockLines(list = []) {
  const sale = list.filter((u) => u.kind === 'car' && !isSpecial(CARS.find((c) => c.id === u.id))), rest = list.filter((u) => u.kind !== 'track' && !sale.includes(u));
  return [...rest.map(unlockText), ...(sale.length > 1 ? [`${sale.length} more cars for sale in the garage`] : sale.map(unlockText))];
}
// The few unlocks worth stopping for.
export const bigUnlocks = (list = []) => list.filter((u) => u.kind === 'cup' || (u.kind === 'car' && isSpecial(CARS.find((c) => c.id === u.id))));
export { isUnlocked, ACHIEVEMENTS, PASS_PLACE };
