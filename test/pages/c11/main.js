// Test page for NsPropPattern (C11): the real inspector on a Notes track, a real store on the mock engine.
import { createApp, h } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import NsInspector from '../../../src/components/inspector/NsInspector.vue'
import manifest from '../../../src/core/manifest/index.js'
import { createStore } from '../../../src/app/store/index.js'
import { createMockEngine } from '../../../src/engine/mock.js'
import { print } from '../../../src/core/print/index.js'
import { addPiece, createProgram, tracksOf } from '../../../src/core/tree/index.js'

const engine = createMockEngine()
const template = () => addPiece(createProgram(), manifest, { pieceId: 'notes' }).program
const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
window.__c11 = { store, engine }
createApp({
  render() {
    const node = tracksOf(store.program.value)[0].chain.head
    return h(NsInspector, { node, store, docsBase: 'https://strudel.cc' })
  }
}).mount('#app')
document.body.style.cssText = 'margin:0;padding:16px;max-width:1100px'
