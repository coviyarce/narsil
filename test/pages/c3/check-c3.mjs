// Browser check for C3, run in a Playwright pod: scripts/check-pod.sh test/pages/c3/check-c3.mjs narsil-c3-ci
// Loads the OLED page at 1366x900 in light and dark, runs axe (WCAG 2.2 AA), checks the marks, selection, error
// state and that the scope canvas is drawn; fails on console errors; writes screenshots.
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
  for (const variant of ['', '?error=1']) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(`${base}/test/pages/c3/index.html${variant}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.ns-code__pre')
    await page.waitForTimeout(700)
    await page.evaluate(axeSrc)
    const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
    const facts = await page.evaluate(() => ({
      api: !!(CSS.highlights && CSS.highlights.get('ns-playing')?.size),
      selected: [...document.querySelectorAll('.is-selected')].map((e) => e.textContent).join(''),
      status: document.querySelector('[role=status]').textContent,
      inked: (() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n })(),
      text: document.querySelector('.ns-code__pre').textContent.length
    }))
    const tag = `${scheme}${variant ? ' error' : ''}`
    console.log(`${tag}: ${res.violations.length} axe violations, ${errors.length} console errors`, JSON.stringify(facts))
    for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
    for (const e of errors) console.log(' ! console:', e)
    const ok = facts.api && facts.selected === ".s('supersaw')" && facts.inked > 100 && (variant ? facts.status.startsWith('Error') : facts.status === '')
    if (!ok) console.log(' ! facts check failed')
    await page.screenshot({ path: `shots/c3-oled-1366-${scheme}${variant ? '-error' : ''}.png`, clip: { x: 0, y: 0, width: 460, height: 560 } })
    if (res.violations.length || errors.length || !ok) failed = true
    await ctx.close()
  }
}
await browser.close()
process.exit(failed ? 1 : 0)
