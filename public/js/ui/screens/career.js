import { h, svg, btn, fill, minimap, stars, money, ord } from '../dom.js';
import { header, hints, NAV, trackDef, cupPos, cupMode, modeDef, cupNeeds, lockReason, PASS_PLACE } from './common.js';
import { CUPS } from '/shared/catalog.js';
import { isUnlocked } from '/shared/progression.js';

// The career map is a mountain range: one peak per phase, climbing left to right. Won peaks catch the light.
export function career(g, { cupId } = {}) {
  const p = g.profile, n = CUPS.length, W = 1600, H = 560;
  const X = (i) => 110 + i * ((W - 220) / Math.max(1, n - 1)), Y = (i) => 345 - i * (205 / Math.max(1, n - 1)) + (i % 2 ? 52 : 0);
  const state = (c) => (!isUnlocked(p, 'cup', c.id) ? 'shut' : cupPos(p, c.id) === 1 ? 'won' : cupPos(p, c.id) ? 'done' : 'open');
  const peaks = CUPS.map((c, i) => {
    const x = X(i), y = Y(i), w = 170 + i * 11, b = H + 20;
    return svg('g', { class: `mt ${state(c)}`, 'data-cup': c.id },
      svg('path', { d: `M${x} ${y}L${x + w * 0.35} ${y + 120}L${x + w * 0.62} ${y + 170}L${x + w} ${b}H${x - 10}L${x + 22} ${y + 190}L${x - 14} ${y + 96}z`, class: 'dark' }),
      svg('path', { d: `M${x} ${y}L${x - 14} ${y + 96}L${x + 22} ${y + 190}L${x - 10} ${b}H${x - w}L${x - w * 0.55} ${y + 190}L${x - w * 0.38} ${y + 118}z`, class: 'lit' }),
      svg('path', { d: `M${x} ${y}L${x + w * 0.2} ${y + 68}L${x + 14} ${y + 50}L${x - 6} ${y + 84}L${x - 34} ${y + 52}L${x - w * 0.2} ${y + 62}z`, class: 'snow' }));
  });
  const order = [...peaks.keys()].reverse();
  // Each leg of the route is solid once the next cup is open, dashed until then.
  const legs = CUPS.slice(1).map((c, k) => { const i = k + 1; return svg('path', { d: `M${X(k)} ${Y(k)}Q${(X(k) + X(i)) / 2} ${Math.max(Y(k), Y(i)) + 110} ${X(i)} ${Y(i)}`, class: `route ${state(c) === 'shut' ? '' : 'on'}` }); });
  const card = h('div.cupcard');
  // With the mouse the first click on a peak shows its card, so its Replay buttons can be reached; the next click enters.
  let cur = null, shownBefore = null;
  const show = (c) => {
    if (cur === c.id) return; cur = c.id;
    for (const m of peaks) m.classList.toggle('cur', m.dataset.cup === c.id);
    const i = CUPS.indexOf(c), open = isUnlocked(p, 'cup', c.id), pos = cupPos(p, c.id), run = p.cup?.cupId === c.id ? p.cup.results.length : 0, next = CUPS[i + 1];
    const left = [h('p.region', {}, `Phase ${i + 1} of ${n}`), h('h2', {}, c.name)];
    if (open) left.push(h('p.cc-now', {}, run ? `In progress: race ${run + 1} of ${c.trackIds.length}` : pos ? `Best finish: ${ord(pos)}` : 'Open'), h('p.blurb', {}, h('i.coin'), ` ${money(c.prize)} for the winner`),
      next && h('p.cc-next', {}, isUnlocked(p, 'cup', next.id) ? `${next.name} is open` : `Top ${PASS_PLACE} here leads to the ${next.name}`));
    else left.push(h('ul.needs', {}, cupNeeds(p, c).map((x) => h('li', { class: x.done ? 'ok' : '' }, h('i.tick'), h('span', {}, x.text), h('b', {}, x.now)))));
    if (open) left.push(btn(run ? 'Continue cup' : 'Enter cup', 'enter-cup', () => enterCup(c), { cls: 'small primary' }));
    fill(card, h('div.cc-l', {}, left),
      h('ol.cc-tracks', {}, c.trackIds.map((id, k) => { const t = trackDef(id), m = cupMode(c, k), can = isUnlocked(p, 'track', id); return h('li', { class: `${k < run ? 'done' : ''} ${can ? '' : 'shut'}`, style: { '--ac': t.palette.accent } }, minimap(t), h('div', {}, h('b', {}, t.name), h('span.md', {}, m === 'championship' ? 'Race' : modeDef(m)?.name || m), h('span.st', {}, stars(p.trackResults[id]?.stars || 0),
        can && p.trackResults[id] && btn('Replay', 'replay', () => g.ui.show('prerace', { mode: 'quickrace', trackId: id, fromCup: c.id }), { id, cls: 'small', 'aria-label': `Replay ${t.name}` })))); })));
  };
  const enterCup = (c) => (isUnlocked(p, 'cup', c.id) ? g.ui.show('prerace', { mode: 'championship', cupId: c.id }) : g.ui.toast(lockReason(p, c)));
  const want = cupId || p.cup?.cupId || [...CUPS].reverse().find((c) => isUnlocked(p, 'cup', c.id))?.id;
  const back = () => g.ui.show('menu');
  const el = h('section', {}, header(g, 'Career', back), h('div.range', {},
    svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, order.map((i) => peaks[i]), legs),
    CUPS.map((c, i) => btn(c.name, 'cup', (e) => { const was = shownBefore === c.id; e.currentTarget.focus({ preventScroll: true }); show(c); if (e.detail && !was) return; enterCup(c); }, { choice: true, onpointerdown: () => { shownBefore = cur; }, id: c.id, cls: `node ${state(c)}`, locked: state(c) === 'shut', focus: c.id === want, onfocus: () => show(c), style: { left: `${(X(i) / W) * 100}%`, top: `${(Y(i) / H) * 100}%` }, icon: h('i.flagpin', {}, state(c) === 'shut' ? h('i.lock') : i + 1) }))), card, hints(NAV[0], ['Enter', 'A', 'Enter cup'], NAV[2]));
  show(CUPS.find((c) => c.id === want) || CUPS[0]);
  // Moving between peaks swaps the card, so Down enters the current cup's replay buttons and Up returns to its peak.
  const action = (a) => {
    const act = document.activeElement, replays = [...card.querySelectorAll('[data-action=replay]')], i = replays.indexOf(act), nodes = [...el.querySelectorAll('[data-action=cup]')], k = nodes.indexOf(act);
    let to = null;
    const enter = card.querySelector('[data-action=enter-cup]');
    if (act === enter && enter) { if (a === 'up' || a === 'left') to = el.querySelector(`[data-action=cup][data-id="${cur}"]`); else to = replays[0] || act; }
    else if (i < 0) { if (a === 'down' && k >= 0) to = replays[0] || enter; else if (k >= 0 && (a === 'left' || a === 'right')) to = nodes[k + (a === 'right' ? 1 : -1)] || act; }
    else if (a === 'up') to = el.querySelector(`[data-action=cup][data-id="${cur}"]`);
    else if (a === 'left' || a === 'right') to = replays[i + (a === 'right' ? 1 : -1)] || (a === 'left' && enter) || act;
    if (!to) return false;
    if (to !== act) { to.focus({ preventScroll: true }); g.audio.ui('move'); }
    return true;
  };
  return { el, back, action };
}
