// Browser check for C14 + C16, run in a Playwright pod:
//   scripts/check-pod.sh test/pages/c14/check-c14.mjs narsil-c14-ci dist-c14
// Loads the Voice panel (off, on, blocked, no microphone, error, headphone warning), the Project dialog (plain,
// load error) and About at 1366x900 in light and dark, runs axe (WCAG 2.2 AA + best practice), checks the words
// each state shows, fails on console errors and writes screenshots.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'

const base = process.env.BASE
try { createRequire(import.meta.url).resolve('axe-core') } catch { execSync('cd /w && npm i --no-save axe-core@4.10.2 >/dev/null 2>&1') }
const axeSrc = readFileSync(createRequire('/w/').resolve('axe-core/axe.min.js'), 'utf8')
mkdirSync('shots', { recursive: true })

// [name, query, text the dialog must show]
const variants = [
  ['voice-off', '?open=voice', 'Turn on microphone'],
  ['voice-on', '?open=voice&state=on', 'Mock microphone 1'],
  ['voice-blocked', '?open=voice&state=blocked', 'lock icon in the address bar'],
  ['voice-notfound', '?open=voice&state=notfound', 'No microphone was found'],
  ['voice-error', '?open=voice&state=error', 'could not be turned on'],
  ['voice-warning', '?open=voice&state=on&warn=1', 'With speakers the microphone hears itself'],
  ['project', '?open=project', 'Export .strudel'],
  ['project-problem', '?open=project&problem=1', 'not valid JSON'],
  ['about', '?open=about', 'Salamander Grand Piano V3 by Alexander Holm']
]
const browser = await chromium.launch()
let failed = false
for (const scheme of ['light', 'dark']) {
  for (const [name, query, must] of variants) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(`${base}/test/pages/c14/index.html${query}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('dialog[open]')
    await page.waitForTimeout(500)
    await page.evaluate(axeSrc)
    const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
    const body = await page.evaluate(() => document.querySelector('dialog[open]').innerText.replace(/\s+/g, ' '))
    const ok = body.includes(must)
    const tag = `${scheme} ${name}`
    console.log(`${tag}: ${res.violations.length} axe violations, ${errors.length} console errors, text ${ok ? 'ok' : 'MISSING: ' + must}`)
    for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
    for (const e of errors) console.log(' ! console:', e)
    await page.screenshot({ path: `shots/c14-${name}-1366-${scheme}.png` })
    if (res.violations.length || errors.length || !ok) failed = true
    await ctx.close()
  }
}
await browser.close()
process.exit(failed ? 1 : 0)
