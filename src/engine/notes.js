// queryNotes (engine contract): which note sounds on each step of a pattern, asked of Strudel itself.
//
// The piano roll shows any Notes pattern, however it is written (repeats, alternations, Add and Subtract pieces), by
// sampling what Strudel would play: the pattern is built with Strudel's own mini-notation and pattern methods, queried
// over `cycles` cycles, and every event that STARTS inside a step is put on that step. One note per step: when two
// start in the same step the earlier one wins, and of two at the same time the higher one.
//
// The source is never evaluated as JavaScript. It is read as a small expression language:
//   "<0 4 0 9 7>*16"                                   a mini-notation string
//   "<0 4 0 9 7>*16".sub("7").add("<7 [7 6] 5 [5 6]>")  then pattern methods from a fixed list, whose arguments are
//                                                       mini-notation strings or numbers
//   n("…") / note("…") around it                       accepted and ignored (the key decides what numbers mean)
// Numbers are scale degrees of `key` ('g:minor'), turned into MIDI notes with Strudel's .scale(); words such as
// "bb3" are note names. The UI never imports this file: it calls engine.queryNotes().

/** Pattern methods the expression may call. All are documented Strudel names that keep values numeric. */
export const METHODS = new Set(['add', 'sub', 'mul', 'fast', 'slow', 'rev', 'ply', 'early', 'late', 'iter', 'palindrome', 'segment'])

/**
 * Read the expression into a head and a list of calls, or say why it cannot be read.
 * @param {string} src
 * @returns {{ ok: true, head: string, calls: { fn: string, args: ({ t: 'mini', src: string } | { t: 'num', v: number })[] }[] } | { ok: false, reason: string }}
 */
export function parseExpr(src) {
  let s = String(src ?? '').trim()
  let i = 0
  const fail = (reason) => ({ ok: /** @type {const} */ (false), reason })
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++ }
  const str = () => {
    const q = s[i]
    if (q !== '"' && q !== "'" && q !== '`') return null
    const end = s.indexOf(q, i + 1)
    if (end < 0) return null
    const out = s.slice(i + 1, end)
    i = end + 1
    return out
  }
  ws()
  // n("…") or note("…") around the pattern: read the string inside and go on after the closing parenthesis.
  const wrap = /^(?:n|note)\(\s*/.exec(s)
  if (wrap) i = wrap[0].length
  const head = str()
  if (head === null) return fail('The pattern does not start with a quoted pattern of notes.')
  if (wrap) {
    ws()
    if (s[i] !== ')') return fail('n( or note( is not closed after the pattern.')
    i++
  }
  const calls = []
  for (;;) {
    ws()
    if (i >= s.length) break
    if (s[i] !== '.') return fail(`Unexpected "${s.slice(i, i + 12)}" after the pattern.`)
    i++
    const m = /^[A-Za-z_]\w*/.exec(s.slice(i))
    if (!m) return fail('A dot is not followed by a method name.')
    const fn = m[0]
    i += fn.length
    if (!METHODS.has(fn)) return fail(`.${fn}() changes the notes in a way the roll cannot follow.`)
    ws()
    if (s[i] !== '(') return fail(`.${fn} is not called.`)
    i++
    const args = []
    for (;;) {
      ws()
      if (s[i] === ')') { i++; break }
      const q = str()
      if (q !== null) args.push({ t: /** @type {const} */ ('mini'), src: q })
      else {
        const num = /^-?(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i))
        if (!num) return fail(`The argument of .${fn}() is not a quoted pattern or a number.`)
        args.push({ t: /** @type {const} */ ('num'), v: Number(num[0]) })
        i += num[0].length
      }
      ws()
      if (s[i] === ',') { i++; continue }
      if (s[i] === ')') { i++; break }
      return fail(`The call .${fn}() is not closed.`)
    }
    calls.push({ fn, args })
  }
  return { ok: true, head, calls }
}

