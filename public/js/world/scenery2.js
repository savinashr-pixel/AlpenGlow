// What grows, stands and lives beside the roads of the newer maps. crowd() adds the stands and flags at the start line.
import { P } from './props.js';
import { Q } from './props2.js';

export const DRESS = {
  summit(sc, { crowd, low, a }) {
    crowd(); const rock = P.rock({ c: '#6f6a94', top: '#ffffff' });
    sc.scatter('snowrock', rock, { count: 300, d: [17, 130], s: [0.7, 3.4], slope: 3, y: [34, 400] }); sc.scatter('shard', Q.shard({ c: '#6a6590', top: '#a49fc4' }), { count: 170, d: [18, 110], s: [0.7, 2.2], slope: 3, y: [34, 400], r: 1.6 });
    sc.line('pennants', Q.pennants(), { every: 74, off: 13.5, r: 0.6, alternate: true }); sc.line('cairn', Q.cairn(), { every: 96, off: 11, r: 1.4, alternate: true, sides: [1, -1] }); sc.village('hut', [Q.hut()], { at: 0.03, len: 70, side: -1, rows: 1, gap: 14, r: 5, off: 15, slope: 1.2 }); sc.village('hut', [Q.hut()], { at: 0.7, len: 50, side: 1, rows: 1, gap: 14, r: 5, off: 15, slope: 1.2 });
    sc.scatter('pine', P.pine({ leaf: '#3a4f6e', leaf2: '#46608a', snow: '#ffffff', h: 7 }), { count: 170, d: [18, 90], s: [0.5, 1.0], y: [34, 92], slope: 1.5, clump: 3 });
  },
  icefall(sc, { crowd, a }) {
    crowd(); sc.scatter('crystal', Q.crystal(), { count: 150, d: [17, 120], r: 1.8, s: [0.6, 1.9], slope: 1.6 }); sc.scatter('crystal', Q.crystal({ seed: 8, cs: ['#5fc8ff', '#a8f0ff', '#8a6cff'] }), { count: 130, d: [18, 150], r: 2, s: [0.7, 2.6], slope: 1.6, clump: 4 });
    sc.scatter('serac', P.serac({ seed: 6 }), { count: 90, d: [26, 170], r: 4, s: [0.7, 1.7], slope: 1.4 }); sc.line('crystal', Q.crystal({ seed: 11 }), { every: 52, off: 12.5, r: 1.6, s: 0.8, alternate: true, face: false, jitter: 14 });
    sc.line('pipes', Q.pipes({ seed: 5 }), { every: 118, off: 27, r: 9, s: 1.05, alternate: true, jitter: 30 }); sc.scatter('rock', P.rock({ c: '#5a5098', top: '#e8dcff' }), { count: 150, d: [17, 150], s: [0.6, 2.6], slope: 3 });
    sc.scatter('pine', P.pine({ leaf: '#3a3f80', leaf2: '#474f98', snow: '#f0e4ff' }), { count: 240, d: [20, 200], s: [0.6, 1.3], slope: 1.2, clump: 6 });
  },
  floe(sc, { crowd, a }) {
    crowd({ slope: 9 }); sc.scatter('slab', Q.slab(), { count: 150, d: [30, 260], r: 5, s: [0.4, 1.5], water: true, slope: 9, y: [-20, 0.4], sink: -6.2 }); sc.scatter('berg', P.berg(), { count: 40, d: [48, 300], r: 9, s: [0.7, 2.6], water: true, slope: 9, y: [-20, 0.4], sink: -6 });
    sc.scatter('serac', P.serac({ seed: 3 }), { count: 60, d: [20, 60], r: 3, s: [0.35, 0.8], slope: 1 }); sc.scatter('snowrock', P.rock({ c: '#8fd0d8', top: '#ffffff' }), { count: 150, d: [16, 40], s: [0.5, 1.6], slope: 2 }); sc.scatter('seal', Q.seal(), { count: 40, d: [17, 34], r: 1.6, s: [0.9, 1.4], slope: 0.5 }); sc.line('buoy', Q.buoy(), { every: 58, off: 21, r: 1, alternate: true, water: true, features: true }); sc.line('flag', P.flag({ a, b: '#ffffff' }), { every: 55, off: 9.5, alternate: true });
  },
  dam(sc, { crowd, low }) {
    crowd({ features: false }); const gold = (seed, l, l2) => P.pine({ leaf: l, leaf2: l2, seed, h: 11 }), hi = [44, 170];
    sc.scatter('larch', gold(5, '#e8a02e', '#f4bc48'), { count: 900, d: [18, 240], s: [0.7, 1.6], y: hi, slope: 1.05, clump: 3 }); sc.scatter('larch', gold(7, '#d9812a', '#eb9a3a'), { count: 560, d: [18, 240], s: [0.7, 1.7], y: hi, slope: 1.05 }); sc.scatter('larch', gold(9, '#c8572a', '#dd7038'), { count: 220, d: [18, 200], s: [0.7, 1.4], y: hi, slope: 1 }); sc.scatter('pine', P.pine({ leaf: '#2f5a44', leaf2: '#3d7052' }), { count: 420, d: [22, 250], s: [0.8, 1.6], y: hi, slope: 1.05, clump: 9 });
    sc.scatter('rock', P.rock({ c: '#8a857e', top: '#b0a898' }), { count: 170, d: [17, 180], s: [0.6, 2.8], slope: 2, y: [40, 300] }); sc.scatter('tuft', P.tuft({ c: '#c8a040', f: ['#ff8a3a', '#ffe08a'] }), { count: 420, d: [16, 50], s: [0.8, 1.7], r: 0.4, y: [42, 140], ...low }); sc.village('chalet', [P.chalet({ seed: 3, wall: '#8f6a4a', roof: '#5a4640', lit: 0.3 }), P.chalet({ seed: 8, wall: '#a8744a', roof: '#6a4a40', lit: 0.3 })], { at: 0.29, len: 90, side: -1, rows: 1 }); sc.village('chalet', [P.chalet({ seed: 5, lit: 0.3 })], { at: 0.7, len: 110, side: -1, rows: 2 });
  },
  stormpeak(sc, { crowd, low }) {
    crowd(); sc.scatter('shard', Q.shard(), { count: 420, d: [17, 190], r: 1.6, s: [0.6, 3], slope: 3 }); sc.scatter('shard', Q.shard({ seed: 9, c: '#3a404c', top: '#5a626e' }), { count: 260, d: [18, 210], r: 2, s: [0.8, 4], slope: 3, clump: 4 }); sc.scatter('rock', P.rock({ c: '#4b515c', top: '#7a8a72' }), { count: 170, d: [17, 170], s: [0.6, 3], slope: 3 });
    sc.scatter('pine', P.pine({ leaf: '#2c4a40', leaf2: '#365a4c', h: 8 }), { count: 420, d: [20, 220], s: [0.6, 1.2], y: [2, 66], slope: 1, clump: 6 }); sc.scatter('grass', Q.grass({ c: '#7a8a5c', c2: '#5f7450' }), { count: 620, d: [16, 60], s: [0.8, 1.6], r: 0.5, slope: 1, ...low }); sc.line('lamp', P.lamp({ pole: '#3a4048', bulb: '#ffd98a' }), { every: 72, off: 9, alternate: true });
  },
  geyser(sc, { crowd, low }) {
    crowd(); sc.scatter('rock', P.rock({ c: '#c8a070', top: '#ecd8b0' }), { count: 210, d: [17, 180], s: [0.5, 2.2], slope: 2 }); sc.scatter('pine', P.pine({ leaf: '#4a7a58', leaf2: '#5c9068' }), { count: 480, d: [60, 260], s: [0.8, 1.7], slope: 0.9, clump: 5 }); sc.scatter('burnt', P.burnt(), { count: 130, d: [20, 130], s: [0.6, 1.2], slope: 0.7, clump: 3 }); sc.scatter('grass', Q.grass({ c: '#d8b86a', c2: '#b8a05a' }), { count: 640, d: [16, 90], s: [0.8, 1.5], r: 0.5, ...low }); sc.village('cabin', [P.cabin({ wall: '#8a6a4a', roof: '#5a6a5c', lit: 0.4 })], { at: 0.04, len: 120, side: 1, rows: 1, gap: 18, r: 7 }); sc.line('flag', P.flag({ a: '#ff7a1c', b: '#3fc8c0' }), { every: 86, off: 10, alternate: true });
  },
  polder(sc, { crowd, low }) {
    crowd(); sc.line('poplar', Q.poplar(), { every: 24, off: 13, r: 1.2, s: 1.05, jitter: 5, face: false, alternate: true }); sc.scatter('poplar', Q.poplar(), { count: 130, d: [40, 330], r: 1.5, s: [0.9, 1.5], clump: 4 }); sc.scatter('tree', P.tree({ leaf: '#5aa83c', top: '#8fd052', seed: 4 }), { count: 80, d: [40, 300], s: [0.7, 1.2] }); sc.village('farm', [Q.farm(), Q.farm({ roof: '#5a6a7c' })], { at: 0.03, len: 170, side: -1, rows: 1, gap: 30, r: 9, off: 26 }); sc.village('farm', [Q.farm({ roof: '#d8793a' })], { at: 0.64, len: 130, side: -1, rows: 1, gap: 34, r: 9, off: 28 });
    for (const [c, s] of [['#ff4f6d', 1], ['#ffd23f', 2], ['#8a5bff', 3], ['#ffffff', 4]]) sc.scatter('tulips', Q.tulips({ c, seed: s }), { count: 420, d: [16, 75], r: 0.8, s: [1, 1.6], slope: 0.6, ...low }); sc.scatter('cow', P.cow(), { count: 60, d: [26, 120], s: [1, 1.15], r: 1.2, slope: 0.3 });
  },
  glow(sc, { crowd, low }) {
    crowd(); const M = (o) => Q.mushroom(o); sc.scatter('mushroom', M({}), { count: 110, d: [23, 150], r: 5, s: [0.5, 1.35], slope: 0.9 }); sc.scatter('mushroom', M({ cap: '#4fc8ff', under: '#d0f6ff', seed: 3, h: 12, r: 4.4 }), { count: 110, d: [22, 160], r: 4.6, s: [0.5, 1.4], slope: 0.9 }); sc.scatter('mushroom', M({ cap: '#a06cff', under: '#ffe0a8', seed: 4, h: 6, r: 5.6 }), { count: 90, d: [22, 130], r: 5.4, s: [0.45, 1.1], slope: 0.9 });
    sc.line('mushroom', M({ cap: '#48e8b8', under: '#e8ffd0', seed: 6, h: 5, r: 2.4, glow: 0.8 }), { every: 34, off: 12, r: 2.4, s: 0.9, alternate: true, jitter: 8, face: false }); sc.scatter('oldtree', Q.oldtree(), { count: 330, d: [24, 220], r: 4, s: [0.8, 1.7], slope: 1.1 }); for (const [c, s] of [['#4fe8ff', 2], ['#ff8ae0', 5], ['#a8ff7a', 8]]) sc.scatter('sprouts', Q.sprouts({ c, seed: s }), { count: 260, d: [16, 60], r: 0.8, s: [0.7, 1.6], slope: 1.2, ...low });
    sc.scatter('fern', P.fern(), { count: 420, d: [16, 70], r: 0.8, s: [0.7, 1.5], slope: 1.2, ...low }); sc.scatter('rock', P.rock({ c: '#1f3a48', top: '#2f6a60' }), { count: 90, d: [17, 120], s: [0.6, 2.2], slope: 2 });
  },
  quarry(sc, { crowd, low }) {
    crowd(); sc.scatter('blocks', Q.blocks(), { count: 90, d: [22, 130], r: 5, s: [0.7, 1.2], slope: 0.35 }); sc.scatter('blocks', Q.blocks({ seed: 7 }), { count: 70, d: [22, 150], r: 5, s: [0.8, 1.5], slope: 0.35 }); sc.scatter('dumper', Q.dumper(), { count: 22, d: [22, 90], r: 4.5, s: [0.95, 1.1], slope: 0.3 }); sc.line('derrick', Q.derrick(), { every: 300, off: 25, r: 7, alternate: true, jitter: 60 }); sc.scatter('whiterock', P.rock({ c: '#ded4c6', top: '#ffffff' }), { count: 260, d: [17, 190], s: [0.5, 2.6], slope: 3 });
    sc.scatter('cypress', P.cypress(), { count: 230, d: [24, 220], s: [0.8, 1.6], slope: 0.4, clump: 4 }); sc.scatter('tree', P.tree({ leaf: '#7a8f4a', top: '#a0b060', seed: 5 }), { count: 130, d: [24, 200], s: [0.6, 1.1], slope: 0.4 }); sc.line('lamp', P.lamp({ pole: '#6a645c', bulb: '#ffe2b0' }), { every: 66, off: 9, alternate: true });
  },
  dunes(sc, { crowd, low }) {
    crowd(); sc.line('sandlamp', Q.sandlamp(), { every: 26, off: 8.8, alternate: true }); sc.scatter('desertrock', Q.desertrock(), { count: 90, d: [20, 190], r: 2.4, s: [0.6, 2.4], slope: 1 }); sc.scatter('palm', P.palm(), { count: 130, d: [19, 120], s: [0.8, 1.4], slope: 0.6, clump: 5 }); sc.scatter('grass', Q.grass({ c: '#9a9cd0', c2: '#7a7cb4' }), { count: 420, d: [16, 90], r: 0.5, s: [0.8, 1.5], ...low });
    const camp = [Q.tentcamp(), Q.tentcamp({ a: '#3a6ad0', b: '#ffe2b0' }), Q.tentcamp({ a: '#8a3aa0', b: '#ffd0a0' })]; sc.village('camp', camp, { at: 0.04, len: 180, side: 1, rows: 2, gap: 15, r: 6, off: 18 }); sc.village('camp', camp.map((_, i) => Q.tentcamp({ a: ['#c8503a', '#2f8a8a', '#c88a2a'][i] })), { at: 0.6, len: 150, side: -1, rows: 2, gap: 15, r: 6, off: 18 });
  },
  keys(sc, { crowd, low }) {
    crowd({ slope: 9 }); sc.line('palm', P.palm(), { every: 17, off: 10.5, alternate: true, r: 0.6, jitter: 5, face: false }); sc.scatter('palm', P.palm(), { count: 420, d: [18, 200], s: [0.8, 1.5], slope: 0.7, y: [0.8, 60] }); sc.scatter('hibiscus', Q.hibiscus(), { count: 330, d: [16, 90], r: 1.4, s: [0.8, 1.6], y: [1, 60], ...low, range: 320 }); for (const a of ['#ff4f6d', '#3f8af0', '#ffb01f']) sc.scatter('parasol', Q.parasol({ a }), { count: 40, d: [17, 40], r: 2, s: [0.9, 1.1], slope: 0.3, y: [0.9, 5] }); sc.scatter('rock', P.rock({ c: '#e8d0a0', top: '#fff4d8' }), { count: 80, d: [17, 80], s: [0.5, 1.6], slope: 2 });
    const hut = [Q.stilt(), Q.stilt({ wall: '#8fe0d8', roof: '#b87a42', seed: 4 }), Q.stilt({ wall: '#ffb0a0', roof: '#c89050', seed: 6 })]; for (const [at, side] of [[0.7, 1], [0.24, 1], [0.93, 1]]) sc.line('stilt', hut[Math.round(at * 10) % 3], { every: 17, off: 38, sides: [sc.ground.rightInside ? -side : side], from: at, to: at + 0.045, r: 6, water: true });
  },
  savanna(sc, { crowd, low }) {
    crowd(); sc.scatter('grass', Q.grass(), { count: 1500, d: [15.5, 90], r: 0.5, s: [0.9, 2], ...low }); sc.scatter('grass', Q.grass({ seed: 8, c: '#c88a3a', c2: '#ecc060', h: 1.5 }), { count: 900, d: [16, 120], r: 0.5, s: [0.9, 1.8], ...low }); sc.scatter('acacia', Q.acacia(), { count: 230, d: [20, 260], r: 2.6, s: [0.9, 1.9], slope: 0.6 }); sc.scatter('baobab', Q.baobab(), { count: 46, d: [30, 230], r: 5, s: [0.7, 1.25], slope: 0.5 }); sc.scatter('termite', Q.termite(), { count: 110, d: [18, 150], r: 1.4, s: [0.7, 1.7], slope: 0.6 }); sc.scatter('redrock', P.rock({ c: '#a8603c', top: '#dc9460' }), { count: 110, d: [18, 190], s: [0.6, 2.8], slope: 2 });
    sc.scatter('strider', Q.strider(), { count: 70, d: [24, 150], r: 2.4, s: [0.8, 1.2], slope: 0.4, clump: 6 }); sc.village('camp', [Q.tentcamp({ a: '#b8502e', b: '#f0d8a8' })], { at: 0.03, len: 110, side: 1, rows: 1, gap: 16, r: 6, off: 18 });
  },
};
