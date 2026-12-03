// The real engine (PLAN.md 3.3, 3.7, 3.8, 5): implements src/contracts/engine.d.ts on Strudel.
// The UI never imports this file's dependencies; it gets an Engine from createEngine().
//
// Beyond the contract (additive, the mock does not need them):
//   setDisplay(printed)       tell the engine which text is on screen after a live reprint; playingMarks() maps
//                             into it (and drops marks whose pattern text changed). Defaults to the last evaluated text.
//   atNextCycle(fn, { visual: true })  fire 50 ms before the HEARD boundary and gate nothing. The default is the
//                             swap kind: fn runs ~0.5 s early and every evaluate() it makes lands exactly on the boundary.
//   debug                     handles for tests (repl, bus, voice, haps, evaluation counter, last boundary)
import { Pattern, State, TimeSpan, n as nControl, noteToMidi, setTime } from '@strudel/core'
import { mini } from '@strudel/mini'
import '@strudel/tonal' // registers .scale(), which queryNotes needs before the first boot
import { transpiler } from '@strudel/transpiler'
import { webaudioRepl, webaudioOutput } from '@strudel/webaudio'
import { getAudioContext } from 'superdough'
import { boot as bootStrudel } from './boot.js'
import { createBus } from './bus.js'
import { createHapTracker } from './haps.js'
import { createRecorder, extensionFor } from './recorder.js'
import { createVoice, registerMicSound } from './voice.js'
import { createSnapshot, locateError, identsFromStack, toDisplaySpan } from './snapshot.js'
import { setLive as writeLive, sliderValues } from './live.js'
import { createQueryNotes } from './notes.js'

const VISUAL_LEAD = 0.05 // atNextCycle(fn, { visual: true }) fires this long before the HEARD boundary
// Swaps: Strudel queries events up to ~0.3 s before they sound (clock look-ahead 0.2 s + latency 0.1 s), so a
// pattern change has to be handed over about this long before the boundary to be in time. The new pattern is
// gated to the boundary (see onPatternSet), so handing it over early changes nothing audible.
const SWAP_LEAD = 0.5
const KEEP_SNAPSHOT = 1.5 // seconds a replaced snapshot stays around for events scheduled under it

/**
 * @param {{ sampleMaps?: string[], headphonesAcknowledged?: boolean }} [options]
 *   sampleMaps: strudel.json URLs of the local mirror (5.5); headphonesAcknowledged: restore the owner's earlier answer.
 * @returns {import('../contracts/engine').Engine & Record<string, any>}
 */
