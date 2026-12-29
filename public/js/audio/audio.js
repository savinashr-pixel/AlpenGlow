// All sound is synthesised. Nothing is created until the first user gesture (unlock()).
import { Music } from './music.js';
import { MAX_SPEED } from '/shared/limits.js';

const GEARS = [0, 0.16, 0.31, 0.48, 0.67, 0.86, 1.3];

export class AudioEngine {
  constructor() { this.ctx = null; this.vol = { master: 0.8, music: 0.6, sfx: 0.85 }; this.want = 'menu'; this.hidden = false; this.paused = false; this.coinN = 0; this.coinT = -9; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !this.hidden) this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(comp);
    this.musicBus = c.createGain(); this.musicBus.connect(this.master);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.motor = c.createGain(); this.motor.gain.value = 0; this.motor.connect(this.sfx);
    const nb = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.music = new Music(c, this.musicBus, nb);
    this.#buildMotor();
    this.setVolumes(this.vol);
    c.resume();
    if (this.want) this.music.play(this.want);
  }
  setVolumes(s) {
    this.vol = { master: s.master, music: s.music, sfx: s.sfx };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.master ** 1.5, t, 0.03);
    this.musicBus.gain.setTargetAtTime(s.music ** 1.5 * (this.paused ? 0.8 : 2.2), t, 0.08);
    this.sfx.gain.setTargetAtTime(s.sfx ** 1.5, t, 0.03);
  }
  setHidden(h) { this.hidden = h; if (this.ctx) h ? this.ctx.suspend() : this.ctx.resume(); }
  setPaused(p) { this.paused = p; if (p) this.siren(null); this.setVolumes(this.vol); if (p && this.ctx) this.motor.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04); }
  #play(name) { this.want = name; this.music?.play(name); }
  menu(screen) { if (!['race', 'loading', 'pause', 'results', 'podium', 'taxisummary', 'footballsetup', 'footballresult', 'unlock', 'pursuitsetup', 'pursuitresult'].includes(screen) && !screen.startsWith('roam') && !this.hold) { this.#play('menu'); if (this.music) this.music.intensity = 0.8; } }

  #buildMotor() {
    const c = this.ctx, m = this.m = {};
    m.filter = c.createBiquadFilter(); m.filter.type = 'lowpass'; m.filter.Q.value = 1.2;
    m.gain = c.createGain(); m.gain.gain.value = 0.12;
    const shape = c.createWaveShaper(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 2.4);
    shape.curve = curve;
    m.osc = [['sawtooth', 1, 0.5], ['sawtooth', 1.007, 0.35], ['square', 0.5, 0.4], ['triangle', 2, 0.16]].map(([type, mul, g]) => {
      const o = c.createOscillator(), a = c.createGain(); o.type = type; a.gain.value = g; o.connect(a).connect(shape); o.start(); return { o, mul };
    });
    shape.connect(m.filter).connect(m.gain).connect(this.motor);
    const noise = (type, f, q) => {
      const n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; n.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0;
      n.connect(b).connect(g).connect(this.motor); n.start(0, Math.random()); return { b, g };
    };
    m.wind = noise('bandpass', 700, 0.5); m.skid = noise('bandpass', 1900, 2.5); m.dirt = noise('lowpass', 320, 0.8); m.boost = noise('bandpass', 900, 0.9);
    m.rival = c.createOscillator(); m.rival.type = 'sawtooth'; m.rg = c.createGain(); m.rg.gain.value = 0; m.rp = c.createStereoPanner(); const rf = c.createBiquadFilter(); rf.frequency.value = 700;
    m.rival.connect(rf).connect(m.rg).connect(m.rp).connect(this.motor); m.rival.start();
    this.rpm = 0;
  }
  startRace(def, state) { this.paused = false; this.#play(def.theme); if (this.music) this.music.intensity = 1; this.top = MAX_SPEED; this.setVolumes(this.vol); if (this.ctx) this.motor.gain.setTargetAtTime(1, this.ctx.currentTime, 0.2); void state; }
  // ---------- free roam ----------
  startRoam(mood) { this.paused = false; this.top = MAX_SPEED; this.setVolumes(this.vol); this.radio(mood); if (this.ctx) this.motor.gain.setTargetAtTime(1, this.ctx.currentTime, 0.2); }
  radio(mood) { this.want = mood; if (!this.music) return; if (mood) { this.music.play(mood); this.music.intensity = 1; } else this.music.stop(); }
  // Warden siren: our own three-note rising call with a soft wobble, panned to where the car is. null switches it off.
  siren(at) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    if (!at && !this.sir) return;
    if (!this.sir) {
      const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
      o.type = 'triangle'; o2.type = 'square'; f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.7; g.gain.value = 0;
      const q = c.createGain(); q.gain.value = 0.22; o.connect(f); o2.connect(q).connect(f); f.connect(g).connect(p).connect(this.sfx); o.start(); o2.start(); this.sir = { o, o2, g, p, k: -1 };
    }
    const s = this.sir, step = Math.floor(t * 3.2) % 4, hz = [523, 659, 880, 659][step];
    if (step !== s.k) { s.k = step; s.o.frequency.setTargetAtTime(hz, t, 0.025); s.o2.frequency.setTargetAtTime(hz * 1.006, t, 0.03); }
    s.g.gain.setTargetAtTime(at ? 0.13 * at.gain : 0, t, 0.12); if (at) s.p.pan.setTargetAtTime(at.pan, t, 0.1);
  }
  roamSound(name) {
    if (name === 'horn') [370, 466].forEach((f) => { this.#tone(f, 0.38, { type: 'square', gain: 0.07 }); this.#tone(f * 1.004, 0.38, { type: 'sawtooth', gain: 0.05 }); });
    else if (name === 'splash') this.#burst(1400, 0.7, 0.5, { type: 'lowpass', to: 200 });
    else if (name === 'door' || name === 'board') { this.#burst(300, 0.09, 0.5, { type: 'lowpass' }); this.#tone(95, 0.12, { gain: 0.35, to: 60 }); }
    else if (name === 'cash' || name === 'fare') [784, 1175, 1568].forEach((f, i) => this.#tone(f, 0.2, { type: 'triangle', gain: 0.13, at: i * 0.07 }));
    else if (name === 'chain' || name === 'tip') this.#tone(1318, 0.16, { type: 'triangle', gain: 0.12, to: 1760 });
    else if (name === 'speedtrap') { this.#burst(5000, 0.12, 0.25, { type: 'highpass' }); this.#tone(1760, 0.1, { type: 'square', gain: 0.06, at: 0.05 }); }
    else if (name === 'discover' || name === 'collect') [587, 740, 880, 1175].forEach((f, i) => this.#tone(f, 0.4, { type: 'triangle', gain: 0.11, at: i * 0.09 }));
    else if (name === 'fail' || name === 'lost') { this.#tone(294, 0.25, { type: 'sawtooth', gain: 0.07 }); this.#tone(220, 0.4, { type: 'sawtooth', gain: 0.07, at: 0.18 }); }
    else if (name === 'siren') [523, 659, 880].forEach((f, i) => this.#tone(f, 0.24, { type: 'triangle', gain: 0.13, at: i * 0.16 }));
    else if (name === 'caught') { this.#burst(420, 0.25, 0.35, { type: 'lowpass', to: 120 }); [880, 659, 523].forEach((f, i) => this.#tone(f, 0.26, { type: 'triangle', gain: 0.13, at: 0.08 + i * 0.11 })); }
    else if (name === 'spotted') [0, 0.11].forEach((at) => this.#tone(1245, 0.09, { type: 'square', gain: 0.08, at }));
    else if (name === 'hidden') { this.#tone(440, 0.6, { gain: 0.14, to: 220 }); this.#burst(500, 0.6, 0.1, { type: 'lowpass', to: 150 }); }
    else if (name === 'goal') { [523, 659, 784, 1046].forEach((f, i) => { this.#tone(f, 0.55, { type: 'sawtooth', gain: 0.07, at: i * 0.09 }); this.#tone(f / 2, 0.55, { type: 'triangle', gain: 0.12, at: i * 0.09 }); }); this.#burst(1100, 1.8, 0.22, { q: 0.6, to: 700 }); }
    else if (name === 'concede') { [392, 330, 262].forEach((f, i) => this.#tone(f, 0.4, { type: 'sawtooth', gain: 0.06, at: i * 0.13 })); this.#burst(800, 1.2, 0.12, { q: 0.6, to: 500 }); }
    else if (name === 'whistle' || name === 'kickoff' || name === 'fulltime') (name === 'fulltime' ? [0, 0.32, 0.64] : [0]).forEach((at) => { this.#tone(2300, 0.26, { type: 'square', gain: 0.04, at }); this.#tone(2360, 0.26, { type: 'square', gain: 0.04, at }); });
    else if (name === 'ball' || name === 'touch' || name === 'kick') { this.#tone(150, 0.16, { gain: 0.45, to: 62 }); this.#burst(700, 0.06, 0.22); }
    else if (name === 'bounce') this.#tone(110, 0.12, { gain: 0.25, to: 58 });
    else if (name === 'save') { this.#burst(500, 0.12, 0.4, { type: 'lowpass' }); this.#tone(700, 0.25, { type: 'triangle', gain: 0.12, to: 1050 }); }
    else if (name === 'shutter') { this.#burst(4200, 0.03, 0.4, { type: 'highpass' }); this.#burst(2600, 0.05, 0.35, { type: 'highpass', at: 0.07 }); }
    else if (name === 'gate' || name === 'checkpoint') { this.#tone(988, 0.12, { type: 'triangle', gain: 0.15 }); this.#tone(1480, 0.3, { type: 'triangle', gain: 0.14, at: 0.08 }); }
    else if (name === 'go') { this.#tone(880, 0.5, { type: 'square', gain: 0.12 }); this.#tone(1320, 0.5, { type: 'triangle', gain: 0.1 }); }
    else if (name === 'tick') this.#tone(880, 0.05, { type: 'square', gain: 0.06 });
    else this.ui('ok');
  }
  stopRace(keepMusic) { this.siren(null); if (this.ctx) this.motor.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15); this.paused = false; this.setVolumes(this.vol); if (!keepMusic) this.#play('menu'); }

  update(state, dt, paused) {
    if (!this.ctx || !state || paused) return;
    const me = state.cars.find((c) => c.isPlayer);
    if (!me) return;
    const c = this.ctx, t = c.currentTime, m = this.m, k = 0.045;
    this.motor.gain.setTargetAtTime(me.finished ? 0.45 : 1, t, 0.12);
    const v = Math.max(0, me.speed / this.top);
    let g = 1; while (g < GEARS.length - 1 && v > GEARS[g]) g++;
    const inGear = (v - GEARS[g - 1]) / (GEARS[g] - GEARS[g - 1]);
    let target = 0.28 + 0.62 * Math.min(1, Math.max(0, inGear)) + (g - 1) * 0.02;
    if (state.phase === 'countdown') target = 0.3 + 0.25 * Math.abs(Math.sin(t * 5));
    if (me.airborne) target += 0.15;
    this.rpm += (target - this.rpm) * Math.min(1, dt * 14);
    const f = 40 + this.rpm * 125;
    for (const { o, mul } of m.osc) o.frequency.setTargetAtTime(f * mul, t, 0.02);
    m.filter.frequency.setTargetAtTime(380 + this.rpm * 1500 + (me.nitroActive ? 1400 : 0), t, k);
    m.wind.g.gain.setTargetAtTime(0.12 * v * v, t, k); m.wind.b.frequency.setTargetAtTime(400 + v * 1300, t, k);
    const slip = me.airborne ? 0 : Math.min(1, Math.max(Math.abs(me.drift || 0) * 1.6, me.slip || 0));
    m.skid.g.gain.setTargetAtTime(me.offroad || slip < 0.12 ? 0 : slip * 0.16, t, k); m.skid.b.frequency.setTargetAtTime(1500 + slip * 900, t, k);
    m.dirt.g.gain.setTargetAtTime(me.offroad && !me.airborne ? 0.5 * Math.min(1, v * 2) : 0, t, k);
    m.boost.g.gain.setTargetAtTime(me.nitroActive ? 0.3 : 0, t, me.nitroActive ? 0.03 : 0.2); m.boost.b.frequency.setTargetAtTime(me.nitroActive ? 1500 : 500, t, 0.25);
    // nearest rival passes by in stereo; free roam has no track, so side comes from the heading
    const pan = (o) => (o.d != null && me.d != null ? o.d - me.d : -(o.pos.x - me.pos.x) * Math.cos(me.heading) + (o.pos.z - me.pos.z) * Math.sin(me.heading));
    let near = null, nd = 40;
    for (const o of state.cars) { if (o === me || o.eliminated) continue; const dd = Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z); if (dd < nd) { nd = dd; near = o; } }
    m.rg.gain.setTargetAtTime(near ? 0.1 * (1 - nd / 40) ** 2 : 0, t, 0.08);
    if (near) { m.rival.frequency.setTargetAtTime(60 + near.speed * 1.3, t, 0.06); m.rp.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, pan(near) / 6)), t, 0.06); }
  }

  // ---------- one-shots ----------
  #tone(freq, dur, { type = 'sine', gain = 0.2, to, at = 0, bus } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(bus || this.sfx); o.start(t); o.stop(t + dur + 0.02); o.onended = () => { o.disconnect(); g.disconnect(); };
  }
  #burst(freq, dur, gain, { type = 'bandpass', to, at = 0, q = 1 } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    n.connect(f).connect(g).connect(this.sfx); n.start(t, Math.random()); n.stop(t + dur + 0.02); n.onended = () => { n.disconnect(); f.disconnect(); g.disconnect(); };
  }
  ui(kind) {
    if (kind === 'move') this.#tone(520, 0.05, { type: 'triangle', gain: 0.07 });
    else if (kind === 'back') this.#tone(480, 0.12, { type: 'triangle', gain: 0.12, to: 260 });
    else if (kind === 'deny') { this.#tone(170, 0.1, { type: 'square', gain: 0.07 }); this.#tone(140, 0.14, { type: 'square', gain: 0.07, at: 0.09 }); }
    else if (kind === 'buy') [659, 880, 1175, 1568].forEach((f, i) => this.#tone(f, 0.25, { type: 'triangle', gain: 0.13, at: i * 0.06 }));
    else if (kind === 'star') this.#tone(1320, 0.4, { type: 'triangle', gain: 0.16, to: 1760 });
    else { this.#tone(660, 0.07, { type: 'triangle', gain: 0.12 }); this.#tone(990, 0.12, { type: 'triangle', gain: 0.12, at: 0.045 }); }
  }
  event(e, st, me) {
    const mine = e.carId === me.id;
    if (e.type === 'infected' && !mine && e.by === me.id) { this.#tone(1568, 0.25, { gain: 0.1, to: 2093 }); return; }
    if (e.type === 'countdown') this.#tone(440, 0.22, { type: 'square', gain: 0.13 });
    else if (e.type === 'go') { this.#tone(880, 0.6, { type: 'square', gain: 0.14 }); this.#tone(1320, 0.6, { type: 'triangle', gain: 0.1 }); }
    else if (!mine) { if (e.type === 'eliminated') this.#tone(500, 0.4, { type: 'sawtooth', gain: 0.06, to: 120 }); }
    else if (e.type === 'pickup') {
      const type = e.kind;
      if (type === 'fuel') { this.#tone(300, 0.18, { type: 'sine', gain: 0.25, to: 620 }); this.#tone(620, 0.2, { gain: 0.15, at: 0.1 }); }
      else if (type === 'nitro') [523, 784, 1046].forEach((f, i) => this.#tone(f, 0.18, { type: 'sawtooth', gain: 0.07, at: i * 0.05 }));
      else { this.coinN = this.ctx && this.ctx.currentTime - this.coinT < 0.7 ? Math.min(7, this.coinN + 1) : 0; this.coinT = this.ctx?.currentTime; const f = 988 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][this.coinN] / 12); this.#tone(f, 0.08, { type: 'triangle', gain: 0.13 }); this.#tone(f * 1.5, 0.22, { type: 'triangle', gain: 0.11, at: 0.05 }); }
    } else if (e.type === 'nitro') { this.#burst(400, 0.7, 0.5, { to: 3200 }); this.#tone(70, 0.5, { gain: 0.5, to: 38 }); }
    else if (e.type === 'collision') { const f = Math.min(1, e.intensity ?? 0.6); this.#burst(380, 0.16, 0.25 + 0.3 * f, { type: 'lowpass' }); this.#tone(110, 0.14, { gain: 0.35, to: 50 }); }
    else if (e.type === 'lap') { this.#tone(784, 0.14, { type: 'triangle', gain: 0.14 }); this.#tone(1175, 0.3, { type: 'triangle', gain: 0.14, at: 0.1 }); }
    else if (e.type === 'finalLap') [784, 784, 1175].forEach((f, i) => this.#tone(f, 0.2, { type: 'square', gain: 0.08, at: 0.3 + i * 0.12 }));
    else if (e.type === 'pad') { if (e.on !== false) { this.#tone(420, 0.45, { type: 'sawtooth', gain: 0.06, to: 1260 }); this.#burst(900, 0.4, 0.16, { to: 4200, q: 3 }); } }
    else if (e.type === 'ramp') this.#burst(240, 0.12, 0.4, { type: 'lowpass' });
    else if (e.type === 'stunt') { if (e.clean === false) { this.#burst(240, 0.35, 0.5, { type: 'lowpass', to: 90 }); this.#tone(196, 0.3, { type: 'sawtooth', gain: 0.06, to: 130 }); } else (e.kind === 'roll' ? [587, 740, 880, 1175, 1480] : [587, 880, 1175]).forEach((f, i) => this.#tone(f, 0.24, { type: 'triangle', gain: 0.13, at: i * 0.055 })); }
    else if (e.type === 'infected') { [2093, 1864, 1568, 1245].forEach((f, i) => this.#tone(f, 0.5, { gain: 0.08, at: i * 0.05 })); this.#burst(6500, 0.5, 0.2, { type: 'highpass' }); }
    else if (e.type === 'handover') [523, 784, 1046].forEach((f, i) => this.#tone(f, 0.22, { type: 'square', gain: 0.07, at: i * 0.08 }));
    else if (e.type === 'checkpoint') { this.#tone(988, 0.12, { type: 'triangle', gain: 0.15 }); this.#tone(1480, 0.3, { type: 'triangle', gain: 0.14, at: 0.08 }); }
    else if (e.type === 'timeUp') [0, 0.16, 0.32].forEach((at) => this.#tone(392, 0.13, { type: 'square', gain: 0.09, at }));
    else if (e.type === 'shieldUsed') { this.#tone(1400, 0.5, { gain: 0.14, to: 700 }); this.#tone(2110, 0.35, { gain: 0.07 }); }
    else if (e.type === 'driftBoost' || e.type === 'perfectStart') { this.#burst(700, 0.35, 0.22, { to: 2600 }); this.#tone(620, 0.3, { type: 'triangle', gain: 0.12, to: 1240 }); }
    else if (e.type === 'land') this.#burst(160, 0.2, 0.3 + 0.4 * (e.intensity || 0), { type: 'lowpass' });
    else if (e.type === 'overtake') this.#burst(1400, 0.25, 0.12, { to: 500 });
    else if (e.type === 'fuelLow') [0, 0.18].forEach((at) => this.#tone(330, 0.12, { type: 'square', gain: 0.09, at }));
  }
  thunder() { const at = 0.25 + Math.random() * 0.8; this.#burst(900, 0.35, 0.3, { type: 'lowpass', to: 160, at }); this.#burst(210, 2.6, 0.75, { type: 'lowpass', to: 45, at: at + 0.08 }); }
  finish(me) {
    const win = me.place <= 3 && !me.eliminated;
    (win ? [523, 659, 784, 1046, 1318] : [523, 494, 440, 392]).forEach((f, i) => { this.#tone(f, 0.5, { type: 'sawtooth', gain: 0.06, at: i * 0.12 }); this.#tone(f / 2, 0.5, { type: 'triangle', gain: 0.12, at: i * 0.12 }); });
  }
}
