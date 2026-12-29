// Screen manager: one screen at a time, spatial focus for keyboard/gamepad, toasts.
import { SCREENS } from './screens.js';
import { h } from './dom.js';

export class UI {
  constructor(game, root) {
    this.game = game; this.root = root;
    this.name = 'boot'; this.cur = null; this.params = {};
    this.toastEl = document.getElementById('toast');
    this.memory = new Map();   // last focused control per screen
    root.addEventListener('focusin', (e) => { const f = e.target.closest('[data-action]'); if (f) this.focused = f; });
    root.addEventListener('mousemove', (e) => {
      // Only plain menu entries take the focus on hover. Where focus means choosing (a car, a colour, a cup), hovering
      // is a highlight in CSS and nothing more: the mouse has to cross other cars on its way to Race or Buy.
      const f = e.target.closest('[data-action]');
      if (f && !this.cur?.el.querySelector('[data-choice]') && f !== document.activeElement && !root.querySelector('input[type=text]:focus')) f.focus({ preventScroll: true });
    });
    root.addEventListener('click', (e) => {
      const f = e.target.closest('button[data-action]');
      if (f) this.game.audio.ui(f.getAttribute('aria-disabled') === 'true' ? 'deny' : f.dataset.action === 'back' ? 'back' : 'ok');
    }, true);
  }
  async show(name, params = {}) {
    const def = SCREENS[name];
    if (!def) throw new Error(`Unknown screen ${name}`);
    if (this.cur) {
      const f = this.focused;
      if (f && this.cur.el.contains(f)) this.memory.set(this.name, `${f.dataset.action}|${f.dataset.id || ''}`);
      this.cur.leave?.();
      this.cur.el.remove();
    }
    this.name = name; this.params = params; this.focused = null;
    document.body.dataset.screen = name;
    this.game.input.capture = null;
    this.game.input.setMode(name === 'roam' ? 'roam' : name === 'race' || name === 'loading' ? 'race' : 'menu');
    const scr = def(this.game, params);
    this.cur = scr;
    scr.el.classList.add('screen', `s-${name}`);
    this.root.append(scr.el);
    this.focusFirst();
    this.game.audio.menu(name);
    if (scr.enter) await scr.enter();
  }
  focusFirst() {
    const el = this.cur.el;
    const all = this.items();
    const mem = this.memory.get(this.name);
    const t = el.querySelector('[data-autofocus]') || all.find((x) => mem && `${x.dataset.action}|${x.dataset.id || ''}` === mem) || all.find((x) => x.dataset.action !== 'back') || all[0];
    if (t) t.focus({ preventScroll: true }); else document.activeElement?.blur?.();
  }
  // Swap content inside a screen without losing the focused control.
  refocus(fn) {
    const f = document.activeElement?.closest?.('[data-action]');
    const key = f && [f.dataset.action, f.dataset.id || ''];
    fn();
    if (!key || (f.isConnected && document.activeElement === f)) return;
    const t = this.items().find((x) => x.dataset.action === key[0] && (x.dataset.id || '') === key[1]) || this.items().find((x) => x.dataset.action === key[0]);
    if (t) t.focus({ preventScroll: true }); else this.focusFirst();
  }
  items() { return [...(this.cur?.el.querySelectorAll('[data-action]') || [])].filter((e) => e.offsetParent !== null && !e.disabled); }
  action(a) {
    const cur = this.cur;
    if (!cur) return;
    if (cur.action?.(a)) return;
    const act = document.activeElement;
    if (a === 'back') { if (cur.back) { this.game.audio.ui('back'); cur.back(); } return; }
    if (a === 'start') { if (cur.start) { cur.start(); return; } a = 'ok'; }
    if (a === 'ok') {
      if (act?.matches?.('input[type=text]') && cur.submit) { cur.submit(); return; }
      if (act && cur.el.contains(act) && act.matches('[data-action]')) act.click(); else this.focusFirst();
      return;
    }
    if ((a === 'left' || a === 'right') && act?.adjust) { act.adjust(a === 'right' ? 1 : -1); this.game.audio.ui('move'); return; }
    this.#move(a);
  }
  #move(dir) {
    const all = this.items();
    if (!all.length) return;
    const act = document.activeElement;
    if (!all.includes(act)) { this.focusFirst(); return; }
    const r = act.getBoundingClientRect();
    const horiz = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bs = Infinity;
    for (const e of all) {
      if (e === act) continue;
      const q = e.getBoundingClientRect();
      const dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy;
      const along = (horiz ? dx : dy) * sign;
      if (along < 4) continue;
      // overlap on the cross axis counts as zero sideways distance
      const over = horiz ? Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) : Math.min(r.right, q.right) - Math.max(r.left, q.left);
      const edge = Math.max(0, horiz ? (sign > 0 ? q.left - r.right : r.left - q.right) : (sign > 0 ? q.top - r.bottom : r.top - q.bottom));
      if (horiz && over <= 0 && Math.abs(dy) > along) continue;
      const cross = over > 0 ? 0 : -over;
      const score = edge + cross * 3 + (horiz ? Math.abs(dy) : Math.min(Math.abs(dx), Math.abs(q.left - r.left))) * 0.12;
      if (score < bs) { bs = score; best = e; }
    }
    if (!best && !horiz) best = sign > 0 ? all[0] : all[all.length - 1];
    if (best && best !== act) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); this.game.audio.ui('move'); }
  }
  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('on');
    clearTimeout(this.tt);
    this.tt = setTimeout(() => this.toastEl.classList.remove('on'), 2600);
  }
  tick(dt) { this.cur?.tick?.(dt); }
}

