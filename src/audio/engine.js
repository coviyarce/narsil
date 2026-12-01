// Narsil preview engine.
//
// A small Web Audio drum machine and acid synth that plays the work-in-progress page's pattern. It is a
// stand-in until Strudel (superdough) becomes the real engine in Phase 0; the page says so. Everything
// runs in the browser. The AudioContext is created on the first user gesture (browsers require that).

export const STEPS = 16

// G natural minor, as semitones above the root. Degree 7 is the octave.
const MINOR = [0, 2, 3, 5, 7, 8, 10]
const ROOT_HZ = 49 // G1

export function degreeToHz(degree) {
  const oct = Math.floor(degree / 7)
  const semis = MINOR[((degree % 7) + 7) % 7] + 12 * oct
  return ROOT_HZ * 2 ** (semis / 12) * 2 // acid line sits on G2
}

export function createEngine({ getState, onStep }) {
  let ctx = null
  let master, comp, delay, delayFb, delaySend, analyser, splitter, anL, anR
  let noiseBuf = null
  let timer = null
  let nextTime = 0
  let step = 0
  const queue = [] // { step, time } for the visual playhead
  let mic = null // { stream, source, gain, analyser }

  function ensure() {
    if (ctx) return ctx
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })
    master = ctx.createGain()
    master.gain.value = 0.55
    comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.ratio.value = 4

    // Ping-pong delay, so the stereo meter has something to show.
    delaySend = ctx.createGain()
    delay = ctx.createDelay(2)
    delayFb = ctx.createGain()
    const panL = ctx.createStereoPanner()
    const panR = ctx.createStereoPanner()
    const delay2 = ctx.createDelay(2)
    panL.pan.value = -0.8
    panR.pan.value = 0.8
    delaySend.connect(delay)
    delay.connect(panL).connect(master)
    delay.connect(delay2)
    delay2.connect(panR).connect(master)
    delay2.connect(delayFb).connect(delay)

    master.connect(comp)
    comp.connect(ctx.destination)

    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    comp.connect(analyser)
    splitter = ctx.createChannelSplitter(2)
    anL = ctx.createAnalyser()
    anR = ctx.createAnalyser()
    anL.fftSize = anR.fftSize = 1024
    comp.connect(splitter)
    splitter.connect(anL, 0)
    splitter.connect(anR, 1)

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return ctx
  }

  function noise(t, dur) {
    const src = ctx.createBufferSource()
    src.buffer = noiseBuf
    src.start(t, Math.random() * 0.5, dur + 0.05)
    return src
  }

  function kick(t, g = 1) {
    const o = ctx.createOscillator()
    const a = ctx.createGain()
    o.frequency.setValueAtTime(160, t)
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13)
    a.gain.setValueAtTime(0.0001, t)
    a.gain.exponentialRampToValueAtTime(1.1 * g, t + 0.004)
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.42)
    o.connect(a).connect(master)
    o.start(t)
    o.stop(t + 0.45)
  }

  function hat(t, g = 1) {
    const n = noise(t, 0.06)
    const f = ctx.createBiquadFilter()
    f.type = 'highpass'
    f.frequency.value = 7500
    const a = ctx.createGain()
    a.gain.setValueAtTime(0.28 * g, t)
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
    n.connect(f).connect(a).connect(master)
  }

  function clap(t, g = 1) {
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = 1400
    f.Q.value = 0.9
    const a = ctx.createGain()
    a.gain.setValueAtTime(0.0001, t)
    for (const off of [0, 0.011, 0.023]) {
      a.gain.setValueAtTime(0.55 * g, t + off)
      a.gain.exponentialRampToValueAtTime(0.05, t + off + 0.01)
    }
    a.gain.setValueAtTime(0.4 * g, t + 0.034)
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
    const n = noise(t, 0.22)
    n.connect(f).connect(a)
    a.connect(master)
    a.connect(delaySend)
  }

  function acid(t, degree, s) {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(degreeToHz(degree), t)
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.Q.value = 4 + s.resonance * 0.2
    const peak = 200 + s.cutoff * s.cutoff * 0.9 // cutoff knob 0..100 → ~200..9200 Hz
    f.frequency.setValueAtTime(peak * 2.2, t)
    f.frequency.exponentialRampToValueAtTime(Math.max(80, peak * 0.35), t + 0.16)
    const a = ctx.createGain()
    a.gain.setValueAtTime(0.0001, t)
    a.gain.exponentialRampToValueAtTime(0.22, t + 0.005)
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
    o.connect(f).connect(a)
    a.connect(master)
    a.connect(delaySend)
    o.start(t)
    o.stop(t + 0.22)
  }

  const VOICES = { kick, hat, clap }

  function audible(s, id) {
    if (s.solo.length) return s.solo.includes(id)
    return !s.mute.includes(id)
  }

  function scheduleStep(i, t) {
    const s = getState()
    delayFb.gain.setTargetAtTime(s.delay / 100 * 0.6, t, 0.05)
    delaySend.gain.setTargetAtTime(s.delay / 100 * 0.5, t, 0.05)
    delay.delayTime.setTargetAtTime(60 / s.bpm * 0.75, t, 0.05)
    for (const id of ['kick', 'hat', 'clap']) {
      if (s.pattern[id]?.[i] && audible(s, id)) VOICES[id](t)
    }
    if (s.pattern.acid?.[i] && audible(s, 'acid')) acid(t, s.notes[i], s)
    queue.push({ step: i, time: t })
  }

  function tick() {
    const s = getState()
    const stepDur = 60 / s.bpm / 4
    while (nextTime < ctx.currentTime + 0.12) {
      scheduleStep(step, nextTime)
      nextTime += stepDur
      step = (step + 1) % STEPS
    }
  }

  // Called from requestAnimationFrame: reports the step that is sounding now.
  function poll() {
    if (!ctx) return
    while (queue.length && queue[0].time <= ctx.currentTime) {
      const q = queue.shift()
      onStep?.(q.step)
    }
  }

  async function start() {
    ensure()
    if (ctx.state !== 'running') await ctx.resume()
    step = 0
    queue.length = 0
    nextTime = ctx.currentTime + 0.06
    clearInterval(timer)
    timer = setInterval(tick, 25)
    tick()
  }

  function stop() {
    clearInterval(timer)
    timer = null
    queue.length = 0
    onStep?.(-1)
  }

  // Waveform (−1..1) of the master output, downsampled to n points, trigger-aligned like a scope.
  const timeBuf = new Float32Array(2048)
  function scope(n = 160) {
    if (!analyser) return new Array(n).fill(0)
    analyser.getFloatTimeDomainData(timeBuf)
    let start = 0
    for (let i = 1; i < timeBuf.length / 2; i++) {
      if (timeBuf[i - 1] < 0 && timeBuf[i] >= 0) { start = i; break }
    }
    const span = 1024
    const out = new Array(n)
    for (let k = 0; k < n; k++) out[k] = timeBuf[start + Math.floor((k / n) * span)] || 0
    return out
  }

  const lvlBuf = new Float32Array(1024)
  function rmsDb(an) {
    if (!an) return -Infinity
    an.getFloatTimeDomainData(lvlBuf)
    let peak = 0
    for (let i = 0; i < lvlBuf.length; i++) peak = Math.max(peak, Math.abs(lvlBuf[i]))
    return peak > 0 ? 20 * Math.log10(peak) : -Infinity
  }
  const levels = () => ({ left: rmsDb(anL), right: rmsDb(anR) })

  // ---- Live microphone (Meet-style: ask permission, then list devices with their labels) ----

  async function listInputs() {
    const all = await navigator.mediaDevices.enumerateDevices()
    return all
      .filter((d) => d.kind === 'audioinput')
      .map((d, i) => ({ value: d.deviceId, label: d.label || `Microphone ${i + 1}` }))
  }

  async function openMic(deviceId) {
    ensure()
    if (ctx.state !== 'running') await ctx.resume()
    closeMic()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        // Singing: keep the voice untouched.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    })
    const source = ctx.createMediaStreamSource(stream)
    const gain = ctx.createGain()
    gain.gain.value = 0 // monitoring is off until the user turns it on
    const an = ctx.createAnalyser()
    an.fftSize = 1024
    source.connect(an)
    source.connect(gain)
    gain.connect(master)
    gain.connect(delaySend)
    mic = { stream, source, gain, analyser: an }
    const track = stream.getAudioTracks()[0]
    return track?.getSettings?.().deviceId || deviceId
  }

  function closeMic() {
    if (!mic) return
    mic.stream.getTracks().forEach((t) => t.stop())
    mic.source.disconnect()
    mic.gain.disconnect()
    mic = null
  }

  function monitorMic(on) {
    if (mic) mic.gain.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.02)
  }

  const micLevel = () => rmsDb(mic?.analyser)

  return { start, stop, poll, scope, levels, listInputs, openMic, closeMic, monitorMic, micLevel, get running() { return !!timer } }
}
