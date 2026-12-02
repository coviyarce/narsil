// Builds only the B1 check page into dist-b1/ (the root vite.config.js is frozen and has no input for it).
//   npx vite build --config test/pages/b1/vite.config.mjs
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))

export default defineConfig({
  root,
  resolve: { dedupe: ['@strudel/core', '@strudel/mini', '@strudel/tonal', '@strudel/transpiler', 'superdough'] },
  build: {
    outDir: 'dist-b1',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2500,
    rollupOptions: { input: { b1: fileURLToPath(new URL('./index.html', import.meta.url)) } }
  }
})