/**
 * Pick one value per step from a list of events: events that start inside a step land on it; the earliest wins, then
 * the highest. Values pass through `read`, which returns a number or null (null events are ignored).
 * @param {any[]} haps Strudel haps (whole, part, value)
 * @param {number} total steps
 * @param {number} stepsPerBar steps per cycle
 * @param {(value: any) => number | null} read
 */
export function sampleSteps(haps, total, stepsPerBar, read) {
  /** @type {({ at: number, v: number } | null)[]} */
  const best = new Array(total).fill(null)
  for (const h of haps) {
    if (!h.whole) continue
    const begin = Number(h.whole.begin.valueOf())
    const part = Number(h.part.begin.valueOf())
    if (Math.abs(part - begin) > 1e-9) continue // not its onset
    const idx = Math.floor(begin * stepsPerBar + 1e-9)
    if (idx < 0 || idx >= total) continue
    const v = read(h.value)
    if (v === null || !Number.isFinite(v)) continue
    const b = best[idx]
    if (!b || begin < b.at - 1e-9 || (Math.abs(begin - b.at) <= 1e-9 && v > b.v)) best[idx] = { at: begin, v }
  }
  return best.map((b) => (b ? b.v : null))
}

/**
 * Build queryNotes on top of Strudel's functions (passed in, so this file has no import side effects).
 * @param {{ mini: (src: string) => any, n: (p: any) => any, noteToMidi: (name: string) => number }} lib
 *   n(pattern).scale(key) must be available (importing @strudel/tonal registers .scale).
 */
export function createQueryNotes(lib) {
  /** @type {import('../contracts/engine').Engine['queryNotes']} */
  return function queryNotes(src, { cycles = 1, stepsPerBar = 16, key = '' } = /** @type {any} */ ({})) {
    const total = Math.max(1, Math.round(cycles)) * Math.max(1, Math.round(stepsPerBar))
    const empty = () => new Array(total).fill(null)
    const fail = (reason) => ({ ok: false, reason, steps: empty(), midi: empty() })
    const expr = parseExpr(src)
    if (!expr.ok) return fail(/** @type {any} */ (expr).reason)
    try {
      let pat = lib.mini(expr.head)
      for (const c of expr.calls) {
        if (typeof pat[c.fn] !== 'function') return fail(`.${c.fn}() is not available.`)
        pat = pat[c.fn](...c.args.map((a) => (a.t === 'mini' ? lib.mini(a.src) : a.v)))
      }
      const span = total / stepsPerBar
      const raw = pat.queryArc(0, span)
      let bad = null
      const steps = sampleSteps(raw, total, stepsPerBar, (v) => {
        if (typeof v === 'number') {
          if (!Number.isInteger(v)) bad ??= `${v} is between two notes of the key.`
          return v
        }
        return null
      })
      if (bad) return fail(bad)
      const toMidi = (v) => {
        if (typeof v === 'number') return v
        if (typeof v === 'string') {
          const m = lib.noteToMidi(v)
          return Number.isFinite(m) ? m : null
        }
        if (v && typeof v === 'object') return toMidi(v.note ?? v.n ?? null)
        return null
      }
      // Degrees through the key (Strudel's .scale), note names as they are.
      const hasDegrees = steps.some((s) => s !== null)
      const names = sampleSteps(raw, total, stepsPerBar, (v) => (typeof v === 'string' ? toMidi(v) : null))
      let midi = names
      if (hasDegrees) {
        if (!key) return fail('The pattern uses numbers of the key, and no key is set.')
        const scaled = sampleSteps(lib.n(pat).scale(key).queryArc(0, span), total, stepsPerBar, toMidi)
        midi = scaled.map((m, k) => m ?? names[k])
      }
      if (raw.some((h) => h.whole && typeof h.value !== 'number' && typeof h.value !== 'string')) {
        return fail('The pattern holds values that are not notes.')
      }
      return { ok: true, steps, midi }
    } catch (e) {
      return fail(String(/** @type {any} */ (e)?.message ?? e))
    }
  }
}
