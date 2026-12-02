// Build config for the manifest self-test (B12): the main config plus the test page as the only input, written to
// dist-selftest so it never touches ./dist (vite.config.js is lead-owned).
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  build: {
    outDir: 'dist-selftest',
    emptyOutDir: true,
    rollupOptions: { input: { selftest: fileURLToPath(new URL('./index.html', import.meta.url)) } }
  }
})
