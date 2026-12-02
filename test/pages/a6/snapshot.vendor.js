// VENDORED from PR #21 (b1-engine) src/engine/snapshot.js, test-only, until B1 merges: then import ../../../src/engine/snapshot.js
// and delete this file.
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
    nodeAt(offset) {
      let best = null
      for (const s of spans) {
        if (s.from <= offset && offset <= s.to && (!best || s.to - s.from < best.to - best.from)) best = s
      }
      return best?.nodeId
    }
  }
  return snap
}

/**
 * Map a mark (evaluated-text offsets) onto the text the UI shows now, which may have been reprinted since.
 * @param {{ nodeId: string, prop?: string, offset?: number, span: Span }} mark from engine.playingMarks()
 * @param {Span[]} displaySpans spans of the currently displayed print
 * @returns {Span | null}
 */
export function toDisplaySpan(mark, displaySpans) {
  const target = displaySpans.find((s) => s.kind === 'pattern' && s.nodeId === mark.nodeId && s.prop === mark.prop)
  if (!target || mark.offset === undefined) return null
  const from = target.from + mark.offset
  return { ...mark.span, from, to: from + (mark.span.to - mark.span.from) }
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
export function locateError(err, snap, miniParses) {
  const pos = typeof err?.pos === 'number' ? err.pos : typeof err?.raisedAt === 'number' ? err.raisedAt : undefined
  if (pos !== undefined) {
    const id = snap.nodeAt(pos)
    if (id) return id
  }
  const message = String(err?.message ?? err ?? '')
  const named = /(?:\.|\b)([A-Za-z_$][\w$]*) is not (?:a function|defined)/.exec(message)
  if (named) {
    const m = new RegExp(`(?<![\\w$])${named[1].replace(/\$/g, '\\$')}(?![\\w$])`).exec(snap.code)
    if (m) {
      const id = snap.nodeAt(m.index)
      if (id) return id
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
