// Check page for C14 + C16: the Voice panel, the Project dialog and About, over the real store and the mock engine.
// ?open=voice|project|about  chooses the dialog; &state=on|blocked|notfound|error|asking sets the voice state;
// &warn=1 opens the headphone warning; &problem=1 shows a load error in the Project dialog.
import { createApp, h, ref } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import NsVoicePanel from '../../../src/components/voice/NsVoicePanel.vue'
import NsProjectDialog from '../../../src/components/project/NsProjectDialog.vue'
import NsAbout from '../../../src/components/project/NsAbout.vue'
import { createStore } from '../../../src/app/store/index.js'
import { createMockEngine } from '../../../src/engine/mock.js'
import manifest from '../../../src/core/manifest/index.js'
import { trance } from '../../../src/core/snippets/index.js'
import { print } from '../../../src/core/print/index.js'

const params = new URLSearchParams(location.search)
const which = params.get('open') ?? 'voice'
const state = params.get('state') ?? 'off'

const engine = createMockEngine({ micBlocked: state === 'blocked' })
const listeners = new Set()
let forced = null
const baseState = engine.voiceState.bind(engine)
const baseOn = engine.onVoiceChange.bind(engine)
Object.assign(engine, {
  voiceState: () => forced ?? baseState(),
  onVoiceChange(cb) {
    listeners.add(cb)
    const off = baseOn((s) => {
      forced = null
      cb(s)
    })
    return () => {
      listeners.delete(cb)
      off()
    }
  }
})
const force = (s) => {
  forced = { mode: 'off', headphonesAcknowledged: false, ...s }
  listeners.forEach((cb) => cb(forced))
}

const storage = { getItem: () => null, setItem() {} }
const store = createStore({ engine, manifest, print: (p, m) => print(p, manifest, m), storage, template: () => trance(manifest) })
window.__store = store

const open = ref(true)
const dialog = () => {
  const props = { store, modelValue: open.value, 'onUpdate:modelValue': (v) => (open.value = v) }
  if (which === 'voice') return h(NsVoicePanel, { ...props, engine })
  if (which === 'project') return h(NsProjectDialog, { ...props, manifest, storage, ref: 'project' })
  return h(NsAbout, { ...props, version: '0.1.0', commit: 'abc1234' })
}

createApp({
  render: () => h('main', { style: 'padding:16px' }, [h('h1', { style: 'font-size:18px;margin:0 0 8px' }, 'C14 check page'), h('button', { onClick: () => (open.value = true) }, 'Open'), dialog()])
}).mount('#app')

setTimeout(async () => {
  if (which === 'voice') {
    if (state === 'on' || state === 'blocked') await engine.enableMic()
    else if (['notfound', 'error', 'asking'].includes(state)) force({ status: state })
    if (params.has('warn')) document.querySelector('input[type=radio][value=full]')?.click()
  }
  if (which === 'project' && params.has('problem')) {
    // The exposed loadText of the dialog is reached through the file input, as a person would.
    const file = new File(['{ not json'], 'broken.json', { type: 'application/json' })
    const input = document.querySelector('input[type=file]')
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  if (which === 'about') document.querySelector('details')?.setAttribute('open', '')
}, 100)
