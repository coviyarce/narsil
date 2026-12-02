// Browser check for C10, run in a Playwright pod: scripts/check-pod.sh test/pages/c10/check-c10.mjs narsil-c10-ci
// (check-pod.sh serves ./dist, so build the page first:
//   npx vite build -c test/pages/c10/vite.c10.config.js && rm -rf dist && cp -r dist-c10 dist).
// Loads the rhythm editor at 1366x900 in light and dark (plain, two bars, inside a Layer), runs axe (WCAG 2.2 AA),
// toggles a step and checks the playhead moves; fails on console errors.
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
  for (const variant of ['', '?bars', '?layer']) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(`${base}/test/pages/c10/index.html${variant}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.cp-seq')
    const heads = new Set()
    for (let i = 0; i < 6; i++) { heads.add(await page.textContent('.cp-seq__readout-value')); await page.waitForTimeout(300) }
    const before = await page.textContent('[data-testid=count]')
    await page.locator('.cp-seq__cell button[aria-pressed]').nth(1).click()
    const after = await page.textContent('[data-testid=count]')
    await page.evaluate(axeSrc)
    const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
    const rows = await page.locator('.cp-seq__track-name').count()
    const mute = await page.locator('.cp-seq__mute').count()
    const tag = `${scheme} ${variant || 'plain'}`
    console.log(`${tag}: ${res.violations.length} axe violations, ${errors.length} console errors, rows ${rows}, count "${before}" -> "${after}", playhead values ${heads.size}`)
    for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
    for (const e of errors) console.log(' ! console:', e)
    const ok = heads.size > 2 && before !== after && rows === (variant === '?layer' ? 2 : 1) && mute === 0
    if (!ok) console.log(' ! facts check failed')
    await page.screenshot({ path: `shots/c10-${scheme}-${variant.replace('?', '') || 'plain'}.png`, clip: { x: 0, y: 0, width: 1000, height: 520 } })
    if (res.violations.length || errors.length || !ok) failed = true
    await ctx.close()
  }
}
await browser.close()
process.exit(failed ? 1 : 0)
