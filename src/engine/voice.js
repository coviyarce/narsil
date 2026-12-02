// The voice channel (PLAN.md 5.3): always on, independent of the transport.
//
//   mic -> trim -> low cut -> compressor -> level -+-> dry ----------+-> feed -> bus.mixBus (scope, meters, recorder)
//                                                  +-> echo (delay) --+
//                                                  +-> space (reverb)-+
//   monitor: Off nothing to the speakers; Wet only echo + space; Full dry + echo + space.
//   The monitor taps leave through bus.monitorOutput (explicit 2 channels into outputs 0 and 1).
//   The input meter reads right after the source, so the level is visible in every monitor mode.
//
// Issue #13 items handled here: 2 (open() generation token, new stream before the old one stops, stale streams
// stopped), 3 (dispose), 4 (ended track falls back to the default device), 5 (time-based feedback guard with a
// narrow-band tone check), 6 (Full only after the headphone warning is acknowledged; setTargetAtTime for mode
// changes), 7 (gate teardown by webAudioTimeout), 10 (level prop, tempo-synced echo), 11 (Firefox sample rate).
//
// Also here: the gated-voice sound (registerMicSound), which makes `s("mic")` a Strudel sound.
import { registerSound, soundMap, webAudioTimeout } from 'superdough'
import { toDb } from './bus.js'

export const MONITOR_MODES = ['off', 'wet', 'full']

// Generated stereo impulse: exponentially decaying noise. Not a measured room; good enough for 0.1.
function makeImpulse(ctx, seconds = 2.2, decay = 3) {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay)
  }
  return buf
}

const SINGING = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 1 }, latency: { ideal: 0 } }

const GUARD_TICK_MS = 50
const GUARD_LOUD_MS = 500 // above -1 dBFS this long: monitor Off
const GUARD_TONE_MS = 1500 // one narrow-band tone this long (and not quiet): monitor Off
const GUARD_TONE_CHECK_MS = 150
const GUARD_TONE_GAP_MS = 400 // a tone may break up this long and still count as sustained
const GUARD_TONE_PITCH_BINS = 0.35
const GUARD_TONE_RISE_DB = 6 // the level must have risen this much since the tone appeared

/**
 * @typedef {{ status: string, message: string, inputs: { id: string, label: string }[], outputs: { id: string, label: string }[],
 *   inputId: string, outputId: string, mode: 'off'|'wet'|'full', requestedMode: 'off'|'wet'|'full',
 *   headphonesAcknowledged: boolean, needsHeadphoneAck: boolean, canSetSink: boolean, trackLabel: string,
 *   trackLatency: number | null }} VoiceState
 */

/**
 * @param {{ audioContext: AudioContext, bus: ReturnType<typeof import('./bus.js').createBus>,
 *   onChange?: (state: VoiceState) => void, headphonesAcknowledged?: boolean }} options
 */
