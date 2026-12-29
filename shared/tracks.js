// ALPENGLOW GP track definitions. Pure data plus small pure helpers: runs in Node and the browser.
// All places are invented. Each circuit is drawn as a handful of [x, z, y] handles (metres, Y up) which
// smoothLoop() turns into an evenly spaced, curvature-friendly closed loop.
//
// Fields beyond the contract, all optional for consumers:
//   features: [{ type:'tunnel'|'bridge'|'cave'|'canyon', from:0..1, to:0..1, style }]   (fractions of the lap)
//   landmark: short text naming the thing to look out for
//   bank:     radians; positive leans the road into a RIGHT turn (right edge lower)
//   lane      (pickups, pads, ramps): d = lane * (width / 2 - 1.6), to the centre of the thing
//   pads:     [{ t, lane, length, width }]  t = where the pad starts; it runs `length` metres along the lap. Fills nitro.
//   ramps:    [{ t, lane, width, length, height, twist }]  t = foot of the ramp, the lip is `length` metres on.
//             Surface height = height * u^1.6. twist +-1 also tilts it about its centre line (0.45 * u^2 rad, + drops the right side).
//   shortcuts:[{ id, from, to, side, width, length, saves, points:[{x,y,z}], surface, hint }]  side + is right.
//             The end points lie on the road, 2 m inside its edge; the path leaves and rejoins almost parallel to the road.

const SPACING = 20;

function catmull(p0, p1, p2, p3, t) {
  // centripetal Catmull-Rom on [x,z,y]
  const kn = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
  const t0 = 0, t1 = t0 + kn(p0, p1), t2 = t1 + kn(p1, p2), t3 = t2 + kn(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const mix = (a, b, ta, tb) => a.map((v, i) => (v * (tb - u) + b[i] * (u - ta)) / (tb - ta));
  const a1 = mix(p0, p1, t0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, t0, t2), b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

// crests: lap fractions where a short 4.7 m hump throws the cars into the air. Keep about 130 m of clear, level road after each.
// flip: mirrors the plan, so the lap turns left overall instead of right.
function smoothLoop(raw, { bank = 0.16, crests = [], flip = false } = {}) {
  if (flip) raw = raw.map(([x, z, y]) => [x, -z, y]);
  const n = raw.length, dense = [];
  for (let i = 0; i < n; i++) {
    const p = [raw[(i + n - 1) % n], raw[i], raw[(i + 1) % n], raw[(i + 2) % n]];
    for (let k = 0; k < 40; k++) dense.push(catmull(p[0], p[1], p[2], p[3], k / 40));
  }
  const cum = [0];
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i], b = dense[(i + 1) % dense.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const total = cum[dense.length], count = Math.round(total / SPACING);
  let pts = [], j = 0;
  for (let i = 0; i < count; i++) {
    const s = (i / count) * total;
    while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j]), a = dense[j], b = dense[(j + 1) % dense.length];
    pts.push([0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * f));
  }
  // relax: takes the kinks out of the plan and rounds crests and dips
  const relax = (idx, times) => {
    for (let r = 0; r < times; r++) {
      pts = pts.map((p, i) => {
        const a = pts[(i + count - 1) % count], b = pts[(i + 1) % count], q = p.slice();
        for (const k of idx) q[k] = p[k] * 0.5 + (a[k] + b[k]) * 0.25;
        return q;
      });
    }
  };
  relax([0, 1], 3);
  relax([2], 10);
  for (const t of crests) pts.forEach((p, i) => {
    let o = Math.abs(i / count - t); o = Math.min(o, 1 - o) * total;
    p[2] += 4.7 * Math.exp(-((o / 26.9) ** 2));
  });
  const turn = pts.map((p, i) => {
    const a = pts[(i + count - 1) % count], b = pts[(i + 1) % count];
    const h1 = Math.atan2(p[0] - a[0], p[1] - a[1]), h2 = Math.atan2(b[0] - p[0], b[1] - p[1]);
    return -Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) / SPACING; // + is right
  });
  const r2 = (v) => Math.round(v * 100) / 100;
  return pts.map((p, i) => {
    let k = 0;
    for (let o = -2; o <= 2; o++) k += turn[(i + o + count) % count] / 5;
    const b = Math.max(-bank, Math.min(bank, k * 9 * (bank / 0.16)));
    return { x: r2(p[0]), y: r2(p[2]), z: r2(p[1]), bank: Math.round(b * 1000) / 1000 };
  });
}

// Coin lines that drift across the lanes, plus fuel where a driver can plan for it.
function layPickups(seed, { groups = 9, perGroup = 6, fuel = 3, step = 0.0045 } = {}) {
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [], r = (v) => Math.round(v * 10000) / 10000;
  for (let g = 0; g < groups; g++) {
    const t0 = 0.05 + (g / groups) * 0.9, lane = rnd() * 1.2 - 0.6, drift = (rnd() - 0.5) * 0.9;
    for (let i = 0; i < perGroup; i++) {
      const l = lane + drift * (i / (perGroup - 1));
      out.push({ t: r(t0 + i * step), lane: r(Math.max(-0.75, Math.min(0.75, l))), type: 'coin' });
    }
  }
  for (let i = 0; i < fuel; i++) out.push({ t: r((i + 0.62) / fuel - 0.02), lane: r([-0.55, 0.1, 0.55][(i + (seed % 3)) % 3]), type: 'fuel' });
  return out.sort((p, q) => p.t - q.t);
}

// ---- extras: pads, ramps and shortcuts, worked out from a few chosen numbers
const hyp = Math.hypot, round = (v, k = 100) => Math.round(v * k) / k;
// a point on the raw loop: position, heading, bank
function onLoop(points, t) {
  const n = points.length, u = (((t % 1) + 1) % 1) * n, i = Math.floor(u) % n, f = u - Math.floor(u), a = points[i], b = points[(i + 1) % n], z = points[(i + n - 1) % n], c = points[(i + 2) % n], m = (k) => a[k] + (b[k] - a[k]) * f;
  const tx = (b.x - z.x) * (1 - f) + (c.x - a.x) * f, tz = (b.z - z.z) * (1 - f) + (c.z - a.z) * f, l = hyp(tx, tz);
  return { x: m('x'), y: m('y'), z: m('z'), bank: m('bank'), tx: tx / l, tz: tz / l, grade: ((b.y - z.y) * (1 - f) + (c.y - a.y) * f) / l };
}
const loopLength = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + hyp(b.x - a.x, b.y - a.y, b.z - a.z); }, 0);

