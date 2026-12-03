// The composition root of the real app (PLAN 3.3): the one place that knows every piece. It builds the manifest-bound
// printer, the engine, the store and the template, and adds the few things that sit between them:
//   - the engine is told the new on-screen text after a change that does not evaluate (setDisplay), so the playing
//     marks keep mapping onto the code the OLED shows;
//   - an edit before the first user gesture (the engine boots on Play, Record or the first audition) is a no-op for
//     the engine: Play evaluates the whole project when it boots.
import { watch } from 'vue'
import { createStore, diffEffects, STORAGE_KEY } from './store/index.js'
import { manifest } from '../core/manifest/index.js'
import { print as printA6 } from '../core/print/index.js'
import { trance } from '../core/snippets/templates.js'
import { riser } from '../core/snippets/snippets.js'
import { setState } from '../core/snippets/helpers.js'
import { PUBLIC_BUILD } from './build.js'
import sampleManifest from '../../samples/manifest.json'

/** The 0.1 sample packs of the local mirror (docs/SAMPLES.md). A pack that is missing is reported and skipped. */
const PACKS_0_1 = ['uzu-drumkit', 'tidal-drum-machines', 'pad', 'breaks', 'piano', 'sonic-pi', 'meadowlark']

/** The strudel.json URLs to load: every 0.1 pack, or only the packs marked `public` in samples/manifest.json. */
export function sampleMapsFor(/** @type {boolean} */ publicOnly) {
  const isPublic = new Set(sampleManifest.packs.filter((p) => p.public === true).map((p) => p.id))
  return PACKS_0_1.filter((id) => !publicOnly || isPublic.has(id)).map((id) => `/samples/${id}/strudel.json`)
}

export const SAMPLE_MAPS = sampleMapsFor(PUBLIC_BUILD)

/** Wrap an engine so the store can use it before it has booted (boot happens on the first gesture). */
function beforeBoot(/** @type {any} */ engine) {
  const e = Object.create(engine)
  e.evaluate = (/** @type {any} */ printed, /** @type {boolean} */ playing) => (engine.booted ? engine.evaluate(printed, playing) : Promise.resolve({ ok: true }))
  e.setLive = (/** @type {string} */ nodeId, /** @type {string} */ prop, /** @type {number} */ value) => (engine.booted ? engine.setLive(nodeId, prop, value) : true)
  e.audition = async (/** @type {any} */ printed, /** @type {number} */ bars) => {
    await engine.boot() // pressing a Palette key is a user gesture
    return engine.audition(printed, bars)
  }
  return e
}

/**
 * @param {{ engine: any, storage?: Storage | null, template?: () => any }} options
 *   The engine is passed in (main.js builds the real one, tests the mock) so this file never imports Strudel.
 */
export function composeApp({ engine: given, storage, template = () => trance(manifest) } = {}) {
  const raw = given
  const engine = beforeBoot(raw)
  const print = (/** @type {any} */ p, /** @type {any} */ mode) => printA6(p, manifest, mode)
  const kept = storage === undefined ? (typeof localStorage === 'undefined' ? null : localStorage) : storage
  const store = createStore({
    engine,
    manifest,
    print,
    template,
    storage: kept,
    makeRiser: (p) => {
      const made = riser(manifest, p, { displayName: 'riser' })
      return setState(made.program, manifest, made.trackId, 'on') // the snippet creates it muted
    }
  })
  const stopWatch = watch(
    store.program,
    (next, prev) => {
      if (!engine.booted) return
      const e = diffEffects(prev, next)
      if (!e.evaluate || e.stateOnly) engine.setDisplay(print(next, 'display'))
    },
    { flush: 'sync' }
  )
  return {
    engine,
    store,
    manifest,
    print,
    storage: kept,
    storageKey: STORAGE_KEY,
    dispose() {
      stopWatch()
      store.dispose()
      raw.dispose?.()
    }
  }
}
