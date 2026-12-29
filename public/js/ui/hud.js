// In-race overlay. Writes to the DOM only when a value changes.
import { h, svg, fill, mapGeometry, ord, fmtTime, clamp } from './dom.js';
import { MODES } from '/shared/catalog.js';
import { Gauge, stuntText } from './gauge.js';

const short = (t) => fmtTime(t).slice(0, -2).replace('–:––.–', '0:00.0');
export const count = (t) => { t = Math.max(0, t || 0); return t >= 60 ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : t < 10 ? t.toFixed(1) : String(Math.floor(t)); };
const num = (n) => Math.round(n || 0).toLocaleString('en-US');

export class Hud {
  constructor(game, root) { this.game = game; this.root = root; this.cache = new Map(); }
  begin(stage) {
    const def = stage.track.def, mode = stage.opts.mode, st = stage.race.state;
    this.cache.clear(); this.mode = mode; this.stage = stage; this.tick = 0;
    const me = st.cars.find((c) => c.isPlayer), rules = MODES.find((m) => m.id === mode)?.rules || {};
    this.fuelMax = me.fuelMax || 1;
    this.usesFuel = rules.fuel === true;
    this.laps = st.laps || stage.opts.laps;
    const E = this.e = {};
    const geo = mapGeometry(def, 100, 10); this.geo = geo;
    E.dots = svg('g', {}); E.cuts = svg('g', {});
    this.dots = st.cars.map((c) => { const d = svg('circle', { r: c.isPlayer ? 4.4 : 2.3, class: c.isPlayer ? 'me' : 'rival', fill: c.color }); return [c, d]; });
    this.dots.sort((a, b) => a[0].isPlayer - b[0].isPlayer).forEach(([, d]) => E.dots.append(d));
    this.found = new Set(this.game.profile?.shortcuts?.[def.id] || []);
    this.gauge = new Gauge();
    this.legNames = (stage.opts.legs || []).map((id) => this.game.car(id).name);
    const showLap = !['stunt', 'virus', 'checkpoint', 'relay'].includes(mode);
    fill(this.root,
      h('div.h-place', {}, h('div.big', {}, E.place = h('b', {}, '–'), E.ord = h('sup', {}, '')), E.total = h('span', {}, ''), h('div.gaps', {}, E.ahead = h('p.a', {}), E.behind = h('p.b', {}))),
      h('div.h-top', {}, showLap && h('div.lap', {}, h('small', {}, 'Lap'), E.lap = h('b', {}, '1'), mode !== 'lapdash' && h('i', {}, `/${this.laps}`)), h('div.time', {}, E.time = h('b', {}, '0:00.0'), E.best = h('small', {}, ''))),
      h('div.h-map', {}, svg('svg', { viewBox: '0 0 100 100' }, svg('path', { d: geo.d, class: 'mm-under' }), svg('path', { d: geo.d, class: 'mm-line' }), E.cuts, E.dots)),
      this.#side(),
      h('div.h-left', {}, h('div.coins', {}, h('i.coin'), E.coins = h('b', {}, '0')),
        this.usesFuel && (E.fuel = h('div.fuel', {}, svg('svg', { viewBox: '0 0 20 24' }, svg('path', { d: 'M3 22V4l2-2h7l2 2v7h2v7a1.5 1.5 0 0 0 3 0V9l-3-3-1 1.6 1.6 1.8V18h-.4v-9H14v13zM5.5 5v5h6V5z' })), h('div.bar', {}, E.fuelBar = h('i')))),
        E.shield = h('div.h-shield', { hidden: true }, 'Shield ready')),
      this.gauge.el,
      E.draft = h('div.h-draft', {}, 'Slipstream'),
      E.center = h('div.h-center', {}), E.feed = h('div.h-feed', {}), E.stunt = h('div.h-stunt', {}));
    this.#drawCuts(def);
    this.root.hidden = false; this.root.className = `m-${mode}`;
  }
  // Top centre: what this race type is about. Everything else on the HUD stays where it always is.
  #side() {
    const E = this.e, m = this.mode;
    const box = (...kids) => (E.goal = h(`div.h-goal.g-${m}`, {}, kids));
    const clock = (label) => h('div.gclock', {}, h('small', {}, label), E.goalT = h('b', {}, '–'));
    if (m === 'elimination') return box(clock('Next cut'));
    if (m === 'virus') return box(clock('Time left'), h('div.gmain', {}, E.vState = h('b', {}, 'Warm'), E.vCount = h('span', {}, '')));
    if (m === 'checkpoint') return box(clock('Time left'), h('div.gmain', {}, E.gate = h('b', {}, 'Gate 1'), E.gateD = h('span', {}, '')));
    if (m === 'stunt') return box(clock('Time left'), h('div.gmain', {}, E.score = h('b', {}, '0'), h('span', {}, 'points')));
    if (m === 'lapdash') return box(clock('Session'), h('div.gmain', {}, E.dash = h('b', {}, '–'), h('span', {}, 'your best lap')));
    if (m === 'relay') return box(h('div.gmain', {}, E.leg = h('b', {}, 'Leg 1'), E.legS = h('span', {}, '')), h('ol.legs', {}, E.legs = [0, 1, 2].map((i) => h('li', {}, this.legNames[i] || `Car ${i + 1}`))));
    return null;
  }
  #drawCuts(def) {
    const list = (def.shortcuts || []).filter((s) => this.found.has(s.id));
    this.e.cuts.replaceChildren(...list.map((s) => svg('path', { d: 'M' + s.points.map((p) => this.geo.map(p.x, p.z).map((v) => v.toFixed(1)).join(' ')).join('L'), class: 'mm-cut' })));
  }
  end() { this.root.hidden = true; this.root.replaceChildren(); this.e = null; }
  #set(k, v, fn) { if (this.cache.get(k) !== v) { this.cache.set(k, v); fn(v); } }
  #text(k, v) { if (this.e[k]) this.#set(k, v, () => { this.e[k].textContent = v; }); }

  update(stage, dt) {
    if (!this.e) return;
    const st = stage.race.state, E = this.e, me = st.cars.find((c) => c.isPlayer), S = this.game.settings;
    const alive = st.cars.filter((c) => !c.eliminated).length;
    this.#text('place', String(me.place)); this.#set('ordt', ord(me.place).replace(/\d+/, ''), (v) => { E.ord.textContent = v; });
    this.#text('total', st.cars.length > 1 ? `of ${this.mode === 'elimination' ? alive : st.cars.length}` : 'Solo run');
    this.#text('lap', String(this.mode === 'lapdash' ? Math.max(1, me.lap) : clamp(me.lap, 1, this.laps)));
    this.#text('time', short(me.finished ? me.totalTime : this.mode === 'lapdash' ? me.currentLapTime : st.time));
    const ref = this.mode === 'timetrial' && stage.ghost ? stage.ghost.lapTime : null;
    this.#text('best', this.mode === 'lapdash' ? 'This lap' : me.bestLap ? `Best ${fmtTime(me.bestLap)}` : ref ? `Ghost ${fmtTime(ref)}` : '');
    this.#text('coins', String(me.coins || 0));
    this.gauge.update(me, this.game.carStats(me.carId).topSpeed, S.units, dt);
    this.root.classList.toggle('boost', !!me.nitroActive);
    this.#set('shield', !!me.shield, (v) => { E.shield.hidden = !v; });
    if (this.usesFuel) {
      const f = clamp((me.fuel ?? this.fuelMax) / this.fuelMax, 0, 1);
      this.#set('fuelv', Math.round(f * 200), () => { E.fuelBar.style.transform = `scaleX(${f})`; E.fuel.classList.toggle('low', f < 0.2); });
    }
    E.draft.classList.toggle('on', !!(me.slipstream > 0.35) && !me.finished);
    if (E.goal) this.#goal(st, me);
    for (const [c, d] of this.dots) {
      if (c.eliminated) { d.setAttribute('visibility', 'hidden'); continue; }
      const [x, y] = this.geo.map(c.pos.x, c.pos.z); d.setAttribute('cx', x.toFixed(1)); d.setAttribute('cy', y.toFixed(1));
      if (this.mode === 'virus') d.classList.toggle('ill', !!c.infected);
    }
    if (++this.tick % 12 === 0) this.#gaps(st, me);
    if (st.phase === 'countdown') { const n = Math.ceil(st.countdown); this.#set('cd', n, (v) => { if (v > 0 && v <= 3) this.#center(String(v), 'count'); }); }
  }
  #goal(st, me) {
    const E = this.e, m = this.mode, left = m === 'elimination' ? st.nextElimination : st.timeLeft, live = st.phase === 'racing' && !me.finished;
    if (E.goalT) {
      this.#text('goalT', left == null ? '–' : m === 'elimination' ? String(Math.max(0, Math.floor(left))) : count(left));
      this.#set('goalLow', live && left != null && left < (m === 'elimination' ? 6 : 10), (v) => E.goal.classList.toggle('low', v));
      if (m !== 'elimination' && live && left != null && left < 5.05 && left > 0) this.#set('tick', Math.ceil(left), () => this.game.audio.roamSound('tick'));
    }
    if (m === 'virus') {
      const clean = st.cars.filter((c) => !c.infected).length;
      this.#text('vState', me.infected ? 'Frozen' : 'Warm'); this.#text('vCount', me.infected ? `${clean} still warm: touch them` : `${clean} of ${st.cars.length} still warm`);
      this.#set('ill', !!me.infected, (v) => this.root.classList.toggle('ill', v));
    } else if (m === 'checkpoint') {
      const g = st.gate || {};
      this.#text('gate', `Gate ${Math.min(g.total || 99, (g.index || 0) + 1)}${g.total ? ` of ${g.total}` : ''}`); this.#text('gateD', g.distance != null ? `${Math.max(0, Math.round(g.distance / 10) * 10)} m` : '');
    } else if (m === 'stunt') this.#text('score', num(me.score));
    else if (m === 'lapdash') this.#text('dash', me.bestLap ? fmtTime(me.bestLap) : 'No lap yet');
    else if (m === 'relay') {
      const leg = clamp(me.leg || 1, 1, 3);
      this.#set('leg', leg, () => { E.leg.textContent = leg === 3 ? 'Last leg' : `Leg ${leg} of 3`; E.legs.forEach((li, i) => { li.className = i + 1 < leg ? 'done' : i + 1 === leg ? 'now' : ''; }); });
      const d = st.gate?.distance; this.#text('legS', leg === 3 ? 'Bring it home' : d != null ? `Hand over in ${Math.max(0, Math.round(d / 10) * 10)} m` : `Next: ${this.legNames[leg] || 'your next car'}`);
    }
  }
  #gaps(st, me) {
    const pick = (p) => st.cars.find((c) => c.place === p && !c.eliminated && c !== me);
    const val = {
      stunt: (c) => `${num(Math.abs((c.score || 0) - (me.score || 0)))} pts`,
      lapdash: (c) => (c.bestLap && me.bestLap ? Math.abs(c.bestLap - me.bestLap).toFixed(2) : c.bestLap ? fmtTime(c.bestLap) : ''),
      virus: (c) => (c.cleanTime != null && me.cleanTime != null && Math.abs(c.cleanTime - me.cleanTime) >= 1 ? `${Math.abs(c.cleanTime - me.cleanTime).toFixed(0)} s` : ''),
    }[this.mode] || ((c) => Math.max(0, Math.abs(c.dist - me.dist) / Math.max(20, me.speed)).toFixed(1));
    const line = (el, k, c, sign) => {
      const v = c && st.phase === 'racing' && !me.finished ? val(c) : '';
      const t = v ? `${c.name.split(' ')[0]}  ${/^\d+:/.test(v) ? '' : sign}${v}` : '';
      this.#set(k, t, () => { el.textContent = t; });
    };
    line(this.e.ahead, 'ga', pick(me.place - 1), '+'); line(this.e.behind, 'gb', pick(me.place + 1), '−');
  }
  #center(text, cls, sub) {
    if (!this.e) return;
    const el = h('div', { class: cls }, h('b', {}, text), sub && h('span', {}, sub));
    fill(this.e.center, el);
    if (cls !== 'finish') setTimeout(() => el.remove(), cls === 'count' ? 950 : 1900);
  }
  message(text, cls = '') {
    if (!this.e) return;
    const el = h('div', { class: cls }, text);
    this.e.feed.prepend(el);
    while (this.e.feed.children.length > 2) this.e.feed.lastChild.remove();
    setTimeout(() => el.remove(), 2200);
  }
  #stunt(e) {
    const t = stuntText(e), el = h('div', { class: t.clean ? '' : 'rough' }, h('b', {}, t.title), t.sub && h('span', {}, t.sub));
    fill(this.e.stunt, el); clearTimeout(this.stuntT); this.stuntT = setTimeout(() => el.remove(), 2000);
  }
  event(e, st, me) {
    if (!this.e) return;
    const mine = e.carId === me.id, who = () => st.cars.find((c) => c.id === e.carId)?.name || 'Rival';
    if (e.type === 'go') this.#center('Go!', 'go');
    else if (e.type === 'timeUp') { if (!this.game.finishing) this.message('Time up', 'warn'); }
    else if (e.type === 'eliminated') this.message(mine ? 'You are out' : `${who()} is out`, 'elim');
    else if (e.type === 'infected') { if (mine) this.#center('Frozen', 'lapmsg illm', 'Touch warm cars to pass it on'); else this.message(e.by === me.id ? `You froze ${who()}` : `${who()} is frozen`, 'illm'); }
    else if (!mine) return;
    else if (e.type === 'stunt') this.#stunt(e);
    else if (e.type === 'shortcut') { if (e.done && !this.found.has(e.id)) { this.found.add(e.id); this.#drawCuts(this.stage.track.def); this.#center('Shortcut found', 'lapmsg', 'Now marked on your map'); this.game.audio.roamSound('discover'); } }
    else if (e.type === 'handover') this.#center(`Leg ${e.leg}`, 'lapmsg', [e.clean ? 'Clean hand-over' : e.clean === false ? 'Slow hand-over' : '', this.game.car(me.carId).name].filter(Boolean).join(', now in the '));
    else if (e.type === 'checkpoint') this.message(e.bonus ? `Gate cleared  +${Number(e.bonus).toFixed(e.bonus % 1 ? 1 : 0)} s` : 'Gate cleared', 'nitrom');
    else if (e.type === 'shieldUsed') this.message('Shield took the hit', 'nitrom');
    else if (e.type === 'finalLap') this.#center('Final lap', 'lapmsg');
    else if (e.type === 'lap' && !me.finished) { const t = e.lapTime ?? me.lapTimes[me.lapTimes.length - 1]; if (t) this.message(`${fmtTime(t)}${me.bestLap && Math.abs(me.bestLap - t) < 1e-6 && me.lapTimes.length > 1 ? '  best lap' : ''}`, 'lapt'); }
    else if (e.type === 'fuelLow') this.message('Fuel low', 'warn');
    else if (e.type === 'fuelEmpty') this.message('Out of fuel', 'warn');
    else if (e.type === 'perfectStart') this.message('Perfect start', 'nitrom');
    else if (e.type === 'driftBoost') this.message(e.quality > 0.8 ? 'Perfect drift' : 'Drift boost', 'nitrom');
    else if (e.type === 'pickup' && e.kind === 'fuel' && this.usesFuel) this.message('Fuel +', 'fuelm');
  }
  finish(me) {
    if (!this.e) return;
    this.root.classList.add('done');
    const m = this.mode, head = me.eliminated ? 'Eliminated' : m === 'virus' ? (me.infected ? 'Time up' : 'Still warm') : m === 'checkpoint' && !me.finished ? 'Out of time' : ['stunt', 'lapdash'].includes(m) ? 'Time up' : me.finished ? 'Finish' : this.usesFuel ? 'Out of fuel' : 'Time up';
    const sub = { timetrial: `Best lap ${fmtTime(me.bestLap)}`, stunt: `${num(me.score)} points`, lapdash: me.bestLap ? `${fmtTime(me.bestLap)}, ${ord(me.place)} place` : 'No lap set' }[m] || `${ord(me.place)} place`;
    this.#center(head, 'finish', sub);
  }
}
