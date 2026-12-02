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
