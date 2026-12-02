// Local build config for the C4 test page; the repository's vite.config.js is not touched.
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  root: here('.'),
  base: './',
  plugins: [vue()],
  resolve: { dedupe: ['@strudel/core', '@strudel/mini', '@strudel/tonal', '@strudel/transpiler', 'superdough'] },
  build: { outDir: here('../../../dist'), emptyOutDir: true, chunkSizeWarningLimit: 2500, rollupOptions: { input: here('./index.html') } }
})
