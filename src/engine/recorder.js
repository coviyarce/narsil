// Recorder (PLAN.md 5.2): MediaRecorder on the bus's stream destination, so the file holds every track and the
// voice (the voice's record feed, not its monitor, so the monitor mode does not matter).

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']

export function createRecorder(stream) {
  let rec = null
  let chunks = []
  let startedAt = 0
  const mime = TYPES.find((t) => globalThis.MediaRecorder?.isTypeSupported?.(t)) || ''

  return {
    mime,
    get recording() { return rec?.state === 'recording' },
    get seconds() { return rec?.state === 'recording' ? (performance.now() - startedAt) / 1000 : 0 },
    start() {
      if (rec?.state === 'recording') return
      chunks = []
      rec = new MediaRecorder(stream, { mimeType: mime || undefined, audioBitsPerSecond: 256000 })
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      rec.start(250)
      startedAt = performance.now()
    },
    /** Resolves with { blob, url, ext, seconds }. The caller owns the object URL. */
    stop() {
      return new Promise((resolve, reject) => {
        if (!rec || rec.state === 'inactive') return reject(new Error('not recording'))
        const seconds = (performance.now() - startedAt) / 1000
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: rec.mimeType || mime })
          resolve({ blob, url: URL.createObjectURL(blob), ext: blob.type.includes('mp4') ? 'm4a' : 'webm', seconds })
        }
        rec.stop()
      })
    }
  }
}
