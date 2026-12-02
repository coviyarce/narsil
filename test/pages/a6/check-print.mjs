// Browser self-test for the printer, run in a Playwright pod:
//   npx vite build -c test/pages/a6/vite.a6.config.js && scripts/check-pod.sh test/pages/a6/check-print.mjs narsil-a6-ci
// Loads the A6 page, prints and evaluates every golden program through real Strudel (src/engine/boot.js) and fails on
// an evaluation error, a text that differs from its golden file, an unmatched widget, a live property without a
// slider id, or a mini-notation location outside every printed pattern span.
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
  const problems = []
  if (r.errors.length) problems.push(`eval errors: ${r.errors.join(' | ')}`)
  if (!r.evaluated) problems.push('no pattern')
  if (!r.matchesFile) problems.push('printed text differs from its golden file')
  if (r.unmatchedWidgets.length) problems.push(`unmatched widgets at ${r.unmatchedWidgets}`)
  if (r.missingSliderIds.length) problems.push(`no slider id for ${r.missingSliderIds}`)
  if (r.sliders !== r.expectedSliders) problems.push(`${r.sliders} widgets for ${r.expectedSliders} sliders`)
  if (r.unmappedMini.length) problems.push(`mini locations outside a pattern span: ${r.unmappedMini}`)
  if (problems.length) failed = true
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${r.name}: ${r.haps} haps, ${r.sliders}/${r.expectedSliders} sliders (${r.liveProps} live props), ${r.miniLocations} mini locations${problems.length ? ' :: ' + problems.join('; ') : ''}`)
}
if (results.length === 0) failed = true
console.log(`${results.length} goldens, page errors: ${pageErrors.length}`)
for (const e of pageErrors) console.log(' ! page:', e)
await browser.close()
process.exit(failed ? 1 : 0)
