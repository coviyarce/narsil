// What the mini step view shows for a track (PLAN 4.1): 16 steps, on or off, taken from the track's head.
// A drum rhythm gives its first bar of steps; a melody written in mini-notation is spread over the 16 steps,
// each word on its first step and a rest ("~" or "-") left off. Anything else shows 16 empty steps.

const STEPS = 16
const REST = new Set(['~', '-'])

/** The pattern text of a head piece: its first mini-notation property, or the default of a pattern property. */
function patternSource(node, manifest) {
  const piece = manifest.byId(node.piece)
  for (const def of piece?.props ?? []) {
    const v = node.props?.[def.name]
    if (v?.t === 'mini') return v.src
    if (!v && (def.type === 'pattern' || def.type === 'notes') && typeof def.default === 'string') return def.default
  }
  return ''
}

/** @returns {boolean[]} always 16 entries */
export function stepsOf(/** @type {any} */ track, /** @type {any} */ manifest) {
  const head = track?.chain?.head
  const off = Array.from({ length: STEPS }, () => false)
  if (!head || head.type !== 'piece') return off
  for (const v of Object.values(head.props ?? {})) {
    const r = /** @type {any} */ (v)
    if (r?.t === 'rhythm' && Array.isArray(r.steps)) return off.map((_, i) => !!r.steps[i])
  }
  const src = patternSource(head, manifest)
  // "<...>*16": one group played n times a bar, so n evenly spaced steps.
  const times = src.trim().match(/^[<[].*[>\]]\*(\d+)$/)
  if (times) {
    const n = Math.min(STEPS, Math.max(1, Number(times[1])))
    for (let k = 0; k < n; k++) off[Math.min(STEPS - 1, Math.ceil((k * STEPS) / n))] = true
    return off
  }
  const words = src.replace(/[[\]<>()]/g, ' ').split(/\s+/).filter(Boolean)
  if (!words.length) return off
  const out = off.slice()
  words.forEach((w, k) => {
    if (!REST.has(w)) out[Math.min(STEPS - 1, Math.ceil((k * STEPS) / words.length))] = true
  })
  return out
}

/** "4 of 16 steps on" */
export const stepsText = (/** @type {boolean[]} */ steps) => `${steps.filter(Boolean).length} of ${steps.length} steps on`
