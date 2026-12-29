// Keyboard + gamepad. Produces race input {throttle,brake,steer,nitro,handbrake} and discrete UI actions.
export const DEFAULT_KEYS = {
  throttle: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  nitro: ['Space'], handbrake: ['ShiftLeft', 'ShiftRight'], camera: ['KeyC'],
  interact: ['KeyE'], map: ['KeyM'], recover: ['KeyR'], radio: ['KeyN'], photo: ['KeyF'], taxi: ['KeyT'], horn: ['KeyH'],
};
// Only live in free roam; races ignore them.
export const ROAM_KEYS = ['interact', 'map', 'recover', 'radio', 'photo', 'taxi', 'horn'];
export const KEY_LABELS = { throttle: 'Accelerate', brake: 'Brake', left: 'Steer left', right: 'Steer right', nitro: 'Nitro', handbrake: 'Handbrake', camera: 'Change camera',
  interact: 'Start / use', map: 'Map', recover: 'Recover car', radio: 'Next station', photo: 'Photo mode', taxi: 'Taxi shift', horn: 'Horn' };
export const keyName = (c) => c.replace(/^Key|^Digit/, '').replace('Arrow', '').replace('ShiftLeft', 'L Shift').replace('ShiftRight', 'R Shift')
  .replace(/^Up$/, '↑').replace(/^Down$/, '↓').replace(/^Left$/, '←').replace(/^Right$/, '→');

const MENU = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back' };

