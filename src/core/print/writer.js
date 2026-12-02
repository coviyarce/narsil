// A text writer that records spans. `leaf` writes covered text, `raw` writes uncovered whitespace, `wrap` records one
// span around everything its callback writes. Spans therefore nest by construction and never cross.

/** @typedef {import('../../contracts/tree').Span} Span */
/** @typedef {import('../../contracts/tree').SpanKind} SpanKind */

export class Writer {
  constructor() {
    this.code = ''
    /** @type {Span[]} */
    this.spans = []
  }

  get pos() {
    return this.code.length
  }

  /** Uncovered text: spaces, newlines and indentation. */
  raw(/** @type {string} */ text) {
    this.code += text
  }

  /** Covered text with its own span. */
  leaf(/** @type {string} */ text, /** @type {SpanKind} */ kind, /** @type {string} */ nodeId, /** @type {string | undefined} */ prop = undefined) {
    if (!text) return
    const from = this.pos
    this.code += text
    this.span(from, nodeId, kind, prop)
  }

  /** Record a span from `from` to the current position. */
  span(/** @type {number} */ from, /** @type {string} */ nodeId, /** @type {SpanKind} */ kind, /** @type {string | undefined} */ prop = undefined) {
    if (this.pos === from) return
    /** @type {Span} */
    const s = { from, to: this.pos, nodeId, kind }
    if (prop !== undefined) s.prop = prop
    // A wrapper around exactly one child span with the same owner adds nothing: keep the child.
    const last = this.spans[this.spans.length - 1]
    if (last && last.from === s.from && last.to === s.to && last.nodeId === s.nodeId && last.prop === s.prop) return
    this.spans.push(s)
  }

  /** One span around whatever `body` writes. */
  wrap(/** @type {string} */ nodeId, /** @type {SpanKind} */ kind, /** @type {string | undefined} */ prop, /** @type {() => void} */ body) {
    const from = this.pos
    body()
    this.span(from, nodeId, kind, prop)
  }

  /** The spans, outer first (by start, then by length descending). */
  sortedSpans() {
    return [...this.spans].sort((a, b) => a.from - b.from || b.to - a.to)
  }
}
