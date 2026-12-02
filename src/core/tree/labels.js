// Track labels (PLAN 3.6 invariant 1) and orbits (invariant 3). Pure helpers.

/** JavaScript reserved words, literals and names a label must never take (a label is an identifier in Strudel code). */
const RESERVED = new Set(
  (
    'arguments async await break case catch class const continue debugger default delete do else enum eval export ' +
    'extends false finally for function if implements import in instanceof interface let new null of package ' +
    'private protected public return static super switch this throw true try typeof undefined var void while ' +
    'with yield nan infinity'
  ).split(' ')
)

export const isReserved = (word) => RESERVED.has(word)

/** True when the text is a legal label: [a-z][a-z0-9]*, never ending in '_', never a reserved word. */
export function isValidLabel(label) {
  return typeof label === 'string' && /^[a-z][a-z0-9]*$/.test(label) && !label.endsWith('_') && !RESERVED.has(label)
}

/** The base label for a display name: lower case, letters and digits only, starting with a letter. */
export function deriveLabel(displayName) {
  const base = String(displayName ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^[0-9]+/, '')
  return base || 'track'
}

/**
 * A label for the name that no other track uses: `kick`, then `kick2`, `kick3`... A reserved word counts as taken,
 * so `class` becomes `class2`. Trailing digits are
 * dropped before the number is added (`kick2` taken -> `kick3`, never `kick22`).
 * @param {string} displayName
 * @param {Iterable<string>} taken labels already in use
 */
export function uniqueLabel(displayName, taken) {
  const used = new Set(taken)
  const base = deriveLabel(displayName)
  if (!used.has(base) && !RESERVED.has(base)) return base
  const stem = base.replace(/[0-9]+$/, '') || base // kick2 -> kick, so the copy of kick2 is kick3
  for (let n = 2; ; n++) {
    const candidate = `${stem}${n}`
    if (!used.has(candidate) && !RESERVED.has(candidate)) return candidate
  }
}

/** The lowest orbit number (from 1) that no track in the list uses. */
export function lowestFreeOrbit(orbits) {
  const used = new Set(orbits)
  let n = 1
  while (used.has(n)) n++
  return n
}
