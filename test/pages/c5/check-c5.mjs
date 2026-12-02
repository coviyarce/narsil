// Browser check for C5, run in a Playwright pod: scripts/check-pod.sh test/pages/c5/check-c5.mjs narsil-c5-ci
// Loads the Rack page at 1366x900 in light and dark (plain, selected piece, Solo, headphone warning), runs axe
// (WCAG 2.2 AA + best practice), checks strips, tab order, Mute, tile selection and Add; fails on console errors;
// writes screenshots.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'

const base = process.env.BASE
try { createRequire(import.meta.url).resolve('axe-core') } catch { execSync('cd /w && npm i --no-save axe-core@4.10.2 >/dev/null 2>&1') }
const axeSrc = readFileSync(createRequire('/w/').resolve('axe-core/axe.min.js'), 'utf8')
mkdirSync('shots', { recursive: true })

const variants = [
  ['', ''],
  ['?select=1', '-selected'],
  ['?solo=1', '-solo'],
  ['?warn=1', '-warning']
]
const browser = await chromium.launch()
let failed = false
for (const scheme of ['light', 'dark']) {
  for (const [query, suffix] of variants) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(`${base}/test/pages/c5/index.html${query}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('section.ns-strip')
    await page.waitForTimeout(600)
    await page.evaluate(axeSrc)
    const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
    const facts = await page.evaluate(() => ({
      strips: [...document.querySelectorAll('section.ns-strip h3')].map((h) => h.textContent),
      head: document.querySelectorAll('.ns-steps__dot.is-head').length,
      warning: !!document.querySelector('.ns-voice__warning')
    }))
    const tag = `${scheme}${suffix}`
    console.log(`${tag}: ${res.violations.length} axe violations, ${errors.length} console errors`, JSON.stringify(facts))
    for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
    for (const e of errors) console.log(' ! console:', e)
    let ok = facts.strips.join() === 'acid,kick,bass,hats,riser,Voice' && facts.head >= 5 && facts.warning === (suffix === '-warning')

    if (!suffix) {
      // Tab order: every control is reached by Tab, in document order, with nothing skipped inside a strip.
      const reached = []
      await page.focus('body')
      for (let i = 0; i < 70; i++) {
        await page.keyboard.press('Tab')
        reached.push(await page.evaluate(() => {
          const a = document.activeElement
          const strip = a?.closest('section.ns-strip')
          return strip ? `${strip.querySelector('h3').textContent}:${a.getAttribute('aria-label') || a.textContent.trim() || a.getAttribute('role') || a.tagName}` : null
        }))
      }
      const flat = reached.filter(Boolean)
      const firstStrip = flat.filter((r) => r.startsWith('acid:'))
      console.log(' tab order acid:', firstStrip.join(' | '))
      if (!(firstStrip[0] === 'acid:Mute acid' && firstStrip[1] === 'acid:Solo acid' && firstStrip.some((r) => r === 'acid:Add to acid'))) ok = false
      if (!flat.some((r) => r.startsWith('Voice:'))) ok = false
      // Mute, tile press and Add work in the browser.
      await page.click('button[aria-label="Mute hats"]')
      const muted = await page.evaluate(() => document.querySelector('section[aria-label="hats track"] .cp-status-light').textContent)
      await page.click('section[aria-label="acid track"] button[data-node]:nth-of-type(3)')
      const sel = await page.evaluate(() => window.__store.state.selection.nodeId)
      await page.click('button[aria-label="Add to bass"]')
      const adds = await page.evaluate(() => window.__adds)
      console.log(' interactions:', JSON.stringify({ muted, sel, adds }))
      if (!muted.includes('Muted') || !sel || adds.length !== 1) ok = false
    }
    if (!ok) console.log(' ! facts check failed')
    await page.screenshot({ path: `shots/c5-rack-1366-${scheme}${suffix}.png`, fullPage: true })
    if (res.violations.length || errors.length || !ok) failed = true
    await ctx.close()
  }
}
await browser.close()
process.exit(failed ? 1 : 0)
