// B1 headless check page: boots the real engine and exposes helpers on window.__b1. Not part of the app.
// The check script is test/pages/b1/b1-check.mjs (run with scripts/check-pod.sh).
import { getSuperdoughAudioController, soundMap } from 'superdough'
import { getTime } from '@strudel/core'
import { createEngine } from '../../../src/engine/engine.js'
import { sliderValues } from '../../../src/engine/live.js'

const engine = createEngine({ sampleMaps: [] })

/** Build a Printed from code and [needle, nodeId, prop, kind] definitions (first occurrence, or [..., fromIndex]). */
function printed(code, defs) {
  const spans = defs.map(([needle, nodeId, prop, kind, after = 0]) => {
    const from = code.indexOf(needle, after)
    if (from < 0) throw new Error(`needle not found: ${needle}`)
    const s = { from, to: from + needle.length, nodeId, kind }
    if (prop) s.prop = prop
    return s
  })
  return { code, spans }
}

const MUSIC = `setcpm(140/4)
kick: s("sine*4").note("g1").decay(.22).sustain(0).gain(1.2).orbit(1)
acid: n("<0 4 0 9 7>*16".sub(7)).scale("g2:minor").s("supersaw").lpf(300).lpenv(slider(4, 0, 9)).lpdecay(.12).lpq(8).gain(.5).orbit(2)`

const shift = (pr, prefix) => ({ code: prefix + pr.code, spans: pr.spans.map((x) => ({ ...x, from: x.from + prefix.length, to: x.to + prefix.length })) })

const programs = {
  // boundary test: Q is silent, L is one loud click on every cycle start
  quiet: () => printed('setcpm(140/4)\nq: s("sine").note("c4").gain(0)', [['q:', 'q', null, 'label'], ['"sine"', 'q.src', 'pattern', 'pattern']]),
  click: () => printed('setcpm(140/4)\nl: s("sine").note("a5").attack(.001).decay(.06).sustain(0).gain(.8)', [['l:', 'l', null, 'label'], ['"sine"', 'l.src', 'pattern', 'pattern']]),
  // fails only when queried
  lazyError: () => printed(`lazy: s("sine").fmap(() => { throw new Error('boom lazily') })`, [['lazy:', 'lazy', null, 'label'], [`.fmap(() => { throw new Error('boom lazily') })`, 'lazy.bad', null, 'function'], ['"sine"', 'lazy.src', 'pattern', 'pattern']]),
  gate: () => printed('setcpm(140/4)\nv: s("mic*4").gain(1).orbit(3)', [['v:', 'v', null, 'label'], ['"mic*4"', 'v.src', 'pattern', 'pattern']]),
  audition: () => printed('a: s("sawtooth").note("g3").lpf(slider(500, 100, 900)).gain(.2)', [['a:', 'a', null, 'label']]),
  shift,
  music: () => printed(MUSIC, [
    ['kick:', 'kick', null, 'label'],
    ['"sine*4"', 'kick.src', 'pattern', 'pattern'],
    ['acid:', 'acid', null, 'label'],
    ['"<0 4 0 9 7>*16"', 'acid.src', 'pattern', 'pattern'],
    ['.lpf(300).lpenv(slider(4, 0, 9)).lpdecay(.12).lpq(8)', 'acid.filter', null, 'function'],
    ['slider(4, 0, 9)', 'acid.filter', 'lpenv', 'number']
  ]),
  // A long pad that never goes quiet, for the gap probe. n varies the filter so every edit changes the text.
  pad: (n = 0) => {
    const code = `setcpm(140/4)
pad: note("g2").s("sawtooth").attack(.02).release(.4).lpf(${600 + n * 150}).gain(.2).orbit(1)${n % 2 ? `
hats: s("hh*8").gain(.1).orbit(2)` : ''}`
    return printed(code, [['pad:', 'pad', null, 'label'], ['"g2"', 'pad.src', 'pattern', 'pattern']])
  },
  syntaxError: () => {
    const code = 'setcpm(140/4)\nacid: n("0 1").s("sawtooth"'
    return printed(code, [['acid:', 'acid', null, 'label'], ['n("0 1").s("sawtooth"', 'acid.chain', null, 'function'], ['"0 1"', 'acid.src', 'pattern', 'pattern']])
  },
  runtimeError: () => {
    const code = 'acid: s("sawtooth").nosuchfn(2)'
    return printed(code, [['acid:', 'acid', null, 'label'], ['.nosuchfn(2)', 'acid.bad', null, 'function'], ['"sawtooth"', 'acid.src', 'pattern', 'pattern']])
  },
  miniError: () => {
    const code = 'ok: s("bd*4")\nacid: s("sawtooth [")'
    return printed(code, [['ok:', 'ok', null, 'label'], ['"bd*4"', 'ok.src', 'pattern', 'pattern'], ['acid:', 'acid', null, 'label'], ['"sawtooth ["', 'acid.src', 'pattern', 'pattern']])
  }
}

