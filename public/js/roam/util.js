// Small helpers shared by the free-roam modules. No DOM, no three.js.
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const TAU = Math.PI * 2;
/** Signed smallest angle, -PI..PI. */
export function wrap(a) { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; }
export function mulberry(a) {
  a = (a >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (rng, list) => list[Math.floor(rng() * list.length)];
/** Stable 32-bit hash of a string. */
export function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
/** 1-3 stars for a score against ascending targets; pass lowerIsBetter for times. */
export function starsFor(score, targets, lowerIsBetter = false) {
  let n = 0;
  for (const t of targets) if (lowerIsBetter ? score <= t : score >= t) n++;
  return n;
}
