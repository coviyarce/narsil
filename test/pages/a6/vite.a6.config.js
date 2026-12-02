// Build config for the A6 self-test: the main config plus the test page as an input (vite.config.js is lead-owned).
// npx vite build -c test/pages/a6/vite.a6.config.js, then scripts/check-pod.sh test/pages/a6/check-print.mjs narsil-a6-ci
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  build: { outDir: 'dist', rollupOptions: { input: { a6: fileURLToPath(new URL('./index.html', import.meta.url)) } } }
})
