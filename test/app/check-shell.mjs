// Browser check for the C1 shell, run in a Playwright pod: scripts/check-pod.sh test/app/check-shell.mjs narsil-c1-ci
// Loads /app/ at 1366x900 in light and dark, runs axe (WCAG 2.2 AA), fails on console errors, writes screenshots.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'

const base = process.env.BASE
try { createRequire(import.meta.url).resolve('axe-core') } catch { execSync('cd /w && npm i --no-save axe-core@4.10.2 >/dev/null 2>&1') }
const axeSrc = readFileSync(createRequire('/w/').resolve('axe-core/axe.min.js'), 'utf8')
mkdirSync('shots', { recursive: true })

const browser = await chromium.launch()
let failed = false
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`${base}/app/`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.ns-shell')
  await page.waitForTimeout(500)
  await page.evaluate(axeSrc)
  const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
  console.log(`${scheme}: ${res.violations.length} axe violations, ${errors.length} console errors`)
  for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
  for (const e of errors) console.log(' ! console:', e)
  // keyboard: Tab order first stops
  const stops = []
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    stops.push(await page.evaluate(() => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || document.activeElement?.className || '').trim().slice(0, 30)))
  }
  console.log(`${scheme} tab stops:`, JSON.stringify(stops))
  await page.screenshot({ path: `shots/c1-shell-1366-${scheme}.png` })
  if (res.violations.length || errors.length) failed = true
  await ctx.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