// A path that leaves the road at `from`, cuts the bend and rejoins at `to`.
export function cutShortcut(points, roadWidth, { id, from, to, side, width = 8.5, surface, hint, lean = 0.24, pull = 0.36 }) {
  const end = (t, s) => { const q = onLoop(points, t), d = side * (roadWidth / 2 - 2), rx = -q.tz, rz = q.tx, c = Math.cos(lean), k = Math.sin(lean) * side * s;
    return { x: q.x + rx * d, z: q.z + rz * d, y: q.y - Math.sin(q.bank) * d, hx: q.tx * c + rx * k, hz: q.tz * c + rz * k, g: q.grade }; };
  const a = end(from, 1), b = end(to, -1), gap = hyp(b.x - a.x, b.z - a.z), h = gap * pull, dense = [];
  for (let i = 0; i <= 200; i++) {
    const t = i / 200, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    dense.push([w[0] * a.x + w[1] * (a.x + a.hx * h) + w[2] * (b.x - b.hx * h) + w[3] * b.x, w[0] * a.y + w[1] * (a.y + a.g * h) + w[2] * (b.y - b.g * h) + w[3] * b.y, w[0] * a.z + w[1] * (a.z + a.hz * h) + w[2] * (b.z - b.hz * h) + w[3] * b.z]);
  }
  const cum = [0]; for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + hyp(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1], dense[i][2] - dense[i - 1][2]));
  const len = cum[200], n = Math.max(6, Math.round(len / 10)), out = [];
  for (let k = 0, j = 0; k <= n; k++) { const s = (k / n) * len; while (j < 199 && cum[j + 1] < s) j++; const f = Math.min(1, (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j])), p = dense[j], q = dense[j + 1]; out.push({ x: round(p[0] + (q[0] - p[0]) * f), y: round(p[1] + (q[1] - p[1]) * f), z: round(p[2] + (q[2] - p[2]) * f) }); }
  return { id, from, to, side, width, length: round(len, 10), saves: round((to - from) * loopLength(points) - len, 10), points: out, surface, hint };
}

const RAMP = { 0: { width: 5.6, length: 13, height: 1.9 }, 1: { width: 5.2, length: 15, height: 2.3 } };
// Pads: a repeating mix of lengths. Long ones go where the road is straight, short ones sit close to the edge in the bends.
const MIX = [25, 12, 50, 14, 20, 12, 35, 16, 12, 50, 14, 25, 12];
function layPads(points, features, ramps, seed) {
  const L = loopLength(points), count = Math.max(9, Math.min(13, Math.round(L / 245))), out = [];
  const bend = (t) => { const a = onLoop(points, t - 8 / L), b = onLoop(points, t + 8 / L); return (a.tx * b.tz - a.tz * b.tx) / 16; }; // + turns right
  const taken = ramps.map((r) => [r.t * L - 45, r.t * L + 150]);
  for (let i = 0; i < count; i++) {
    const len = MIX[(i + seed) % MIX.length], mid = ((i + 0.62) / count) * L; let best = null;
    for (let o = -70; o <= 70; o += 10) {
      const s = mid + o; if (s < 90 || s + len > L - 60) continue;
      if (taken.some(([a, b]) => s + len > a && s < b)) continue;
      let k = 0, sum = 0; for (let e = 0; e <= 4; e++) { const c = bend((s + (len * e) / 4) / L); sum += c / 5; k = Math.max(k, Math.abs(c)); }
      const v = len >= 25 ? k * 900 + Math.abs(o) * 0.02 : Math.abs(k - 0.007) * 500 + Math.abs(o) * 0.02; if (!best || v < best.v) best = { v, s, k: sum };
    }
    if (!best) continue;
    const j = (i * 7 + seed) % 5, lane = len >= 25 ? [0.55, -0.5, 0, 0.4, -0.65][j] : Math.abs(best.k) > 0.003 ? Math.sign(best.k) * (i % 2 ? 0.88 : -0.86) : [0.8, -0.2, -0.85, 0.3, 0.1][j];
    out.push({ t: round(best.s / L, 1e5), lane, length: len, width: len >= 25 ? 3.6 : 3.2 });
  }
  return out;
}

// ramps: [t, lane, twist]; cuts: [from, to, side, surface, hint]
function extras(def, { ramps, cuts, seed = def.id.length }) {
  def.ramps = ramps.map(([t, lane, twist = 0]) => ({ t, lane, ...RAMP[Math.abs(twist)], twist }));
  def.pads = layPads(def.points, def.features, def.ramps, seed);
  def.shortcuts = cuts.map(([from, to, side, surface, hint, o], i) => cutShortcut(def.points, def.width, { id: `${def.id}-cut${i + 1}`, from, to, side, surface, hint, ...o }));
}

