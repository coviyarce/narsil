// The voice channel (PLAN.md 5.3): always on, independent of the transport.
//
//   mic -> trim -> low cut -> compressor -+-> dry ----------+-> feed -> bus.mixBus (scope, meters, recorder)
//                                         +-> echo (delay) --+
//                                         +-> space (reverb)-+
//   monitor: Off nothing to the speakers; Wet only echo + space; Full dry + echo + space.
//   The input meter reads right after the source, so the level is visible in every monitor mode.
//
// Also here: the gated-voice experiment (registerMicSound), which makes `s("mic")` a Strudel sound.
import { registerSound } from 'superdough'

export const MONITOR_MODES = ['off', 'wet', 'full']

// Generated stereo impulse: exponentially decaying noise. Not a measured room; good enough for a spike.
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

export function createVoice({ audioContext: ctx, bus, onChange = () => {} }) {
  const st = {
    status: 'off', // off | asking | on | blocked | notfound | error
    message: '',
    inputs: [],
    outputs: [],
    inputId: '',
    outputId: '',
    monitor: 'full',
    fullConfirmed: false,
    canSetSink: typeof ctx.setSinkId === 'function',
    trackLabel: '',
    trackLatency: null
  }
  const emit = () => onChange({ ...st })

  // ---- graph ----
  const trim = new GainNode(ctx, { gain: 1 })
  const inMeter = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0 })
  const lowcut = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 80, Q: 0.707 })
  const comp = new DynamicsCompressorNode(ctx, { threshold: -24, knee: 12, ratio: 3, attack: 0.005, release: 0.12 })
  const dry = new GainNode(ctx, { gain: 1 })
  const echo = new DelayNode(ctx, { maxDelayTime: 2, delayTime: 0.3 })
  const echoFb = new GainNode(ctx, { gain: 0.4 })
  const echoWet = new GainNode(ctx, { gain: 0.5 })
  const space = new ConvolverNode(ctx, { buffer: makeImpulse(ctx) })
  const spaceWet = new GainNode(ctx, { gain: 0.4 })
  const feed = new GainNode(ctx, { gain: 1 })
  const monDry = new GainNode(ctx, { gain: 1 })
  const monWet = new GainNode(ctx, { gain: 1 })

  trim.connect(inMeter)
  trim.connect(lowcut).connect(comp)
  comp.connect(dry)
  comp.connect(echo)
  echo.connect(echoFb).connect(echo)
  echo.connect(echoWet)
  comp.connect(space)
  space.connect(spaceWet)
  dry.connect(feed)
  echoWet.connect(feed)
  spaceWet.connect(feed)
  feed.connect(bus.mixBus)
  // Monitor taps: the same signals, scaled by mode, to the output device.
  dry.connect(monDry).connect(ctx.destination)
  echoWet.connect(monWet)
  spaceWet.connect(monWet)
  monWet.connect(ctx.destination)

  let stream = null
  let source = null
  const ibuf = new Float32Array(inMeter.fftSize)
  let hot = 0

  function applyMonitor() {
    const m = st.monitor
    monDry.gain.value = m === 'full' ? 1 : 0
    monWet.gain.value = m === 'off' ? 0 : 1
  }
  applyMonitor()

  function stopTracks() {
    stream?.getTracks().forEach((t) => { t.onended = null; t.stop() })
    try { source?.disconnect() } catch { /* ok */ }
    stream = null
    source = null
  }

  async function open(deviceId) {
    stopTracks()
    const base = { ...SINGING }
    let s
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { ...base, deviceId: { exact: deviceId } } : base })
    } catch (e) {
      if (e.name === 'OverconstrainedError' && deviceId) s = await navigator.mediaDevices.getUserMedia({ audio: base })
      else throw e
    }
    stream = s
    source = ctx.createMediaStreamSource(s)
    source.connect(trim)
    const track = s.getAudioTracks()[0]
    st.trackLabel = track?.label || ''
    st.inputId = track?.getSettings?.().deviceId || deviceId || ''
    st.trackLatency = track?.getSettings?.().latency ?? null
    track.onended = () => { st.message = 'The microphone was unplugged. Pick another input.'; st.status = 'notfound'; emit() }
  }

  async function refreshDevices() {
    const list = await navigator.mediaDevices.enumerateDevices()
    st.inputs = list.filter((d) => d.kind === 'audioinput').map((d) => ({ value: d.deviceId, label: d.label || 'Microphone' }))
    st.outputs = list.filter((d) => d.kind === 'audiooutput').map((d) => ({ value: d.deviceId, label: d.label || 'Speaker' }))
    emit()
  }

  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    if (st.status !== 'on') return
    await refreshDevices()
    if (st.inputId && !st.inputs.some((d) => d.value === st.inputId)) {
      try { await open(''); st.message = 'The input disappeared; using the default one.'; await refreshDevices() } catch { /* handled by track.onended */ }
    }
  })

  return {
    get state() { return st },
    graph: { trim, lowcut, comp, dry, echo, echoFb, echoWet, space, spaceWet, feed },
    /** Post-compressor tap, used by the gated-voice sound. Null until the microphone is on. */
    get tap() { return st.status === 'on' ? comp : null },

    async enable() {
      if (!navigator.mediaDevices?.getUserMedia) { st.status = 'error'; st.message = 'This browser has no microphone API (HTTPS is required).'; return emit() }
      try {
        const q = await navigator.permissions?.query?.({ name: 'microphone' })
        if (q?.state === 'denied') throw Object.assign(new Error('denied'), { name: 'NotAllowedError' })
      } catch (e) { if (e.name === 'NotAllowedError') return this._fail(e) }
      st.status = 'asking'; emit()
      try {
        await open('') // the browser shows its own prompt here
        await refreshDevices()
        st.status = 'on'; st.message = ''
        if (st.canSetSink) st.outputId = ctx.sinkId && typeof ctx.sinkId === 'string' ? ctx.sinkId : ''
        emit()
      } catch (e) { this._fail(e) }
    },
    _fail(e) {
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') {
        st.status = 'blocked'
        st.message = 'The microphone is blocked for this site. Open the site settings from the lock icon in the address bar, allow the microphone, and reload.'
      } else if (e.name === 'NotFoundError') { st.status = 'notfound'; st.message = 'No microphone was found.' }
      else { st.status = 'error'; st.message = `${e.name}: ${e.message}` }
      emit()
    },
    disable() { stopTracks(); st.status = 'off'; st.message = ''; emit() },
    async setInput(id) { try { await open(id); await refreshDevices(); st.status = 'on'; emit() } catch (e) { this._fail(e) } },
    async setOutput(id) {
      if (!st.canSetSink) return
      try { await ctx.setSinkId(id || ''); st.outputId = id; emit() } catch (e) { st.message = `Output: ${e.message}`; emit() }
    },
    setMonitor(mode) { st.monitor = mode; applyMonitor(); emit() },
    set(param, v) {
      const t = ctx.currentTime
      if (param === 'trim') trim.gain.setTargetAtTime(v, t, 0.01)
      if (param === 'lowcut') lowcut.frequency.setTargetAtTime(v, t, 0.01)
      if (param === 'echoTime') echo.delayTime.setTargetAtTime(v, t, 0.02)
      if (param === 'echoFeedback') echoFb.gain.setTargetAtTime(Math.min(v, 0.9), t, 0.01)
      if (param === 'echo') echoWet.gain.setTargetAtTime(v, t, 0.01)
      if (param === 'space') spaceWet.gain.setTargetAtTime(v, t, 0.01)
    },
    /** Input level in dBFS (peak), read before any routing. */
    inputDb() {
      inMeter.getFloatTimeDomainData(ibuf)
      let p = 0
      for (let i = 0; i < ibuf.length; i++) p = Math.max(p, Math.abs(ibuf[i]))
      const db = p > 1e-6 ? 20 * Math.log10(p) : -Infinity
      // Feedback guard (PLAN.md 5.3): above -1 dBFS for 500 ms drops the monitor to Off.
      hot = db > -1 ? hot + 1 : 0
      if (hot > 30 && st.monitor !== 'off') { hot = 0; this.setMonitor('off'); st.message = 'Input was too loud for too long (feedback?). Monitor set to Off.'; emit() }
      return db
    },
    /** Round-trip figures for the panel. */
    latency() {
      return { base: ctx.baseLatency ?? 0, output: ctx.outputLatency ?? 0, input: st.trackLatency }
    }
  }
}

// ---- Gated-voice experiment (PLAN.md 5.4): s("mic") as a Strudel sound ----
// Each event opens a short gate on the voice's post-compressor tap; Strudel's effects (lpf, delay, gain, orbit...)
// then process it like any other sound. If the microphone is off the sound returns nothing, which superdough
// treats as "skip the event" (no error).
export function registerMicSound(voice, ctx) {
  const stats = { events: 0, skipped: 0, errors: [] }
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
        gate.gain.setValueAtTime(0, t)
        gate.gain.linearRampToValueAtTime(1, t + att)
        gate.gain.setValueAtTime(1, t + Math.max(dur, att))
        gate.gain.linearRampToValueAtTime(0, t + Math.max(dur, att) + rel)
        const end = t + Math.max(dur, att) + rel
        stats.events++
        const done = () => { try { tap.disconnect(gate) } catch { /* ok */ } onended?.() }
        setTimeout(done, Math.max(0, (end - ctx.currentTime) * 1000) + 60)
        return { node: gate, stop: () => {} }
      } catch (e) { stats.errors.push(String(e)); throw e }
    },
    { type: 'synth' }
  )
  return stats
}
