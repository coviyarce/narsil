// Browser check for the C11 pattern editor, run in a Playwright pod. Loads the page at 1366x900 in light and dark,
// presses piano keys (in scale and out), types a refused value, runs axe (WCAG 2.2 AA), fails on console errors.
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
  await page.goto(`${base}/test/pages/c11/index.html`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.ns-prop-pattern')
  const field = page.getByRole('textbox', { name: 'Notes pattern' })
  await field.click()
  await field.press('End')
  await page.getByRole('button', { name: 'A3', exact: true }).click()
  await page.getByRole('button', { name: 'B3', exact: true }).click()
  await page.waitForTimeout(300)
  const text = await field.inputValue()
  const auditions = await page.evaluate(() => window.__c11.engine.calls.audition.length)
  const off = await page.locator('button[data-off-scale]').count()
  console.log(`${scheme}: text "${text}", ${auditions} audition call(s), ${off} keys marked off-scale`)
  if (text !== '0 2 4 7 1 ' || auditions !== 1 || off < 1) failed = true
  await page.evaluate(axeSrc)
  const run = () => page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
  const show = (r) => { for (const v of r.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help) }
  const res = await run()
  console.log(`${scheme}: ${res.violations.length} axe violations`)
  show(res)
  await page.screenshot({ path: `shots/c11-pattern-1366-${scheme}.png` })
  await field.fill('0 "2')
  await field.press('Enter')
  await page.waitForTimeout(200)
  const res2 = await run()
  console.log(`${scheme} with a refusal: ${res2.violations.length} axe violations`)
  show(res2)
  await page.screenshot({ path: `shots/c11-pattern-error-1366-${scheme}.png` })
  for (const e of errors) console.log(' ! console:', e)
  if (res.violations.length || res2.violations.length || errors.length) failed = true
  await ctx.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
