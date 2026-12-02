// Test page for NsPalette (C12): a real store on the mock engine, with the acid track selected.
import { createApp } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import NsPalette from '../../../src/components/palette/NsPalette.vue'
import manifest from '../../../src/core/manifest/index.js'
import { createStore } from '../../../src/app/store/index.js'
import { createMockEngine } from '../../../src/engine/mock.js'
import { print } from '../../../src/core/print/index.js'
import { createProgram, tracksOf } from '../../../src/core/tree/index.js'
import { acidSaw, kick909 } from '../../../src/core/snippets/index.js'

const engine = createMockEngine()
const template = () => acidSaw(manifest, kick909(manifest, createProgram()).program).program
const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
store.select(tracksOf(store.program.value)[1].id)
window.__c12 = { store, engine }
createApp(NsPalette, { store, docsBase: 'https://strudel.cc' }).mount('#app')
document.body.style.cssText = 'margin:0;padding:16px;max-width:420px'
