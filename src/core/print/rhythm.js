// Rhythm strings (PLAN 3.6 invariant 7): a rhythm value holds 16 steps per bar; the printed string uses the
// shortest of 4, 8 or 16 slots per bar that represents the steps exactly. Every slot is one token, so every step
// that exists in the string lights when it plays. Several bars print as "<[...] [...]>".

export const SLOT_COUNTS = [4, 8, 16]

/** The slots (token or '~') of one bar of 16 steps, using the fewest slots that keep every step. */
export function compressBar(/** @type {boolean[]} */ bar, /** @type {string} */ token) {
  for (const slots of SLOT_COUNTS) {
    const stride = 16 / slots
    if (bar.every((on, i) => !on || i % stride === 0)) {
      return Array.from({ length: slots }, (_, k) => (bar[k * stride] ? token : '~'))
    }
  }
  return bar.map((on) => (on ? token : '~')) // unreachable: 16 slots are always exact
}

/**
 * The mini-notation text (without quotes) of a rhythm value.
 * @param {{ bars: number, token: string, steps: boolean[] }} rhythm
 */
export function rhythmText(rhythm) {
  const bars = Math.max(1, rhythm.bars | 0)
  const parts = []
  for (let b = 0; b < bars; b++) {
    const bar = Array.from({ length: 16 }, (_, i) => rhythm.steps[b * 16 + i] === true)
    parts.push(compressBar(bar, rhythm.token).join(' '))
  }
  return bars === 1 ? parts[0] : `<${parts.map((p) => `[${p}]`).join(' ')}>`
}
