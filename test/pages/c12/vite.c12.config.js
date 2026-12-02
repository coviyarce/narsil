// Build config for the C12 page: the main config plus the test page, written to dist-c12 (never to dist/).
//   npx vite build -c test/pages/c12/vite.c12.config.js
//   then copy dist-c12 to a scratch folder named dist and run scripts/check-pod.sh test/pages/c12/check-palette.mjs narsil-c12-ci
// (check-pod.sh copies ./dist; the page is served at /test/pages/c12/index.html.)
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  build: {
    outDir: 'dist-c12',
    emptyOutDir: true,
    rollupOptions: { input: { c12: fileURLToPath(new URL('./index.html', import.meta.url)) } }
  }
})
