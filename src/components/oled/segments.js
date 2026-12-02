// Turning printed code and its spans into text segments (PLAN 3.8). Spans nest (a node's whole span holds its
// property spans), so the code is cut at every span edge and each piece takes the tightest span that covers it.
// Segments never straddle a line: the code is also cut around every newline, so the read-out can wrap each line on
// its own. Joining the segments gives the code back exactly.

/** @typedef {import('../../contracts/tree').Span} Span */
/** @typedef {{ from: number, to: number, text: string, kind: string, nodeId: string | null, prop: string | null }} Segment */

export function buildSegments(/** @type {string} */ code, /** @type {Span[]} */ spans) {
  const good = (spans ?? []).filter((s) => s && s.from >= 0 && s.to <= code.length && s.to > s.from)
  const cuts = new Set([0, code.length])
  for (const s of good) { cuts.add(s.from); cuts.add(s.to) }
  for (let at = code.indexOf('\n'); at >= 0; at = code.indexOf('\n', at + 1)) { cuts.add(at); cuts.add(at + 1) }
  const points = [...cuts].sort((a, b) => a - b)
  /** @type {Segment[]} */
  const out = []
  for (let i = 0; i + 1 < points.length; i++) {
    const from = points[i]
    const to = points[i + 1]
    /** @type {Span | null} */
    let best = null
    for (const s of good) {
      if (s.from <= from && s.to >= to && (!best || s.to - s.from <= best.to - best.from)) best = s
    }
    out.push({ from, to, text: code.slice(from, to), kind: best?.kind ?? 'plain', nodeId: best?.nodeId ?? null, prop: best?.prop ?? null })
  }
  return out
}

/** The range a selection covers: the property span when `prop` is given and printed, else the node's whole span. */
export function selectedRange(/** @type {Span[]} */ spans, /** @type {string | null} */ nodeId, /** @type {string | null} */ prop) {
  if (!nodeId) return null
  const own = (spans ?? []).filter((s) => s.nodeId === nodeId && s.to > s.from)
  const pick = (/** @type {Span[]} */ list) => (list.length ? { from: Math.min(...list.map((s) => s.from)), to: Math.max(...list.map((s) => s.to)) } : null)
  if (prop) {
    const narrowed = pick(own.filter((s) => s.prop === prop))
    if (narrowed) return narrowed
  }
  return pick(own.filter((s) => s.prop === undefined || s.prop === null)) ?? pick(own)
}

/** Nodes whose whole range holds no other node's range, in code order: the pieces the arrow keys step through. */
export function stepTargets(/** @type {Span[]} */ spans) {
  const ids = [...new Set((spans ?? []).map((s) => s.nodeId))]
  const ranges = ids.map((id) => ({ id, ...selectedRange(spans, id, null) })).filter((r) => r.to > r.from)
  return ranges
    .filter((a) => !ranges.some((b) => b !== a && b.from >= a.from && b.to <= a.to && (b.from > a.from || b.to < a.to)))
    .sort((a, b) => a.from - b.from)
    .map((r) => r.id)
}

/** First segment index whose end is after `pos` (segments are contiguous and sorted). */
export function segmentAt(/** @type {Segment[]} */ segs, /** @type {number} */ pos) {
  let lo = 0
  let hi = segs.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (segs[mid].to > pos) hi = mid
    else lo = mid + 1
  }
  return lo
}

/** Segment indexes grouped by line: a line ends with the segment that is its newline. Empty code has no lines. */
export function lineGroups(/** @type {Segment[]} */ segs) {
  /** @type {number[][]} */
  const out = []
  let line = []
  segs.forEach((s, i) => {
    line.push(i)
    if (s.text === '\n') { out.push(line); line = [] }
  })
  if (line.length) out.push(line)
  return out
}
