// Check page for C3 (NsOled, NsCodeReadout, NsScope): a fake store and engine, the hand-made printer fixture.
// Marks walk through the pieces, the scope draws a wave, one piece is selected.
import { createApp, h, reactive } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import NsOled from '../../../src/components/oled/NsOled.vue'
import { fixture } from './fixture.js'

const printed = fixture()
const params = new URLSearchParams(location.search)
const state = reactive({
  selection: { nodeId: params.get('select') ?? 'p2', prop: null },
  errors: params.has('error') ? { p3: 'lpf needs a number between 20 and 20000.' } : {},
  playing: true
})
const store = {
  state,
  program: { value: { meta: { name: 'Trance sketch' }, children: [{ type: 'tempo', bpm: 140 }] } },
  select(nodeId, prop = null) { state.selection.nodeId = nodeId; state.selection.prop = prop }
}
const tokens = printed.spans.filter((s) => s.prop)
const engine = {
  playingMarks() {
    const i = Math.floor(performance.now() / 400) % tokens.length
    return [{ nodeId: tokens[i].nodeId, span: tokens[i] }]
  },
  readScope(buf) {
    const t = performance.now() / 1000
    for (let i = 0; i < buf.length; i++) buf[i] = 0.6 * Math.sin((i / buf.length) * 12 + t * 4) * Math.sin((i / buf.length) * 3)
  },
  levels() { return { left: -9, right: -14 } }
}

createApp({
  render: () => h('div', { style: 'max-width:420px;padding:16px' }, [
    h('h1', { style: 'font-size:14px;margin:0 0 8px' }, 'OLED check page'),
    h(NsOled, { store, engine, printed, keyLabel: 'G min', position: '3.2.1' })
  ])
}).mount('#app')
