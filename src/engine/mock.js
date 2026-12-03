// Mock engine: implements the Engine contract (src/contracts/engine.d.ts) without sound and without importing
// Strudel. UI code and tests run against it. Every call is recorded on `mock.calls` so tests can assert on it.

/**
 * @param {{ micBlocked?: boolean }} [options] micBlocked makes enableMic() report that the browser blocked the mic.
 * @returns {import('../contracts/engine').Engine & { calls: object, live: object, fireDevicesChange: () => void }}
 */
export function createMockEngine(options = {}) {
  const state = { booted: false, playing: false, recording: false, micOn: false, mode: 'off', requested: 'full', acked: false, disposed: false, status: 'off', message: '' }
  const listeners = new Set()
  const voiceListeners = new Set()
  /** @type {() => import('../contracts/engine').VoiceState} */
  const voiceSnapshot = () => ({ status: /** @type {any} */ (state.status), mode: /** @type {any} */ (state.mode), headphonesAcknowledged: state.acked, ...(state.message ? { message: state.message } : {}) })
  const emitVoice = () => { for (const cb of [...voiceListeners]) cb(voiceSnapshot()) }
  // Full only after the headphone warning was confirmed (contract: acknowledgeHeadphones)
  const applyMode = () => { state.mode = state.requested === 'full' && !state.acked ? 'off' : state.requested }

  const calls = {
    evaluate: [],
    setLive: [],
    setTempo: [],
    setDisplay: [],
    play: [],
    stop: [],
    audition: [],
    queryNotes: [],
    enableMic: [],
    setInput: [],
    setOutput: [],
    setVoiceMode: [],
    setVoice: [],
    startRecording: [],
    stopRecording: [],
    disableMic: [],
    acknowledgeHeadphones: [],
    dispose: []
  }
  const live = {}

  const inputDevices = [
    { id: 'mock-in-1', label: 'Mock microphone 1' },
    { id: 'mock-in-2', label: 'Mock microphone 2' }
  ]
  const outputDevices = [
    { id: 'mock-out-1', label: 'Mock speakers 1' },
    { id: 'mock-out-2', label: 'Mock speakers 2' }
  ]

  const engine = {
    calls,
    live,

    fireDevicesChange() {
      for (const cb of [...listeners]) cb()
    },

    async boot() {
      state.booted = true
    },
    get booted() {
      return state.booted
    },

    async evaluate(printed, isPlaying) {
      calls.evaluate.push({ code: printed.code, isPlaying })
      if (printed.code.includes('ERROR')) return { ok: false, error: { message: 'mock error' } }
      return { ok: true }
    },
    setLive(nodeId, prop, value) {
      calls.setLive.push({ nodeId, prop, value })
      live[`${nodeId}.${prop}`] = value
      return true
    },
    setTempo(bpm) {
      calls.setTempo.push({ bpm })
    },
    setDisplay(printed) {
      calls.setDisplay.push({ code: printed.code })
    },

    async play() {
      calls.play.push({})
      state.playing = true
    },
    stop() {
      calls.stop.push({})
      state.playing = false
    },
    get playing() {
      return state.playing
    },
    atNextCycle(fn) {
      setTimeout(fn, 0)
    },

    playingMarks() {
      return []
    },
    readScope(buf) {
      for (let i = 0; i < buf.length; i++) buf[i] = Math.sin((2 * Math.PI * i) / buf.length)
    },
    levels() {
      return state.playing ? { left: -12, right: -12 } : { left: -Infinity, right: -Infinity }
    },
    playheads() {
      return {}
    },

    queryNotes(src, opts) {
      calls.queryNotes.push({ src, ...opts })
      return mockQueryNotes(src, opts)
    },

    async audition(printed, bars = 1) {
      calls.audition.push({ code: printed.code, bars })
    },

    async enableMic() {
      calls.enableMic.push({})
      if (options.micBlocked) {
        state.status = 'blocked'
        state.message = 'The microphone is blocked for this site.'
        emitVoice()
        return { ok: false, blocked: true }
      }
      state.micOn = true
      state.status = 'on'
      state.message = ''
      emitVoice()
      return { ok: true }
    },
    async inputs() {
      return inputDevices.map((d) => ({ ...d }))
    },
    async outputs() {
      return outputDevices.map((d) => ({ ...d }))
    },
    async setInput(id) {
      calls.setInput.push({ id })
    },
    async setOutput(id) {
      calls.setOutput.push({ id })
      return true
    },
    setVoiceMode(mode) {
      calls.setVoiceMode.push({ mode })
      state.requested = mode
      applyMode()
      emitVoice()
    },
    setVoice(prop, value) {
      calls.setVoice.push({ prop, value })
    },
    voiceLevel() {
      return state.micOn ? -20 : -Infinity
    },
    onDevicesChange(cb) {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },

    disableMic() {
      calls.disableMic.push({})
      state.micOn = false
      state.status = 'off'
      emitVoice()
    },
    acknowledgeHeadphones() {
      calls.acknowledgeHeadphones.push({})
      state.acked = true
      applyMode()
      emitVoice()
    },
    voiceState() {
      return voiceSnapshot()
    },
    onVoiceChange(cb) {
      voiceListeners.add(cb)
      return () => {
        voiceListeners.delete(cb)
      }
    },
    recordingExtension() {
      return /** @type {const} */ ('webm')
    },
    dispose() {
      calls.dispose.push({})
      state.disposed = true
      state.playing = false
      state.recording = false
      listeners.clear()
      voiceListeners.clear()
    },

    startRecording() {
      calls.startRecording.push({})
      state.recording = true
    },
    async stopRecording() {
      calls.stopRecording.push({})
      state.recording = false
      return new Blob(['mock'], { type: 'audio/webm' })
    },
    get recording() {
      return state.recording
    }
  }

  return engine
}

