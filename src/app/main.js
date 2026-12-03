// Entry of the real app at /app/. The work-in-progress landing page stays in src/App.vue.
import { createApp } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import './shell.css'
import './density.css'
import { applyDensity, readDensity } from './density.js'
import ShellView from '../views/ShellView.vue'
import { composeApp, SAMPLE_MAPS } from './compose.js'
import { createEngine } from '../engine/engine.js'

applyDensity(readDensity())
const app = composeApp({ engine: createEngine({ sampleMaps: SAMPLE_MAPS }) })
createApp(ShellView, { app }).mount('#app')
// Handles for the browser checks (store, engine, evaluation counter); the app never reads them.
// @ts-ignore
window.__narsil = app
