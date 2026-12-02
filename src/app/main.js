// Entry of the real app at /app/. The work-in-progress landing page stays in src/App.vue.
import { createApp } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import './shell.css'
import ShellView from '../views/ShellView.vue'
import { createMockEngine } from '../engine/mock.js'

// The mock engine until the real one (src/engine/live.js) is wired in by the lead.
createApp(ShellView, { engine: createMockEngine() }).mount('#app')
