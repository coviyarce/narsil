// Throwaway build config for the C5 check page: the main config with only test/pages/c5 as the entry, into dist-c5.
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  build: { outDir: 'dist-c5', emptyOutDir: true, rollupOptions: { input: fileURLToPath(new URL('./index.html', import.meta.url)) } }
})