// Left/right control used in settings and pre-race panels.
export function stepper(label, action, options, value, onChange, { id, hint, focus } = {}) {
  let i = Math.max(0, options.findIndex((o) => o.value === value));
  const val = h('b.val', {}, options[i].label);
  const pips = h('span.pips', { 'aria-hidden': 'true' }, options.map((_, k) => h('i', { class: k === i ? 'on' : '' })));
  const mid = h('span.mid', {}, val, options.length < 9 && pips);
  const set = (n) => {
    i = (n + options.length) % options.length;
    val.textContent = options[i].label;
    [...pips.children].forEach((p, k) => p.classList.toggle('on', k === i));
    el.setAttribute('aria-label', `${label}: ${options[i].label}`);
    onChange(options[i].value);
  };
  const el = h('button.row.stepper', { type: 'button', 'data-action': action, 'data-id': id, 'data-autofocus': focus, 'aria-label': `${label}: ${options[i].label}`,
    onclick: (e) => { const r = mid.getBoundingClientRect(); set(i + (e.detail && e.clientX < r.left + r.width / 2 && e.clientX > r.left - 40 ? -1 : 1)); } },
    h('span.name', {}, label, hint && h('small', {}, hint)), h('span.pick', {}, h('i.arr.l'), mid, h('i.arr.r')));
  el.adjust = (d) => set(i + d);
  return el;
}
export function slider(label, action, value, onChange) {
  let v = value;
  const fillEl = h('i', { style: { width: `${v * 100}%` } }), num = h('b.val', {}, Math.round(v * 100));
  const set = (n) => { v = Math.round(Math.max(0, Math.min(1, n)) * 20) / 20; fillEl.style.width = `${v * 100}%`; num.textContent = Math.round(v * 100); el.setAttribute('aria-valuenow', Math.round(v * 100)); onChange(v); };
  const track = h('span.track', {}, fillEl);
  const at = (e) => { const r = track.getBoundingClientRect(); set((e.clientX - r.left) / r.width); };
  track.addEventListener('pointerdown', (e) => { track.setPointerCapture(e.pointerId); at(e); track.onpointermove = at; });
  track.addEventListener('pointerup', () => { track.onpointermove = null; });
  const el = h('div.row.slider', { role: 'slider', tabindex: '0', 'data-action': action, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(v * 100) }, h('span.name', {}, label), h('span.pick', {}, track, num));
  el.adjust = (d) => set(v + d * 0.05);
  return el;
}
