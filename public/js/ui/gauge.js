// Bottom-right instrument shared by races and free roam: rev ridge, speed and the one continuous nitro bar.
import { h, svg, speed, unitLabel, clamp } from './dom.js';
import { helpedTop } from '/shared/limits.js';

const BARS = 26;
// Rev bars climb like a mountain ridge.
const ridge = Array.from({ length: BARS }, (_, i) => { const x = i / (BARS - 1); return 10 + 30 * x + 9 * Math.abs(Math.sin(i * 1.05)) * (0.4 + x) + (i === 17 ? 8 : 0) + (i > 22 ? 6 : 0); });

export class Gauge {
  constructor() {
    this.bars = ridge.map((y, i) => svg('path', { d: `M${i * 9 + 3} 62l${y * 0.2} ${-y}h6l${-y * 0.2} ${y}z`, class: i > 20 ? 'hot' : '' }));
    this.num = h('b', {}, '0'); this.unit = h('span');
    this.fillEl = h('i.fill'); this.gainEl = h('i.gain');
    this.tank = h('div.tank', { role: 'img', 'aria-label': 'Nitro' }, this.gainEl, this.fillEl);
    this.el = h('div.h-speed', {}, svg('svg', { viewBox: '0 0 250 66', class: 'rev' }, this.bars), h('div.num', {}, this.num, this.unit), h('div.nitro', {}, h('small', {}, 'Nitro'), this.tank));
    this.shown = null; this.gain = 0; this.hot = 0; this.last = {};
  }
  #once(k, v, fn) { if (this.last[k] !== v) { this.last[k] = v; fn(v); } }
  // `topSpeed` is the car's own; the ridge ends at the most it can reach with nitro, a drift boost and a slipstream together.
  update(car, topSpeed, units, dt = 1 / 60) {
    this.#once('n', speed(Math.abs(car.speed), units), (v) => { this.num.textContent = v; });
    this.#once('u', unitLabel(units), (v) => { this.unit.textContent = v; });
    this.#once('rev', Math.round(clamp(Math.abs(car.speed) / helpedTop(topSpeed, true, true, 1), 0, 1) * BARS), (v) => this.bars.forEach((b, i) => b.classList.toggle('on', i < v)));
    const n = clamp(car.nitro ?? 0, 0, 1);
    if (this.shown == null) this.shown = this.gain = n;
    // The pale edge marks what was just gained; the fill then climbs up to it, so every refill is seen arriving.
    if (n > this.shown + 0.004) this.hot = 0.35;
    this.hot = Math.max(0, this.hot - dt);
    this.gain = n;
    this.shown = n > this.shown ? Math.min(n, this.shown + dt * Math.max(0.9, (n - this.shown) * 6)) : n;
    this.#once('f', Math.round(this.shown * 400), (v) => { this.fillEl.style.transform = `scaleX(${v / 400})`; });
    this.#once('g', Math.round(this.gain * 400), (v) => { this.gainEl.style.transform = `scaleX(${v / 400})`; });
    this.#once('c', `${this.hot > 0 || car.onPad ? 'filling' : ''} ${n > 0.995 ? 'full' : ''} ${n < 0.02 ? 'dry' : ''} ${car.nitroActive ? 'burn' : ''}`, (v) => { this.tank.className = `tank ${v}`; });
  }
}
// One way of saying what a stunt was and what it gave, for both HUDs.
const NAMES = { jump: ['Big air', 'Rough landing'], roll: ['Barrel roll', 'Rolled too far'], drift: ['Long drift', 'Drift lost'], spin: ['Flat spin', 'Spun out'], flip: ['Flip', 'Rough landing'] };
export function stuntText(e) {
  const [good, bad] = NAMES[e.kind] || ['Stunt', 'Rough landing'];
  const bits = [e.points ? `+${Math.round(e.points)}` : '', e.nitro > 0.005 ? `Nitro +${Math.round(e.nitro * 100)}%` : ''].filter(Boolean);
  return { title: e.clean === false ? bad : e.name || good, sub: bits.join('   '), clean: e.clean !== false };
}
