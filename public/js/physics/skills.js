// Special-car skills. The catalogue names them ({id, value}); this file says what they do to the driving model.
export const NO_SKILL = Object.freeze({ id: null, value: 0 });
const DEFAULTS = { trailborn: 1, shield: 1, slipstream: 1.5, padrush: 1.5, airtime: 1.6, afterglow: 0.02 };

/** skill: id or {id, value}. Unknown or missing skills do nothing. */
export function readSkill(skill, enabled = true) {
  const id = typeof skill === 'string' ? skill : skill?.id;
  if (!enabled || !Object.hasOwn(DEFAULTS, id ?? '')) return NO_SKILL;
  const v = Number(skill.value);
  return { id, value: Number.isFinite(v) && v > 0 ? Math.min(v, 3) : DEFAULTS[id] };
}
export const skillValue = (skill, id, otherwise) => (skill && skill.id === id ? skill.value : otherwise);
