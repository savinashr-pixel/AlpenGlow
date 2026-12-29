import { h, btn, fill, money } from '../dom.js';
import { header, hints, NAV, ACHIEVEMENTS, progressOf, HARD, isSpecial, achievementFor, cars, cupDef, unlockText } from './common.js';

const num = (v) => (Number.isInteger(v) ? v.toLocaleString('en-US') : v.toFixed(1));
const bar = (q) => h('div.bar', {}, h('i', { style: { width: `${q.k * 100}%` } }));
const stage = (g, c, color) => g.garage().then((gar) => gar?.setCar(c.body, color || g.carColor(c.id))).catch((e) => console.error('garage', e));

export function skillBox(c) {
  const s = c.skill && typeof c.skill === 'object' ? c.skill : c.skill ? { name: c.skill } : null;
  return s && h('div.skill', {}, h('small', {}, 'Special skill'), h('b', {}, s.name || s.id), s.desc && h('span', {}, s.desc));
}

export function achievements(g) {
  const p = g.profile, back = () => g.ui.show('menu');
  const list = ACHIEVEMENTS.map((a) => ({ a, q: progressOf(a, p), car: cars.find((c) => c.id === a.reward?.carId) })), done = list.filter((x) => x.q.done).length;
  const card = h('div.ach-card'); let wait;
  const show = ({ a, q, car }) => {
    fill(card, h('p.region', {}, HARD[a.difficulty] || String(a.difficulty || '')), h('h2', {}, a.name), h('p.blurb', {}, a.desc), h('div.ach-p', {}, bar(q), h('b', {}, q.paid ? 'Done' : q.done ? 'Ready' : `${num(q.value)} of ${num(q.target)}`)),
      q.done && !q.paid && h('p.blurb', {}, 'The reward arrives with your next result.'),
      car && h('div.ach-car', {}, h('small', {}, q.paid ? 'You earned' : 'Earns you'), h('h2', {}, car.name), h('p', {}, car.tagline), skillBox(car)),
      !car && a.reward?.credits && h('p.lead', {}, h('i.coin'), ` ${money(a.reward.credits)}`));
    clearTimeout(wait); if (car) wait = setTimeout(() => stage(g, car), 90);
  };
  const items = list.map((x) => btn(x.a.name, 'achievement', () => { if (x.car && x.q.paid) g.ui.show('garage', { carId: x.car.id }); else g.ui.toast(x.q.done ? 'Already done' : x.a.desc); },
    { id: x.a.id, cls: `ach ${x.q.done ? 'got' : ''} ${x.car ? 'withcar' : ''}`, onfocus: () => show(x), icon: h('i.medal', {}, x.q.done ? h('i.tick') : null), sub: [h('span.what', {}, x.car ? x.car.name : HARD[x.a.difficulty] || ''), bar(x.q)] }));
  if (list.length) show(list.find((x) => x.car) || list[0]);
  return {
    el: h('section', {}, header(g, 'Achievements', back, h('p.count', {}, `${done} of ${list.length} done`)), list.length ? [h('div.achlist', {}, items), card] : h('p.empty', {}, 'No achievements to show yet.'), hints(...NAV)),
    back, leave: () => clearTimeout(wait), enter: () => stage(g, list.find((x) => x.car)?.car || g.car(p.selectedCar)),
  };
}

// Full-screen moment for the unlocks worth stopping for: a special car, or a new phase.
export function unlock(g, { items, next }) {
  const [u, ...rest] = items, car = u.kind === 'car' && cars.find((c) => c.id === u.id), cup = u.kind === 'cup' && cupDef(u.id);
  const go = () => (rest.length ? g.ui.show('unlock', { items: rest, next }) : next());
  const why = car && achievementFor(car);
  return {
    el: h('section', {}, h('div.unl', {}, h('p.region', {}, car ? 'Special car earned' : 'New phase open'), h('h1.win', {}, car ? car.name : cup ? cup.name : unlockText(u)), car && [h('p.lead', {}, why ? `For “${why.name}”` : car.tagline), skillBox(car)], cup && h('p.lead', {}, `${cup.trackIds.length} new maps, ${money(cup.prize)} for the winner.`),
      h('div.rowbtns', {}, btn('Continue', 'continue', go, { cls: 'primary', focus: true }), car && isSpecial(car) && btn('See it in the garage', 'garage', () => g.ui.show('garage', { carId: car.id }))))),
    back: go,
    enter: () => { g.audio.roamSound('discover'); return stage(g, car || g.car(g.profile.selectedCar), car ? car.colors[0] : undefined); },
  };
}
