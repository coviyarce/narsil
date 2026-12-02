// Check page for C5 (the Rack): the real store, the trance template and the mock engine with a moving playhead and a
// voice level. ?select=1 selects a piece, ?warn=1 opens the headphone warning, ?solo=1 puts one track on Solo.
import { createApp, h } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import NsRack from '../../../src/components/rack/NsRack.vue'
import { createStore } from '../../../src/app/store/index.js'
import { createMockEngine } from '../../../src/engine/mock.js'
import manifest from '../../../src/core/manifest/index.js'
import { trance } from '../../../src/core/snippets/index.js'
import { tracksOf } from '../../../src/core/tree/index.js'

const params = new URLSearchParams(location.search)
const engine = createMockEngine()
const listeners = new Set()
const st = { status: 'on', mode: 'off', headphonesAcknowledged: false }
Object.assign(engine, {
  playheads() {
    const step = Math.floor(performance.now() / 150) % 16
    return Object.fromEntries(tracksOf(store.program.value).map((t) => [t.id, step]))
  },
  voiceLevel: () => -18 + 6 * Math.sin(performance.now() / 300),
  voiceState: () => ({ ...st }),
  onVoiceChange(cb) {
    listeners.add(cb)
    return () => listeners.delete(cb)
  },
  disableMic() {},
  acknowledgeHeadphones() {
    st.headphonesAcknowledged = true
    listeners.forEach((cb) => cb({ ...st }))
  }
})
const print = (p) => ({ code: tracksOf(p).map((t) => t.label).join('\n'), spans: [] })
const store = createStore({ engine, manifest, print, storage: null, template: () => trance(manifest) })

const tracks = tracksOf(store.program.value)
if (params.has('solo')) store.dispatch('setTrackState', { trackId: tracks[1].id, state: 'solo' })
if (params.has('select')) store.select(tracks[0].chain.links.find((l) => l.piece === 'filter').id)
window.__store = store
window.__adds = []

createApp({
  render: () =>
    h('div', { style: 'max-width:1100px;padding:16px;margin:0 auto' }, [
      h('h1', { style: 'font-size:18px;margin:0 0 8px' }, 'Rack check page'),
      h(NsRack, { store, engine, onAdd: (e) => window.__adds.push(e.trackId) })
    ])
}).mount('#app')

if (params.has('warn')) {
  setTimeout(() => /** @type {HTMLInputElement} */ (document.querySelector('input[type=radio][value=full]'))?.click(), 50)
}
