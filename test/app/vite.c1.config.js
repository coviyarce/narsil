// Throwaway build config for the C1 check: the main config plus the /app/ entry (the lead adds it to vite.config.js).
import { mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../vite.config.js'

export default mergeConfig(base, {
  root: fileURLToPath(new URL('../..', import.meta.url)),
  build: { outDir: 'dist', rollupOptions: { input: { app: fileURLToPath(new URL('../../app/index.html', import.meta.url)) } } }
})