export function createVoice({ audioContext: ctx, bus, onChange = (_state) => {}, headphonesAcknowledged = false }) {
  /** @type {VoiceState} */
  const st = {
    status: 'off', // off | asking | on | blocked | notfound | error
    message: '',
    inputs: [],
    outputs: [],
    inputId: '',
    outputId: '',
    mode: 'off', // what the speakers get now
    requestedMode: 'full', // what the owner asked for (Full is the plan's default)
    headphonesAcknowledged,
    needsHeadphoneAck: !headphonesAcknowledged,
    canSetSink: typeof (/** @type {any} */ (ctx)).setSinkId === 'function',
    trackLabel: '',
    trackLatency: null
  }
  let disposed = false
  const emit = () => { if (!disposed) onChange({ ...st, inputs: [...st.inputs], outputs: [...st.outputs] }) }

  // ---- graph ----
  const trim = new GainNode(ctx, { gain: 1 })
  const inMeter = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0 })
  const inSpectrum = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0.3 })
  const lowcut = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 80, Q: 0.707 })
  const comp = new DynamicsCompressorNode(ctx, { threshold: -24, knee: 12, ratio: 3, attack: 0.005, release: 0.12 })
  const level = new GainNode(ctx, { gain: 1 })
  const dry = new GainNode(ctx, { gain: 1 })
  const echo = new DelayNode(ctx, { maxDelayTime: 2, delayTime: 0.3 })
  const echoFb = new GainNode(ctx, { gain: 0.4 })
  const echoWet = new GainNode(ctx, { gain: 0.5 })
  const space = new ConvolverNode(ctx, { buffer: makeImpulse(ctx) })
  const spaceWet = new GainNode(ctx, { gain: 0.4 })
  const feed = new GainNode(ctx, { gain: 1 })
  const monDry = new GainNode(ctx, { gain: 0 })
  const monWet = new GainNode(ctx, { gain: 0 })

  trim.connect(inMeter)
  trim.connect(inSpectrum)
  trim.connect(lowcut).connect(comp).connect(level)
  level.connect(dry)
  level.connect(echo)
  echo.connect(echoFb).connect(echo)
  echo.connect(echoWet)
  level.connect(space)
  space.connect(spaceWet)
  dry.connect(feed)
  echoWet.connect(feed)
  spaceWet.connect(feed)
  feed.connect(bus.mixBus)
  // Monitor taps: the same signals, scaled by mode, to the output device.
  dry.connect(monDry).connect(bus.monitorOutput)
  echoWet.connect(monWet)
  spaceWet.connect(monWet)
  monWet.connect(bus.monitorOutput)

  /** @type {MediaStream | null} */
  let stream = null
  /** @type {MediaStreamAudioSourceNode | null} */
  let source = null
  let openGen = 0
  const ibuf = new Float32Array(inMeter.fftSize)
  const spec = new Float32Array(inSpectrum.frequencyBinCount)

  // ---- monitor mode (item 6) ----
  function effectiveMode() {
    return st.requestedMode === 'full' && !st.headphonesAcknowledged ? 'off' : st.requestedMode
  }
  function applyMonitor() {
    const m = effectiveMode()
    st.mode = m
    st.needsHeadphoneAck = st.requestedMode === 'full' && !st.headphonesAcknowledged
    const t = ctx.currentTime
    // setTargetAtTime, never a bare assignment: no clicks on a mode change.
    monDry.gain.cancelScheduledValues(t)
    monWet.gain.cancelScheduledValues(t)
    monDry.gain.setTargetAtTime(m === 'full' ? 1 : 0, t, 0.012)
    monWet.gain.setTargetAtTime(m === 'off' ? 0 : 1, t, 0.012)
  }
  applyMonitor()

  // ---- tracks and devices ----
  function releaseStream(s, src) {
    s?.getTracks().forEach((t) => { t.onended = null; t.stop() })
    try { src?.disconnect() } catch { /* ok */ }
  }

  /** getUserMedia with the singing constraints; falls back from an exact device to the default one. */
  async function acquire(deviceId, extra = {}) {
    const base = { ...SINGING, ...extra }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { ...base, deviceId: { exact: deviceId } } : base })
    } catch (e) {
      if (e.name === 'OverconstrainedError' && deviceId) return navigator.mediaDevices.getUserMedia({ audio: base })
      throw e
    }
  }

  /** Item 11: Firefox refuses a source whose sample rate differs from the context's. Ask for ctx.sampleRate then. */
  async function acquireSource(deviceId) {
    let s = await acquire(deviceId)
    try {
      return { s, src: ctx.createMediaStreamSource(s) }
    } catch {
      releaseStream(s, null)
      s = await acquire(deviceId, { sampleRate: ctx.sampleRate })
      return { s, src: ctx.createMediaStreamSource(s) }
    }
  }

  /**
   * Open `deviceId` ('' = default). Item 2: the new stream is opened before the old one stops, and a call that
   * was overtaken by a later one stops its own stream, so the browser's recording indicator goes out.
   * @returns {Promise<boolean>} false when this call was overtaken or the voice was disposed meanwhile.
   */
  async function open(deviceId) {
    const mine = ++openGen
    let got
    try {
      got = await acquireSource(deviceId)
    } catch (e) {
      // A failure of an overtaken call says nothing about the newer stream: report it only if still current.
      if (mine !== openGen || disposed) return false
      throw e
    }
    const { s, src } = got
    if (mine !== openGen || disposed) { releaseStream(s, src); return false }
    const old = { s: stream, src: source }
    stream = s
    source = src
    src.connect(trim)
    releaseStream(old.s, old.src)
    const track = s.getAudioTracks()[0]
    st.trackLabel = track?.label || ''
    st.inputId = track?.getSettings?.().deviceId || deviceId || ''
    st.trackLatency = /** @type {any} */ (track?.getSettings?.()).latency ?? null
    // Item 4: a dead track disconnects its source and falls back to the default device.
    track.onended = () => onTrackEnded(s)
    return true
  }

  async function onTrackEnded(s) {
    if (disposed || s !== stream) return
    releaseStream(stream, source)
    stream = null
    source = null
    st.message = 'The microphone was unplugged; using the default input.'
    emit()
    try {
      if (await open('')) { st.status = 'on'; await refreshDevices() }
    } catch (e) {
      st.status = e.name === 'NotAllowedError' ? 'blocked' : 'notfound'
      st.message = 'The microphone was unplugged and no other input is available.'
      emit()
    }
  }

  async function refreshDevices() {
    const list = await navigator.mediaDevices.enumerateDevices()
    st.inputs = list.filter((d) => d.kind === 'audioinput').map((d) => ({ id: d.deviceId, label: d.label || 'Microphone' }))
    st.outputs = list.filter((d) => d.kind === 'audiooutput').map((d) => ({ id: d.deviceId, label: d.label || 'Speaker' }))
    emit()
  }

  const deviceListeners = new Set()
  async function onDeviceChange() {
    if (disposed) return
    if (st.status === 'on') {
      try {
        await refreshDevices()
        if (st.inputId && !st.inputs.some((d) => d.id === st.inputId)) {
          if (await open('')) { st.message = 'The input disappeared; using the default one.'; await refreshDevices() }
        }
      } catch { /* a failed reopen is reported by onTrackEnded or the next enable() */ }
    }
    for (const cb of [...deviceListeners]) { try { cb() } catch { /* a listener must not break the others */ } }
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange)

  // ---- feedback guard (item 5): wall-clock time, own timer, no rAF ----
  let guardTimer = 0
  let hotSince = 0
  let toneSince = 0
  let toneBin = -1
  let toneLast = 0
  let toneDb = 0
  let toneDb0 = 0
  let lastToneCheck = 0

  function peakDb() {
    inMeter.getFloatTimeDomainData(ibuf)
    let p = 0
    for (let i = 0; i < ibuf.length; i++) p = Math.max(p, Math.abs(ibuf[i]))
    return toDb(p)
  }

  /**
   * The strongest narrow-band component, if one stands 30 dB over the rest: its frequency in bins (parabolic
   * interpolation, so a pitch is followed to a fraction of a bin) and its level in dB. Null when there is none.
   */
  function toneNow() {
    inSpectrum.getFloatFrequencyData(spec)
    let max = -Infinity
    let at = -1
    for (let i = 2; i < spec.length - 1; i++) if (spec[i] > max) { max = spec[i]; at = i }
    if (at < 0 || max < -45) return null
    let sum = 0
    let n = 0
    for (let i = 2; i < spec.length; i++) {
      if (Math.abs(i - at) <= 3) continue
      sum += Math.pow(10, spec[i] / 10)
      n++
    }
    const meanDb = 10 * Math.log10(sum / Math.max(n, 1) + 1e-20)
    if (max - meanDb <= 30) return null
    const a0 = spec[at - 1]
    const c0 = spec[at + 1]
    const den = a0 - 2 * max + c0
    const frac = den < 0 ? (0.5 * (a0 - c0)) / den : 0
    return { bin: at + frac, db: max }
  }

  function trip(why) {
    hotSince = 0
    toneSince = 0
    toneBin = -1
    st.requestedMode = 'off'
    applyMonitor()
    st.message = why === 'tone'
      ? 'A steady tone was heard on the input (feedback?). Monitor set to Off.'
      : 'Input was too loud for too long (feedback?). Monitor set to Off.'
    emit()
  }

  function guardTick() {
    if (st.status !== 'on' || st.mode === 'off') { hotSince = 0; toneSince = 0; toneBin = -1; return }
    const now = performance.now()
    if (peakDb() > -1) { hotSince ||= now; if (now - hotSince >= GUARD_LOUD_MS) return trip('loud') } else hotSince = 0
    if (now - lastToneCheck >= GUARD_TONE_CHECK_MS) {
      lastToneCheck = now
      const tone = toneNow()
      // Feedback is a tone whose pitch does not move (within a third of a bin, about 8 Hz) and whose level keeps
      // rising. A sung note wobbles in pitch (vibrato) and holds its level, so it never qualifies.
      if (tone && toneBin >= 0 && Math.abs(tone.bin - toneBin) <= GUARD_TONE_PITCH_BINS) {
        toneLast = now
        toneDb = Math.max(toneDb, tone.db)
        if (now - toneSince >= GUARD_TONE_MS && toneDb - toneDb0 >= GUARD_TONE_RISE_DB && tone.db > -30) return trip('tone')
      } else if (tone && (toneBin < 0 || now - toneLast > GUARD_TONE_GAP_MS)) {
        toneBin = tone.bin; toneSince = now; toneLast = now; toneDb0 = tone.db; toneDb = tone.db
      } else if (toneBin >= 0 && now - toneLast > GUARD_TONE_GAP_MS) {
        toneBin = -1
      }
    }
  }
  const startGuard = () => { if (!guardTimer) guardTimer = setInterval(guardTick, GUARD_TICK_MS) }
  const stopGuard = () => { clearInterval(guardTimer); guardTimer = 0; hotSince = 0; toneSince = 0; toneBin = -1 }

  const api = {
    get state() { return st },
    graph: { trim, lowcut, comp, level, dry, echo, echoFb, echoWet, space, spaceWet, feed, monDry, monWet },
    /** Post-compressor tap, used by the gated-voice sound. Null until the microphone is on. */
    get tap() { return st.status === 'on' ? comp : null },

    async enable() {
      if (disposed) return
      if (!navigator.mediaDevices?.getUserMedia) { st.status = 'error'; st.message = 'This browser has no microphone API (HTTPS is required).'; return emit() }
      try {
        const q = await navigator.permissions?.query?.({ name: /** @type {any} */ ('microphone') })
        if (q?.state === 'denied') throw Object.assign(new Error('denied'), { name: 'NotAllowedError' })
      } catch (e) { if (e.name === 'NotAllowedError') return api._fail(e) }
      st.status = 'asking'; emit()
      try {
        if (!(await open(st.inputId))) return // overtaken or disposed; the later call owns the state
        await refreshDevices()
        st.status = 'on'; st.message = ''
        if (st.canSetSink) { const sink = /** @type {any} */ (ctx).sinkId; st.outputId = typeof sink === 'string' ? sink : '' }
        startGuard()
        emit()
      } catch (e) { api._fail(e) }
    },
    _fail(e) {
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') {
        st.status = 'blocked'
        st.message = 'The microphone is blocked for this site. Open the site settings from the lock icon in the address bar, allow the microphone, and reload.'
      } else if (e.name === 'NotFoundError') { st.status = 'notfound'; st.message = 'No microphone was found.' }
      else { st.status = 'error'; st.message = `${e.name}: ${e.message}` }
      emit()
    },
    /** Turn the microphone off: the tracks stop, so the browser's recording indicator goes out. */
    disable() {
      openGen++ // an open() still in flight will stop its own stream when it lands
      releaseStream(stream, source)
      stream = null
      source = null
      stopGuard()
      st.status = 'off'; st.message = ''
      emit()
    },
    async setInput(id) {
      if (st.status !== 'on') { st.inputId = id; return emit() } // remembered for the next enable()
      try {
        if (await open(id)) { await refreshDevices(); st.status = 'on'; st.message = ''; startGuard(); emit() }
      } catch (e) { api._fail(e) }
    },
    /** @returns {Promise<boolean>} false when the browser cannot switch outputs. */
    async setOutput(id) {
      if (!st.canSetSink) return false
      try { await (/** @type {any} */ (ctx)).setSinkId(id || ''); st.outputId = id; emit(); return true } catch (e) { st.message = `Output: ${e.message}`; emit(); return false }
    },
    /** Ask for a monitor mode. Full waits for acknowledgeHeadphones(): until then the effective mode is Off. */
    setMonitor(mode) {
      if (!MONITOR_MODES.includes(mode)) return
      st.requestedMode = mode
      applyMonitor()
      emit()
    },
    /** The owner confirmed the one-time headphone warning; a pending Full takes effect. */
    acknowledgeHeadphones() {
      st.headphonesAcknowledged = true
      applyMonitor()
      emit()
    },
    /** 'level' is a linear gain (1 = unity), 'echo' and 'space' are wet amounts 0..1, 'lowcut' is Hz. */
    set(param, v) {
      const t = ctx.currentTime
      if (!Number.isFinite(v)) return
      if (param === 'level') level.gain.setTargetAtTime(Math.max(0, Math.min(v, 2)), t, 0.01)
      else if (param === 'trim') trim.gain.setTargetAtTime(Math.max(0, v), t, 0.01)
      else if (param === 'lowcut') lowcut.frequency.setTargetAtTime(Math.max(20, Math.min(v, 8000)), t, 0.01)
      else if (param === 'echoFeedback') echoFb.gain.setTargetAtTime(Math.min(Math.max(v, 0), 0.9), t, 0.01)
      else if (param === 'echo') echoWet.gain.setTargetAtTime(Math.max(0, Math.min(v, 1)), t, 0.01)
      else if (param === 'space') spaceWet.gain.setTargetAtTime(Math.max(0, Math.min(v, 1)), t, 0.01)
    },
    /** Item 10: the echo is tempo-synced, a dotted eighth (3/16 of a cycle). Call when the tempo changes. */
    syncTempo(cps) {
      if (!(cps > 0)) return
      echo.delayTime.setTargetAtTime(Math.min(1.9, 0.1875 / cps), ctx.currentTime, 0.02)
    },
    /** Input level in dBFS (peak), read before any routing. */
    inputDb: peakDb,
    /** Round-trip figures for the panel. */
    latency() {
      return { base: ctx.baseLatency ?? 0, output: /** @type {any} */ (ctx).outputLatency ?? 0, input: st.trackLatency }
    },
    /** Item 3: subscribe to device list changes; returns the unsubscribe. */
    onDevicesChange(cb) { deviceListeners.add(cb); return () => { deviceListeners.delete(cb) } },
    refreshDevices,
    /** Item 3: stop the microphone, remove the listener and the timer, take the graph down. */
    dispose() {
      if (disposed) return
      api.disable()
      disposed = true
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange)
      deviceListeners.clear()
      for (const n of [trim, inMeter, inSpectrum, lowcut, comp, level, dry, echo, echoFb, echoWet, space, spaceWet, feed, monDry, monWet]) {
        try { n.disconnect() } catch { /* ok */ }
      }
    }
  }
  return api
}

