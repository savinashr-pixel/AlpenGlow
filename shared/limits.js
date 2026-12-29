// The speed limit, in one place (physics owns this file). m/s. Pure numbers and helpers; runs in Node and the browser.
export const MAX_SPEED = 83.3;        // 300 km/h: nothing on wheels goes faster, whatever is helping it
/** What helps, in m/s on top of the car's own top speed. They add up with less and less effect instead of multiplying. */
export const EXTRA = { nitro: 10, boost: 3, draft: 2.6 };
const KNEE = 79.5;                    // from here on the approach to the ceiling gets softer

/** Eases any wanted top speed under the ceiling: unchanged up to KNEE, never above MAX_SPEED. */
export const softTop = (v) => (v <= KNEE ? v : KNEE + (MAX_SPEED - KNEE) * (1 - Math.exp(-(v - KNEE) / (MAX_SPEED - KNEE))));
/** Top speed with help. nitro, boost: on or off; draft 0..1 (times any skill). The biggest help counts in full, the rest at 40 %. */
export function helpedTop(base, nitro, boost, draft) {
  const a = nitro ? EXTRA.nitro : 0, b = boost ? EXTRA.boost : 0, c = EXTRA.draft * draft, most = Math.max(a, b, c);
  return softTop(base + most + 0.4 * (a + b + c - most));
}
