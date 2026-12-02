// Playing-token highlights (PLAN.md 3.8). Strudel's scheduler hands every event to `defaultOutput` with the
// audio time it will sound at. We wrap the output: remember each event's mini-notation locations
// (hap.context.locations = [{ start, end }]) with that time, and answer "which ranges are sounding now?".
// No CodeMirror is involved.
//
// Issue #13 item 8: the answer is about what is HEARD, so "now" is currentTime minus outputLatency; an event
// stays lit for its own duration (floored so a very short hit is still visible); every event carries the
// evaluation generation it was scheduled under, so the engine can map it through the snapshot that was
// current then (the previous snapshot is kept for about a second); events without a finite audio time are
// dropped; and the store is a fixed ring buffer.

const RING = 512

/**
 * @typedef {{ t: number, end: number, gen: number, cycle: number, loc0: number, cps: number, locations: { start: number, end: number }[] | null }} HapEvent
 */

/**
 * @param {BaseAudioContext & { outputLatency?: number }} audioContext
 * @param {{ minHold?: number }} [options]
 */
export function createHapTracker(audioContext, { minHold = 0.05 } = {}) {
  /** @type {(HapEvent | null)[]} */
  const ring = new Array(RING).fill(null)
  let head = 0
  let count = 0
  let generation = 0
  /** Which evaluation owns which cycles: newest first, the first entry whose fromCycle <= cycle wins. */
  let switches = [{ fromCycle: -Infinity, gen: 0 }]
  const genAt = (cycle) => {
    for (const w of switches) if (!(cycle < w.fromCycle)) return w.gen
    return generation
  }

  const heardNow = () => audioContext.currentTime - (audioContext.outputLatency || 0)

  function record(hap, duration, cps, t) {
    if (typeof t !== 'number' || !Number.isFinite(t)) return // item 8: drop events without a time
    const locations = hap?.context?.locations
    const begin = hap?.whole?.begin
    const cycle = begin !== undefined && begin !== null ? Number(begin.valueOf?.() ?? begin) : NaN
    const dur = typeof duration === 'number' && Number.isFinite(duration) ? duration : 0
    ring[head] = {
      t,
      end: t + Math.max(dur, minHold),
      gen: Number.isFinite(cycle) ? genAt(cycle) : generation,
      cycle,
      cps: Number.isFinite(cps) ? cps : 0.5,
      loc0: locations?.length ? locations[0].start : -1,
      locations: locations?.length ? locations.map((l) => ({ start: l.start, end: l.end })) : null
    }
    head = (head + 1) % RING
    if (count < RING) count++
  }

  function each(fn) {
    for (let k = 0; k < count; k++) {
      const e = ring[(head - 1 - k + RING * 2) % RING]
      if (e) fn(e)
    }
  }

  return {
    /** The evaluation generation new events are tagged with. */
    get generation() { return generation },
    set generation(g) { generation = g; switches = [{ fromCycle: -Infinity, gen: g }, ...switches].slice(0, 8) },
    /**
     * A swap that takes effect at `fromCycle` (a gated swap, see engine.atNextCycle): events of earlier cycles
     * still belong to the previous generation, even though the pattern object is already the new one.
     */
    switchAt(gen, fromCycle) { generation = gen; switches = [{ fromCycle, gen }, ...switches].slice(0, 8) },
    /** Wrap an output function (webaudioOutput) so every triggered event is recorded first. */
    wrapOutput(output) {
      return (hap, deadline, duration, cps, t) => {
        try { record(hap, duration, cps, t) } catch { /* never break the sound for a highlight */ }
        return output(hap, deadline, duration, cps, t)
      }
    },
    /** Events sounding now (heard time), as { gen, start, end } in the code that generation evaluated. */
    active(now = heardNow()) {
      const out = []
      each((e) => {
        if (!e.locations || e.t > now || e.end <= now) return
        for (const l of e.locations) out.push({ gen: e.gen, start: l.start, end: l.end })
      })
      return out
    },
    /**
     * Cycle position (fractional) of what is heard now, from the newest event already sounding (optionally only
     * events passing `filter`, for one track); null if there is none. It keeps extrapolating at slow tempos.
     */
    cyclePosition(now = heardNow(), filter = null) {
      let best = null
      each((e) => {
        if (e.t <= now && Number.isFinite(e.cycle) && (!best || e.t > best.t) && (!filter || filter(e))) best = e
      })
      return best ? best.cycle + (now - best.t) * best.cps : null
    },
    heardNow,
    clear() { ring.fill(null); head = 0; count = 0 },
  }
}