// ---------------------------------------------------------------- a small stand-in for queryNotes

const MOCK_MODES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] }
const LETTER = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

/** MIDI of a note name ('bb3', 'G'); octave 3 when it has none. */
function mockMidi(/** @type {string} */ word) {
  const m = /^([a-g])(#|b|s)?(-?\d+)?$/i.exec(word)
  if (!m) return null
  const acc = m[2] === '#' || m[2] === 's' ? 1 : m[2] === 'b' ? -1 : 0
  return 12 * (Number(m[3] ?? 3) + 1) + LETTER[m[1].toLowerCase()] + acc
}

/**
 * The mock's queryNotes: one line of words a cycle ("0 2 ~ 4", note names too), "<a b c>" (one word a cycle),
 * "<[..] [..]>" (one bar a cycle), followed by any number of .add("k") or .sub("k") with a constant k. Only the
 * major and minor modes. Anything else is refused, as the real engine refuses what it cannot follow.
 * @param {string} src
 * @param {{ cycles: number, stepsPerBar: number, key: string }} opts
 * @returns {import('../contracts/engine').NotesQuery}
 */
export function mockQueryNotes(src, { cycles = 1, stepsPerBar = 16, key = '' } = /** @type {any} */ ({})) {
  const total = cycles * stepsPerBar
  const empty = () => new Array(total).fill(null)
  const fail = (/** @type {string} */ reason) => ({ ok: false, reason, steps: empty(), midi: empty() })
  const m = /^\s*"([^"]*)"((?:\.(?:add|sub)\("-?\d+"\))*)\s*$/.exec(String(src))
  if (!m) return fail('The mock reads a quoted pattern with .add("k") or .sub("k") only.')
  let offset = 0
  for (const c of m[2].matchAll(/\.(add|sub)\("(-?\d+)"\)/g)) offset += (c[1] === 'add' ? 1 : -1) * Number(c[2])
  const text = m[1].trim()
  if (/[*!@?,:{}()/.]/.test(text)) return fail('The mock does not read repeats, chords or groups.')
  /** @type {string[][]} one list of words per cycle of the pattern */
  let bars
  const alt = /^<(.*)>$/.exec(text)
  if (alt) {
    const inner = alt[1].trim()
    bars = inner.startsWith('[') ? [...inner.matchAll(/\[([^\]]*)\]/g)].map((b) => b[1].trim().split(/\s+/)) : inner.split(/\s+/).map((w) => [w])
  } else bars = [text.split(/\s+/)]
  const km = /^([a-g])(#|b)?:(major|minor)$/i.exec(key)
  const steps = empty()
  const midi = empty()
  for (let c = 0; c < cycles; c++) {
    const words = bars[c % bars.length]
    words.forEach((w, k) => {
      if (w === '~' || w === '-') return
      const at = c * stepsPerBar + Math.floor((k * stepsPerBar) / words.length)
      if (/^-?\d+$/.test(w)) {
        const d = Number(w) + offset
        steps[at] = d
        if (km) {
          const iv = MOCK_MODES[/** @type {'major' | 'minor'} */ (km[3].toLowerCase())]
          const root = 48 + LETTER[/** @type {keyof typeof LETTER} */ (km[1].toLowerCase())] + (km[2] === '#' ? 1 : km[2] === 'b' ? -1 : 0)
          const o = Math.floor(d / 7)
          midi[at] = root + 12 * o + iv[d - 7 * o]
        }
      } else midi[at] = mockMidi(w)
    })
  }
  return { ok: true, steps, midi }
}
