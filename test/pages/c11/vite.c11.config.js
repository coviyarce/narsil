// Build config for the C11 page: the main config plus the test page, written to dist-c11 (never to dist/).
//   npx vite build -c test/pages/c11/vite.c11.config.js
//   then copy dist-c11 to a scratch folder named dist and run scripts/check-pod.sh test/pages/c11/check-pattern.mjs narsil-c11-ci
// (check-pod.sh copies ./dist; the page is served at /test/pages/c11/index.html.)
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  build: {
    outDir: 'dist-c11',
    emptyOutDir: true,
    rollupOptions: { input: { c11: fileURLToPath(new URL('./index.html', import.meta.url)) } }
  }
})
