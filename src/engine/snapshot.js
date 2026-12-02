// The engine's snapshot of one evaluation (PLAN.md 3.7). Text reprinted between evaluations may have other offsets
// (0.8 becomes 0.817), so everything that crosses back to the UI goes through node ids:
//
//   (nodeId, prop)  -> slider id          slider id is `slider_<from>`, `from` of the matching `meta.widgets` entry
//   miniLocations   -> span               a token range in the evaluated text -> the pattern span that holds it
//   error offset    -> nodeId             the tightest span around an offset
//
// Pure data and functions, no Strudel import, so it is unit-tested without a browser.

/** @typedef {import('../contracts/tree').Span} Span */
/** @typedef {import('../contracts/tree').Printed} Printed */

const keyOf = (nodeId, prop) => `${nodeId}\u0000${prop}`

/**
 * @param {Printed} printed what was handed to evaluate()
 * @param {number} gen evaluation generation (monotonic)
 */
export function createSnapshot(printed, gen) {
  const { code, spans } = printed
  const propSpans = spans.filter((s) => s.prop !== undefined && s.prop !== null)
  const patternSpans = spans.filter((s) => s.kind === 'pattern').sort((a, b) => a.from - b.from)
  const labelSpans = spans.filter((s) => s.kind === 'label').sort((a, b) => a.from - b.from)
  const trackIds = [...new Set(spans.filter((s) => s.kind === 'label').map((s) => s.nodeId))]
  /** @type {Map<string, string>} */
  const sliders = new Map()
  /** @type {number[][]} */
  let miniLocations = []
  /** @type {number[]} widget offsets that no printed property span contains (a printer or engine bug) */
  let unmatchedWidgets = []
  let replacedAt = Infinity

  const snap = {
    gen,
    code,
    spans,
    trackIds,
    /** Audio time at which a newer snapshot took over; Infinity while current. */
    get replacedAt() { return replacedAt },
    set replacedAt(t) { replacedAt = t },
    get miniLocations() { return miniLocations },
    get unmatchedWidgets() { return unmatchedWidgets },
    get sliderCount() { return sliders.size },

    /** Called from afterEval with the transpiler's meta: builds the slider map and keeps the mini ranges. */
    attach(meta) {
      miniLocations = meta?.miniLocations || []
      const widgets = (meta?.widgets || []).filter((w) => w.type === 'slider')
      unmatchedWidgets = []
      sliders.clear()
      for (const w of widgets) {
        // The slider id is slider_<from>; `from` lies inside the value's printed span whether the printer's span
        // starts at `slider(` or at the number. Several spans can contain it: the tightest one is the value.
        let best = null
        for (const s of propSpans) {
          if (s.from <= w.from && w.from < s.to && (!best || s.to - s.from < best.to - best.from)) best = s
        }
        if (best) sliders.set(keyOf(best.nodeId, best.prop), `slider_${w.from}`)
        else unmatchedWidgets.push(w.from)
      }
      return snap
    },

    sliderId(nodeId, prop) { return sliders.get(keyOf(nodeId, prop)) },

    /** The pattern span that holds the offset, or undefined. */
    patternAt(offset) {
      let lo = 0
      let hi = patternSpans.length - 1
      let hit
      // spans are sorted by start and do not overlap; scan back from the last start <= offset
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        if (patternSpans[mid].from <= offset) { hit = patternSpans[mid]; lo = mid + 1 } else hi = mid - 1
      }
      return hit && offset < hit.to ? hit : undefined
    },

    /**
     * A token range sounding in the evaluated text -> a playing mark. `span` is in evaluated-text offsets;
     * `offset` is the token's start inside its pattern string, stable across reprints (see toDisplaySpan).
     */
    markFor(start, end) {
      const p = snap.patternAt(start)
      if (!p) return null
      return {
        nodeId: p.nodeId,
        prop: p.prop,
        offset: start - p.from,
        span: { from: start, to: end, nodeId: p.nodeId, prop: p.prop, kind: /** @type {const} */ ('pattern') }
      }
    },

    /** The tightest span containing an offset (any kind): the node an error belongs to. */
    nodeAt(offset, skipKinds = []) {
      let best = null
      for (const s of spans) {
        if (skipKinds.includes(s.kind)) continue
        if (s.from <= offset && offset <= s.to && (!best || s.to - s.from < best.to - best.from)) best = s
      }
      return best?.nodeId
    },

    insideKind(offset, kinds) { return spans.some((s) => kinds.includes(s.kind) && s.from <= offset && offset < s.to) },

    /** The track a text offset belongs to: the last label span that starts at or before it. */
    trackAt(offset) {
      let id
      for (const s of labelSpans) { if (s.from <= offset) id = s.nodeId; else break }
      return id
    },

    /** The text of a pattern property as evaluated, to detect a display text that changed since. */
    patternText(nodeId, prop) {
      const s = patternSpans.find((x) => x.nodeId === nodeId && x.prop === prop)
      return s ? code.slice(s.from, s.to) : undefined
    }
  }
  return snap
}

