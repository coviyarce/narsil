// Browser check for the C12 palette, run in a Playwright pod. Loads the page at 1366x900 in light and dark,
// presses a piece, focuses a disabled one, runs axe (WCAG 2.2 AA) with the popover closed and open, fails on console
// errors, writes screenshots.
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
  await page.goto(`${base}/test/pages/c12/index.html`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.ns-palette')
  await page.getByRole('button', { name: 'Mix', exact: true }).click()
  await page.getByRole('button', { name: 'Reverse', exact: true }).click()
  await page.getByRole('button', { name: 'Mixer', exact: true }).focus()
  await page.waitForTimeout(300)
  const audited = await page.evaluate(() => window.__c12.engine.calls.audition.length)
  console.log(`${scheme}: ${audited} audition call(s)`)
  if (audited !== 1) failed = true
  await page.evaluate(axeSrc)
  const run = () => page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
  const show = (r) => { for (const v of r.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help) }
  const res = await run()
  console.log(`${scheme} closed: ${res.violations.length} axe violations`)
  show(res)
  await page.screenshot({ path: `shots/c12-palette-1366-${scheme}.png` })
  await page.getByRole('button', { name: /^About / }).click()
  await page.waitForTimeout(300)
  const res2 = await run()
  console.log(`${scheme} popover open: ${res2.violations.length} axe violations`)
  show(res2)
  await page.screenshot({ path: `shots/c12-palette-popover-1366-${scheme}.png` })
  for (const e of errors) console.log(' ! console:', e)
  if (res.violations.length || res2.violations.length || errors.length) failed = true
  await ctx.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
