// Throwaway build config for the C14 check page: the main config with only test/pages/c14 as the entry, into dist-c14.
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  build: { outDir: 'dist-c14', emptyOutDir: true, rollupOptions: { input: fileURLToPath(new URL('./index.html', import.meta.url)) } }
})
