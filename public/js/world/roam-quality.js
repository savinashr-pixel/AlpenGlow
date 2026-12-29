// What each quality level means in Valmora. low, medium and high are the desktop levels; phone is made for mobile browsers.
// split: how far fine ground reaches; reach: how far plants and props reach; homes: distance where buildings swap to their far model;
// shadow: map size (0 = none) and box; octaves: cloud detail; density, puffs: particles; ring: points per side in the far ranges;
// detail: swap distance of near plant models; small: range of flowers and ferns; lanes: strips across a dirt track; sea: water grid (m);
// topLit: light road shoulders from above even where their back shows (removes a thin dark line beside some roads);
// slim: pack finished models into bytes; grain: fine noise on the ground; near, cars, seen: distance for full car models, how many cars are drawn, and how far off;
// faces: distance for drivers; foot: distance for people on foot; roads: distance of the last road tile drawn; arena: football ground.
import { BufferAttribute } from 'three';

const DESK = { split: 1, reach: 1, homes: 430, shadow: 2048, box: 90, octaves: 5, density: 1, puffs: 340, ring: 256, detail: 1, small: 1, lanes: 8, sea: 16, slim: false, topLit: false, grain: true, near: 55, cars: 63, seen: 700, faces: 60, foot: 170, roads: 1e9, arena: [1500, 800] };
const LEVELS = {
  high: DESK,
  medium: { ...DESK, reach: 0.78, shadow: 1024, box: 65, density: 0.7 },
  low: { ...DESK, split: 0.8, reach: 0.55, shadow: 0, box: 65, octaves: 3, density: 0.35, puffs: 140 },
  phone: { ...DESK, split: 0.6, reach: 0.4, homes: 190, shadow: 0, box: 65, octaves: 2, density: 0.2, puffs: 80, ring: 64, detail: 0.4, small: 0.5, lanes: 4, sea: 32, slim: true, topLit: true, grain: false, near: 16, cars: 16, seen: 330, faces: 26, foot: 80, roads: 1500, arena: [700, 420] },
};
export const levelOf = (quality) => LEVELS[quality] || LEVELS.high;

/** Packs a finished model's normals and colours into bytes: the same picture from about half the memory. */
export function slim(geo) {
  const n = geo.attributes.normal, c = geo.attributes.color; if (n?.array instanceof Float32Array) { const out = new Int8Array(n.count * 4); for (let i = 0; i < n.count; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(n.array[i * 3 + k] * 127); geo.setAttribute('normal', new BufferAttribute(out, 4, true)); }
  if (c?.array instanceof Float32Array && c.array.every((v) => v <= 1.001)) { const out = new Uint8Array(c.array.length); for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.max(0, Math.min(1, c.array[i])) * 255); geo.setAttribute('color', new BufferAttribute(out, 3, true)); }
}
