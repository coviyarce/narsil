// Story-like page for NsTree (PLAN 4.7): the real manifest, tree and store over the mock engine and a stub printer.
import { createApp, h } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import NsTree from '../../../src/components/tree/NsTree.vue'
import { createStore } from '../../../src/app/store/index.js'
import { createMockEngine } from '../../../src/engine/mock.js'
import manifest from '../../../src/core/manifest/index.js'
import { addPiece, createProgram, tracksOf } from '../../../src/core/tree/index.js'

function template() {
  let p = createProgram()
  const add = (req) => (p = addPiece(p, manifest, req).program)
  add({ pieceId: 'drum', displayName: 'Kick' })
  add({ pieceId: 'notes', displayName: 'Acid' })
  const acid = tracksOf(p)[1].id
  add({ pieceId: 'synth', trackId: acid })
  add({ pieceId: 'filter', trackId: acid })
  add({ pieceId: 'echo', trackId: acid })
  add({ pieceId: 'notes', displayName: 'Pad' })
  const pad = tracksOf(p)[2]
  add({ pieceId: 'add', patternOf: { nodeId: pad.chain.head.id, prop: 'notes' } })
  return p
}

const store = createStore({ engine: createMockEngine(), manifest, print: () => ({ code: '', spans: [] }), storage: null, template })
window.__store = store
// The app owns Ctrl/Cmd+Z; the page stands in for it.
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') (e.shiftKey ? store.redo() : store.undo())
})
store.setTrackState(tracksOf(store.program.value)[0].id, 'mute')

createApp({
  render: () =>
    h('main', { style: 'display:grid;grid-template-columns:minmax(360px,520px);padding:24px;height:100vh;box-sizing:border-box;background:var(--cp-page);color:var(--cp-ink)' }, [
      h('section', { 'aria-labelledby': 'h' }, [
        h('h1', { id: 'h', style: 'margin:0 0 12px;font-size:var(--cp-text-h3)' }, 'Tree'),
        h(NsTree, { store, style: 'height:calc(100vh - 110px)' })
      ])
    ])
}).mount('#app')