// ---- gap probe: an AudioWorklet that counts runs of near-zero samples on its input, sample accurate ----
const PROBE = `
class GapProbe extends AudioWorkletProcessor {
  constructor() { super(); this.run = 0; this.max = 0; this.over = 0; this.frames = 0; this.n = 0
    this.port.onmessage = (e) => { if (e.data === 'reset') { this.run = 0; this.max = 0; this.over = 0; this.frames = 0 } if (e.data === 'read') this.port.postMessage({ max: this.max, over: this.over, frames: this.frames, sr: sampleRate }) } }
  process(inputs) {
    const ch = inputs[0]
    const len = 128
    for (let i = 0; i < len; i++) {
      let s = 0
      for (let c = 0; c < ch.length; c++) s = Math.max(s, Math.abs(ch[c][i]))
      if (s < 1e-5) { this.run++; if (this.run > this.max) this.max = this.run; if (this.run === 241) this.over++ } else this.run = 0
    }
    this.frames += len
    return true
  }
}
registerProcessor('gap-probe', GapProbe)
class OnsetProbe extends AudioWorkletProcessor {
  constructor() { super(); this.armed = false
    this.port.onmessage = (e) => { if (e.data === 'arm') this.armed = true } }
  process(inputs) {
    const ch = inputs[0]
    if (this.armed && ch.length) {
      for (let i = 0; i < 128; i++) {
        let s = 0
        for (let c = 0; c < ch.length; c++) s = Math.max(s, Math.abs(ch[c][i]))
        if (s > 0.05) { this.armed = false; this.port.postMessage({ t: currentTime + i / sampleRate }); break }
      }
    }
    return true
  }
}
registerProcessor('onset-probe', OnsetProbe)`

let probe = null
async function startProbe() {
  const ctx = engine.debug.ctx
  const url = URL.createObjectURL(new Blob([PROBE], { type: 'text/javascript' }))
  await ctx.audioWorklet.addModule(url)
  probe = new AudioWorkletNode(ctx, 'gap-probe', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })
  const mute = new GainNode(ctx, { gain: 0 })
  getSuperdoughAudioController().output.destinationGain.connect(probe)
  probe.connect(mute).connect(ctx.destination)
}
let onset = null
async function startOnset() {
  const ctx = engine.debug.ctx
  if (!probe) { const url = URL.createObjectURL(new Blob([PROBE], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(url) }
  onset = new AudioWorkletNode(ctx, 'onset-probe', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })
  const mute = new GainNode(ctx, { gain: 0 })
  getSuperdoughAudioController().output.destinationGain.connect(onset)
  onset.connect(mute).connect(ctx.destination)
}
/** Arm the onset probe; resolves with the graph time of the first sample over 0.05, or null after timeoutMs. */
const waitOnset = (timeoutMs) => new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), timeoutMs)
  onset.port.onmessage = (e) => { clearTimeout(t); resolve(e.data.t) }
  onset.port.postMessage('arm')
})
const probeCall = (msg) => new Promise((resolve) => {
  probe.port.onmessage = (e) => resolve(e.data)
  probe.port.postMessage(msg)
  if (msg === 'reset') resolve(null)
})

// ---- helpers ----
async function blobRms(blob) {
  const ctx = engine.debug.ctx
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer())
  let sum = 0
  let n = 0
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; n++ }
  }
  return { rms: Math.sqrt(sum / n), seconds: buf.duration }
}