/**
 * Map a mark (evaluated-text offsets) onto the text the UI shows now, which may have been reprinted since.
 * Returns null when the pattern's text is not the same any more (the mark would point at the wrong token).
 * @param {{ nodeId: string, prop?: string, offset?: number, span: Span }} mark from a snapshot's markFor()
 * @param {Printed} display the currently displayed print
 * @param {string | undefined} evaluatedText the pattern's text in the evaluated code (snapshot.patternText)
 * @returns {Span | null}
 */
export function toDisplaySpan(mark, display, evaluatedText) {
  const target = display.spans.find((s) => s.kind === 'pattern' && s.nodeId === mark.nodeId && s.prop === mark.prop)
  if (!target || mark.offset === undefined) return null
  if (evaluatedText !== undefined && display.code.slice(target.from, target.to) !== evaluatedText) return null
  const from = target.from + mark.offset
  const to = from + (mark.span.to - mark.span.from)
  if (to > target.to) return null
  return { ...mark.span, from, to }
}

/**
 * The identifier a runtime error's stack points at, found in the transpiled program and returned as a word to
 * search for in the original text. Frames look like `<anonymous>:LINE:COL`, counted in the body of
 * `Function('"use strict";return ((async ()=>{<output>})())')` (two header lines).
 * @param {any} err
 * @param {string} output transpiled code that was evaluated
 * @returns {string[]} identifiers, innermost frame first
 */
export function identsFromStack(err, output) {
  const out = []
  const prefix = '"use strict";return ((async ()=>{'
  const body = prefix + output
  const lines = body.split('\n')
  for (const m of String(err?.stack ?? '').matchAll(/<anonymous>:(\d+):(\d+)/g)) {
    const line = Number(m[1]) - 2
    const col = Number(m[2]) - 1
    if (line < 1 || line > lines.length) continue
    const at = lines[line - 1].slice(col)
    const w = /^[A-Za-z_$][\w$]*/.exec(at) ?? /^\.?([A-Za-z_$][\w$]*)/.exec(at)
    if (w) out.push(w[1] ?? w[0])
  }
  return out
}

/**
 * Find the node an evaluation error belongs to.
 *  1. a syntax error from the parser carries an offset (`pos`);
 *  2. a runtime error that names a function or variable ("x is not a function") points at its first use;
 *  3. a mini-notation error: the pattern span whose text does not parse.
 * @param {any} err
 * @param {ReturnType<typeof createSnapshot>} snap
 * @param {(src: string) => boolean} [miniParses] returns false when the mini-notation text fails to parse
 * @returns {string | undefined} node id
 */
export function locateError(err, snap, miniParses, idents = []) {
  const SKIP = ['pattern', 'comment']
  const pos = typeof err?.pos === 'number' ? err.pos : typeof err?.raisedAt === 'number' ? err.raisedAt : undefined
  if (pos !== undefined) {
    const id = snap.nodeAt(pos)
    if (id) return id
  }
  const message = String(err?.message ?? err ?? '')
  const names = []
  const named = /(?:\.|\b)([A-Za-z_$][\w$]*) is not (?:a function|defined)/.exec(message)
  if (named) names.push(named[1])
  names.push(...idents)
  for (const name of names) {
    const esc = name.replace(/\$/g, '\\$')
    // `.name(` first (a method call), then the bare word; never inside a pattern string or a comment
    for (const re of [new RegExp(`\\.${esc}\\s*\\(`, 'g'), new RegExp(`(?<![\\w$])${esc}(?![\\w$])`, 'g')]) {
      for (const m of snap.code.matchAll(re)) {
        const at = m.index + (m[0].startsWith('.') ? 1 : 0)
        if (snap.insideKind(at, SKIP)) continue
        const id = snap.nodeAt(at)
        if (id) return id
      }
    }
  }
  if (miniParses) {
    for (const s of snap.spans) {
      if (s.kind !== 'pattern') continue
      const text = snap.code.slice(s.from, s.to).replace(/^["'`]|["'`]$/g, '')
      if (!miniParses(text)) return s.nodeId
    }
  }
  return undefined
}
