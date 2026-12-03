// Check page for the step-note editor: the real Inspector on a Notes track, a real store on the mock engine, in a
// pane the size of the app's Inspector. ?v=default | bars | all | entry | playing | chain | locked | text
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

const v = new URLSearchParams(location.search).get('v') ?? 'default'
const engine = createMockEngine()
const template = () => addPiece(createProgram(), manifest, { pieceId: 'notes' }).program
const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
const head = () => tracksOf(store.program.value)[0].chain.head
const set = (prop, value) => store.dispatch('setProp', { nodeId: head().id, prop, value })
window.__store = store

if (v === 'bars') set('notes', { t: 'mini', src: '<[0 ~ 2 ~ 4 ~ 7 ~ 9 ~ 7 ~ 4 ~ 2 ~] [7 ~ 5 ~ 4 ~ 2 ~ 0 ~ ~ ~ -2 ~ ~ ~]>' })
else if (v === 'locked') set('notes', { t: 'mini', src: '0*2 <2 3> 7' })
else if (v === 'chain' || v === 'text') {
  store.dispatch('addPiece', { pieceId: 'add', patternOf: { nodeId: head().id, prop: 'notes' } })
  const amount = v === 'chain' ? '<7 5>' : '1 2'
  store.dispatch('setProp', { nodeId: head().props.notes.chain.links[0].id, prop: 'amount', value: { t: 'mini', src: amount } })
} else set('notes', { t: 'mini', src: '0 ~ 3 ~ 7 ~ 5 ~ 0 ~ 3 ~ 7 ~ 5 ~' })
if (v === 'playing') engine.playheads = () => ({ [tracksOf(store.program.value)[0].id]: 6 })

const pane = 'width:calc(100vw - 260px);max-width:1900px;height:56vh;overflow:auto;margin:12px'
createApp({
  render() {
    return h('main', { style: pane }, [h('h1', { style: 'font-size:16px;margin:0 0 8px' }, 'Step notes check'), h(NsInspector, { node: head(), store, docsBase: 'https://strudel.cc' })])
  }
}).mount('#app')
document.body.style.cssText = 'margin:0'

setTimeout(() => {
  if (v === 'all') document.querySelector('[role="switch"]')?.click()
  if (v === 'entry') document.querySelector('button[data-step="2"][data-degree="3"]')?.click()
}, 200)