export const TRACKS = [
  {
    id: 'alpine-pass', name: 'Rosenhorn Pass', region: 'High Alps', theme: 'alps',
    blurb: 'Climb the hairpins out of the village, dive through the summit tunnel and cross the stone viaduct while the peaks burn pink.',
    landmark: 'The Rosenhorn at last light', difficulty: 3, laps: 3, width: 16, weather: 'clear', timeOfDay: 'sunset',
    points: smoothLoop([
      [-230, 0, 0], [-60, 0, 0], [140, 0, 3], [340, 0, 9], [490, 0, 15], [534, 16, 17], [552, 57, 19], [534, 98, 21], [490, 114, 23],
      [360, 116, 29], [240, 118, 34], [194, 134, 36], [175, 173, 38], [194, 212, 40], [240, 228, 42], [370, 230, 48], [490, 230, 53], [536, 246, 55], [554, 288, 57], [536, 330, 59], [490, 346, 61],
      [340, 354, 65], [170, 368, 67], [0, 390, 67], [-170, 396, 63], [-330, 350, 54], [-440, 250, 41], [-484, 120, 25], [-456, 36, 12], [-370, 4, 4],
    ], { crests: [0.045] }),
    features: [{ type: 'tunnel', from: 0.585, to: 0.65, style: 'stone' }, { type: 'bridge', from: 0.675, to: 0.765, style: 'viaduct' }],
    pickups: layPickups(11),
    palette: { sky: ['#2b2a6b', '#c65a8e', '#ffb27a'], fog: '#e08f8d', ground: '#5d8a4e', groundAlt: '#486f49', road: '#5d5674', roadAlt: '#665f7e', edge: '#fff3e6', sun: '#ffb070', accent: '#ff5a4f' },
  },
  {
    id: 'glacier-run', name: 'Blue Serac Run', region: 'Hvalis Glacier', theme: 'glacier',
    blurb: 'A road cut into living ice. Skirt the crevasses, thread the seracs and hold your line through the blue cave.',
    landmark: 'The ice cave under the tongue', difficulty: 4, laps: 3, width: 17, weather: 'snow', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 6], [170, 10, 6], [350, -30, 10], [520, 30, 20], [610, 170, 30], [540, 310, 38], [390, 330, 42], [270, 260, 42],
      [150, 170, 38], [10, 190, 34], [-40, 310, 32], [60, 430, 32], [40, 560, 30], [-120, 600, 26], [-290, 540, 22], [-360, 390, 20],
      [-280, 250, 18], [-330, 110, 14], [-280, 10, 9], [-150, -20, 6],
    ]),
    features: [{ type: 'canyon', from: 0.13, to: 0.24, style: 'ice' }, { type: 'bridge', from: 0.39, to: 0.44, style: 'ice' }, { type: 'cave', from: 0.63, to: 0.75, style: 'ice' }],
    pickups: layPickups(23),
    palette: { sky: ['#1f6fc4', '#7cc4ec', '#e4f7ff'], fog: '#cfeaf7', ground: '#eef7fc', groundAlt: '#b9dff0', road: '#54718c', roadAlt: '#5c7a96', edge: '#ffffff', sun: '#fff4d8', accent: '#ff6a2b' },
  },
  {
    id: 'smaragd-lakes', name: 'Smaragd Lakes', region: 'Alpine Meadows', theme: 'meadow',
    blurb: 'High summer in the valley: cowbells, cable cars and flat-out bends around a lake the colour of glass.',
    landmark: 'The cable car over the lake', difficulty: 1, laps: 3, width: 18, weather: 'clear', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 4], [200, -10, 4], [390, 30, 6], [520, 150, 11], [540, 310, 16], [450, 440, 18], [290, 480, 14], [130, 450, 8],
      [-40, 480, 6], [-200, 540, 8], [-350, 480, 12], [-400, 320, 13], [-340, 170, 9], [-220, 40, 5],
    ]),
    features: [{ type: 'bridge', from: 0.5, to: 0.545, style: 'wood' }],
    pickups: layPickups(37, { groups: 10 }),
    palette: { sky: ['#1d72d2', '#6fbdf0', '#dff3f5'], fog: '#bfe1ee', ground: '#7cc04d', groundAlt: '#5ea645', road: '#5a5f6e', roadAlt: '#626878', edge: '#ffffff', sun: '#fff1c4', accent: '#e8413a' },
  },
  {
    id: 'fjord-line', name: 'Kvitsund Fjord', region: 'Northern Fjords', theme: 'fjord',
    blurb: 'Dawn mist on black water. Red cabins, tall falls and one long bridge from wall to wall.',
    landmark: 'Kvitsund bridge', difficulty: 2, laps: 3, width: 16, weather: 'fog', timeOfDay: 'dawn',
    points: smoothLoop([
      [0, 0, 7], [0, 170, 7], [-30, 340, 10], [30, 500, 14], [20, 660, 18], [90, 790, 20], [230, 820, 20], [330, 740, 20], [340, 600, 20], [420, 480, 18], [520, 380, 15], [500, 240, 13], [410, 140, 13], [420, 0, 14], [370, -130, 16], [250, -190, 17], [110, -180, 14], [20, -110, 9],
    ]),
    features: [{ type: 'bridge', from: 0.375, to: 0.47, style: 'suspension' }, { type: 'tunnel', from: 0.69, to: 0.74, style: 'rock' }],
    pickups: layPickups(41),
    palette: { sky: ['#4a6fa5', '#b7b6cf', '#ffd9b8'], fog: '#c3c6d6', ground: '#4d7a5c', groundAlt: '#3d6455', road: '#474e5e', roadAlt: '#4f5667', edge: '#f4f6f8', sun: '#ffcf9e', accent: '#d8402f' },
  },
  {
    id: 'aurora-night', name: 'Nordlys Mile', region: 'Polar Night', theme: 'aurora',
    blurb: 'Fresh snow, lantern light and green fire overhead. The lake is frozen. The bends are too.',
    landmark: 'The aurora over the frozen lake', difficulty: 3, laps: 3, width: 16, weather: 'snow', timeOfDay: 'night',
    points: smoothLoop([
      [0, 0, 5], [180, 0, 5], [340, 50, 8], [420, 180, 13], [370, 310, 18], [410, 450, 22], [330, 570, 23], [170, 590, 20], [60, 500, 16],
      [-70, 440, 13], [-210, 500, 13], [-350, 450, 15], [-400, 310, 15], [-300, 210, 12], [-300, 90, 8], [-190, 10, 6],
    ]),
    features: [],
    pickups: layPickups(53),
    palette: { sky: ['#060b2a', '#0f2a55', '#2a6a7c'], fog: '#1d4660', ground: '#a9c4e6', groundAlt: '#7f9fd0', road: '#39415f', roadAlt: '#40496a', edge: '#e6f4ff', sun: '#a8c8ff', accent: '#4dffb0' },
  },
  {
    id: 'ember-caldera', name: 'Cinder Crown', region: 'Isla Brasa', theme: 'volcano',
    blurb: 'The mountain is awake. Race the rim between rivers of lava and falling ash.',
    landmark: 'The crater, still erupting', difficulty: 5, laps: 3, width: 15, weather: 'storm', timeOfDay: 'sunset',
    points: smoothLoop([
      [0, 0, 5], [180, -20, 6], [340, 40, 14], [390, 170, 26], [300, 260, 36], [170, 270, 44], [100, 350, 51], [180, 440, 57], [330, 450, 60], [440, 540, 60], [390, 670, 56],
      [230, 710, 50], [70, 660, 43], [-60, 560, 36], [-90, 420, 30], [-190, 330, 24], [-310, 260, 18], [-330, 130, 11], [-220, 30, 6],
    ], { crests: [0.035] }),
    features: [{ type: 'bridge', from: 0.665, to: 0.715, style: 'steel' }],
    pickups: layPickups(61),
    palette: { sky: ['#1a0d1f', '#6d1f2b', '#ff7a33'], fog: '#7a342f', ground: '#54444c', groundAlt: '#40343c', road: '#4a4450', roadAlt: '#534c59', edge: '#ffd9a8', sun: '#ff8a45', accent: '#ff4a1c' },
  },
  {
    id: 'red-canyon', name: 'Copper Arches', region: 'Sundown Desert', theme: 'canyon',
    blurb: 'Two hundred metres of red rock on either side and one ribbon of road. Mind the tumbleweed.',
    landmark: 'Twin stone arches', difficulty: 2, laps: 3, width: 18, weather: 'clear', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 3], [220, 0, 3], [430, 20, 6], [600, 110, 12], [640, 260, 19], [540, 370, 23], [380, 360, 22], [240, 290, 17], [90, 290, 12], [0, 390, 12],
      [-90, 500, 14], [-250, 520, 15], [-370, 420, 13], [-390, 260, 9], [-330, 110, 5], [-190, 10, 3],
    ], { crests: [0.06] }),
    features: [{ type: 'canyon', from: 0.36, to: 0.52, style: 'rock' }],
    pickups: layPickups(73),
    palette: { sky: ['#2a7fc0', '#8fd0dc', '#ffe3b0'], fog: '#f0c79c', ground: '#d98a4e', groundAlt: '#c4703f', road: '#6a5560', roadAlt: '#735d68', edge: '#fff2da', sun: '#fff0b8', accent: '#1fb5a8' },
  },
  {
    id: 'cliff-coast', name: 'Costa Marea', region: 'White Coast', theme: 'coast',
    blurb: 'Lemon groves above, bright water below, and a lighthouse that has seen every overtake.',
    landmark: 'Faro Marea lighthouse', difficulty: 2, laps: 3, width: 16, weather: 'clear', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 14], [170, -40, 15], [330, 10, 18], [430, 130, 22], [400, 270, 26], [470, 400, 28], [430, 540, 26], [290, 600, 22], [150, 550, 18],
      [20, 600, 15], [-130, 640, 13], [-270, 560, 12], [-300, 410, 14], [-220, 290, 16], [-270, 160, 16], [-170, 40, 14],
    ]),
    features: [{ type: 'bridge', from: 0.275, to: 0.32, style: 'viaduct' }],
    pickups: layPickups(83),
    palette: { sky: ['#0f66c9', '#58b7ee', '#e9f8f4'], fog: '#c4e8f0', ground: '#a9b35a', groundAlt: '#8c9c4e', road: '#5b5b66', roadAlt: '#64646f', edge: '#ffffff', sun: '#fff3c0', accent: '#ffb21e' },
  },
  {
    id: 'blossom-hills', name: 'Hanakaze Hills', region: 'Blossom Country', theme: 'blossom',
    blurb: 'Petals on the wind and lanterns at every bend. The hill road rolls like a ribbon.',
    landmark: 'The five-roof pagoda', difficulty: 2, laps: 3, width: 16, weather: 'clear', timeOfDay: 'dawn',
    points: smoothLoop([
      [0, 0, 5], [170, 20, 9], [310, -40, 15], [460, 0, 19], [510, 140, 17], [410, 240, 13], [280, 210, 14], [150, 250, 20], [160, 380, 26], [290, 460, 25], [260, 590, 20],
      [110, 620, 16], [-20, 540, 17], [-60, 400, 20], [-180, 320, 18], [-320, 350, 12], [-420, 250, 8], [-370, 110, 6], [-230, 80, 8], [-120, 10, 6],
    ], { crests: [0.575] }),
    features: [{ type: 'bridge', from: 0.24, to: 0.265, style: 'red' }],
    pickups: layPickups(97),
    palette: { sky: ['#7a86d8', '#f3b4cf', '#ffe6cf'], fog: '#f6cfd6', ground: '#8dbb66', groundAlt: '#74a65c', road: '#5e5670', roadAlt: '#675e79', edge: '#fff8f4', sun: '#ffdcb4', accent: '#e8384f' },
  },
  {
    id: 'neon-harbor', name: 'Neon Quay', region: 'Harbour City', theme: 'city',
    blurb: 'Rain on black glass. Right-angle corners, an elevated expressway and a skyline that never powers down.',
    landmark: 'The Halo Tower', difficulty: 4, laps: 3, width: 17, weather: 'rain', timeOfDay: 'night',
    points: smoothLoop([
      [-120, 0, 3], [60, 0, 3], [240, 0, 3], [400, 6, 3], [462, 70, 3], [470, 190, 4], [530, 260, 7], [640, 290, 11], [690, 370, 14], [650, 460, 15], [520, 490, 15], [380, 490, 15], [240, 490, 15], [130, 460, 13], [90, 360, 9], [110, 240, 5], [60, 160, 3], [-60, 150, 3],
      [-160, 200, 3], [-190, 330, 3], [-260, 400, 3], [-370, 380, 3], [-410, 280, 3], [-400, 130, 3], [-360, 30, 3], [-260, 0, 3],
    ], { bank: 0.09 }),
    features: [{ type: 'bridge', from: 0.32, to: 0.51, style: 'expressway' }, { type: 'tunnel', from: 0.79, to: 0.85, style: 'neon' }],
    pickups: layPickups(101),
    palette: { sky: ['#070718', '#1d1248', '#5a1f78'], fog: '#2a1650', ground: '#1c1c33', groundAlt: '#16162a', road: '#23233a', roadAlt: '#292942', edge: '#38e8ff', sun: '#b9a2ff', accent: '#ff2e93' },
  },
  {
    id: 'monsoon-jungle', name: 'Monsoon Canopy', region: 'Drowned Forest', theme: 'jungle',
    blurb: 'Warm rain, giant roots, a temple nobody finished exploring. Lightning is your only street light.',
    landmark: 'The sunken temple steps', difficulty: 4, laps: 3, width: 15, weather: 'storm', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 6], [160, 10, 6], [300, 70, 9], [350, 200, 14], [270, 310, 19], [300, 440, 24], [430, 500, 25], [450, 640, 22], [330, 720, 18], [190, 670, 17], [120, 540, 18], [0, 480, 19],
      [-130, 550, 17], [-270, 510, 13], [-300, 370, 11], [-200, 270, 11], [-230, 140, 8], [-150, 30, 6],
    ]),
    features: [{ type: 'bridge', from: 0.505, to: 0.545, style: 'wood' }],
    pickups: layPickups(113),
    palette: { sky: ['#16323f', '#3f6f6b', '#a8c79a'], fog: '#5f8a7c', ground: '#3b7a3f', groundAlt: '#2c6238', road: '#454a4a', roadAlt: '#4c5252', edge: '#f3efcf', sun: '#d7f0c0', accent: '#ffc02e' },
  },
  {
    id: 'salt-mirror', name: 'Mirror Salt', region: 'Sky Flats', theme: 'salt',
    blurb: 'A finger of rainwater over endless salt. No walls, no trees, just the sky twice and your right foot.',
    landmark: 'The balloon fleet', difficulty: 1, laps: 4, width: 18, weather: 'clear', timeOfDay: 'sunset',
    points: smoothLoop([
      [0, 0, 2], [240, 0, 2], [480, 10, 2], [660, 90, 3], [720, 250, 4], [640, 400, 4], [470, 440, 3], [310, 380, 3], [160, 310, 3], [0, 340, 4], [-130, 430, 4], [-300, 440, 3], [-420, 330, 2], [-420, 170, 2], [-320, 50, 2], [-170, 0, 2],
    ]),
    features: [],
    pickups: layPickups(127, { groups: 11 }),
    palette: { sky: ['#3a3f9e', '#d977b0', '#ffc48c'], fog: '#f3b2a6', ground: '#f6e4e4', groundAlt: '#e6c9d6', road: '#6b5f86', roadAlt: '#74688f', edge: '#ffffff', sun: '#ffd08a', accent: '#ff6f3c' },
  },
  {
    id: 'cloud-ridge', name: 'Overcloud Ridge', region: 'Roof of the Range', theme: 'summit',
    blurb: 'A knife-edge of snow above a sea of cloud. Out along the ridge to the observatory, back along the other side, nothing beside you but sky.',
    landmark: 'The summit observatory', difficulty: 5, laps: 3, width: 16, weather: 'clear', timeOfDay: 'dawn',
    points: smoothLoop([
      [0, 0, 60], [130, -20, 64], [280, 10, 74], [420, -10, 86], [560, -60, 98], [700, -40, 110], [840, -90, 122], [980, -60, 132], [1110, -80, 140], [1210, -20, 146], [1230, 80, 148], [1160, 160, 148], [1030, 170, 144],
      [900, 110, 138], [770, 130, 130], [640, 190, 120], [500, 170, 110], [370, 110, 98], [230, 150, 86], [100, 220, 76], [-40, 200, 68], [-130, 110, 62], [-110, 20, 60],
    ]),
    features: [{ type: 'tunnel', from: 0.505, to: 0.55, style: 'rock' }, { type: 'bridge', from: 0.655, to: 0.7, style: 'steel' }],
    pickups: layPickups(139),
    palette: { sky: ['#2c4fa8', '#e59aa8', '#ffd9a6'], fog: '#f2c4b4', ground: '#f6f2fa', groundAlt: '#cfd4ee', road: '#565a78', roadAlt: '#5f6382', edge: '#ffffff', sun: '#ffd49a', accent: '#ff5d3a' },
  },
  {
    id: 'frozen-falls', name: 'Stillwater Icefall', region: 'Violet Gorge', theme: 'icefall',
    blurb: 'A river that stopped mid-leap. Drop through the gorge between frozen falls and crystal spires as the light goes violet.',
    landmark: 'The Hundred Pipes, a frozen waterfall', difficulty: 5, laps: 3, width: 16, weather: 'snow', timeOfDay: 'sunset',
    points: smoothLoop([
      [0, 0, 70], [150, -30, 66], [300, 20, 58], [380, 130, 50], [330, 260, 42], [420, 380, 34], [570, 420, 28], [690, 520, 20], [680, 670, 14], [550, 740, 10], [400, 690, 10], [300, 580, 16],
      [160, 560, 24], [60, 660, 30], [-90, 680, 38], [-200, 580, 46], [-180, 440, 54], [-60, 350, 60], [-30, 220, 66], [-130, 120, 70], [-110, 20, 71],
    ], { flip: true }),
    features: [{ type: 'canyon', from: 0.17, to: 0.26, style: 'ice' }, { type: 'bridge', from: 0.445, to: 0.48, style: 'ice' }, { type: 'cave', from: 0.7, to: 0.78, style: 'ice' }],
    pickups: layPickups(149),
    palette: { sky: ['#1b1650', '#6a3fa8', '#ff9ec4'], fog: '#a77cc8', ground: '#d9d2f4', groundAlt: '#a99fe0', road: '#4a4676', roadAlt: '#534f82', edge: '#f4ecff', sun: '#ffb0d0', accent: '#28e0ff' },
  },
  {
    id: 'drift-ice', name: 'Packdrift Sound', region: 'Outer Ice', theme: 'floe',
    blurb: 'The road floats. Pontoon to floe to pontoon across a black sea, past a ship the winter kept.',
    landmark: 'The icebound ship', difficulty: 4, laps: 3, width: 17, weather: 'fog', timeOfDay: 'dawn',
    points: smoothLoop([
      [0, 0, 3], [190, 0, 3], [370, 40, 4], [480, 160, 4], [430, 300, 4], [290, 340, 4], [210, 440, 5], [280, 580, 5], [220, 720, 4], [70, 760, 4], [-60, 680, 3], [-70, 530, 3],
      [-170, 420, 3], [-330, 430, 3], [-450, 330, 3], [-430, 180, 3], [-300, 110, 3], [-170, 60, 3],
    ]),
    features: [{ type: 'bridge', from: 0.29, to: 0.36, style: 'pontoon' }, { type: 'bridge', from: 0.6, to: 0.69, style: 'pontoon' }],
    pickups: layPickups(151),
    palette: { sky: ['#3d6f86', '#93c0c4', '#f7ecc8'], fog: '#bcd2cf', ground: '#eef6f4', groundAlt: '#c2dedd', road: '#4c5f68', roadAlt: '#546973', edge: '#ffffff', sun: '#fff0c4', accent: '#ff3f2e' },
  },
  {
    id: 'larch-dam', name: 'Goldlarch Dam', region: 'High Reservoir', theme: 'dam',
    blurb: 'Autumn at two thousand metres. Flat out across the great dam, then round the reservoir through forests the colour of fire.',
    landmark: 'The dam wall', difficulty: 3, laps: 3, width: 16, weather: 'clear', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 48], [180, 0, 48], [360, 0, 48], [500, 30, 52], [600, 130, 58], [610, 270, 64], [530, 390, 70], [560, 520, 74], [470, 640, 76], [320, 670, 74], [210, 580, 70], [90, 560, 66],
      [-30, 640, 64], [-180, 620, 60], [-260, 490, 58], [-220, 350, 56], [-300, 220, 54], [-270, 80, 51], [-140, 10, 48],
    ]),
    features: [{ type: 'bridge', from: 0.025, to: 0.125, style: 'dam' }, { type: 'tunnel', from: 0.54, to: 0.585, style: 'rock' }],
    pickups: layPickups(157),
    palette: { sky: ['#1a55b0', '#7fb4e2', '#ffeccb'], fog: '#cfd4cc', ground: '#a98f45', groundAlt: '#8a7a3e', road: '#585660', roadAlt: '#61606a', edge: '#fff8ea', sun: '#ffe2a4', accent: '#e0452c' },
  },
  {
    id: 'thunder-col', name: 'Thunderhorn Col', region: 'Slate Range', theme: 'stormpeak',
    blurb: 'Black rock, white turbines, rain going sideways. The pass is closed. You are on it.',
    landmark: 'The wind farm on the col', difficulty: 4, laps: 3, width: 16, weather: 'storm', timeOfDay: 'dawn',
    points: smoothLoop([
      [0, 0, 10], [160, -20, 12], [310, 30, 20], [400, 150, 32], [360, 290, 46], [450, 400, 58], [600, 420, 68], [700, 520, 78], [660, 660, 86], [520, 700, 94], [390, 640, 100], [300, 520, 102],
      [180, 500, 100], [130, 620, 94], [10, 690, 86], [-130, 640, 76], [-160, 500, 66], [-60, 390, 56], [20, 280, 46], [-60, 160, 34], [-180, 90, 22], [-130, 10, 12],
    ], { flip: true }),
    features: [{ type: 'bridge', from: 0.29, to: 0.33, style: 'steel' }, { type: 'tunnel', from: 0.875, to: 0.92, style: 'rock' }],
    pickups: layPickups(163),
    palette: { sky: ['#1c2734', '#4a5f70', '#b9c4b4'], fog: '#6f8088', ground: '#5f7a52', groundAlt: '#4c6650', road: '#3f454f', roadAlt: '#474d58', edge: '#f2f4e8', sun: '#e6efd8', accent: '#ffd400' },
  },
  {
    id: 'geyser-basin', name: 'Steamglass Basin', region: 'Painted Springs', theme: 'geyser',
    blurb: 'Pools ringed in orange and teal, ground that breathes, and a geyser that keeps better time than you do.',
    landmark: 'Old Punctual, the great geyser', difficulty: 3, laps: 3, width: 17, weather: 'fog', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 6], [170, 30, 6], [330, -30, 8], [480, 20, 12], [530, 160, 16], [440, 270, 18], [300, 260, 18], [200, 350, 18], [260, 480, 20], [200, 610, 20], [50, 640, 16], [-80, 560, 12],
      [-90, 420, 10], [-210, 330, 10], [-350, 350, 10], [-430, 230, 8], [-360, 100, 6], [-200, 30, 6],
    ], { flip: true }),
    features: [{ type: 'bridge', from: 0.345, to: 0.385, style: 'wood' }],
    pickups: layPickups(167),
    palette: { sky: ['#3a7ea8', '#a5d3d6', '#f4f2e2'], fog: '#d5e4de', ground: '#e6cf9c', groundAlt: '#cc8048', road: '#5a5a60', roadAlt: '#646469', edge: '#ffffff', sun: '#fff4d0', accent: '#ff7a1c' },
  },
  {
    id: 'tulip-polder', name: 'Petalmeer Dyke', region: 'Low Country', theme: 'polder',
    blurb: 'Below the sea and flat as a table. Ride the dyke past windmills and ribbons of flowers.',
    landmark: 'The mill row', difficulty: 1, laps: 3, width: 18, weather: 'clear', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 5], [200, 0, 5], [400, 0, 5], [520, 60, 6], [540, 200, 7], [500, 330, 7], [540, 460, 6], [460, 570, 5], [300, 580, 5], [180, 500, 6], [60, 480, 7], [-60, 560, 6],
      [-220, 580, 5], [-330, 490, 5], [-320, 340, 5], [-380, 210, 6], [-340, 70, 6], [-200, 0, 5],
    ], { bank: 0.1 }),
    features: [{ type: 'bridge', from: 0.48, to: 0.505, style: 'white' }],
    pickups: layPickups(173, { groups: 11 }),
    palette: { sky: ['#3f8fe0', '#a4d6f4', '#fdf6e4'], fog: '#d8ecee', ground: '#7fcf5a', groundAlt: '#6cbc50', road: '#66626e', roadAlt: '#706c78', edge: '#ffffff', sun: '#fff6d4', accent: '#ff3d78' },
  },
  {
    id: 'glowcap-hollow', name: 'Glowcap Hollow', region: 'Lantern Woods', theme: 'glow',
    blurb: 'Switch the headlights off, you will not need them. Mushrooms the size of houses light the way down.',
    landmark: 'The Grandmother cap', difficulty: 3, laps: 3, width: 15, weather: 'clear', timeOfDay: 'night',
    points: smoothLoop([
      [0, 0, 20], [140, -40, 18], [280, 0, 14], [340, 130, 10], [250, 230, 8], [120, 200, 7], [20, 280, 8], [60, 410, 10], [200, 450, 12], [340, 410, 14], [470, 460, 18], [490, 600, 22],
      [370, 690, 26], [210, 660, 28], [70, 590, 28], [-70, 610, 28], [-190, 520, 28], [-160, 380, 26], [-220, 250, 24], [-200, 110, 22], [-110, 20, 20],
    ]),
    features: [{ type: 'tunnel', from: 0.72, to: 0.76, style: 'log' }],
    pickups: layPickups(179),
    palette: { sky: ['#04101c', '#0c2c3c', '#1f6a62'], fog: '#123c40', ground: '#1f4a3c', groundAlt: '#1a3a3a', road: '#2a3444', roadAlt: '#303c4c', edge: '#b8ffe8', sun: '#8fe8d8', accent: '#ff7ad0' },
  },
  {
    id: 'marble-quarry', name: 'Biancara Steps', region: 'White Quarries', theme: 'quarry',
    blurb: 'A mountain cut into stairs. White stone, green water and square corners polished by a century of trucks.',
    landmark: 'The great cut and its cranes', difficulty: 4, laps: 3, width: 16, weather: 'clear', timeOfDay: 'sunset',
    points: smoothLoop([
      [0, 0, 5], [170, 0, 5], [340, 0, 10], [440, 60, 17], [460, 180, 25], [400, 280, 32], [260, 300, 40], [130, 290, 46], [40, 350, 50], [40, 470, 54], [120, 560, 58], [270, 580, 62], [420, 560, 64], [540, 620, 60],
      [560, 760, 52], [460, 860, 44], [300, 880, 36], [130, 850, 28], [-20, 800, 22], [-130, 700, 16], [-150, 550, 11], [-130, 400, 8], [-160, 250, 6], [-150, 100, 5], [-90, 20, 5],
    ], { bank: 0.1, flip: true }),
    features: [{ type: 'tunnel', from: 0.6, to: 0.645, style: 'marble' }, { type: 'canyon', from: 0.76, to: 0.86, style: 'marble' }],
    pickups: layPickups(181),
    palette: { sky: ['#2f5a8c', '#e0b48a', '#ffe2b4'], fog: '#ecccaa', ground: '#efe8de', groundAlt: '#d6cabc', road: '#6d6460', roadAlt: '#776e6a', edge: '#ffffff', sun: '#ffdf9c', accent: '#1e9c78' },
  },
  {
    id: 'moon-dunes', name: 'Moonwake Dunes', region: 'Silent Erg', theme: 'dunes',
    blurb: 'The desert at midnight, blue as an ocean and moving just as much. Follow the lanterns.',
    landmark: 'The buried colossus', difficulty: 3, laps: 3, width: 17, weather: 'clear', timeOfDay: 'night',
    points: smoothLoop([
      [0, 0, 6], [200, 30, 11], [380, -40, 15], [560, 0, 8], [680, 130, 6], [660, 290, 13], [520, 370, 19], [400, 470, 14], [440, 620, 8], [330, 740, 6], [160, 720, 13], [40, 610, 19],
      [-100, 550, 20], [-250, 610, 13], [-400, 550, 8], [-450, 400, 6], [-350, 280, 11], [-380, 130, 13], [-280, 10, 8], [-130, -20, 6],
    ], { flip: true }),
    features: [],
    pickups: layPickups(191),
    palette: { sky: ['#0a0f38', '#2c3f86', '#8f7ab8'], fog: '#5a5a9c', ground: '#7f82b8', groundAlt: '#6468a4', road: '#33365c', roadAlt: '#3a3e66', edge: '#ffe9c0', sun: '#c8d4ff', accent: '#ffa62b' },
  },
  {
    id: 'coral-keys', name: 'Parrotfish Keys', region: 'Warm Shallows', theme: 'keys',
    blurb: 'Island, bridge, island, bridge. The water is so clear the boats look like they are flying.',
    landmark: 'The stilt village', difficulty: 2, laps: 3, width: 17, weather: 'clear', timeOfDay: 'day',
    points: smoothLoop([
      [0, 0, 4], [180, 40, 4], [350, 0, 4], [520, -50, 5], [680, 20, 6], [730, 180, 6], [630, 300, 5], [470, 280, 4], [330, 330, 4], [270, 470, 5], [130, 550, 6], [-40, 520, 5],
      [-130, 390, 4], [-280, 350, 4], [-420, 400, 5], [-540, 310, 5], [-530, 150, 4], [-400, 60, 4], [-230, 60, 4], [-110, 10, 4],
    ], { flip: true }),
    features: [{ type: 'bridge', from: 0.15, to: 0.225, style: 'causeway' }, { type: 'bridge', from: 0.4, to: 0.47, style: 'causeway' }, { type: 'bridge', from: 0.575, to: 0.65, style: 'causeway' }, { type: 'bridge', from: 0.81, to: 0.855, style: 'causeway' }],
    pickups: layPickups(193),
    palette: { sky: ['#0a7ad8', '#4fd0f0', '#fff4d8'], fog: '#c0f0ee', ground: '#ffe6b0', groundAlt: '#8fd06a', road: '#64606c', roadAlt: '#6e6a76', edge: '#ffffff', sun: '#fff8cc', accent: '#ff4f6d' },
  },
  {
    id: 'amber-plain', name: 'Amber Plain', region: 'Thorntree Country', theme: 'savanna',
    blurb: 'Gold grass to the edge of the world, fat trees, long shadows, and a herd that has right of way.',
    landmark: 'The Seven Aunts, the oldest trees on the plain', difficulty: 2, laps: 3, width: 18, weather: 'clear', timeOfDay: 'sunset',
    points: smoothLoop([
      [0, 0, 4], [220, -30, 5], [440, 0, 8], [640, 60, 12], [760, 190, 16], [720, 350, 20], [560, 420, 22], [420, 500, 20], [360, 640, 16], [220, 720, 12], [60, 680, 9], [-20, 550, 8],
      [-160, 480, 8], [-320, 500, 8], [-430, 390, 7], [-400, 230, 6], [-270, 140, 5], [-190, 40, 4],
    ]),
    features: [{ type: 'bridge', from: 0.415, to: 0.44, style: 'wood' }],
    pickups: layPickups(197),
    palette: { sky: ['#4a3a8c', '#ff8a5c', '#ffd77a'], fog: '#f2a868', ground: '#d9a441', groundAlt: '#c08a36', road: '#6b5650', roadAlt: '#755f58', edge: '#fff0cc', sun: '#ffc45a', accent: '#d8322a' },
  },
];

