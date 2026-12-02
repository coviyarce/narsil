// Phase 0 spike page (P4). Throwaway: it proves the contracts; the real app is src/App.vue.
import { createApp } from 'vue'
import '@coviyarce/covi-pi-1-design/fonts.css'
import '@coviyarce/covi-pi-1-design/tokens.css'
import '@coviyarce/covi-pi-1-design/base.css'
import Spike from './Spike.vue'

createApp(Spike).mount('#app')
