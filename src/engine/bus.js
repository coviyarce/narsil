// Mix bus (PLAN.md 5.2). destinationGain (every orbit) and the voice record feed meet in one GainNode, the
// "mix bus", which feeds the scope analyser, the L/R meter analysers and the recorder destination. The bus does
// not drive the speakers: superdough already connects destinationGain to the output device, and the voice
// monitors itself (voice.js) through monitorOutput().
//
// Multichannel (issue #13 item 1): superdough sizes the destination to maxChannelCount (8 on an interface) and
// its destinationGain carries that many channels. The mix bus is explicitly stereo with a 'discrete'
// interpretation, so it takes channels 0 and 1 and never down-mixes a 7.1 layout into the meters or the file.
// The voice monitor reaches the speakers through an explicit 2-channel stage into outputs 0 and 1.

export const toDb = (x) => (x > 1e-6 ? 20 * Math.log10(x) : -Infinity)

/**
 * Fixed master trim (linear gain, about -8 dB). A full trance mix summed to +3.5 dBFS and clipped the meters; the
 * trim is applied to superdough's destinationGain, so it lowers the speakers, the meters and the recording alike
 * and leaves the owner's code untouched. It is a headroom, not a volume control: the sound card volume stays the
 * owner's. Measured: trance template peaks at below -3 dBFS.
 */
export const MASTER_TRIM = 0.4

/**
 * @param {{ audioContext: AudioContext, getMaster: () => AudioNode | null | undefined }} options
 */
export function createBus({ audioContext, getMaster }) {
  const ctx = audioContext
  const mixBus = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete' })
  const analyser = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 })
  const splitter = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
  const analyserL = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0 })
  const analyserR = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0 })
  // The recorder reads a stream destination; the bus always holds a stereo signal.
  const recordDest = new MediaStreamAudioDestinationNode(ctx, { channelCount: 2 })
  mixBus.connect(analyser)
  mixBus.connect(splitter)
  splitter.connect(analyserL, 0)
  splitter.connect(analyserR, 1)
  mixBus.connect(recordDest)

  // Voice monitor stage: stereo in, explicit two channels into the destination's channels 0 and 1.
  const monitorIn = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' })
  const monitorSplit = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
  const monitorMerge = new ChannelMergerNode(ctx, { numberOfInputs: 2 })
  monitorIn.connect(monitorSplit)
  monitorSplit.connect(monitorMerge, 0, 0)
  monitorSplit.connect(monitorMerge, 1, 1)
  monitorMerge.connect(ctx.destination)

  let tapped = null
  let disposed = false
  /** Run before every evaluation: reconnect if superdough rebuilt destinationGain (only reset() does that). */
  function ensure() {
    if (disposed) return false
    const master = getMaster()
    if (master && master !== tapped) {
      try { tapped?.disconnect(mixBus) } catch { /* already gone */ }
      master.connect(mixBus)
      const trim = /** @type {GainNode} */ (master).gain
      if (trim) trim.value = MASTER_TRIM // superdough rebuilds this node only in reset()
      tapped = master
    }
    return tapped !== null
  }

  const td = new Float32Array(analyser.fftSize)
  const tdL = new Float32Array(analyserL.fftSize)
  const tdR = new Float32Array(analyserR.fftSize)

  /** @param {AnalyserNode} node @param {Float32Array<ArrayBuffer>} buf */
  function level(node, buf) {
    node.getFloatTimeDomainData(buf)
    let peak = 0
    let sum = 0
    for (let i = 0; i < buf.length; i++) {
      const a = Math.abs(buf[i])
      if (a > peak) peak = a
      sum += buf[i] * buf[i]
    }
    return { peak: toDb(peak), rms: toDb(Math.sqrt(sum / buf.length)) }
  }

  // Trigger-aligned scope: the scope shows a window that starts at a rising zero crossing, so a steady tone does
  // not slide sideways between frames.
  function scopeInto(buf) {
    analyser.getFloatTimeDomainData(td)
    const n = td.length
    const want = Math.min(buf.length, n)
    let start = 0
    const limit = n - want
    for (let i = 1; i < limit; i++) {
      if (td[i - 1] < 0 && td[i] >= 0) { start = i; break }
    }
    for (let i = 0; i < want; i++) buf[i] = td[start + i]
    for (let i = want; i < buf.length; i++) buf[i] = 0
  }

  return {
    mixBus,
    analyser,
    recordStream: recordDest.stream,
    /** The node the voice connects its monitor taps to (a stereo gain feeding outputs 0 and 1). */
    monitorOutput: monitorIn,
    ensure,
    /** Time-domain samples (reused buffer: copy if you keep it). */
    scope() {
      analyser.getFloatTimeDomainData(td)
      return td
    },
    /** Fill buf with the master's waveform, starting at a rising zero crossing. */
    scopeInto,
    /** Peak and RMS in dBFS for the left and right channels. */
    meters() {
      return { l: level(analyserL, tdL), r: level(analyserR, tdR) }
    },
    /** Linear RMS of the whole bus, for tests. */
    rms() {
      analyser.getFloatTimeDomainData(td)
      let s = 0
      for (let i = 0; i < td.length; i++) s += td[i] * td[i]
      return Math.sqrt(s / td.length)
    },
    dispose() {
      disposed = true
      try { tapped?.disconnect(mixBus) } catch { /* ok */ }
      tapped = null
      for (const n of [mixBus, analyser, splitter, analyserL, analyserR, recordDest, monitorIn, monitorSplit, monitorMerge]) {
        try { n.disconnect() } catch { /* ok */ }
      }
    }
  }
}
