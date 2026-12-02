// Browser self-test for the printer, run in a Playwright pod:
//   npx vite build -c test/pages/a6/vite.a6.config.js && scripts/check-pod.sh test/pages/a6/check-print.mjs narsil-a6-ci
// Loads the A6 page, evaluates every golden through real Strudel (src/engine/boot.js) and fails on any evaluation
// error, a golden that does not produce a pattern, or a slider count that differs from the text.
import { chromium } from 'playwright'

const base = process.env.BASE
const browser = await chromium.launch({
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
})
const page = await (await browser.newContext()).newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && pageErrors.push(m.text()))
await page.goto(`${base}/test/pages/a6/index.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__a6, null, { timeout: 30000 })
const results = await page.evaluate(() => window.__a6.run())

let failed = false
for (const r of results) {
  const bad = r.errors.length || !r.evaluated || r.sliders !== r.expectedSliders
  if (bad) failed = true
  console.log(`${bad ? 'FAIL' : 'ok  '} ${r.name}: ${r.evaluated ? `${r.haps} haps in 2 cycles` : 'no pattern'}, ${r.sliders}/${r.expectedSliders} sliders${r.errors.length ? ', errors: ' + r.errors.join(' | ') : ''}`)
}
if (results.length === 0) failed = true
console.log(`${results.length} goldens, page errors: ${pageErrors.length}`)
for (const e of pageErrors) console.log(' ! page:', e)
await browser.close()
process.exit(failed ? 1 : 0)
