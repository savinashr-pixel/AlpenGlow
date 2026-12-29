// The car designs. Original stylised shapes, one silhouette per body type; all invented for this game. +Z is forward, y = 0 is the ground.
// body: profile for Body in shell.js. cab: greenhouse. draw: details. ex: exhaust [x, y, z?]. br: brake light [x, y]. lip: wheel arch trim.
import { mixHex } from './util.js';
import { DARK, TRIM, LAMP, TAIL, CHROME, CREAM, TAU, lampF, lampR, mouth, mouths, bar, mirrors, pipes, diffuser, door, vent, splitter, wing, lampPod, lathe, screen, spare, fin, humps } from './car-parts.js';

export const SPEC = {
  hatch: { // a cheerful bean: short nose, tall round roof, big eyes
    body: { z: [1.9, -1.82], round: [0.62, 0.42], end: [0.62, 0.45], w: [[1.9, 0.86], [1.2, 0.95], [0, 0.93], [-1.2, 0.98], [-1.82, 0.9]], top: [[1.9, 0.72], [1.5, 0.84], [0.95, 0.95], [0, 0.99], [-1.3, 1.02], [-1.82, 0.94]], mid: 0.56, sill: 0.2, n: 2.7, fender: [0.07, 0.05], wheels: [1.2, -1.18, 0.37, 0.37, 0.27] },
    cab: { f: 1.06, r: -1.78, rf: 0.18, rr: -1.28, h: 1.5, hr: 1.46, wb: 0.86, wt: 0.66, n: 3.2, a: 48, b: -42, cw: 12, mid: [-2], crown: 0.075, bulge: 0.05 }, roof: 'second', lip: 'trim', ex: [0.42, 0.26], br: [0.72, 0.8],
    draw(k) { lampF(k, 0.6, 0.66, 0.145, 0.15, { n: 2 }); mouth(k, 0.36, 0.42, 0.09); mouths(k, 0.62, 0.38, 0.09, 0.06); lampR(k, 0.72, 0.76, 0.085, 0.16, { n: 2.4 }); diffuser(k, 0.32, 0.5, 0.09); mirrors(k, 0.72, 1.0); pipes(k, 0.42, 0.26); k.b.stripe(k.sh, -0.2, 0.2, 1.62, 1.08, k.second); k.sh.foil(1.5, -1.42, 0.58, 0.36, 0.03, k.second, { sweep: 0.08, lift: -0.05, tilt: 0.02 }); door(k, 0.62, -0.5, 0.34, 0.92); k.b.flank(k.sh, 0.72, -0.7, 0.27, 0.34, TRIM); },
  },
  rally: { // hooped arches, scoop, four round lamps and a tall wing
    body: { z: [2.06, -2.0], round: [0.5, 0.36], end: [0.72, 0.5], w: [[2.06, 0.9], [1.34, 1.0], [0.3, 0.92], [-0.4, 0.93], [-1.34, 1.03], [-2.0, 0.92]], top: [[2.06, 0.7], [1.6, 0.84], [0.95, 0.94], [0, 0.98], [-1.3, 1.02], [-2.0, 0.98]], mid: 0.58, sill: 0.25, n: 3.4, fender: [0.1, 0.07], fenderLen: 0.52, crest: 0.82, wheels: [1.34, -1.34, 0.4, 0.4, 0.3], gap: 0.09 },
    cab: { f: 1.0, r: -1.64, rf: 0.24, rr: -1.0, h: 1.48, hr: 1.44, wb: 0.84, wt: 0.65, n: 3.8, a: 50, b: -46, cw: 9, crown: 0.05 }, roof: 'second', lip: 'second', rim: 3, ex: [0.5, 0.3], br: [0.7, 0.8],
    draw(k) {
      lampF(k, 0.62, 0.68, 0.17, 0.085, { n: 3 }); mouth(k, 0.42, 0.56, 0.11); for (const x of [0.15, 0.44]) lampPod(k, x, 0.88, 1.88, 0.25, 0.095); lampR(k, 0.7, 0.78, 0.14, 0.09); diffuser(k, 0.4, 0.56, 0.11);
      k.b.patch(k.sh, 'top', 0, 1.18, 0.26, 0.2, DARK, { mirror: false }); k.sh.rbox(0, 1.52, -0.12, 0.44, 0.13, 0.5, 0.06, k.second, { tz: 0.6 }); wing(k, 1.44, -1.84, 0.82, 0.36, k.second, { yb: 0.98, post: 0.5, sweep: 0.02 }); mirrors(k, 0.72, 1.0); pipes(k, 0.5, 0.3, 0.07);
      k.b.flank(k.sh, 0.86, -0.86, 0.5, 0.68, k.second); k.b.flank(k.sh, 0.86, -0.86, 0.26, 0.34, TRIM); door(k, 0.6, -0.42, 0.36, 0.94); k.sh.rbox(0.94, 0.2, -1.86, 0.26, 0.3, 0.03, 0.012, k.second, { mirror: true, seg: 1 });
    },
  },
  coupe: { // one flowing line from nose to ducktail
    body: { z: [1.94, -1.86], round: [0.6, 0.36], end: [0.56, 0.5], w: [[1.94, 0.86], [1.2, 0.97], [0.1, 0.91], [-1.16, 1.03], [-1.86, 0.92]], top: [[1.94, 0.58], [1.4, 0.74], [0.7, 0.88], [-0.6, 0.94], [-1.4, 0.98], [-1.86, 0.96]], mid: 0.52, sill: 0.18, n: 2.8, fender: [0.1, 0.1], crest: 0.78, wheels: [1.2, -1.16, 0.38, 0.4, 0.3] },
    cab: { f: 0.9, r: -1.4, rf: 0.02, rr: -0.72, h: 1.32, hr: 1.29, wb: 0.82, wt: 0.6, n: 3.0, a: 48, b: -38, cw: 16, mid: [], crown: 0.06, bulge: 0.05 }, roof: 'second', ex: [0.44, 0.27], br: [0.6, 0.74],
    draw(k) {
      lampF(k, 0.62, 0.62, 0.17, 0.055, { rot: 0.32, n: 2.4 }); mouth(k, 0.33, 0.44, 0.08, { n: 2.6 }); mouths(k, 0.66, 0.34, 0.1, 0.06, { rot: 0.3 }); bar(k, 0.76, 0.64, 0.03); diffuser(k, 0.31, 0.56, 0.1); k.sh.foil(1.05, -1.74, 0.78, 0.24, 0.035, k.second, { sweep: -0.08, lift: -0.06, tilt: 0.3 }); splitter(k, 0.74, 1.7, 0.14, 0.3);
      mirrors(k, 0.58, 0.98); pipes(k, 0.44, 0.27, 0.06); vent(k, -0.6, 0.6, 0.12, 0.09, { rot: -0.4, n: 2 }); k.b.stripe(k.sh, 0.1, 0.24, 1.7, 0.94, k.second, { mirror: true }); door(k, 0.6, -0.36, 0.32, 0.88); k.b.flank(k.sh, 0.74, -0.7, 0.19, 0.25, TRIM);
    },
  },
  muscle: { // long bonnet, wide hips, blunt snout with sunk lamps
    body: { z: [2.42, -2.32], round: [0.36, 0.4], end: [0.84, 0.66], w: [[2.42, 0.93], [1.5, 1.0], [0.2, 0.95], [-1.46, 1.08], [-2.32, 0.96]], top: [[2.42, 0.84], [1.6, 0.92], [0.4, 0.97], [-1.0, 1.0], [-2.32, 0.99]], mid: 0.56, sill: 0.23, n: 3.7, fender: [0.05, 0.1], crest: 0.82, wheels: [1.52, -1.46, 0.39, 0.43, 0.36] },
    cab: { f: 0.56, r: -1.78, rf: -0.18, rr: -0.98, h: 1.35, hr: 1.33, wb: 0.84, wt: 0.63, n: 3.3, a: 50, b: -34, cw: 18, mid: [], crown: 0.045, bulge: 0.045 }, ex: [0.56, 0.24], br: [0.55, 0.78],
    draw(k) {
      const lz = k.b.endZ(0.66, 0.65, 1); mouth(k, 0.64, 0.84, 0.13, { n: 6, seg: 32 }); k.sh.disc(0.66, 0.65, lz + 0.03, 0.1, 'z', 1, LAMP, { glow: 1, mirror: true }); k.sh.disc(0.66, 0.65, lz + 0.025, 0.125, 'z', 1, CHROME, { mirror: true }); k.sh.rbox(0, 0.4, 2.42, 1.74, 0.11, 0.16, 0.05, CHROME);
      for (let i = 0; i < 3; i++) lampR(k, 0.34 + i * 0.2, 0.78, 0.06, 0.09, { n: 5 }); k.sh.rbox(0, 0.46, -2.33, 1.74, 0.11, 0.15, 0.05, CHROME); k.sh.rbox(0, 1.0, 1.24, 0.6, 0.2, 0.86, 0.09, k.paint, { tz: 0.8, tx: 0.86 }); k.sh.rbox(0, 1.03, 1.61, 0.46, 0.1, 0.1, 0.04, DARK);
      k.sh.foil(1.05, -2.2, 0.9, 0.24, 0.03, k.paint, { sweep: -0.06, lift: -0.05, tilt: 0.3 }); mirrors(k, 0.36, 1.03); pipes(k, 0.56, 0.24, 0.07); k.b.stripe(k.sh, 0.36, 0.56, 2.28, 0.5, k.second, { mirror: true }); k.b.stripe(k.sh, 0.2, 0.36, -1.84, -2.2, k.second, { mirror: true, n: 4 });
      k.sh.tube([[0.98, 0.22, 1.0], [1.02, 0.2, 0.7], [1.02, 0.2, -0.82], [1.05, 0.2, -0.96]], 0.055, CHROME, { mirror: true, seg: 8 }); door(k, 0.44, -0.78, 0.34, 0.92); vent(k, 0.86, 0.66, 0.05, 0.1, { skew: 0.4 });
    },
  },
  gt: { // grand tourer: long, low, round shoulders and a fastback
    body: { z: [2.72, -2.12], round: [1.2, 0.62], end: [0.34, 0.36], w: [[2.72, 0.74], [1.7, 0.96], [0.3, 0.88], [-1.36, 1.08], [-2.12, 0.82]], top: [[2.72, 0.56], [2.0, 0.72], [0.9, 0.86], [-0.6, 0.9], [-1.5, 0.92], [-2.12, 0.82]], mid: 0.49, sill: 0.16, n: 2.5, fender: [0.13, 0.13], crest: 0.77, fenderLen: 0.78, wheels: [1.72, -1.36, 0.4, 0.42, 0.32] },
    cab: { f: 0.2, r: -1.94, rf: -0.5, rr: -1.0, h: 1.21, hr: 1.18, wb: 0.77, wt: 0.5, n: 2.5, a: 48, b: -22, cw: 26, mid: [], crown: 0.06, bulge: 0.08 }, rim: 2, ex: [0.36, 0.27], br: [0.58, 0.72],
    draw(k) {
      lampF(k, 0.6, 0.6, 0.1, 0.13, { rot: -0.55, n: 2 }); mouth(k, 0.33, 0.42, 0.1, { n: 2.2 }); k.b.patch(k.sh, 'front', 0, 0.33, 0.4, 0.012, CHROME, { mirror: false, off: 0.02, n: 8 }); lampR(k, 0.55, 0.74, 0.16, 0.05, { rot: 0.16, n: 2.3 }); diffuser(k, 0.31, 0.56, 0.1); for (let i = 0; i < 3; i++) k.b.patch(k.sh, 'side', 1.06 - i * 0.14, 0.56, 0.028, 0.13, DARK, { skew: 0.5, n: 4 }); k.b.stripe(k.sh, -0.035, 0.035, 2.4, 0.3, CHROME, { n: 16 });
      mirrors(k, -0.04, 0.96, { col: CHROME }); pipes(k, 0.36, 0.27, 0.065); k.b.patch(k.sh, 'top', 0.3, 1.1, 0.07, 0.24, DARK, { rot: 0.12, n: 2.4 }); k.b.flank(k.sh, 0.66, -0.84, [[0.66, 0.5], [-0.84, 0.44]], [[0.66, 0.51], [-0.84, 0.475]], CHROME); door(k, 0.1, -0.78, 0.28, 0.82); k.b.flank(k.sh, 1.2, -0.84, 0.17, 0.22, TRIM);
    },
  },
  wedge: { // mid-engined arrow, but with muscle under the skin
    body: { z: [2.32, -2.12], round: [0.66, 0.26], end: [0.66, 0.45], w: [[2.32, 0.9], [1.42, 1.02], [0.3, 0.94], [-1.36, 1.1], [-2.12, 1.0]], top: [[2.32, 0.38], [1.7, 0.54], [0.95, 0.7], [-0.3, 0.84], [-1.4, 0.92], [-2.12, 0.92]], mid: [[2.32, 0.34], [1.4, 0.46], [-2.12, 0.54]], sill: 0.13, n: 2.9, fender: [0.16, 0.12], crest: 0.8, fenderLen: 0.6, wheels: [1.42, -1.36, 0.365, 0.42, 0.36] },
    cab: { f: 1.16, r: -1.5, rf: 0.0, rr: -0.56, h: 1.1, hr: 1.08, wb: 0.8, wt: 0.5, n: 2.5, a: 42, b: -28, cw: 30, mid: [], crown: 0.045, bulge: 0.06, blind: true }, ex: [0.16, 0.52], br: [0.62, 0.72],
    draw(k) {
      lampF(k, 0.7, 0.47, 0.19, 0.035, { rot: 0.38, n: 3 }); mouths(k, 0.58, 0.25, 0.24, 0.06, { rot: 0.12 }); mouth(k, 0.22, 0.2, 0.045); bar(k, 0.76, 0.82, 0.022); k.b.patch(k.sh, 'rear', 0, 0.56, 0.8, 0.13, DARK, { mirror: false, seg: 28, n: 6 }); diffuser(k, 0.28, 0.6, 0.09);
      for (let i = 0; i < 4; i++) k.sh.rbox(0, 1.06 - i * 0.045, -0.92 - i * 0.2, 0.74 - i * 0.05, 0.03, 0.14, 0.014, DARK, { rx: 0.1, seg: 1 }); vent(k, -0.66, 0.58, 0.26, 0.13, { rot: -0.3, n: 2.2 }); wing(k, 1.2, -1.98, 0.98, 0.34, k.paint, { yb: 0.88, post: 0.55, sweep: -0.08 });
      mirrors(k, 0.74, 0.88); pipes(k, 0.16, 0.52, 0.075); splitter(k, 0.86, 2.02, 0.11, 0.36, k.second); k.b.flank(k.sh, 0.94, -0.84, 0.14, 0.24, k.second); door(k, 0.72, -0.36, 0.3, 0.78); k.b.stripe(k.sh, -0.05, 0.05, 2.1, 1.2, k.second);
    },
  },
  proto: { // endurance racer: teardrop pod between four fenders
    body: { z: [2.5, -2.4], round: [0.6, 0.3], end: [0.74, 0.4], w: [[2.5, 0.92], [1.6, 1.04], [0.2, 0.96], [-1.5, 1.07], [-2.4, 1.0]], top: [[2.5, 0.28], [1.7, 0.4], [0.8, 0.5], [-0.6, 0.62], [-1.7, 0.6], [-2.4, 0.5]], mid: [[2.5, 0.26], [1.5, 0.38], [-2.4, 0.42]], sill: 0.09, n: 2.9, fender: [0.42, 0.36], crest: 0.79, crestW: 0.23, fenderLen: 0.66, wheels: [1.6, -1.5, 0.37, 0.39, 0.36], gap: 0.05 },
    cab: { f: 1.34, r: -1.7, rf: 0.24, rr: -0.42, h: 1.02, hr: 0.99, wb: 0.52, wt: 0.31, n: 2.3, a: 40, b: -10, cw: 60, mid: [], crown: 0.045, bulge: 0.06, blind: true }, roof: 'second', rim: 1, ex: [0.14, 0.42], br: [0.8, 0.62],
    draw(k) {
      lampF(k, 0.8, 0.52, 0.12, 0.1, { rot: 0.5, n: 2.4 }); mouths(k, 0.42, 0.24, 0.2, 0.05); lampR(k, 0.8, 0.62, 0.15, 0.03, { n: 6 }); diffuser(k, 0.28, 0.7, 0.12); k.sh.rbox(0, 0.86, -1.62, 0.04, 0.5, 1.3, 0.018, k.second, { tz: 0.55, seg: 1 }); wing(k, 1.12, -2.28, 1.0, 0.38, k.second, { yb: 0.5, post: 0.3, sweep: -0.03 });
      splitter(k, 1.0, 2.34, 0.08, 0.42, k.second); k.sh.rbox(0, 1.09, -0.1, 0.24, 0.12, 0.4, 0.055, DARK, { tz: 0.6 }); pipes(k, 0.14, 0.42, 0.075); vent(k, 0.72, 0.4, 0.2, 0.1, { n: 2 }); k.b.flank(k.sh, 1.0, -0.98, 0.11, 0.2, k.second); k.b.patch(k.sh, 'top', 0.78, 1.5, 0.1, 0.16, DARK, { n: 4 });
    },
  },
  suv: { // tall, soft-cornered, on big boots
    body: { z: [2.2, -2.14], round: [0.4, 0.34], end: [0.76, 0.58], w: [[2.2, 0.94], [1.34, 1.02], [0, 0.98], [-1.34, 1.04], [-2.14, 0.95]], top: [[2.2, 1.0], [1.5, 1.14], [0.9, 1.2], [-1.4, 1.24], [-2.14, 1.18]], mid: 0.74, sill: 0.36, n: 3.6, fender: [0.05, 0.05], wheels: [1.38, -1.36, 0.47, 0.47, 0.32], gap: 0.09 },
    cab: { f: 1.02, r: -2.06, rf: 0.42, rr: -1.72, h: 1.84, hr: 1.8, wb: 0.88, wt: 0.72, n: 4.4, a: 50, b: -48, cw: 7, mid: [18, -22], crown: 0.05, bulge: 0.03 }, roof: 'second', lip: 'trim', rim: 0, ex: [0.6, 0.42], br: [0.78, 1.0],
    draw(k) {
      lampF(k, 0.68, 0.94, 0.15, 0.09, { n: 4 }); mouth(k, 0.92, 0.42, 0.1, { n: 5 }); k.sh.rbox(0, 0.56, 2.18, 1.7, 0.26, 0.24, 0.1, TRIM); k.sh.rbox(0, 0.5, 2.31, 0.8, 0.14, 0.04, 0.02, CHROME, { seg: 1 }); lampR(k, 0.79, 1.0, 0.07, 0.17, { n: 4 }); k.sh.rbox(0, 0.58, -2.13, 1.72, 0.26, 0.2, 0.09, TRIM);
      spare(k, 0, 1.1, -2.24, 0.34, 0.2, 'z'); k.sh.disc(0, 1.1, -2.345, 0.2, 'z', -1, k.second); k.sh.tube([[0.66, 1.88, 0.36], [0.66, 1.99, 0.2], [0.66, 1.99, -1.5], [0.66, 1.88, -1.66]], 0.028, TRIM, { mirror: true }); for (const z of [-0.1, -0.7, -1.25]) k.sh.tube([[-0.66, 1.99, z], [0.66, 1.99, z]], 0.022, TRIM, { seg: 5 });
      k.b.flank(k.sh, 0.8, -0.8, 0.38, 0.54, TRIM); k.sh.tube([[1.04, 0.42, 0.78], [1.07, 0.4, 0.6], [1.07, 0.4, -0.64], [1.04, 0.42, -0.8]], 0.045, TRIM, { mirror: true }); mirrors(k, 0.84, 1.28, { col: TRIM }); door(k, 0.74, -0.34, 0.58, 1.14); pipes(k, 0.6, 0.42, 0.05);
    },
  },
  pickup: { // broad face, round cab, open bed with a roll hoop
    body: { z: [2.46, -2.42], round: [0.36, 0.22], end: [0.8, 0.7], w: [[2.46, 0.95], [1.5, 1.03], [0.2, 0.98], [-1.5, 1.06], [-2.42, 0.98]], top: [[2.46, 1.0], [1.7, 1.1], [1.0, 1.16], [0, 1.14], [-0.7, 0.98], [-1.0, 0.92], [-2.42, 0.92]], mid: 0.72, sill: 0.36, n: 3.8, fender: [0.06, 0.2], fenderLen: 0.62, crest: 0.86, wheels: [1.52, -1.5, 0.47, 0.47, 0.33], gap: 0.08 },
    cab: { f: 1.12, r: -0.84, rf: 0.5, rr: -0.5, h: 1.74, hr: 1.72, wb: 0.88, wt: 0.7, n: 4.0, a: 50, b: -48, cw: 8, mid: [], crown: 0.055, bulge: 0.04 }, lip: 'trim', rim: 3, ex: [0.66, 0.4], br: [0.84, 0.9],
    draw(k) {
      lampF(k, 0.72, 0.9, 0.13, 0.12, { n: 3 }); mouth(k, 0.88, 0.5, 0.13, { n: 4.5 }); for (const y of [0.83, 0.93]) k.b.patch(k.sh, 'front', 0, y, 0.48, 0.016, CHROME, { mirror: false, off: 0.022, n: 8 }); k.sh.rbox(0, 0.55, 2.42, 1.86, 0.24, 0.24, 0.1, TRIM);
      k.sh.rbox(0.9, 1.09, -1.62, 0.2, 0.36, 1.56, 0.085, k.paint, { mirror: true }); k.sh.rbox(0, 1.07, -2.36, 1.86, 0.4, 0.13, 0.055, k.paint); k.sh.rbox(0, 1.07, -0.88, 1.7, 0.36, 0.1, 0.04, k.paint); k.sh.rbox(0, 0.97, -1.62, 1.62, 0.06, 1.5, 0.02, DARK, { seg: 1 });
      k.sh.tube([[0.72, 1.05, -1.0], [0.68, 1.66, -1.02], [0.56, 1.78, -1.02], [-0.56, 1.78, -1.02], [-0.68, 1.66, -1.02], [-0.72, 1.05, -1.0]], 0.045, k.second, { seg: 8 }); k.sh.tube([[0.66, 1.6, -1.04], [0.84, 1.24, -2.0]], 0.036, k.second, { mirror: true }); for (const x of [0.2, 0.52]) lampPod(k, x, 1.9, -0.98, 0.2, 0.066);
      k.sh.rbox(0.8, 1.04, -2.44, 0.12, 0.26, 0.03, 0.014, TAIL, { glow: 0.8, mirror: true }); k.sh.rbox(0, 0.56, -2.42, 1.8, 0.22, 0.18, 0.08, CHROME); mirrors(k, 0.9, 1.26, { col: TRIM }); door(k, 0.82, -0.5, 0.58, 1.1); k.b.flank(k.sh, 0.92, -0.9, 0.38, 0.5, TRIM); k.b.flank(k.sh, 0.92, -0.9, [[0.92, 0.78], [-0.9, 0.7]], [[0.92, 0.86], [-0.9, 0.84]], k.second); pipes(k, 0.66, 0.4, 0.06); spare(k, 0, 1.16, -1.66, 0.4, 0.24, 'y');
    },
  },
  buggy: { // a bathtub in a birdcage
    body: { z: [1.86, -1.7], round: [0.9, 0.5], end: [0.36, 0.4], w: [[1.86, 0.62], [1.1, 0.7], [0.2, 0.84], [-0.7, 0.84], [-1.7, 0.62]], top: [[1.86, 0.62], [1.2, 0.82], [0.5, 0.96], [-0.6, 0.94], [-1.7, 0.86]], mid: 0.62, sill: 0.34, n: 2.5, wheels: [1.36, -1.26, 0.42, 0.5, 0.36], closed: [0, 1] },
    tub: [0.62, -0.72, 0.64], seat: { x: 0.31, z: -0.24, top: 1.62 }, track: [0.92, 0.94], rim: 3, ex: [0.2, 0.9, -1.98], br: [0.34, 0.86], noPlate: true,
    draw(k) {
       const T = (p, r = 0.034) => k.sh.tube(p, r, k.second, { mirror: true, seg: 7 });
      T([[0.6, 0.92, 0.78], [0.56, 1.5, 0.24], [0.52, 1.72, -0.06], [0.52, 1.74, -0.56], [0.58, 1.36, -0.94], [0.5, 0.8, -1.5]]); T([[0.72, 0.6, 0.62], [0.78, 0.96, 0.1], [0.62, 1.46, -0.84]], 0.028); for (const [y, z, x] of [[1.66, 0.04, 0.54], [1.74, -0.52, 0.52]]) k.sh.tube([[-x, y, z], [x, y, z]], 0.032, k.second, { seg: 7 });
      k.sh.rbox(0, 1.78, -0.28, 0.98, 0.05, 0.62, 0.022, k.paint); for (const x of [0.16, 0.42]) lampPod(k, x, 1.84, 0.06, 0.2, 0.075); lampF(k, 0.34, 0.72, 0.1, 0.1, { n: 2 });
      for (const [z, r] of [[1.36, 0.42], [-1.26, 0.5]]) { // arms, springs and mudguards
        for (const o of [0.24, -0.28]) k.sh.tube([[0.4, 0.5, z + o], [0.86, r, z]], 0.03, TRIM, { mirror: true }); k.sh.tube([[0.52, 0.98, z - 0.06], [0.8, r + 0.06, z]], 0.055, k.second, { mirror: true, seg: 8 });
        const rows = []; for (let i = 0; i <= 9; i++) { const a = 0.35 + (i / 9) * 2.2, R = r + 0.11, c = z + Math.cos(a) * R, y = r + Math.sin(a) * R; rows.push([[0.7, y - 0.05, c], [0.74, y + 0.01, c], [0.95, y + 0.035, c], [1.12, y + 0.005, c], [1.15, y - 0.06, c]]); } k.sh.grid(rows, k.paint, { mirror: true }); k.sh.grid(rows, DARK, { mirror: true, flip: true });
      }
      k.sh.rbox(0, 0.84, -1.42, 0.56, 0.36, 0.5, 0.1, TRIM); for (const s of [0.12, 0.24]) k.sh.tube([[s, 0.94, -1.5], [s + 0.02, 1.02, -1.72], [s, 0.9, -1.9]], 0.035, CHROME, { mirror: true }); lampR(k, 0.34, 0.8, 0.06, 0.06, { n: 2 }); k.sh.tube([[-0.5, 0.42, 1.72], [-0.42, 0.42, 2.02], [0.42, 0.42, 2.02], [0.5, 0.42, 1.72]], 0.04, k.second, { seg: 7 });
      k.sh.tube([[0.8, 0.34, 0.86], [0.88, 0.32, 0.5], [0.88, 0.32, -0.6], [0.8, 0.34, -0.76]], 0.045, k.second, { mirror: true }); k.sh.tube([[-0.5, 0.95, -1.5], [-0.5, 2.3, -1.62]], 0.012, TRIM, { seg: 4 }); k.sh.rbox(-0.5, 2.24, -1.76, 0.015, 0.17, 0.27, 0.006, k.second, { seg: 1 });
    },
  },
  roadster: { // small, open and round, headrest humps behind the seats
    body: { z: [2.0, -1.92], round: [0.8, 0.6], end: [0.44, 0.42], w: [[2.0, 0.82], [1.3, 0.95], [0.1, 0.89], [-1.24, 0.99], [-1.92, 0.82]], top: [[2.0, 0.6], [1.5, 0.74], [0.7, 0.86], [-0.4, 0.88], [-1.2, 0.9], [-1.92, 0.78]], mid: 0.52, sill: 0.18, n: 2.4, fender: [0.12, 0.13], crest: 0.76, wheels: [1.3, -1.24, 0.37, 0.39, 0.29] },
    tub: [0.5, -0.74, 0.64], seat: { x: 0.32, z: -0.3, top: 1.36, col: '#7a4a38' }, rim: 2, ex: [0.34, 0.26], br: [0.6, 0.66],
    draw(k) {
       screen(k, 0.76, 0.3, 0.72, 0.62, 1.2, CHROME); humps(k, 0.32, -0.7, 0.86, 0.23, 0.24); lampF(k, 0.6, 0.66, 0.115, 0.12, { n: 2, rim: CHROME }); mouth(k, 0.38, 0.4, 0.1, { n: 2 }); lampR(k, 0.6, 0.66, 0.08, 0.08, { n: 2 }); lampR(k, 0.4, 0.63, 0.05, 0.05, { n: 2 });
      diffuser(k, 0.32, 0.46, 0.08); mirrors(k, 0.52, 0.94, { col: CHROME }); pipes(k, 0.34, 0.26); k.b.stripe(k.sh, -0.16, 0.16, 1.76, 0.8, k.second, { x2: -0.22, x3: 0.22 }); door(k, 0.44, -0.5, 0.32, 0.82); vent(k, 0.82, 0.58, 0.12, 0.05, { n: 2 }); k.b.flank(k.sh, 0.84, -0.8, 0.2, 0.27, CHROME);
    },
  },
  van: { // the band bus: a tall glasshouse, upright lamps under a brow, a rising wave along the side
    body: { z: [2.12, -2.2], round: [0.5, 0.36], end: [0.72, 0.6], w: [[2.12, 0.94], [1.2, 1.0], [-1.3, 1.02], [-2.2, 0.95]], top: [[2.12, 0.96], [1.7, 1.06], [1.2, 1.12], [-1.6, 1.12], [-2.2, 1.1]], mid: 0.84, sill: 0.25, n: 3.4, fender: [0.03, 0.02], wheels: [1.4, -1.38, 0.38, 0.38, 0.27] },
    cab: { f: 1.94, r: -2.16, rf: 1.1, rr: -1.96, h: 1.98, hr: 1.96, wb: 0.93, wt: 0.76, n: 4.6, a: 51, b: -49, cw: 7, pw: 4, mid: [30, -2, -30], crown: 0.09, bulge: 0.045, belt: 0.06 }, roof: 'second', rim: 1, ex: [0.6, 0.26], br: [0.78, 0.86],
    draw(k) {
      for (const x of [0.52, 0.72]) lampF(k, x, 0.74, 0.055, 0.13, { n: 4 }); k.b.patch(k.sh, 'front', 0, 0.93, 0.84, 0.03, k.second, { mirror: false, n: 9, seg: 30, off: 0.014 }); for (const y of [0.62, 0.71, 0.8]) k.b.patch(k.sh, 'front', 0, y, 0.34, 0.018, DARK, { mirror: false, n: 9, seg: 24, off: 0.012 }); k.sh.rbox(0, 0.32, 2.06, 1.76, 0.15, 0.22, 0.07, CHROME); k.sh.rbox(0, 0.36, -2.18, 1.78, 0.15, 0.18, 0.07, CHROME); lampR(k, 0.76, 0.84, 0.06, 0.15, { n: 2.4 }); mirrors(k, 1.46, 1.2, { col: CHROME });
      k.b.flank(k.sh, 1.0, -0.95, [[1.0, 0.42], [0.2, 0.5], [-0.95, 0.72]], [[1.0, 0.5], [0.2, 0.66], [-0.95, 1.0]], k.second, { n: 18 }); door(k, 1.0, 0.14, 0.34, 1.02); door(k, 0.08, -0.96, 0.34, 1.02); k.sh.rbox(0, 2.15, -0.5, 1.2, 0.16, 2.1, 0.075, k.paint); k.sh.tube([[0.66, 2.04, 0.76], [0.66, 2.2, 0.62], [0.66, 2.2, -1.6], [0.66, 2.04, -1.74]], 0.024, CHROME, { mirror: true }); pipes(k, 0.6, 0.26);
    },
  },
  cab: { // the Valmora taxi: a round, friendly hire car with a lamp on top
    body: { z: [2.14, -2.12], round: [0.56, 0.5], end: [0.6, 0.48], w: [[2.14, 0.9], [1.34, 0.99], [0, 0.95], [-1.32, 1.0], [-2.12, 0.86]], top: [[2.14, 0.8], [1.6, 0.93], [0.9, 1.0], [-1.2, 1.02], [-2.12, 0.9]], mid: 0.58, sill: 0.22, n: 2.8, fender: [0.11, 0.09], crest: 0.8, wheels: [1.36, -1.32, 0.39, 0.39, 0.28] },
    cab: { f: 0.98, r: -1.62, rf: 0.34, rr: -0.98, h: 1.62, hr: 1.58, wb: 0.86, wt: 0.68, n: 3.2, a: 49, b: -44, cw: 11, mid: [-2], crown: 0.085, bulge: 0.05 }, roof: 'cream', ex: [0.5, 0.26], br: [0.7, 0.72],
    draw(k) {
      lampF(k, 0.63, 0.74, 0.12, 0.12, { n: 2, rim: CHROME }); k.b.patch(k.sh, 'front', 0, 0.6, 0.34, 0.15, CHROME, { mirror: false, n: 2.4, seg: 24 }); mouth(k, 0.6, 0.3, 0.12, { n: 2.4, off: 0.016 }); k.sh.rbox(0, 0.36, 2.1, 1.66, 0.13, 0.2, 0.06, CHROME); k.sh.rbox(0, 0.38, -2.08, 1.62, 0.13, 0.2, 0.06, CHROME); lampR(k, 0.68, 0.72, 0.07, 0.12, { n: 2.2 });
      for (let i = 0; i < 16; i++) k.b.flank(k.sh, 1.0 - i * 0.12, 0.88 - i * 0.12, 0.68 + (i % 2) * 0.075, 0.755 + (i % 2) * 0.075, DARK, { n: 1, off: 0.009 }); k.b.flank(k.sh, 1.0, -0.92, 0.655, 0.672, CREAM, { n: 8 }); // chequer band
      k.sh.rbox(0, 1.8, -0.24, 0.62, 0.2, 0.26, 0.09, CREAM, { glow: 0.9, tx: 0.9 }); k.sh.rbox(0, 1.69, -0.24, 0.7, 0.06, 0.32, 0.026, DARK, { seg: 1 }); mirrors(k, 0.76, 1.04, { col: CHROME }); door(k, 0.68, -0.18, 0.32, 0.96); door(k, -0.24, -0.88, 0.5, 0.96); pipes(k, 0.5, 0.26); k.b.stripe(k.sh, -0.24, 0.24, 1.86, 1.02, CREAM);
    },
  },
  // ---------------------------------------------------------------- special cars
  firn: { // snow runner: hooped arches, ski sills, sled nose
    body: { z: [2.2, -2.02], round: [0.8, 0.4], end: [0.6, 0.4], w: [[2.2, 0.84], [1.42, 0.96], [0.2, 0.88], [-1.4, 0.98], [-2.02, 0.84]], top: [[2.2, 0.98], [1.6, 1.06], [0.9, 1.12], [-0.8, 1.16], [-2.02, 1.16]], mid: 0.78, sill: 0.44, n: 2.7, fender: [0.2, 0.18], fenderLen: 0.5, crest: 0.84, wheels: [1.42, -1.4, 0.52, 0.52, 0.4], gap: 0.1 },
    cab: { f: 1.06, r: -1.82, rf: 0.2, rr: -0.94, h: 1.66, hr: 1.62, wb: 0.8, wt: 0.58, n: 2.7, a: 46, b: -36, cw: 16, mid: [], crown: 0.06, bulge: 0.06 }, roof: 'second', lip: 'second', rim: 3, ex: [0.3, 0.62], br: [0.62, 1.0],
    draw(k) {
      lampF(k, 0.56, 0.98, 0.14, 0.04, { rot: 0.25, n: 4 }); mouth(k, 0.78, 0.4, 0.08); k.sh.tube([[0.5, 0.5, 2.42], [0.62, 0.36, 2.3], [0.98, 0.32, 1.3], [1.04, 0.31, 0.6], [1.04, 0.31, -0.7], [0.96, 0.34, -1.1]], 0.06, k.second, { mirror: true, seg: 8 }); k.sh.tube([[-0.5, 0.5, 2.42], [-0.3, 0.62, 2.44], [0.3, 0.62, 2.44], [0.5, 0.5, 2.42]], 0.06, k.second, { seg: 8 });
      for (const z of [0.5, -0.5]) k.sh.tube([[0.8, 0.5, z], [1.04, 0.33, z]], 0.04, TRIM, { mirror: true }); for (const x of [0.16, 0.42]) lampPod(k, x, 1.8, 0.02, 0.2, 0.065); k.sh.foil(1.7, -1.02, 0.56, 0.34, 0.03, k.second, { sweep: 0.1, lift: -0.06, tilt: 0.02 }); lampR(k, 0.56, 1.0, 0.16, 0.035, { rot: 0.2, n: 5 }); diffuser(k, 0.6, 0.52, 0.12);
      pipes(k, 0.3, 0.62, 0.07); mirrors(k, 0.74, 1.18); k.b.patch(k.sh, 'top', 0, 1.32, 0.2, 0.2, DARK, { mirror: false, n: 2.4 }); k.b.flank(k.sh, 0.84, -0.82, [[0.84, 0.92], [-0.82, 0.8]], [[0.84, 0.98], [-0.82, 0.98]], k.second); door(k, 0.6, -0.5, 0.62, 1.08);
    },
  },
  shell: { // armoured dome on hidden hips, hoops all round
    body: { z: [2.18, -2.18], round: [0.9, 0.9], end: [0.5, 0.4], w: [[2.18, 0.96], [1.3, 1.08], [0, 1.1], [-1.3, 1.1], [-2.18, 0.96]], top: [[2.18, 0.84], [1.5, 1.04], [0.8, 1.2], [-0.8, 1.26], [-1.5, 1.14], [-2.18, 0.86]], mid: 0.6, sill: 0.22, n: 2.3, fender: [0.05, 0.05], wheels: [1.38, -1.38, 0.43, 0.43, 0.34], gap: 0.07 },
    cab: { f: 1.02, r: -1.24, rf: 0.32, rr: -0.72, h: 1.56, hr: 1.54, wb: 0.72, wt: 0.46, n: 2.3, a: 44, b: -40, cw: 12, mid: [2], crown: 0.08, bulge: 0.07, belt: 0.2, rail: 0.82 }, ex: [0.44, 0.36], br: [0.6, 0.78],
    draw(k) {
      for (const z of [1.26, -1.3]) k.sh.tube(Array.from({ length: 15 }, (_, i) => { const x = 1 - (i / 14) * 2, X = Math.sign(x) * Math.pow(Math.abs(x), 0.9) * k.b.W(z) * 0.98; return [X, k.b.topY(X, z), z]; }), 0.04, k.second, { seg: 7 }); // seams between the plates
      for (const [y, r] of [[0.42, 0.075], [0.64, 0.05]]) for (const s of [1, -1]) k.sh.tube([[1.0, 1.62], [0.86, 2.1], [0.5, 2.34], [-0.5, 2.34], [-0.86, 2.1], [-1.0, 1.62]].map(([x, z]) => [x, y, z * s]), r, y < 0.5 ? k.second : TRIM, { seg: 8 }); k.sh.tube([[1.1, 0.42, 0.86], [1.2, 0.42, 0.6], [1.2, 0.42, -0.6], [1.1, 0.42, -0.86]], 0.07, k.second, { mirror: true, seg: 8 });
      lampF(k, 0.56, 0.84, 0.13, 0.07, { rot: 0.2, n: 2.2 }); lampR(k, 0.56, 0.82, 0.15, 0.05, { rot: -0.1, n: 2.4 }); for (const z of [0.42, -0.42]) { k.b.patch(k.sh, 'side', z, 0.78, 0.34, 0.19, k.light, { off: 0.03, dome: 0.03 }); k.b.patch(k.sh, 'side', z, 0.78, 0.38, 0.23, k.dark, { off: 0.012 }); } pipes(k, 0.44, 0.36, 0.08); k.sh.rbox(0, 1.66, -0.2, 0.36, 0.09, 0.42, 0.04, k.second); mirrors(k, 0.66, 1.16, { col: TRIM });
    },
  },
  stream: { // silver teardrop, rear wheels hidden, a fin like a fish
    body: { z: [2.36, -2.62], round: [1.2, 1.7], end: [0.3, 0.3], w: [[2.36, 0.92], [1.3, 1.0], [0, 0.98], [-1.3, 0.95], [-2.62, 0.62]], top: [[2.36, 0.56], [1.5, 0.76], [0.6, 0.88], [-0.6, 0.9], [-1.6, 0.8], [-2.62, 0.52]], mid: 0.46, sill: 0.13, n: 2.15, fender: [0.12, 0.04], crest: 0.8, fenderLen: 0.8, wheels: [1.42, -1.38, 0.37, 0.37, 0.26], gap: 0.045, closed: [1] },
    cab: { f: 1.12, r: -2.2, rf: 0.1, rr: -0.7, h: 1.2, hr: 1.13, wb: 0.68, wt: 0.42, n: 2.1, a: 40, b: -26, cw: 26, mid: [], crown: 0.06, bulge: 0.07, blind: true }, track: [0.87, 0.64], rim: 1, ex: [0.12, 0.4], br: [0.28, 0.56],
    draw(k) {
      k.b.stripe(k.sh, -0.62, 0.62, 2.16, 1.96, LAMP, { glow: 0.95, n: 4, x2: -0.7, x3: 0.7, off: 0.012 }); mouth(k, 0.27, 0.36, 0.05, { n: 2 }); k.b.patch(k.sh, 'side', -1.38, 0.4, 0.46, 0.25, k.light, { n: 2.4, off: 0.012, dome: 0.03, seg: 22 }); k.b.patch(k.sh, 'side', -1.38, 0.4, 0.485, 0.275, k.dark, { n: 2.4, seg: 22 });
      const f = []; for (let i = 0; i <= 12; i++) { const t = i / 12, z = -0.5 - t * 2.1, h = Math.sin(Math.pow(t, 1.4) * Math.PI * 0.62) * 0.42, w = 0.035 * (1 - t * 0.6), y = Math.max(k.b.topY(0, Math.max(z, -2.55)), 1.24 - t * 0.9); f.push([[w, y - 0.1, z], [0.02, y + h * 0.6, z - 0.05], [0, y + h, z - 0.1], [-0.02, y + h * 0.6, z - 0.05], [-w, y - 0.1, z]]); } k.sh.grid(f, k.second, { flip: true, closed: true });
      bar(k, 0.52, 0.26, 0.022); k.b.flank(k.sh, 1.0, -2.2, [[1, 0.52], [-2.2, 0.47]], [[1, 0.55], [-2.2, 0.49]], k.second, { n: 20 }); mirrors(k, 0.62, 0.94); pipes(k, 0.12, 0.4, 0.05); vent(k, 0.72, 0.42, 0.16, 0.05, { n: 2 });
    },
  },
  comet: { // yesterday's idea of a rocket: chrome nose cone, bubble, three fins, one enormous jet
    body: { z: [2.5, -2.2], round: [1.5, 0.7], end: [0.12, 0.62], w: [[2.5, 0.8], [1.4, 0.9], [0, 0.92], [-1.4, 1.0], [-2.2, 0.8]], top: [[2.5, 0.72], [1.4, 0.88], [0, 0.94], [-1.4, 0.98], [-2.2, 0.92]], mid: 0.56, sill: 0.2, n: 2.05, fender: [0.12, 0.1], crest: 0.84, crestW: 0.16, fenderLen: 0.6, wheels: [1.4, -1.36, 0.39, 0.42, 0.3], gap: 0.06 },
    cab: { f: 0.86, r: -0.98, rf: 0.22, rr: -0.42, h: 1.3, hr: 1.28, wb: 0.6, wt: 0.34, n: 2, a: 30, b: -88, cw: 1, pw: 3, mid: [], crown: 0.09, bulge: 0.12, glassRoof: true, rail: 0.96 }, rim: 1, ex: [0.04, 0.66, -2.42], br: [0.84, 1.06], noPlate: true,
    draw(k) {
      lathe(k, [[2.86, 0], [2.84, 0.02], [2.72, 0.045], [2.62, 0.1], [2.44, 0.19], [2.26, 0.26], [2.1, 0.27]], 0, 0.57, CHROME, { sy: 0.9 }); lathe(k, [[-1.9, 0.33], [-2.2, 0.36], [-2.46, 0.33], [-2.5, 0.29], [-2.36, 0.24], [-2.2, 0]], 0, 0.66, (i) => (i < 3 ? CHROME : i < 4 ? '#5a2a22' : ['#ff8a3a', 1.1])); const tip = fin(k, 0.72, 0.5, 0.46, -1.0, 1.2); fin(k, 0, 0, 0.7, -0.92, 1.25, 0.86);
      lathe(k, [[0.12, 0.03], [0.04, 0.062], [-0.08, 0.055], [-0.16, 0]].map(([z, r]) => [tip[2] + z, r]), tip[0], tip[1] - 0.02, TAIL, { mirror: true }); lampF(k, 0.58, 0.66, 0.1, 0.11, { n: 2, rim: CHROME }); k.b.flank(k.sh, 0.96, -0.92, [[0.96, 0.56], [-0.92, 0.5]], [[0.96, 0.6], [-0.92, 0.66]], k.second); k.sh.tube([[0.93, 0.3, 0.9], [0.98, 0.28, 0.6], [0.98, 0.28, -0.74], [0.96, 0.3, -0.9]], 0.05, CHROME, { mirror: true, seg: 8 }); for (const z of [0.5, 0.2, -0.1]) k.b.patch(k.sh, 'side', z, 0.76, 0.06, 0.06, CHROME, { n: 2 });
    },
  },
  manta: { // a flying wing that happens to have wheels
    body: { z: [2.1, -2.0], round: [1.2, 0.4], end: [0.36, 0.62], w: [[2.1, 0.92], [1.3, 1.02], [0, 1.0], [-1.3, 1.08], [-2.0, 0.98]], top: [[2.1, 0.54], [1.36, 0.74], [0.2, 0.8], [-1.0, 0.8], [-2.0, 0.66]], mid: 0.42, sill: 0.14, n: 2.1, fender: [0.24, 0.2], crest: 0.84, crestW: 0.18, fenderLen: 0.6, wheels: [1.36, -1.3, 0.37, 0.4, 0.32], gap: 0.05 },
    cab: { f: 1.12, r: -1.5, rf: 0.14, rr: -0.5, h: 1.04, hr: 1.0, wb: 0.6, wt: 0.34, n: 2.1, a: 36, b: -30, cw: 30, mid: [], crown: 0.05, bulge: 0.07, blind: true, glassRoof: true }, ex: [0.3, 0.46], br: [0.5, 0.58],
    draw(k) {
      const rows = []; for (let i = 0; i <= 14; i++) { const t = i / 14, x = 0.82 + t * 0.44, y = 0.44 + Math.pow(t, 3) * 0.5, c = 1.72 * Math.pow(1 - t * 0.86, 0.8), zc = -0.12 - t * 1.25, th = 0.075 * (1 - t * 0.7); rows.push([[0.5, 0], [0.3, 0.7], [0, 1], [-0.3, 0.6], [-0.5, 0], [-0.3, -0.4], [0, -0.6], [0.3, -0.5]].map(([a, b]) => [x - Math.pow(t, 3) * b * th, y + b * th, zc + a * c])); }
      const e = rows[14], m = [e[2][0] + 0.01, (e[2][1] + e[6][1]) / 2, (e[0][2] + e[4][2]) / 2]; rows.push(e.map(() => m)); k.sh.grid(rows, (i) => (i > 9 ? k.second : k.paint), { closed: true, mirror: true, flip: true }); // curled wing tips
      k.sh.tube([[0.26, 0.42, 1.92], [0.34, 0.34, 2.26], [0.3, 0.26, 2.4]], 0.075, k.paint, { mirror: true, seg: 8, r1: 0.03 }); lampF(k, 0.58, 0.62, 0.15, 0.032, { rot: 0.3, n: 3 }); mouth(k, 0.27, 0.3, 0.06, { n: 2 }); lampR(k, 0.5, 0.6, 0.2, 0.024, { rot: 0.24, n: 5 }); k.sh.tube([[0, 0.62, -1.9], [0, 0.72, -2.3], [0, 0.86, -2.74]], 0.05, k.second, { r1: 0.012, seg: 7 });
      diffuser(k, 0.28, 0.5, 0.08); pipes(k, 0.3, 0.46, 0.06); k.b.stripe(k.sh, 0.1, 0.16, 1.9, 1.16, k.second, { mirror: true, x2: 0.42, x3: 0.5 }); for (let i = 0; i < 3; i++) k.b.patch(k.sh, 'top', 0.62, -1.1 - i * 0.2, 0.13, 0.035, DARK, { rot: 0.4, n: 2.4 });
    },
  },
  crown: { // the last car: split tail, floating rear wing, a spine of light
    body: { z: [2.44, -2.2], round: [0.9, 0.34], end: [0.44, 0.4], w: [[2.44, 0.92], [1.5, 1.05], [0.2, 0.86], [-0.5, 0.92], [-1.42, 1.12], [-2.2, 1.0]], top: [[2.44, 0.4], [1.6, 0.56], [0.8, 0.7], [-0.4, 0.8], [-1.4, 0.8], [-2.2, 0.76]], mid: [[2.44, 0.34], [1.4, 0.44], [-2.2, 0.52]], sill: 0.12, n: 2.4, fender: [0.24, 0.24], crest: 0.8, crestW: 0.2, fenderLen: 0.66, wheels: [1.5, -1.42, 0.39, 0.43, 0.38], gap: 0.05 },
    cab: { f: 1.24, r: -1.7, rf: 0.12, rr: -0.5, h: 1.09, hr: 1.05, wb: 0.68, wt: 0.42, n: 2.2, a: 40, b: -24, cw: 34, mid: [], crown: 0.05, bulge: 0.08, blind: true }, ex: [0.14, 0.62], br: [0.7, 0.72],
    draw(k) {
      const glow = '#ffd88a', line = (p, r) => k.sh.tube(p, r, glow, { glow: 1.6, seg: 4, mirror: true }); for (let i = 0; i < 9; i++) k.sh.rbox(0, (i < 3 ? 1.155 - i * 0.012 : 1.12 - Math.pow((i - 2) / 7, 1.3) * 0.34), 0.05 - i * 0.2, 0.1 - i * 0.004, 0.05, 0.13, 0.024, glow, { glow: 1.6, seg: 1, rx: i > 2 ? -0.12 : 0 });
      lampF(k, 0.66, 0.6, 0.13, 0.03, { rot: 0.5, n: 3 }); lampF(k, 0.76, 0.5, 0.09, 0.022, { rot: 0.5, n: 3 }); mouths(k, 0.62, 0.28, 0.2, 0.09, { rot: 0.35, n: 2.4 }); mouth(k, 0.24, 0.24, 0.05, { n: 2.4 }); splitter(k, 0.88, 2.2, 0.1, 0.4, k.second); vent(k, -0.5, 0.52, 0.42, 0.17, { rot: -0.12, n: 2 });
      const blade = []; for (let i = 0; i <= 10; i++) { const t = i / 10, z = 0.62 - t * 1.75, y = 0.62 + t * 0.2, x = k.b.sideX(y, z) + 0.05 + Math.sin(t * Math.PI) * 0.05; blade.push([[x - 0.02, y + 0.07, z], [x + 0.025, y, z], [x - 0.02, y - 0.07, z]]); } for (const flip of [false, true]) k.sh.grid(blade, k.second, { mirror: true, flip }); line(blade.map((q) => [q[1][0] + 0.004, q[1][1], q[1][2]]), 0.01); // blade over the side duct
      const tail = []; for (let i = 0; i <= 12; i++) { const t = i / 12, x = 0.8 + Math.sin(t * 1.6) * 0.12, y = 0.86 + t * t * 0.42, r = 0.13 * (1 - t * 0.75) + 0.02; tail.push(Array.from({ length: 10 }, (_, j) => { const a = (j / 10) * TAU; return [x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r, -1.2 - t * 1.4]; })); } tail.push(tail[12].map(() => [0.92, 1.28, -2.62])); k.sh.grid(tail, (i) => (i > 7 ? k.second : k.paint), { closed: true, mirror: true, flip: true }); k.sh.foil(1.24, -2.42, 0.9, 0.3, 0.032, k.second, { sweep: -0.1, lift: 0.02 }); // twin booms carry the wing
      k.b.patch(k.sh, 'rear', 0, 0.56, 0.72, 0.15, DARK, { mirror: false, seg: 28, n: 4 }); lampR(k, 0.56, 0.74, 0.34, 0.018, { rot: 0.16, n: 8, seg: 24 }); lampR(k, 0.2, 0.7, 0.07, 0.018, { rot: -0.5, n: 8 }); pipes(k, 0.14, 0.6, 0.08); diffuser(k, 0.28, 0.62, 0.09); mirrors(k, 0.76, 0.92, { col: k.second }); k.b.flank(k.sh, 0.98, -0.88, 0.13, 0.2, k.second); line([[0.16, 2.2], [0.3, 1.7], [0.46, 1.2]].map(([x, z]) => [x, k.b.topY(x, z) + 0.006, z]), 0.011);
    },
  },
};
