import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

const page = (p) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  plugins: [vue()],
  // Strudel's dist builds import their siblings as externals: one copy of core and superdough, or patterns,
  // controls and the audio graph split in two.
  resolve: { dedupe: ['@strudel/core', '@strudel/mini', '@strudel/tonal', '@strudel/transpiler', 'superdough'] },
  build: {
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      input: { main: page('./index.html'), spike: page('./spike/index.html'), app: page('./app/index.html') }
    }
  },
  test: {
    environment: 'happy-dom',
    // The design system ships per-component CSS imports; let Vite (not Node) load it.
    server: { deps: { inline: ['@coviyarce/covi-pi-1-design'] } },
    include: ['test/**/*.test.js']
  }
})
