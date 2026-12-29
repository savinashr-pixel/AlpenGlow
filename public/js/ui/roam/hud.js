// Free-roam overlay: speed, heading-up map strip, objective, taxi slip, prompt, chain, messages and result cards.
import { h, svg, fill, fmtTime, speed, unitLabel, clamp, money, stars } from '../dom.js';
import { Gauge, stuntText } from '../gauge.js';
import { drawChart, drawRoute, pin, arrow, PIN } from './chart.js';
import { keyName } from '../../input.js';
import { MAX_SPEED } from '/shared/limits.js';

const SLOPE = 'M0 30V24L18 20 30 23 52 11 66 16 90 4 104 11 128 1 150 9 176 3 200 13V30z';
export const dist = (m) => (m < 950 ? `${Math.max(0, Math.round((m || 0) / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
const clock = (t) => { const m = Math.floor((((t % 24) + 24) % 24) * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const secs = (t) => (t >= 60 ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : Math.max(0, t || 0).toFixed(t < 10 ? 1 : 0));

const clockText = (t) => { t = Math.max(0, Math.ceil(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

export class RoamHud {
  constructor(session) {
    this.s = session; this.g = session.g; this.cache = new Map();
    const E = this.e = {}, k = this.g.input.keys;
    this.gauge = new Gauge();
    E.map = h('canvas.r-map', { 'aria-hidden': 'true' });
    this.root = h('section.rhud', {},
      h('div.r-tl', {}, E.task = h('div.r-task', { hidden: true }), E.slip = h('div.r-slip', { hidden: true })),
      h('div.r-feed', {}, E.feed = h('div'), E.combo = h('div.r-combo', { hidden: true })),
      E.radio = h('div.r-radio'),
      h('div.r-mapbox', {}, h('div.r-where', {}, E.region = h('b'), E.clock = h('span')), h('div.r-mapclip', {}, E.map)),
      this.gauge.el, E.ball = h('div.r-ball', { hidden: true }), E.stunt = h('div.h-stunt'), E.chase = h('div.r-chase', { hidden: true }),
      E.prompt = h('div.r-prompt', { hidden: true }), E.cards = h('div.r-cards'), E.big = h('div.h-center'),
      E.keys = h('div.r-keys', {}, [['map', 'Back', 'Map'], ['recover', 'Up', 'Recover'], ['radio', 'Down', 'Radio'], ['photo', 'RS', 'Photo'], ['taxi', 'LS', 'Taxi shift']].map(([a, p, t]) => h('span', {}, h('kbd.k', {}, keyName(k[a][0])), h('kbd.p', {}, p), t))));
    this.keysT = 14;
  }
  #set(k, v, fn) { if (this.cache.get(k) !== v) { this.cache.set(k, v); fn(v); } }
  #text(k, v) { this.#set(k, v, () => { this.e[k].textContent = v; }); }

  update(dt) {
    const { roam, act, world } = this.s, P = roam.state.player, A = act.state, E = this.e, S = this.g.settings;
    if (this.keysT > 0 && (this.keysT -= dt) <= 0) E.keys.classList.add('gone');
    this.gauge.update(P, this.s.topSpeed, S.units, dt);
    this.root.classList.toggle('boost', !!P.nitroActive);
    this.#text('region', this.s.regionName); if (world.time != null) this.#text('clock', clock(world.time));
    this.#task(A); this.#taxi(A.taxi); this.#football(A.football, P); this.#pursuit(A.pursuit, P); this.#prompt(A);
    const c = A.taxi?.combo || A.active?.combo || 0;
    this.#set('combo', c, (v) => { E.combo.hidden = !(v > 1); E.combo.textContent = `Chain ×${v}`; E.combo.classList.remove('bump'); void E.combo.offsetWidth; E.combo.classList.add('bump'); });
    if (A.taxi?.chainMax) E.combo.style.setProperty('--w', `${clamp(A.taxi.chainLeft / A.taxi.chainMax, 0, 1) * 100}%`);
    this.#map(P, A);
  }
  // What am I doing: a running activity, or the way to the waypoint.
  #task(A) {
    const E = this.e, a = A.active;
    if (a) {
      if (a.phase === 'countdown') { const n = Math.ceil(a.countdown || 0); this.#set('cd', n, (v) => { if (v > 0 && v <= 3) this.center(String(v), 'count'); }); }
      else if (this.cache.get('cd')) { this.cache.set('cd', 0); if (a.phase === 'running') this.center('Go!', 'go'); }
      const u = this.g.settings.units, sc = a.score == null ? '' : a.unit === 'm/s' ? `${speed(a.score, u)} ${unitLabel(u)}` : a.unit === 'm' ? `${Number(a.score).toFixed(1)} m` : a.unit === 's' ? fmtTime(a.score) : money(a.score);
      const bits = [a.place && ['Place', `${a.place}/${a.total}`], a.laps > 1 && ['Lap', `${Math.min(a.lap, a.laps)}/${a.laps}`], a.checkpoint && !(a.laps > 1) && ['Gate', a.checkpoint.join('/')], sc && ['Score', sc], a.timeLeft != null ? ['Left', secs(a.timeLeft)] : a.elapsed != null && ['Time', fmtTime(a.elapsed).slice(0, -2).replace('–:––.–', '0:00.0')], a.distanceLeft != null && ['To go', dist(a.distanceLeft)]].filter(Boolean);
      this.#set('task', `${a.id}|${bits.map((b) => b[0])}|${a.stars}`, () => { this.vals = bits.map(() => h('b', {}, '')); fill(E.task, h('p', {}, PIN[a.type]?.n || 'Activity'), h('h3', {}, a.title), h('div.vals', {}, bits.map(([l], i) => h('span', {}, h('small', {}, l), this.vals[i]))), a.targets && stars(a.stars || 0)); });
      bits.forEach(([, v], i) => { if (this.vals[i].textContent !== v) this.vals[i].textContent = v; });
      this.#set('wrong', !!a.wrongWay, (v) => { if (v) this.message('Wrong way', 'bad'); });
      E.task.hidden = false; return;
    }
    const w = this.s.waypoint;
    if (w && !A.taxi) { this.#set('task', `wp|${w.name}|${dist(this.s.routeLeft)}`, () => fill(E.task, h('p', {}, 'On the way to'), h('h3', {}, w.name || 'Waypoint'), h('div.vals', {}, h('span', {}, h('b', {}, dist(this.s.routeLeft)))))); E.task.hidden = false; return; }
    this.#set('task', '', () => {}); E.task.hidden = true;
  }
  // Match strip: both teams and the clock, plus an arrow to the ball so it is never lost.
  #football(m, P) {
    const E = this.e;
    if (!m) { if (!E.ball.hidden) { E.ball.hidden = true; this.#set('fb', '', () => {}); } return; }
    this.#set('fb', `${m.teams[0].name}|${m.teams[1].name}|${m.overtime}`, () => {
      const F = this.fb = { a: h('b'), b: h('b'), t: h('strong'), arrow: h('i.fb-arrow'), d: h('span') };
      fill(E.ball, h('div.fb-strip', {}, h('span.tm', { style: { '--tc': m.teams[0].color } }, m.teams[0].name), F.a, h('div.fb-clock', {}, F.t, h('small', {}, m.overtime ? 'Extra time' : 'Left')), F.b, h('span.tm.r', { style: { '--tc': m.teams[1].color } }, m.teams[1].name)), h('div.fb-find', {}, F.arrow, F.d));
    });
    const F = this.fb, put = (el, v) => { if (el.textContent !== v) el.textContent = v; };
    put(F.a, String(m.score[0])); put(F.b, String(m.score[1])); put(F.t, clockText(m.timeLeft));
    F.t.classList.toggle('low', m.timeLeft < 15 && !m.overtime);
    const dx = m.ball.x - P.pos.x, dz = m.ball.z - P.pos.z, rel = P.heading - Math.atan2(dx, dz);   // + is to the right
    F.arrow.style.rotate = `${rel.toFixed(2)}rad`; put(F.d, `Ball ${Math.round(Math.hypot(dx, dz))} m`);
    if (m.phase === 'kickoff') { const n = Math.ceil(m.countdown || 0); this.#set('fcd', n, (v) => { if (v > 0 && v <= 3) this.center(String(v), 'count'); }); } else if (this.cache.get('fcd')) { this.cache.set('fcd', 0); this.center('Play!', 'go'); }
    E.ball.hidden = false;
  }
  // Chase strip. Warden: how many are still out and how worn the nearest one is. Magpie: your own nerve and who can see you.
  #pursuit(q, P) {
    const E = this.e;
    if (!q) { if (!E.chase.hidden) { E.chase.hidden = true; this.root.classList.remove('hunted'); this.#set('ch', '', () => {}); } return; }
    const cop = q.side === 'cop';
    this.#set('ch', `${q.side}|${q.total}`, () => {
      const N = this.ch = { t: h('strong'), main: h('b'), sub: h('span'), bar: h('i'), arrow: h('i.fb-arrow'), pips: h('ol.ch-pips', {}, Array.from({ length: cop ? q.total : 0 }, () => h('li'))) };
      fill(E.chase, h('div.ch-strip', { class: q.side }, h('div.fb-clock', {}, N.t, h('small', {}, cop ? 'to stop them' : 'to stay free')), h('div.ch-main', {}, h('div.ch-top', {}, N.main, N.pips), h('div.ch-nerve', {}, N.bar), h('div.ch-sub', {}, cop && N.arrow, N.sub))));
    });
    const N = this.ch, put = (el, v) => { if (el.textContent !== v) el.textContent = v; };
    put(N.t, clockText(q.timeLeft)); N.t.classList.toggle('low', q.timeLeft < 20);
    if (cop) {
      const near = q.units.filter((c) => c.role === 'robber' && c.state !== 'caught').map((c) => [c, Math.hypot(c.x - P.pos.x, c.z - P.pos.z)]).sort((a, b) => a[1] - b[1])[0];
      put(N.main, `${q.caught} of ${q.total} stopped`); [...N.pips.children].forEach((li, i) => li.classList.toggle('on', i < q.caught));
      const w = near ? 1 - clamp(near[0].worn || 0, 0, 1) : 0; N.bar.style.transform = `scaleX(${w.toFixed(3)})`;
      put(N.sub, near ? (near[0].seen === false ? `${near[0].name}: last seen ${dist(near[1])} away` : `${near[0].name}, ${dist(near[1])}`) : 'All stopped');
      N.arrow.style.visibility = near ? '' : 'hidden'; if (near) N.arrow.style.rotate = `${(P.heading - Math.atan2(near[0].x - P.pos.x, near[0].z - P.pos.z)).toFixed(2)}rad`;
    } else {
      const nerve = 1 - clamp(q.worn || 0, 0, 1), word = { clear: 'Nobody has seen you', seen: 'They see you', hunted: 'They are after you', hidden: 'Hidden' }[q.hidden ? 'hidden' : q.status] || '';
      put(N.main, q.boxed > 0.15 ? 'Boxed in: get out' : word); N.bar.style.transform = `scaleX(${nerve.toFixed(3)})`;
      put(N.sub, `Your car: ${Math.round(nerve * 100)}%`);
      E.chase.classList.toggle('worn', nerve < 0.3); this.root.classList.toggle('hunted', !q.hidden && q.status === 'hunted' && q.phase === 'running');
    }
    if (q.phase === 'countdown') { const n = Math.ceil(q.countdown || 0); this.#set('chcd', n, (v) => { if (v > 0 && v <= 3) this.center(String(v), 'count'); }); }
    E.chase.hidden = false;
  }
  goal(e, m) { const t = m?.lastScorer; this.center(t?.own ? 'Own goal' : 'Goal!', t?.team === 0 ? 'go' : 'lapmsg', t?.name ? `${t.name}, ${m.score.join(' to ')}` : null); }
  stunt(e) { const t = stuntText(e), el = h('div', { class: t.clean ? '' : 'rough' }, h('b', {}, t.title), t.sub && h('span', {}, t.sub)); fill(this.e.stunt, el); clearTimeout(this.stT); this.stT = setTimeout(() => el.remove(), 2000); }
  unlock(u) { this.card({ title: u.name || u.id, type: 'unlock', heading: { car: 'Special car earned', achievement: 'Achievement', taxiRank: 'Promoted', cup: 'New phase open' }[u.kind] || 'Unlocked' }); }
  // The taxi slip: a torn-off docket with the passenger, where they are going and what the ride is worth.
  // Time left is a mountain skyline that empties from the right.
  #taxi(t) {
    const E = this.e;
    if (!t || t.summary || t.phase === 'summary') { E.slip.hidden = true; this.#set('slip', '', () => {}); return; }
    const f = t.fare;
    this.#set('slip', f ? `${f.passenger}|${f.destName}|${f.line}|${f.wish?.text}` : 'free', () => {
      const T = this.tx = { shift: h('b'), earned: h('b'), count: h('b') };
      const top = h('div.sl-top', {}, h('span', {}, h('small', {}, 'Shift'), T.shift), h('span', {}, h('small', {}, 'Earned'), T.earned), h('span', {}, h('small', {}, 'Rides'), T.count));
      if (f) {
        const id = `slope${(this.uid = (this.uid || 0) + 1)}`;
        Object.assign(T, { left: h('b'), dist: h('span'), fare: h('b'), tips: h('b'), clip: svg('rect', { x: 0, y: 0, width: 200, height: 30 }), mood: h('i'), wish: f.wish && h('i') });
        fill(E.slip, top, h('div.sl-ride', {}, h('p.who', {}, h('b', {}, f.passenger), h('span.mood', { 'aria-label': 'Mood' }, T.mood)), f.line && h('p.line', {}, `“${f.line}”`), h('p.to', {}, h('b', {}, f.destName), T.dist),
          h('div.sl-time', {}, svg('svg', { viewBox: '0 0 200 30', preserveAspectRatio: 'none' }, svg('clipPath', { id }, T.clip), svg('path', { d: SLOPE, class: 'base' }), svg('g', { 'clip-path': `url(#${id})` }, svg('path', { d: SLOPE, class: 'left' }))), T.left),
          f.wish && h('p.wish', {}, f.wish.text, h('span.bar', {}, T.wish)),
          h('div.sl-pay', {}, h('span', {}, h('small', {}, 'Fare'), T.fare), h('span', {}, h('small', {}, 'Tips'), T.tips))));
      } else fill(E.slip, top, h('p.sl-free', {}, 'Cab is free. Stop beside a waiting passenger.'));
    });
    const T = this.tx, put = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
    put(T.shift, secs(t.shiftLeft)); put(T.earned, money(t.earned)); put(T.count, String(t.fares ?? 0)); T.shift.classList.toggle('low', t.shiftLeft < 15);
    if (f) {
      const k = clamp(f.timeLeft / (f.timeTotal || 1), 0, 1), tips = Math.round(f.tips || 0);
      put(T.left, secs(f.timeLeft)); put(T.dist, dist(f.distance)); put(T.fare, money(f.base)); put(T.tips, `${tips < 0 ? '−' : '+'}${money(Math.abs(tips))}`);
      T.clip.setAttribute('width', (k * 200).toFixed(1)); E.slip.classList.toggle('low', k < 0.25); T.mood.style.width = `${clamp(f.mood ?? 1, 0, 1) * 100}%`;
      if (T.wish) { T.wish.style.width = `${clamp((f.wish?.progress || 0) / (f.wish?.goal || 1), 0, 1) * 100}%`; T.wish.parentElement.classList.toggle('done', !!f.wish?.done); }
    } else E.slip.classList.remove('low');
    E.slip.hidden = false;
  }
  #prompt(A) {
    const E = this.e, p = !A.active && !A.football && !A.pursuit ? this.s.prompt : null;
    this.#set('prompt', p ? `${p.id}|${p.title}|${p.stars}|${p.text}` : '', () => {
      E.prompt.hidden = !p; E.keys.classList.toggle('off', !!p); if (!p) return;
      fill(E.prompt, h('button', { type: 'button', tabindex: '-1', 'data-action': 'prompt', 'data-id': p.id, onclick: () => this.s.accept() }, h('span.key', {}, h('kbd.k', {}, keyName(this.g.input.keys.interact[0])), h('kbd.p', {}, 'X')), h('span.what', {}, h('small', {}, PIN[p.type]?.n || ''), h('b', {}, p.title), p.text && h('span', {}, p.text)), p.stars != null && stars(p.stars)));
    });
  }
  #pitch(cx, a, px) {   // local +z = (sin rot, cos rot)
    cx.save(); cx.translate(a.x, a.z); cx.rotate(-a.rot); cx.fillStyle = '#2f7d57'; cx.fillRect(-a.hx, -a.hz, a.hx * 2, a.hz * 2); cx.strokeStyle = '#f3f7ff'; cx.lineWidth = 1.6 * px; cx.strokeRect(-a.hx, -a.hz, a.hx * 2, a.hz * 2); cx.beginPath(); cx.moveTo(-a.hx, 0); cx.lineTo(a.hx, 0); cx.moveTo(10, 0); cx.arc(0, 0, 10, 0, 7); cx.stroke(); cx.restore();
  }
  #map(P, A) {
    const cv = this.e.map, W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const cx = cv.getContext('2d'), want = A.football ? 1.25 : 0.62 - clamp(Math.abs(P.speed) / MAX_SPEED, 0, 1) * 0.26; this.zoom = (this.zoom || want) + (want - (this.zoom || want)) * 0.03;
    // heading-up: forward (sin h, cos h) must point to the top of the strip
    const u = Math.max(0.8, W / 288), z = this.zoom * (W / 260), ox = W / 2, oy = H * 0.66, a = P.heading - Math.PI, ca = Math.cos(a), sa = Math.sin(a);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.fillStyle = '#1b2a5e'; cx.fillRect(0, 0, W, H);
    cx.save(); cx.translate(ox, oy); cx.rotate(a); cx.scale(z, z); cx.translate(-P.pos.x, -P.pos.z);
    drawChart(cx, this.s.chart, 1 / z, { minWidth: 2.4 }); this.s.drawFound(cx, 1 / z); if (A.football) this.#pitch(cx, A.football.arena, 1 / z); drawRoute(cx, A.route, 1 / z); cx.restore();
    const at = (x, y) => { const dx = (x - P.pos.x) * z, dy = (y - P.pos.z) * z; return [ox + dx * ca - dy * sa, oy + dx * sa + dy * ca]; };
    const inside = (x, y, m) => x > -m && y > -m && x < W + m && y < H + m;
    for (const c of this.s.roam.state.traffic || []) { const [x, y] = at(c.pos.x, c.pos.z); if (!inside(x, y, 4)) continue; if (c.kind === 'football' || c.kind === 'pursuit') continue; const r = c.kind === 'rival'; cx.fillStyle = r ? '#ff6a3d' : '#b7c4f2'; cx.beginPath(); cx.arc(x, y, (r ? 4 : 2.2) * u, 0, 7); cx.fill(); }
    if (A.pursuit) {
      const q = A.pursuit, s = q.search;
      if (s && q.side === 'robber') { const [x, y] = at(s.x, s.z); cx.fillStyle = '#8fa8ff40'; cx.strokeStyle = '#8fa8ff'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x, y, s.r * z, 0, 7); cx.fill(); cx.stroke(); }
      for (const m of A.markers) if (m.type === 'suspect' || m.type === 'warden') { const [x, y] = at(m.x, m.z); if (inside(x, y, 10)) pin(cx, m.type, x, y, 9 * u, { done: m.seen !== false, dim: m.seen === false }); }
    }
    for (const m of this.s.nearMarkers) { const [x, y] = at(m.x, m.z); if (inside(x, y, 10)) pin(cx, m.type, x, y, 8 * u, { done: m.stars >= 3, color: m.color }); }
    const fb = A.football;
    if (fb) {
      fb.goals.forEach((q, i) => { const [x, y] = at(q.x, q.z); pin(cx, 'finish', x, y, 9 * u, { color: fb.teams[i].color, done: true }); });
      for (const c of fb.cars) { if (c.isPlayer) continue; const [x, y] = at(c.x, c.z); cx.fillStyle = fb.teams[c.team].color; cx.beginPath(); cx.arc(x, y, 4.5 * u, 0, 7); cx.fill(); }
      const [x, y] = at(fb.ball.x, fb.ball.z); cx.fillStyle = '#fff'; cx.strokeStyle = '#140d38'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x, y, 6 * u, 0, 7); cx.fill(); cx.stroke();
    }
    const goal = fb ? null : this.s.goal;
    if (goal) { const [x, y] = at(goal.x, goal.z), dx = x - ox, dy = y - oy, k = Math.min(1, (dx > 0 ? W - 22 - ox : ox - 22) / Math.max(1, Math.abs(dx)), (dy > 0 ? H - 14 - oy : oy - 14) / Math.max(1, Math.abs(dy))); pin(cx, goal.type, ox + dx * k, oy + dy * k, 10 * u, { sel: true }); }
    arrow(cx, ox, oy, Math.PI, 9 * u);
    // the N mark rides round the edge; north is -z
    const nx = sa, ny = -ca, kk = Math.min((W / 2 - 24) / Math.max(0.01, Math.abs(nx)), (ny < 0 ? oy - 12 : H - oy - 12) / Math.max(0.01, Math.abs(ny))), qx = ox + nx * kk, qy = oy + ny * kk;
    cx.fillStyle = '#140d38'; cx.beginPath(); cx.arc(qx, qy, 9 * u, 0, 7); cx.fill(); cx.fillStyle = '#ffc857'; cx.font = `800 ${11 * u}px "Avenir Next Condensed",sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('N', qx, qy + 0.5);
  }
  center(text, cls, sub) { const el = h('div', { class: `${cls} ${text.length > 13 ? 'long' : ''}` }, h('b', {}, text), sub && h('span', {}, sub)); fill(this.e.big, el); setTimeout(() => el.remove(), cls === 'count' ? 950 : 1900); }
  message(text, kind = 'info') {
    if (kind === 'big') { this.center(text, 'lapmsg'); return; }
    const f = this.e.feed, el = h('div', { class: `m-${kind}` }, text); f.prepend(el);
    while (f.children.length > 2) f.lastChild.remove(); setTimeout(() => el.remove(), 2600);
  }
  radio(name) { const r = this.e.radio; fill(r, h('small', {}, 'Radio'), h('b', {}, name)); r.classList.add('on'); clearTimeout(this.rt); this.rt = setTimeout(() => r.classList.remove('on'), 3200); }
  // Result card: slides in on the right and fills in the reward when the save comes back.
  card({ title, heading, type, stars: st, lines = [], reward }) {
    const pay = h('p.pay'), el = h('div.r-card', { style: { '--ac': PIN[type]?.c } }, h('p', {}, heading || PIN[type]?.n || 'Discovered'), h('h3', {}, title), st != null && stars(st), lines.length > 0 && h('dl', {}, lines.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, String(b))))), pay);
    this.e.cards.prepend(el); while (this.e.cards.children.length > 3) this.e.cards.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 5200); setTimeout(() => el.remove(), 5600);
    reward?.then((r) => { if (r?.rewards?.credits) fill(pay, h('i.coin'), ` +${money(r.rewards.credits)}`); });
  }
}
