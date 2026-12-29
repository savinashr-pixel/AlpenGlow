// Original generative music: each mood is a small recipe (tempo, scale, chords, patterns, timbres), and the
// sequencer improvises phrases from it with a seeded generator, so every region has its own tune and it never loops stale.
const MODES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10], phryg: [0, 1, 4, 5, 7, 8, 10] };
// chords are scale degrees, one per bar; kick/snare/hat are 16-step strings
export const MOODS = {
  menu:    { bpm: 104, root: 45, mode: 'lydian', chords: [0, 4, 1, 5], kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', arp: 'up', lead: 'bell', bass: 'long', density: 0.35 },
  alps:    { bpm: 138, root: 45, mode: 'major', chords: [0, 4, 5, 3], kick: 'x...x...x...x...', snare: '....x.......x..x', hat: '..x...x...x...x.', arp: 'updown', lead: 'saw', bass: 'gallop', density: 0.6 },
  glacier: { bpm: 126, root: 42, mode: 'dorian', chords: [0, 3, 6, 4], kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', arp: 'up', lead: 'glass', bass: 'off', density: 0.45 },
  meadow:  { bpm: 132, root: 43, mode: 'major', chords: [0, 3, 0, 4], kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', arp: 'updown', lead: 'square', bass: 'bounce', density: 0.6 },
  fjord:   { bpm: 124, root: 40, mode: 'dorian', chords: [0, 6, 3, 4], kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: '..x...x...x...x.', arp: 'down', lead: 'saw', bass: 'long', density: 0.45 },
  aurora:  { bpm: 118, root: 44, mode: 'lydian', chords: [0, 1, 5, 4], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xx', arp: 'up', lead: 'glass', bass: 'off', density: 0.4 },
  volcano: { bpm: 150, root: 40, mode: 'phryg', chords: [0, 1, 0, 5], kick: 'x..x..x.x.x...x.', snare: '....x.......x.xx', hat: 'xxxxxxxxxxxxxxxx', arp: 'down', lead: 'saw', bass: 'gallop', density: 0.65 },
  canyon:  { bpm: 134, root: 38, mode: 'mixo', chords: [0, 6, 3, 0], kick: 'x...x..xx...x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', arp: 'updown', lead: 'pluck', bass: 'bounce', density: 0.55 },
  coast:   { bpm: 128, root: 47, mode: 'major', chords: [3, 4, 2, 5], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', arp: 'updown', lead: 'pluck', bass: 'off', density: 0.6 },
  blossom: { bpm: 130, root: 46, mode: 'major', chords: [3, 4, 5, 0], kick: 'x.....x.x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', arp: 'up', lead: 'bell', bass: 'bounce', density: 0.65, penta: true },
  city:    { bpm: 122, root: 41, mode: 'minor', chords: [0, 5, 2, 6], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..xx..xx..xx..xx', arp: 'up', lead: 'square', bass: 'off', density: 0.5 },
  jungle:  { bpm: 144, root: 39, mode: 'dorian', chords: [0, 3, 0, 6], kick: 'x..x....x.x..x..', snare: '....x..x....x...', hat: 'xxx.xxx.xxx.xxx.', arp: 'down', lead: 'pluck', bass: 'gallop', density: 0.55 },
  summit:  { bpm: 128, root: 43, mode: 'lydian', chords: [0, 1, 4, 5], kick: 'x...x...x...x...', snare: '....x.......x..x', hat: '..x...x...x...x.', arp: 'up', lead: 'saw', bass: 'long', density: 0.5 },
  icefall: { bpm: 136, root: 41, mode: 'dorian', chords: [0, 2, 6, 3], kick: 'x..x....x..x....', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', arp: 'down', lead: 'glass', bass: 'off', density: 0.55 },
  floe:    { bpm: 112, root: 46, mode: 'minor', chords: [0, 5, 6, 2], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xx', arp: 'updown', lead: 'bell', bass: 'long', density: 0.4 },
  dam:     { bpm: 130, root: 40, mode: 'mixo', chords: [0, 3, 6, 3], kick: 'x...x.x.x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', arp: 'up', lead: 'square', bass: 'bounce', density: 0.55 },
  stormpeak: { bpm: 152, root: 38, mode: 'minor', chords: [0, 6, 5, 6], kick: 'x..x..x.x..x..x.', snare: '....x.......x.x.', hat: 'xxxxxxxxxxxxxxxx', arp: 'down', lead: 'saw', bass: 'gallop', density: 0.6 },
  geyser:  { bpm: 126, root: 44, mode: 'mixo', chords: [0, 4, 3, 0], kick: 'x.....x.x.....x.', snare: '....x.......x...', hat: '..xx..xx..xx..xx', arp: 'updown', lead: 'pluck', bass: 'bounce', density: 0.5 },
  polder:  { bpm: 134, root: 48, mode: 'major', chords: [0, 5, 3, 4], kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', arp: 'updown', lead: 'square', bass: 'bounce', density: 0.65, penta: true },
  glow:    { bpm: 114, root: 42, mode: 'lydian', chords: [0, 2, 5, 1], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x..xx...x..xx.', arp: 'up', lead: 'glass', bass: 'off', density: 0.45 },
  quarry:  { bpm: 140, root: 45, mode: 'dorian', chords: [0, 3, 4, 6], kick: 'x...x..xx...x..x', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', arp: 'down', lead: 'saw', bass: 'gallop', density: 0.5 },
  dunes:   { bpm: 120, root: 40, mode: 'phryg', chords: [0, 1, 4, 0], kick: 'x..x..x.x..x..x.', snare: '....x..x....x...', hat: '..x...x...x...x.', arp: 'updown', lead: 'pluck', bass: 'long', density: 0.5 },
  keys:    { bpm: 118, root: 47, mode: 'major', chords: [0, 3, 1, 4], kick: 'x.....x.x.....x.', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', arp: 'up', lead: 'pluck', bass: 'off', density: 0.6 },
  savanna: { bpm: 138, root: 43, mode: 'mixo', chords: [0, 0, 6, 3], kick: 'x..x..x...x.x...', snare: '....x..x....x...', hat: 'xxx.xxx.xxx.xxx.', arp: 'updown', lead: 'bell', bass: 'gallop', density: 0.55, penta: true },
  salt:    { bpm: 116, root: 45, mode: 'lydian', chords: [0, 4, 1, 1], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', arp: 'updown', lead: 'glass', bass: 'long', density: 0.4 },
};
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const LEADS = { saw: ['sawtooth', 2600, 0.16, 0.11], square: ['square', 2200, 0.13, 0.07], bell: ['sine', 9000, 0.5, 0.16], glass: ['triangle', 7000, 0.7, 0.17], pluck: ['triangle', 3200, 0.12, 0.2] };

export class Music {
  constructor(ctx, out, noise) {
    this.ctx = ctx; this.noise = noise;
    this.duck = ctx.createGain(); this.duck.connect(out);
    this.dry = ctx.createGain(); this.dry.connect(out);
    this.verb = ctx.createConvolver();
    const len = ctx.sampleRate * 1.8, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    this.verb.buffer = buf;
    this.send = ctx.createGain(); this.send.gain.value = 0.28; this.send.connect(this.verb); this.verb.connect(this.duck);
    this.mood = null; this.intensity = 1;
  }
  play(name) {
    if (this.name === name && this.timer) return;
    this.stop();
    this.name = name; this.mood = MOODS[name] || MOODS.alps;
    this.seed = [...name].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7);
    this.step = 0; this.next = this.ctx.currentTime + 0.08; this.motif = null; this.lastDeg = 7;
    this.timer = setInterval(() => this.#pump(), 40);
  }
  stop() { clearInterval(this.timer); this.timer = null; this.name = null; }
  #rnd() { this.seed = (this.seed + 0x6d2b79f5) | 0; let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  #pump() {
    if (this.ctx.state !== 'running') return;
    if (this.next < this.ctx.currentTime - 0.3) this.next = this.ctx.currentTime + 0.05;   // came back from a stall
    while (this.next < this.ctx.currentTime + 0.18) {
      this.#tick(this.step, this.next);
      this.step++; this.next += 60 / this.mood.bpm / 4;
    }
  }
  #note(deg, oct = 0) { const s = MODES[this.mood.mode]; const o = Math.floor(deg / 7); return this.mood.root + 12 * (o + oct) + s[((deg % 7) + 7) % 7]; }
  #tick(step, t) {
    const m = this.mood, i = step % 16, bar = Math.floor(step / 16), sec = Math.floor(bar / 8) % 4;
    const chord = m.chords[bar % m.chords.length];
    const spb = 60 / m.bpm / 4, full = this.intensity;
    // Sections: intro, main, break, main. The break thins the drums so the return lands.
    const brk = sec === 2 && bar % 8 < 4, intro = bar < 2;
    if (m.kick[i] === 'x' && !(brk && i !== 0)) this.#kick(t);
    if (m.snare[i] === 'x' && !intro && !brk) this.#hit(t, 1700, 0.13, 0.2 * full, 'bandpass');
    if (bar % 8 === 7 && i >= 12 && !intro) this.#hit(t, 1200 + i * 90, 0.08, 0.12 * full, 'bandpass');
    if (m.hat[i] === 'x' && !intro) this.#hit(t, 8500, i % 4 === 2 ? 0.07 : 0.03, 0.07 * full, 'highpass');
    if (i === 0) this.#pad([chord, chord + 2, chord + 4, chord + 6].map((d) => this.#note(d, 1)), t, spb * 16);
    const bass = { long: i % 8 === 0 ? 7 : 0, off: i % 4 === 2 ? 2 : 0, gallop: i % 4 !== 1 ? 1.2 : 0, bounce: [0, 3, 6, 8, 11, 14].includes(i) ? 2 : 0 }[m.bass];
    if (bass) this.#synth('sawtooth', this.#note(chord, i % 8 === 6 ? 0 : -1), t, spb * bass, 0.2, 420, this.duck, 0.35);
    // arpeggio
    if (i % 2 === 0 && (!intro || bar === 1)) {
      const k = (step / 2) % 8, seq = { up: [0, 2, 4, 6, 7, 6, 4, 2], down: [7, 6, 4, 2, 0, 2, 4, 6], updown: [0, 4, 2, 7, 4, 9, 7, 4] }[m.arp];
      this.#synth('triangle', this.#note(chord + seq[k], 2), t, spb * 1.3, 0.055, 3000, this.duck, 0.5, true);
    }
    // lead: a two-bar motif, answered by variations
    if (i === 0 && bar % 2 === 0) this.#compose(bar);
    if (!intro && sec !== 0 || (sec === 0 && bar >= 4)) {
      const n = this.motif?.[step % 32];
      if (n) {
        const [type, cut, dec, gain] = LEADS[m.lead];
        const d = m.penta ? n.deg + ({ 3: 1, 6: 1 }[((n.deg % 7) + 7) % 7] || 0) : n.deg;
        this.#synth(type, this.#note(d, 2), t, Math.max(dec, spb * n.len * 0.9), gain * (brk ? 0.7 : 1), cut, this.duck, 0.2, true);
        if (m.lead === 'bell') this.#synth('sine', this.#note(d, 3) + 7, t, 0.12, gain * 0.2, 9000, this.duck, 0.2, true);
      }
    }
  }
  #compose(bar) {
    if (this.motif && bar % 8 === 2) return;                 // repeat the call once before answering it
    const m = this.mood, out = {};
    let deg = this.lastDeg, i = 0;
    const lens = [2, 2, 3, 3, 4, 4, 6];
    while (i < 30) {
      const chord = m.chords[(bar + (i > 15 ? 1 : 0)) % m.chords.length], strong = i % 8 === 0;
      const len = lens[Math.floor(this.#rnd() * lens.length)];
      if (strong || this.#rnd() < m.density + 0.2) {
        deg += [-2, -1, -1, 1, 1, 2, 0, 3][Math.floor(this.#rnd() * 8)];
        if (strong) { const tones = [chord, chord + 2, chord + 4, chord + 7, chord + 9]; deg = tones.reduce((a, b) => (Math.abs(b - deg) < Math.abs(a - deg) ? b : a)); }
        deg = Math.max(2, Math.min(12, deg));
        out[i] = { deg, len };
      }
      i += len;
    }
    this.lastDeg = deg; this.motif = out;
  }
  #synth(type, midi, t, dur, gain, cut, out, q = 0.3, wet = false) {
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = type; o.frequency.value = hz(midi); o.detune.value = (Math.random() - 0.5) * 8;
    f.type = 'lowpass'; f.Q.value = q * 6; f.frequency.setValueAtTime(cut * 2, t); f.frequency.exponentialRampToValueAtTime(cut * 0.6, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.05);
    o.connect(f).connect(g).connect(out); if (wet) g.connect(this.send);
    o.start(t); o.stop(t + dur + 0.08);
    o.onended = () => { o.disconnect(); f.disconnect(); g.disconnect(); };
  }
  #pad(notes, t, dur) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(), os = [];
    f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1300, t + dur * 0.6); f.frequency.linearRampToValueAtTime(600, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035, t + 0.25); g.gain.setValueAtTime(0.035, t + dur - 0.15); g.gain.linearRampToValueAtTime(0, t + dur + 0.25);
    for (const n of notes) for (const d of [-7, 7]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + 0.3); os.push(o); }
    f.connect(g); g.connect(this.duck); g.connect(this.send);
    os[0].onended = () => { os.forEach((o) => o.disconnect()); f.disconnect(); g.disconnect(); };
  }
  #kick(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(g).connect(this.dry); o.start(t); o.stop(t + 0.26); o.onended = () => { o.disconnect(); g.disconnect(); };
    this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.5, t); this.duck.gain.linearRampToValueAtTime(1, t + 0.2);
  }
  #hit(t, freq, dur, gain, type) {
    const c = this.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    n.connect(f).connect(g).connect(this.dry); n.start(t, Math.random()); n.stop(t + dur + 0.02); n.onended = () => { n.disconnect(); f.disconnect(); g.disconnect(); };
  }
}
