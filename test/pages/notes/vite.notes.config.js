// Throwaway build config for the step-notes check page: the main config with only test/pages/notes as the entry, into dist-notes.
//   npx vite build -c test/pages/notes/vite.notes.config.js
//   scripts/check-pod.sh test/pages/notes/check-notes.mjs narsil-notes-ci dist-notes
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  build: { outDir: 'dist-notes', emptyOutDir: true, rollupOptions: { input: fileURLToPath(new URL('./index.html', import.meta.url)) } }
})
