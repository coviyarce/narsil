// Check page for C10 (NsPropRhythm): the real store, manifest and printer with the trance template and the mock
// engine, a Drum inspector (optionally inside a Layer, optionally with two bars) and a playhead walking the steps.
import { createApp, h } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import NsInspector from '../../../src/components/inspector/NsInspector.vue'
import manifest from '../../../src/core/manifest/index.js'
import { createStore } from '../../../src/app/store/index.js'
import { createMockEngine } from '../../../src/engine/mock.js'
import { print } from '../../../src/core/print/index.js'
import { findNode, tracksOf, addLayer, wrap } from '../../../src/core/tree/index.js'
import { trance } from '../../../src/core/snippets/templates.js'
import { addTrack } from '../../../src/core/snippets/helpers.js'

const params = new URLSearchParams(location.search)
const layered = params.has('layer')
const template = () => {
  let p = trance()
  if (!layered) return p
  const t = addTrack(p, manifest, 'drum', 'drums')
  p = wrap(t.program, manifest, { trackId: t.trackId }).program
  const host = tracksOf(p).find((x) => x.id === t.trackId).chain.head
  return addLayer(p, manifest, { containerId: host.id, pieceId: 'drum' }).program
}
const engine = createMockEngine()
const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
const track = tracksOf(store.program.value).find((t) => t.label === (layered ? 'drums' : 'kick'))
const drum = layered ? track.chain.head.props.children.chains[0].head : track.chain.head
if (params.has('bars')) {
  const v = drum.props.rhythm
  store.dispatch('setProp', { nodeId: drum.id, prop: 'rhythm', value: { ...v, bars: 2, steps: [...v.steps, ...new Array(16).fill(false)] } })
}
engine.playheads = () => ({ [track.id]: Math.floor(performance.now() / 250) % 16 })

createApp({
  render: () => h('div', { style: 'max-width:900px;padding:16px' }, [
    h('h1', { style: 'font-size:14px;margin:0 0 8px' }, 'Rhythm check page'),
    h(NsInspector, { node: findNode(store.program.value, drum.id, manifest).node, store, docsBase: 'https://strudel.cc' })
  ])
}).mount('#app')
