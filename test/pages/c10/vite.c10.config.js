// Throwaway build config for the C10 check page: the main config with only test/pages/c10 as the entry, built to dist-c10.
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  build: { outDir: 'dist-c10', emptyOutDir: true, rollupOptions: { input: fileURLToPath(new URL('./index.html', import.meta.url)) } }
})
