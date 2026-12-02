// Recorder (PLAN.md 5.2): MediaRecorder on the bus's stream destination, so the file holds every track and the
// voice (the voice's record feed, not its monitor, so the monitor mode does not matter).
//
// Issue #13 item 9: a recorder error settles stop() (it rejects with the error) instead of hanging; the file
// extension follows the mime type actually used (webm, ogg on Firefox, m4a for Safari's fragmented MP4).

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4']

/** File extension for a recorded mime type. */
export function extensionFor(mime = '') {
  if (mime.includes('mp4')) return 'm4a'
  if (mime.includes('ogg')) return 'ogg'
  return 'webm'
}

/** @param {MediaStream} stream */
export function createRecorder(stream) {
  /** @type {MediaRecorder | null} */
  let rec = null
  let chunks = []
  let startedAt = 0
  let failure = null
  const mime = TYPES.find((t) => globalThis.MediaRecorder?.isTypeSupported?.(t)) || ''

  return {
    mime,
    get recording() { return rec?.state === 'recording' },
    get ext() { return extensionFor(rec?.mimeType || mime) },
    get seconds() { return rec?.state === 'recording' ? (performance.now() - startedAt) / 1000 : 0 },
    start() {
      if (rec?.state === 'recording') return
      chunks = []
      failure = null
      rec = new MediaRecorder(stream, { mimeType: mime || undefined, audioBitsPerSecond: 256000 })
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      rec.onerror = (e) => { failure = e.error || new Error('The recorder failed.') }
      rec.start(250)
      startedAt = performance.now()
    },
    /** Resolves with the recording as a Blob. Rejects when the recorder failed or was not recording. */
    stop() {
      return new Promise((resolve, reject) => {
        const r = rec
        if (!r || r.state === 'inactive') return reject(failure || new Error('not recording'))
        const finish = () => {
          if (failure && chunks.length === 0) return reject(failure)
          resolve(new Blob(chunks, { type: r.mimeType || mime }))
        }
        r.onstop = finish
        r.onerror = (e) => { failure = e.error || new Error('The recorder failed.'); if (r.state === 'inactive') finish() }
        try { r.stop() } catch (e) { reject(e) }
      })
    },
    dispose() {
      if (rec && rec.state !== 'inactive') { rec.onstop = null; try { rec.stop() } catch { /* ok */ } }
      rec = null
      chunks = []
    }
  }
}