export class Input {
  constructor() {
    this.keys = structuredClone(DEFAULT_KEYS);
    this.down = new Set();
    this.mode = 'menu';          // 'menu' | 'race' | 'roam' (race controls plus ROAM_KEYS)
    this.look = { x: 0, y: 0, rx: 0, ry: 0, zoom: 0 };   // sticks and shoulder buttons, for the map and photo mode
    this.onAction = () => {};    // up/down/left/right/ok/back in menus; camera/pause in races
    this.onGesture = () => {};
    this.capture = null;         // key rebinding
    this.autoThrottle = false;
    this.steer = 0;
    this.pad = { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false };
    this.padPrev = {}; this.padRepeat = {};
    this.usingPad = false;
    addEventListener('keydown', (e) => this.#key(e));
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('pointerdown', () => { this.#device(false); this.onGesture(); }, true);
  }
  clear() { this.down.clear(); this.steer = 0; this.nitroTap = false; }
  // Setups saved before the handbrake existed: Shift was a second nitro key, so an untouched nitro row gives it up.
  // Whatever the driver bound on purpose stays, and the handbrake takes keys nobody uses.
  static migrate(k) {
    if (!k || k.handbrake) return k;
    const out = { ...k }, list = (a) => (typeof out[a] === 'string' && out[a] ? out[a].split(',') : DEFAULT_KEYS[a]), nitro = list('nitro');
    if (nitro[0] === 'Space') out.nitro = nitro.filter((c) => !c.startsWith('Shift')).join(',');
    const used = new Set(Object.keys(DEFAULT_KEYS).filter((a) => a !== 'handbrake').flatMap(list)), free = DEFAULT_KEYS.handbrake.filter((c) => !used.has(c));
    out.handbrake = free.length ? free.join(',') : ['KeyB', 'KeyX', 'KeyV', 'KeyZ', 'KeyG', 'KeyJ', 'KeyK', 'KeyL'].find((c) => !used.has(c)) || 'ControlLeft';
    return out;
  }
  // Saved as comma lists ("ArrowLeft,KeyA"): the server stores flat strings.
  setKeys(saved) { const k = Input.migrate(saved); this.keys = structuredClone(DEFAULT_KEYS); for (const a in DEFAULT_KEYS) if (typeof k?.[a] === 'string' && k[a]) this.keys[a] = k[a].split(','); }
  static pack(k) { return Object.fromEntries(Object.entries(k).map(([a, l]) => [a, l.join(',')])); }
  setMode(m) { if (m !== this.mode) { this.mode = m; this.clear(); } }
  #device(pad) { this.usingPad = pad; document.body.classList.toggle('pad', pad); }
  #key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    this.#device(false);
    this.onGesture();
    if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code === 'Escape' ? null : e.code); return; }
    if (this.mode !== 'menu') {
      if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); if (!e.repeat) this.onAction('pause'); return; }
      if (Object.values(this.keys).some((l) => l.includes(e.code))) e.preventDefault();
      if (!e.repeat && this.keys.camera.includes(e.code)) this.onAction('camera');
      if (this.mode === 'roam' && !e.repeat) { const a = ROAM_KEYS.find((k) => this.keys[k].includes(e.code)); if (a) { this.onAction(a); if (this.mode !== 'roam') return; } }
      this.down.add(e.code);
      if (!e.repeat && this.keys.nitro.includes(e.code)) this.nitroTap = true;   // a tap shorter than a frame still counts
      return;
    }
    const typing = e.target.matches?.('input[type=text]');
    if (typing && !['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.code)) return;
    this.down.add(e.code);   // the map pans while an arrow is held
    const a = MENU[e.code];
    if (!a) return;
    e.preventDefault();
    if (e.repeat && (a === 'ok' || a === 'back')) return;
    this.onAction(a);
  }
  held(a) { return this.keys[a].some((k) => this.down.has(k)); }

  // Call once per frame.
  poll(dt) {
    const pads = [...(navigator.getGamepads?.() || [])].filter((g) => g && g.connected);
    const gp = pads.find((g) => g.mapping === 'standard') || pads[0];
    if (gp) this.#pad(gp, dt); else { this.pad = { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false }; this.look = { x: 0, y: 0, rx: 0, ry: 0, zoom: 0 }; }
    // Digital keys ramp so a tap is a nudge and a hold is full lock.
    const target = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    const rate = target === 0 ? 9 : Math.sign(target) !== Math.sign(this.steer) && this.steer ? 12 : 6.5;
    const step = rate * dt;
    this.steer += Math.max(-step, Math.min(step, target - this.steer));
  }
  #pad(gp, dt) {
    const b = (i) => gp.buttons[i]?.value || (gp.buttons[i]?.pressed ? 1 : 0);
    const ax = (i) => { const v = gp.axes[i] || 0; const m = Math.abs(v); return m < 0.14 ? 0 : Math.sign(v) * (m - 0.14) / 0.86; };
    const dx = b(15) - b(14);
    const s = ax(0);
    this.pad = { throttle: Math.max(b(7), b(5)), brake: this.mode === 'roam' ? b(6) : Math.max(b(6), b(4)), steer: dx || Math.sign(s) * Math.pow(Math.abs(s), 1.4), nitro: b(0) > 0.5 || (b(2) > 0.5 && this.mode !== 'roam'), handbrake: b(1) > 0.5 };
    this.look = { x: s || dx, y: ax(1) || b(13) - b(12), rx: ax(2), ry: ax(3), zoom: b(5) - b(4) };
    const st = {
      up: b(12) > 0.5 || ax(1) < -0.55, down: b(13) > 0.5 || ax(1) > 0.55, left: b(14) > 0.5 || s < -0.55, right: b(15) > 0.5 || s > 0.55,
      ok: b(0) > 0.5, back: b(1) > 0.5, pause: b(9) > 0.5, camera: b(3) > 0.5,
      alt: b(2) > 0.5, lb: b(4) > 0.5, view: b(8) > 0.5, ls: b(10) > 0.5, rs: b(11) > 0.5, dup: b(12) > 0.5, ddown: b(13) > 0.5,
    };
    for (const k in st) {
      const was = this.padPrev[k];
      if (st[k] && !was) { this.#device(true); this.onGesture(); this.padRepeat[k] = 0.38; this.#padAction(k); }
      else if (st[k] && ['up', 'down', 'left', 'right'].includes(k) && this.mode === 'menu') {
        this.padRepeat[k] -= dt;
        if (this.padRepeat[k] <= 0) { this.padRepeat[k] = 0.11; this.#padAction(k); }
      }
      this.padPrev[k] = st[k];
    }
  }
  #padAction(k) {
    if (this.capture) { if (k === 'back') { const c = this.capture; this.capture = null; c(null); } return; }
    if (this.mode === 'roam') { const a = { pause: 'pause', camera: 'camera', alt: 'interact', view: 'map', rs: 'photo', ls: 'taxi', dup: 'recover', ddown: 'radio', lb: 'horn' }[k]; if (a) this.onAction(a); return; }
    if (['lb', 'view', 'ls', 'rs', 'dup', 'ddown'].includes(k)) { if (this.mode === 'menu' && k === 'view') this.onAction('view'); return; }
    if (this.mode === 'race') { if (k === 'pause' || k === 'camera') this.onAction(k); }
    else if (k === 'pause') this.onAction('start');
    else if (k !== 'camera') this.onAction(k);
  }
  read() {
    const p = this.pad;
    const brake = Math.max(this.held('brake') ? 1 : 0, p.brake);
    const throttle = Math.max(this.held('throttle') ? 1 : 0, p.throttle, this.autoThrottle && brake < 0.1 ? 1 : 0);
    const tap = this.nitroTap; this.nitroTap = false;
    return { throttle, brake, steer: Math.abs(p.steer) > Math.abs(this.steer) ? p.steer : this.steer, nitro: tap || this.held('nitro') || p.nitro, handbrake: this.held('handbrake') || p.handbrake };
  }
}