const EXTRAS = {
  'alpine-pass': { ramps: [[0.11, 0.42, 1], [0.434, -0.42], [0.778, 0.42]], cuts: [[0.899, 0.968, 1, 'dirt', 'A cattle track drops away beside the leaning signpost']] },
  'glacier-run': { ramps: [[0.036, 0.42, 1], [0.307, -0.42]], cuts: [[0.459, 0.543, -1, 'ice', 'Two orange poles, and blue light between the seracs'], [0.841, 0.938, 1, 'snow', 'Old sled tracks leave the road by a torn flag']] },
  'smaragd-lakes': { ramps: [[0.045, 0.42, 1], [0.429, -0.42], [0.818, 0.42]], cuts: [[0.243, 0.421, 1, 'grass', 'The fence has a gap and the cows know it'], [0.583, 0.761, 1, 'dirt', 'A tractor lane behind the hay bales']] },
  'fjord-line': { ramps: [[0.05, -0.42, -1], [0.841, 0.42]], cuts: [[0.209, 0.364, -1, 'dirt', 'A logging track between the birches'], [0.535, 0.682, -1, 'rock', 'Lanterns lead down toward the old quay']] },
  'aurora-night': { ramps: [[0.046, 0.42, 1], [0.488, -0.42], [0.885, 0.42]], cuts: [[0.281, 0.447, 1, 'ice', 'Two green lamps out on the frozen lake'], [0.687, 0.803, 1, 'snow', 'A ski trail behind the igloos']] },
  'ember-caldera': { ramps: [[0.102, -0.42], [0.592, 0.42], [0.931, 0.42, 1]], cuts: [[0.409, 0.508, 1, 'rock', 'A shelf of black rock between two glowing cracks'], [0.79, 0.909, 1, 'rock', 'Burnt trees lean together like a gate']] },
  'red-canyon': { ramps: [[0.097, 0.42, 1], [0.787, -0.42]], cuts: [[0.178, 0.342, 1, 'sand', 'A dry wash past the water tower'], [0.579, 0.743, 1, 'sand', 'Wheel ruts slip behind the hoodoos']] },
  'cliff-coast': { ramps: [[0.101, 0.42], [0.536, -0.42, -1], [0.726, 0.42]], cuts: [[0.333, 0.495, 1, 'dirt', 'A farm lane through the lemon trees'], [0.601, 0.779, 1, 'dirt', 'The cypresses open for one cart width']] },
  'blossom-hills': { ramps: [[0.09, 0.42], [0.928, -0.42, -1]], cuts: [[0.298, 0.395, -1, 'dirt', 'A red gate, off to the left, too small for the main road'], [0.727, 0.831, 1, 'grass', 'Paper lamps hang over an empty field']] },
  'neon-harbor': { ramps: [[0.035, 0.42, 1], [0.24, -0.42], [0.857, 0.42]], cuts: [[0.12, 0.221, 1, 'asphalt', 'A delivery alley under a broken pink sign'], [0.563, 0.652, -1, 'asphalt', 'A cyan arrow that points at nothing']] },
  'monsoon-jungle': { ramps: [[0.043, -0.42, -1], [0.445, 0.42], [0.65, -0.42]], cuts: [[0.193, 0.309, -1, 'dirt', 'Two stone faces watch a path in the ferns'], [0.704, 0.82, 1, 'dirt', 'The giant roots lift just high enough']] },
  'salt-mirror': { ramps: [[0.039, 0.42, 1], [0.46, -0.42], [0.867, 0.42]], cuts: [[0.253, 0.407, 1, 'sand', 'Salt piles in a row, too neat to be an accident'], [0.674, 0.829, 1, 'sand', 'Follow the shadow of the lowest balloon']] },
  'cloud-ridge': { ramps: [[0.117, -0.42], [0.306, 0.42], [0.779, 0.42, 1]], cuts: [[0.378, 0.476, 1, 'snow', 'The supply track behind the observatory']] },
  'frozen-falls': { ramps: [[0.069, 0.42, 1], [0.271, -0.42], [0.832, 0.42]], cuts: [[0.311, 0.436, -1, 'snow', 'Light shines through the ice on the inside of the bend'], [0.509, 0.628, 1, 'snow', 'A frozen side stream, straight as a ruler']] },
  'drift-ice': { ramps: [[0.05, 0.42, 1], [0.489, -0.42]], cuts: [[0.135, 0.262, 1, 'ice', 'Seal hunters marked the thick ice with red flags'], [0.751, 0.885, 1, 'snow', 'The crew of the ship wore a path to the depot']] },
  'larch-dam': { ramps: [[0.217, 0.42, 1], [0.647, -0.42]], cuts: [[0.341, 0.498, 1, 'dirt', 'A forester left the barrier open'], [0.803, 0.946, 1, 'dirt', 'Yellow needles hide an old service road']] },
  'thunder-col': { ramps: [[0.417, 0.42], [0.606, -0.42], [0.773, -0.42, -1]], cuts: [[0.071, 0.212, -1, 'rock', 'Gravel for the turbine crews, steep and short']] },
  'geyser-basin': { ramps: [[0.119, -0.42], [0.523, -0.42, -1], [0.917, 0.42]], cuts: [[0.209, 0.325, -1, 'rock', 'Steam hides a dry crust between two pools'], [0.614, 0.744, 1, 'dirt', 'The ranger path, chained off, badly']] },
  'tulip-polder': { ramps: [[0.04, 0.42, 1], [0.413, -0.42], [0.58, 0.42]], cuts: [[0.109, 0.261, 1, 'grass', 'Between the red rows and the yellow rows'], [0.783, 0.942, 1, 'dirt', 'The miller has his own way home']] },
  'glowcap-hollow': { ramps: [[0.353, -0.42], [0.608, 0.42, 1], [0.9, 0.42]], cuts: [[0.208, 0.302, -1, 'grass', 'The small blue mushrooms grow in a line'], [0.416, 0.537, 1, 'dirt', 'Fireflies gather where the trunks part']] },
  'marble-quarry': { ramps: [[0.032, 0.42], [0.407, -0.42], [0.659, -0.42, -1]], cuts: [[0.075, 0.189, -1, 'rock', 'The old truck ramp, one bench below'], [0.459, 0.567, -1, 'rock', 'A slot between two walls of cut stone']] },
  'moon-dunes': { ramps: [[0.143, -0.42, -1], [0.554, 0.42], [0.94, 0.42]], cuts: [[0.329, 0.414, 1, 'sand', 'Camel tracks run straight over the saddle'], [0.694, 0.803, -1, 'sand', 'One lantern stands apart from the rest']] },
  'coral-keys': { ramps: [[0.094, -0.42, -1], [0.514, 0.42], [0.862, 0.42]], cuts: [[0.245, 0.357, -1, 'sand', 'At low tide the sandbar is a road'], [0.69, 0.796, -1, 'sand', 'Palms lean over a gap in the hibiscus']] },
  'amber-plain': { ramps: [[0.12, 0.42, 1], [0.52, -0.42], [0.87, 0.42]], cuts: [[0.233, 0.362, 1, 'dirt', 'The herd has trodden a lane'], [0.705, 0.821, 1, 'dirt', 'Past the termite towers, where the grass lies flat']] },
};
for (const def of TRACKS) extras(def, EXTRAS[def.id]);

export const TRACK_IDS = TRACKS.map((t) => t.id);
export const getTrack = (id) => TRACKS.find((t) => t.id === id) || null;
