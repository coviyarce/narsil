// Mix bus (PLAN.md 5.2). destinationGain (every orbit) and the voice record feed meet in one GainNode, the
// "mix bus", which feeds the scope analyser, the L/R meter analysers and the recorder destination. The bus does
// not drive the speakers: superdough already connects destinationGain to the output device, and the voice
// monitors itself (voice.js).

const toDb = (x) => (x > 1e-6 ? 20 * Math.log10(x) : -Infinity)

export function createBus({ audioContext, getMaster }) {
  const mixBus = new GainNode(audioContext)
  const analyser = new AnalyserNode(audioContext, { fftSize: 2048, smoothingTimeConstant: 0 })
  const splitter = new ChannelSplitterNode(audioContext, { numberOfOutputs: 2 })
  const analyserL = new AnalyserNode(audioContext, { fftSize: 1024, smoothingTimeConstant: 0 })
  const analyserR = new AnalyserNode(audioContext, { fftSize: 1024, smoothingTimeConstant: 0 })
  // The recorder reads a stream destination; the bus always holds a stereo signal.
  const recordDest = new MediaStreamAudioDestinationNode(audioContext, { channelCount: 2 })
  mixBus.channelCount = 2
  mixBus.channelCountMode = 'explicit'
  mixBus.connect(analyser)
  mixBus.connect(splitter)
  splitter.connect(analyserL, 0)
  splitter.connect(analyserR, 1)
  mixBus.connect(recordDest)

  let tapped = null
  // Run before every evaluation: reconnect if superdough rebuilt destinationGain (only reset() does that).
  function ensure() {
    const master = getMaster()
    if (master && master !== tapped) {
      try { tapped?.disconnect(mixBus) } catch { /* already gone */ }
      master.connect(mixBus)
      tapped = master
    }
    return tapped !== null
  }

  const td = new Float32Array(analyser.fftSize)
  const tdL = new Float32Array(analyserL.fftSize)
  const tdR = new Float32Array(analyserR.fftSize)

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

  return {
    mixBus,
    analyser,
    recordStream: recordDest.stream,
    ensure,
    /** Time-domain samples for the scope (reused buffer: copy if you keep it). */
    scope() {
      analyser.getFloatTimeDomainData(td)
      return td
    },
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
    }
  }
}

export { toDb }