// ---- Gated voice (PLAN.md 5.4): s("mic") as a Strudel sound ----
// Each event opens a short gate on the voice's post-compressor tap; Strudel's effects (lpf, delay, gain, orbit...)
// then process it like any other sound. If the microphone is off the sound returns nothing, which superdough
// treats as "skip the event" (no error). The gate is torn down with superdough's webAudioTimeout (item 7), which
// runs on the audio clock instead of a JS timer.
export function registerMicSound(voice, ctx) {
  const stats = { events: 0, skipped: 0, open: 0, errors: /** @type {string[]} */ ([]) }
  registerSound(
    'mic',
    (t, value, onended) => {
      const tap = voice.tap
      if (!tap) { stats.skipped++; return undefined }
      try {
        const dur = value.duration ?? 0.1
        const gate = new GainNode(ctx, { gain: 0 })
        tap.connect(gate)
        const att = 0.004
        const rel = 0.03
        const hold = Math.max(dur, att)
        gate.gain.setValueAtTime(0, t)
        gate.gain.linearRampToValueAtTime(1, t + att)
        gate.gain.setValueAtTime(1, t + hold)
        gate.gain.linearRampToValueAtTime(0, t + hold + rel)
        stats.events++
        stats.open++
        webAudioTimeout(ctx, () => { try { tap.disconnect(gate) } catch { /* ok */ } try { gate.disconnect() } catch { /* ok */ } stats.open--; onended?.() }, ctx.currentTime, Math.max(t + hold + rel + 0.02, ctx.currentTime + 0.01))
        return { node: gate, stop: () => {} }
      } catch (e) { stats.errors.push(String(e)); throw e }
    },
    { type: 'synth' }
  )
  return {
    stats,
    /** Item 3: remove the sound so a disposed engine leaves nothing registered. */
    unregister() {
      const dict = { ...soundMap.get() }
      delete dict.mic
      soundMap.set(dict)
    }
  }
}
