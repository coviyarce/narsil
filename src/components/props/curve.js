// The knob curve (PLAN 3.9): CpKnob runs on a 0..1000 position scale and this file maps a position to the real
// value and back. The code always holds the real value; positions never leave the knob. Pure maths, no Vue.

export const POSITIONS = 1000

/** @typedef {{ min: number, max: number, curve?: 'lin' | 'log', step?: number, unit?: string }} Range */

const finite = (n) => typeof n === 'number' && Number.isFinite(n)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

/** A log curve needs a positive range; anything else (a range through 0 or below) is linear. */
export function effectiveCurve(/** @type {Range} */ r) {
  return r.curve === 'log' && r.min > 0 && r.max > r.min ? 'log' : 'lin'
}

/** Decimal places of a step such as 0.01 (2) or 5 (0). */
export function decimals(step) {
  if (!finite(step) || step <= 0) return 0
  const [mantissa, exp] = String(step).split('e-')
  const frac = mantissa.split('.')[1]?.length ?? 0
  return exp ? Number(exp) + frac : frac
}

/** Round to the nearest step counted from min, inside the range, free of float noise (0.1 + 0.2). */
export function snap(value, /** @type {Range} */ r) {
  const v = clamp(value, r.min, r.max)
  const step = r.step
  if (!finite(step) || step <= 0) return v
  const n = Math.round((v - r.min) / step)
  const out = Number((r.min + n * step).toFixed(Math.min(12, Math.max(decimals(step), decimals(r.min)))))
  return clamp(out, r.min, r.max)
}

/** Real value to knob position (0..1000, not rounded). */
export function valueToPos(value, /** @type {Range} */ r) {
  const v = clamp(value, r.min, r.max)
  if (!(r.max > r.min)) return 0
  const t = effectiveCurve(r) === 'log' ? Math.log(v / r.min) / Math.log(r.max / r.min) : (v - r.min) / (r.max - r.min)
  return t * POSITIONS
}

/** Knob position to real value, rounded to the step. The ends are exact. */
export function posToValue(pos, /** @type {Range} */ r) {
  const t = clamp(pos, 0, POSITIONS) / POSITIONS
  if (t <= 0) return r.min
  if (t >= 1) return r.max
  const raw = effectiveCurve(r) === 'log' ? r.min * Math.pow(r.max / r.min, t) : r.min + t * (r.max - r.min)
  return snap(raw, r)
}

/** "800 Hz", "0.2 s", "-3.5": the real value with the step's decimals and the unit. Also the aria-valuetext. */
export function formatValue(value, /** @type {Range} */ r) {
  const text = Number(value).toFixed(decimals(r.step))
  return r.unit ? `${text} ${r.unit}` : text
}

/**
 * The knob's keyboard step in positions (CpKnob moves by it on an arrow, by ten of it on PageUp/PageDown). One step
 * must move the real value by at least one property step, or snapping puts it back and the key does nothing
 * (Envelope 0..9 step 0.1 is 11.1 positions per step). Linear: the step's share of the span. Log: the step's width
 * at the bottom of the range, where a step is widest in positions. Never below 1 position.
 */
export function knobStep(/** @type {Range} */ r) {
  const step = r.step
  if (!finite(step) || step <= 0 || !(r.max > r.min)) return 1
  const span = effectiveCurve(r) === 'log' ? Math.log((r.min + step) / r.min) / Math.log(r.max / r.min) : step / (r.max - r.min)
  return Math.max(1, Math.ceil(POSITIONS * span - 1e-9))
}
