// Playing-token highlights (PLAN.md 3.8). Strudel's scheduler hands every event to `defaultOutput` with the
// audio time it will sound at. We wrap the output: remember each event's mini-notation locations
// (hap.context.locations = [{ start, end }]) with that time, and answer "which ranges are sounding now?".
// No CodeMirror is involved.

export function createHapTracker(audioContext, { holdSeconds = 0.14 } = {}) {
  let events = [] // { t, locations }

  function record(hap, t) {
    const locations = hap?.context?.locations
    if (!locations?.length) return
    events.push({ t: t ?? audioContext.currentTime, locations })
    if (events.length > 400) events = events.slice(-200)
  }

  return {
    /** Wrap an output function (webaudioOutput) so every triggered event is recorded first. */
    wrapOutput(output) {
      return (hap, deadline, duration, cps, t) => {
        record(hap, t)
        return output(hap, deadline, duration, cps, t)
      }
    },
    /** Ranges (in the evaluated code) of events that started within the last `holdSeconds`, or are about to. */
    active(now = audioContext.currentTime) {
      events = events.filter((e) => e.t > now - 1)
      const out = []
      for (const e of events) {
        if (e.t <= now && e.t > now - holdSeconds) for (const l of e.locations) out.push({ start: l.start, end: l.end })
      }
      return out
    },
    clear() { events = [] }
  }
}