/** A sung note: harmonics with vibrato (5.5 Hz, about +-80 cents), steady level. Returns stop(). */
function sung(freq = 440, level = 0.2) {
  const ctx = engine.debug.ctx
  const stops = []
  const lfo = new OscillatorNode(ctx, { frequency: 5.5 })
  lfo.start()
  stops.push(() => lfo.stop())
  ;[[1, 1], [2, 0.5], [3, 0.35]].forEach(([k, a]) => {
    const osc = new OscillatorNode(ctx, { frequency: freq * k })
    const depth = new GainNode(ctx, { gain: freq * k * 0.045 })
    lfo.connect(depth).connect(osc.frequency)
    const g = new GainNode(ctx, { gain: level * a })
    osc.connect(g).connect(engine.debug.voice.graph.trim)
    osc.start()
    stops.push(() => { osc.stop(); osc.disconnect(); g.disconnect(); depth.disconnect() })
  })
  return () => stops.forEach((f) => { try { f() } catch { /* ok */ } })
}

/** A tone at a fixed pitch whose level ramps from a0 to a1 over secs (what feedback does). Returns stop(). */
function ramp(freq, a0, a1, secs) {
  const ctx = engine.debug.ctx
  const osc = new OscillatorNode(ctx, { frequency: freq })
  const g = new GainNode(ctx, { gain: a0 })
  g.gain.setValueAtTime(a0, ctx.currentTime)
  g.gain.linearRampToValueAtTime(a1, ctx.currentTime + secs)
  osc.connect(g).connect(engine.debug.voice.graph.trim)
  osc.start()
  return () => { try { osc.stop(); osc.disconnect(); g.disconnect() } catch { /* ok */ } }
}

/** Sine into the voice's trim node, to drive the input meter and the feedback guard deterministically. */
function inject(freq, amp) {
  const ctx = engine.debug.ctx
  const osc = new OscillatorNode(ctx, { frequency: freq })
  const g = new GainNode(ctx, { gain: amp })
  osc.connect(g).connect(engine.debug.voice.graph.trim)
  osc.start()
  return () => { try { osc.stop(); osc.disconnect(); g.disconnect() } catch { /* ok */ } }
}

/** A 50 ms noise burst into the voice, and RMS taps on echoWet and spaceWet. */
function tailRig() {
  const ctx = engine.debug.ctx
  const g = engine.debug.voice.graph
  const tap = (node) => { const a = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 }); node.connect(a); return a }
  const aE = tap(g.echoWet)
  const aS = tap(g.spaceWet)
  const buf = new Float32Array(2048)
  const rms = (a) => { a.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; return Math.sqrt(s / buf.length) }
  return {
    burst() {
      const len = Math.floor(ctx.sampleRate * 0.05)
      const b = ctx.createBuffer(1, len, ctx.sampleRate)
      const d = b.getChannelData(0)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.5
      const src = new AudioBufferSourceNode(ctx, { buffer: b })
      src.connect(g.trim)
      src.start()
    },
    echo: () => rms(aE),
    space: () => rms(aS),
    now: () => ctx.currentTime
  }
}

let liveStreams = 0
window.__b1 = {
  engine,
  programs,
  startProbe,
  probe: probeCall,
  blobRms,
  inject,
  sung,
  ramp,
  startOnset,
  waitOnset,
  sliderKeys: () => Object.keys(sliderValues),
  strudelTime: () => getTime(),
  monitorGains: () => { const g = engine.debug.voice.graph; return { dry: g.monDry.gain.value, wet: g.monWet.gain.value } },
  tailRig,
  hasMicSound: () => !!soundMap.get().mic,
  masterRms() {
    const ctx = engine.debug.ctx
    if (!window.__masterTap) {
      window.__masterTap = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 })
      getSuperdoughAudioController().output.destinationGain.connect(window.__masterTap)
    }
    const b = new Float32Array(2048)
    window.__masterTap.getFloatTimeDomainData(b)
    let s = 0
    for (const x of b) s += x * x
    return Math.sqrt(s / b.length)
  },
  liveTracks() {
    return (window.__streams || []).flatMap((s) => s.getAudioTracks()).filter((t) => t.readyState === 'live').length
  },
  get liveStreams() { return liveStreams }
}
