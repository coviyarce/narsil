// Engine boot: the only place that imports Strudel's runtime. It loads the Strudel functions into the eval scope,
// registers the built-in synths, and creates one REPL on one AudioContext. The UI never imports Strudel; it talks
// to the engine module (see PLAN.md 3.3).
import { evalScope } from '@strudel/core'
import { transpiler } from '@strudel/transpiler'
import { webaudioRepl } from '@strudel/webaudio'
import {
  getAudioContext, initAudio, registerSynthSounds, registerZZFXSounds, samples, getSuperdoughAudioController
} from 'superdough'
import { slider, sliderWithID } from './live.js'

let scopeReady = null

function loadScope() {
  scopeReady ??= (async () => {
    await evalScope(
      import('@strudel/core'),
      import('@strudel/mini'),
      import('@strudel/tonal'),
      import('@strudel/webaudio'),
      { slider, sliderWithID }
    )
    registerSynthSounds()
    registerZZFXSounds()
  })()
  return scopeReady
}

/**
 * Boot the engine. Call it from a user gesture: browsers only start audio after one.
 * @param {{ sampleMaps?: string[], hooks?: object }} options sampleMaps are strudel.json URLs (the local mirror).
 */
export async function boot({ sampleMaps = [], hooks = {} } = {}) {
  await loadScope()
  const audioContext = getAudioContext()
  await initAudio()
  if (audioContext.state !== 'running') await audioContext.resume()
  // A missing mirror must not stop the synths: load what is there, report the rest.
  const loaded = await Promise.allSettled(sampleMaps.map((url) => samples(url)))
  loaded.forEach((r, i) => { if (r.status === 'rejected') console.warn(`[narsil] sample map ${sampleMaps[i]} not loaded`, r.reason) })
  const repl = webaudioRepl({ transpiler, audioContext, ...hooks })
  return {
    repl,
    audioContext,
    // The one node every orbit reaches before the speakers: the tap for scope, meters and the recorder.
    master: () => getSuperdoughAudioController().output.destinationGain,
    // Narsil never auto-starts on an edit: evaluate(code, isPlaying).
    evaluate: (code, play) => repl.evaluate(code, play),
    stop: () => repl.stop()
  }
}