export function createEngine({ sampleMaps = ['/samples/uzu-drumkit/strudel.json'], headphonesAcknowledged = false } = {}) {
  /** @type {any} */ let rt = null // result of boot()
  /** @type {any} */ let ctx = null
  /** @type {any} */ let bus = null
  /** @type {any} */ let haps = null
  /** @type {any} */ let recorder = null
  /** @type {any} */ let voice = null
  /** @type {any} */ let micSound = null
  /** @type {any} */ let bootPromise = null
  let disposed = false
  let wantBpm = null
  let evals = 0
  let gen = 0
  /** @type {ReturnType<typeof createSnapshot>[]} */
  let snaps = []
  /** @type {{ printed: any } | null} */
  let pending = null
  let lastError = null
  /** @type {any} the Printed on screen, for playingMarks (see setDisplay); defaults to the last evaluated one */
  let display = null
  /** @type {{ B: number } | null} a swap boundary in force: evaluations made now take effect at cycle B */
  let gateState = null
  let lastBoundary = null
  let lastRecordMime = ''
  /** @type {any} */ let audRepl = null
  let audFailure = null
  let auditionTimer = 0
  /** @type {string[]} slider ids the audition snippet created: removed when it ends */
  let auditionSliders = []
  const timers = new Set()
  const voiceListeners = new Set()
  const deviceListeners = new Set()

  // ---- one evaluation at a time (Strudel's pattern methods are bound to the repl that last evaluated) ----
  let chain = Promise.resolve()
  /** @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
  function enqueue(fn) {
    const p = chain.then(fn, fn)
    chain = p.then(() => {}, () => {})
    return p
  }

  const current = () => snaps[snaps.length - 1]
  /** The snapshot an event of generation g was scheduled under; null once it is gone (the mark is dropped). */
  const snapFor = (g) => snaps.find((s) => s.gen === g) ?? null

  /** Audio time at which cycle B is HEARD (target time + the device's output latency), from the scheduler's clock. */
  function heardAtCycle(B) {
    const sch = rt.repl.scheduler
    const out = ctx.outputLatency || 0
    if (Number.isFinite(sch.seconds_at_cps_change) && Number.isFinite(sch.num_cycles_at_cps_change)) {
      return (B - sch.num_cycles_at_cps_change) / sch.cps + sch.seconds_at_cps_change + (sch.latency ?? 0.1) + out
    }
    return ctx.currentTime + (B - sch.now()) / sch.cps + (sch.latency ?? 0.1) + out
  }
  /** The swap boundary in force, or null once it has passed. */
  function activeGate() {
    if (gateState && rt && ctx.currentTime > heardAtCycle(gateState.B) + 0.3) gateState = null
    return gateState
  }

  // Called by Strudel right before the scheduler gets the new pattern (after the transpiler and the evaluation).
  function onPatternSet(p) {
    if (!pending) return p
    const sch = rt.repl.scheduler
    const gate = sch.started && sch.pattern ? activeGate() : null
    // Runtime errors hide until the pattern is queried: query the next cycle now. A throw here goes to
    // repl.evaluate's catch, so the scheduler keeps the old pattern and evaluate() reports the failure.
    const c0 = gate ? gate.B : sch.started ? Math.floor(sch.now()) : 0
    p.query(new State(new TimeSpan(c0, c0 + 1), { _cps: sch.cps })) // not queryArc: it swallows errors
    let next = p
    if (gate) {
      // Until cycle B the old pattern keeps playing; from B on, the new one. B is a cycle boundary, and
      // splitQueries guarantees no query straddles it.
      const prevPattern = sch.pattern
      const B = gate.B
      next = new Pattern((state) => (state.span.begin.valueOf() >= B ? p : prevPattern).query(state)).splitQueries()
    }
    const snap = createSnapshot(pending.printed, ++gen)
    const prev = current()
    if (prev) prev.replacedAt = gate ? heardAtCycle(gate.B) : ctx.currentTime
    snaps.push(snap)
    if (gate) haps.switchAt(snap.gen, gate.B)
    else haps.generation = snap.gen
    const now = ctx.currentTime
    snaps = snaps.filter((s) => s === snap || s.replacedAt > now - KEEP_SNAPSHOT)
    display = pending.printed
    return next
  }
  function afterEval({ meta }) {
    evals++
    current()?.attach(meta)
    voice?.syncTempo(rt.repl.scheduler.cps)
  }
  function onEvalError(e) { lastError = e }

  async function boot() {
    if (disposed) throw new Error('The engine was disposed.')
    bootPromise ??= (async () => {
      ctx = getAudioContext()
      haps = createHapTracker(ctx)
      // The audition repl is made first: creating a repl sets Strudel's global trigger and cps functions, and the
      // main repl, made by boot(), must be the last one to do that.
      audRepl = webaudioRepl({ transpiler, audioContext: ctx, onEvalError: (e) => { audFailure = e } })
      rt = await bootStrudel({
        sampleMaps,
        hooks: { afterEval, onEvalError, editPattern: onPatternSet, defaultOutput: haps.wrapOutput(webaudioOutput) }
      })
      bus = createBus({ audioContext: ctx, getMaster: rt.master })
      bus.ensure()
      recorder = createRecorder(bus.recordStream)
      voice = createVoice({
        audioContext: ctx,
        bus,
        headphonesAcknowledged,
        onChange: (s) => { const v = contractVoiceState(s); for (const cb of [...voiceListeners]) cb(v) }
      })
      micSound = registerMicSound(voice, ctx)
      if (wantBpm !== null) engine.setTempo(wantBpm)
    })()
    return bootPromise
  }

  const need = () => { if (!rt || disposed) throw new Error('The engine is not booted.') }
  const miniParses = (src) => { try { mini(src); return true } catch { return false } }

  /** @type {import('../contracts/engine').Engine & Record<string, any>} */
  const engine = {
    boot,
    get booted() { return rt !== null && !disposed },

    // ---- the three speeds ----
    async evaluate(printed, isPlaying) {
      if (!rt || disposed) return { ok: false, error: { message: 'The engine is not booted.' } }
      return enqueue(async () => {
        if (disposed) return { ok: false, error: { message: 'The engine was disposed.' } }
        bus.ensure()
        const scheduler = rt.repl.scheduler
        const cpsBefore = scheduler.cps
        pending = { printed }
        lastError = null
        let thrown = null
        try {
          // autostart only when the caller says the transport is playing: an edit while stopped stays silent.
          await rt.repl.evaluate(printed.code, !!isPlaying)
        } catch (e) { thrown = e }
        pending = null
        const err = thrown ?? lastError
        if (!err) return { ok: true }
        // The old pattern keeps playing (Strudel only swaps it on success). A setcpm() that ran before the error
        // must not leave the tempo changed.
        if (scheduler.cps !== cpsBefore) scheduler.setCps(cpsBefore)
        // Map the error onto the snapshot that was current when the text was printed: this evaluation's snapshot
        // exists only if the failure came after the pattern swap, so build a throwaway one from the text.
        const probe = createSnapshot(printed, -1)
        let idents = []
        if (String(err?.stack ?? '').includes('<anonymous>')) {
          try { idents = identsFromStack(err, transpiler(printed.code).output) } catch { /* no hint */ }
        }
        const nodeId = locateError(err, probe, miniParses, idents)
        return { ok: false, error: nodeId ? { message: String(err?.message ?? err), nodeId } : { message: String(err?.message ?? err) } }
      })
    },
    setLive(nodeId, prop, value) {
      const id = current()?.sliderId(nodeId, prop)
      if (!id || !Number.isFinite(value)) return false
      return writeLive(id, value)
    },
    setTempo(bpm) {
      if (!rt) { wantBpm = bpm; return }
      const cps = bpm / 240 // setcpm(bpm / 4) is bpm / 4 cycles a minute
      rt.repl.setCps(cps)
      voice?.syncTempo(cps)
    },

    // ---- transport ----
    async play() {
      need()
      if (ctx.state !== 'running') await ctx.resume()
      bus.ensure()
      if (rt.repl.scheduler.started) return
      if (!rt.repl.scheduler.pattern) throw new Error('Nothing has been evaluated yet.')
      haps.clear() // cycle numbering restarts from 0 on a fresh start
      await rt.repl.start()
    },
    stop() {
      if (rt) rt.repl.stop()
    },
    get playing() { return !!rt?.repl.scheduler.started },
    /**
     * Run fn at the next cycle boundary, in HEARD time. By default fn is the swap kind (Perform, Next bar, the
     * store's flush): it runs SWAP_LEAD before the boundary and every evaluate() it triggers is gated to take
     * effect exactly on the boundary. `{ visual: true }` runs fn 50 ms before the heard boundary and gates nothing.
     */
    atNextCycle(fn, { visual = false } = {}) {
      if (!rt || disposed) return void setTimeout(() => { if (!disposed) fn() }, 0)
      const sch = rt.repl.scheduler
      const lead = visual ? VISUAL_LEAD : SWAP_LEAD
      // The first boundary whose heard time is at least `lead` away.
      let B = Math.floor(sch.now()) + 1
      while (heardAtCycle(B) - ctx.currentTime < lead) B++
      const fire = () => {
        if (disposed) return
        if (!sch.started) return fn()
        if (!visual) gateState = { B }
        lastBoundary = { B, heard: heardAtCycle(B), firedAt: ctx.currentTime }
        try { fn() } catch (e) { console.error(e) }
      }
      const poll = () => {
        timers.delete(timer)
        if (disposed) return
        if (!sch.started) return fire()
        const left = heardAtCycle(B) - lead - ctx.currentTime
        if (left <= 0.004) return fire()
        timer = setTimeout(poll, Math.max(2, left * 1000 - 6))
        timers.add(timer)
      }
      let timer = setTimeout(poll, 0)
      timers.add(timer)
    },

    // ---- read-outs ----
    playingMarks() {
      if (!haps || !display) return []
      const out = []
      const seen = new Set()
      for (const h of haps.active()) {
        const k = `${h.gen}:${h.start}`
        if (seen.has(k)) continue
        seen.add(k)
        const snap = snapFor(h.gen)
        const mark = snap?.markFor(h.start, h.end)
        if (!mark) continue // its snapshot is gone, or the token is not in a pattern
        const span = toDisplaySpan(mark, display, snap.patternText(mark.nodeId, mark.prop))
        if (span) out.push({ nodeId: mark.nodeId, span, prop: mark.prop, offset: mark.offset })
      }
      return out
    },
    readScope(buf) {
      if (bus) bus.scopeInto(buf)
      else buf.fill(0)
    },
    levels() {
      if (!bus) return { left: -Infinity, right: -Infinity }
      const m = bus.meters()
      return { left: m.l.peak, right: m.r.peak }
    },
    playheads() {
      const snap = current()
      if (!snap) return {}
      const out = {}
      const playing = !!rt?.repl.scheduler.started
      const any = playing ? haps.cyclePosition() : null
      for (const id of snap.trackIds) {
        // each track follows its own events; a track with none yet follows the transport
        const own = playing ? haps.cyclePosition(undefined, (e) => e.loc0 >= 0 && snapFor(e.gen)?.trackAt(e.loc0) === id) : null
        const pos = own ?? any
        out[id] = pos === null ? -1 : Math.floor((pos - Math.floor(pos)) * 16)
      }
      return out
    },

    // ---- notes (the piano roll): pure pattern queries, no audio, so it works before boot ----
    queryNotes: createQueryNotes({ mini, n: nControl, noteToMidi }),

    /** The Printed on screen (after a live reprint); playingMarks maps into it. Defaults to the last evaluated one. */
    setDisplay(printed) { display = printed },

    // ---- audition ----
    async audition(printed, bars = 1) {
      need()
      if (ctx.state !== 'running') await ctx.resume()
      await enqueue(async () => {
        if (disposed) return
        stopAudition()
        audFailure = null
        const store = { ...sliderValues } // the snippet's sliders must not overwrite the running track's values
        audRepl.scheduler.setCps(rt.repl.scheduler.cps)
        try {
          await audRepl.evaluate(printed.code, true)
        } finally {
          for (const k of Object.keys(store)) sliderValues[k] = store[k]
          auditionSliders = Object.keys(sliderValues).filter((k) => !(k in store))
          setTime(() => rt.repl.scheduler.now()) // the audition repl took the time source: give it back
        }
        if (audFailure) { audRepl.stop(); throw audFailure }
        // The next main evaluation re-binds Strudel's pattern methods (.p etc.) to the main repl.
        auditionTimer = setTimeout(stopAudition, (bars / audRepl.scheduler.cps) * 1000)
        timers.add(auditionTimer)
      })
    },

    // ---- voice ----
    async enableMic() {
      await boot()
      await voice.enable()
      const s = voice.state
      if (s.status === 'on') return { ok: true }
      return { ok: false, ...(s.status === 'blocked' ? { blocked: true } : {}), error: s.message }
    },
    /** Turn the microphone off: the media tracks stop, so the browser's recording indicator goes out. */
    disableMic() { voice?.disable() },
    async inputs() { return listDevices('audioinput', 'Microphone') },
    async outputs() { return listDevices('audiooutput', 'Speaker') },
    async setInput(id) { await boot(); await voice.setInput(id) },
    async setOutput(id) { await boot(); return voice.setOutput(id) },
    setVoiceMode(mode) { voice?.setMonitor(mode) },
    setVoice(prop, value) { voice?.set(prop, value) },
    voiceLevel() { return voice && voice.state.status === 'on' ? voice.inputDb() : -Infinity },
    onDevicesChange(cb) {
      deviceListeners.add(cb)
      return () => { deviceListeners.delete(cb) }
    },

    acknowledgeHeadphones() { voice?.acknowledgeHeadphones() },
    voiceState() { return contractVoiceState(voice ? voice.state : { status: 'off', mode: 'off', headphonesAcknowledged }) },
    onVoiceChange(cb) { voiceListeners.add(cb); return () => { voiceListeners.delete(cb) } },

    // ---- recording ----
    startRecording() { need(); recorder.start() },
    async stopRecording() {
      need()
      const blob = await recorder.stop()
      lastRecordMime = blob.type
      return blob
    },
    get recording() { return !!recorder?.recording },
    recordingExtension() { return extensionFor(lastRecordMime || recorder?.mime) },

    dispose() {
      if (disposed) return
      disposed = true
      for (const t of timers) clearTimeout(t)
      timers.clear()
      stopAudition()
      try { rt?.repl.stop() } catch { /* ok */ }
      recorder?.dispose()
      voice?.dispose()
      micSound?.unregister()
      bus?.dispose()
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange)
      deviceListeners.clear()
      voiceListeners.clear()
      snaps = []
      gateState = null
    },

    get debug() { return { get lastBoundary() { return lastBoundary }, repl: rt?.repl, bus, voice, haps, ctx, get evals() { return evals }, get snapshot() { return current() }, micStats: micSound?.stats } }
  }

  function contractVoiceState(s) {
    const v = { status: s.status, mode: s.mode, headphonesAcknowledged: !!s.headphonesAcknowledged }
    if (s.inputId) v.inputId = s.inputId
    if (s.outputId) v.outputId = s.outputId
    if (s.message) v.message = s.message
    return v
  }

  function stopAudition() {
    clearTimeout(auditionTimer)
    timers.delete(auditionTimer)
    try { if (audRepl?.scheduler.started) audRepl.stop() } catch { /* ok */ }
    for (const k of auditionSliders) delete sliderValues[k]
    auditionSliders = []
  }

  async function listDevices(kind, fallback) {
    if (!navigator.mediaDevices?.enumerateDevices) return []
    const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === kind)
    return list.map((d, i) => ({ id: d.deviceId, label: d.label || `${fallback} ${i + 1}` }))
  }

  function onDeviceChange() { for (const cb of [...deviceListeners]) { try { cb() } catch { /* one listener must not break the rest */ } } }
  navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange)

  return engine
}
