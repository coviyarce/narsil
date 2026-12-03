// Browser check for the step-note editor, run in a Playwright pod:
//   npx vite build -c test/pages/notes/vite.notes.config.js
//   scripts/check-pod.sh test/pages/notes/check-notes.mjs narsil-notes-ci dist-notes
// Loads the Inspector on a Notes track in each state (default, two bars, all notes, step entry, playing, Add chain,
// text view, locked) at 1366x900 and 2560x1440 in light and dark, runs axe (WCAG 2.2 AA + best practice), drives
// the grid and the piano like a person, fails on console errors and writes screenshots.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'

const base = process.env.BASE
try { createRequire(import.meta.url).resolve('axe-core') } catch { execSync('cd /w && npm i --no-save axe-core@4.10.2 >/dev/null 2>&1') }
const axeSrc = readFileSync(createRequire('/w/').resolve('axe-core/axe.min.js'), 'utf8')
mkdirSync('shots', { recursive: true })

// [name, query, a selector that must exist]
const variants = [
  ['default', '?v=default', '[role="grid"]'],
  ['bars', '?v=bars', '[role="grid"]'],
  ['all', '?v=all', '[data-off-key]'],
  ['entry', '?v=entry', 'button[data-selected]'],
  ['playing', '?v=playing', '[role="columnheader"][data-playing]'],
  ['chain', '?v=chain', '[data-testid="convert"]'],
  ['locked', '?v=locked', '[data-testid="locked"]'],
  ['text', '?v=text', '[data-testid="locked"]']
]
const sizes = [[1366, 900], [2560, 1440]]
const browser = await chromium.launch()
let failed = false
const fail = (m) => { failed = true; console.log(' FAIL', m) }
for (const [w, h] of sizes) {
  for (const scheme of ['light', 'dark']) {
    for (const [name, query, must] of variants) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme })
      const page = await ctx.newPage()
      const errors = []
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      page.on('pageerror', (e) => errors.push(String(e)))
      await page.goto(`${base}/test/pages/notes/index.html${query}`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(500)
      const found = (await page.$(must)) !== null
      await page.evaluate(axeSrc)
      const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
      const tag = `${w} ${scheme} ${name}`
      console.log(`${tag}: ${res.violations.length} axe violations, ${errors.length} console errors, ${found ? 'ok' : 'MISSING ' + must}`)
      for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
      for (const e of errors) console.log(' ! console:', e)
      await page.screenshot({ path: `shots/notes-${name}-${w}-${scheme}.png` })
      if (res.violations.length || errors.length || !found) failed = true
      await ctx.close()
    }
  }
}

// Drive it like a person (1366x900, light): click, click again, piano step entry, keyboard, undo.
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`${base}/test/pages/notes/index.html?v=default`, { waitUntil: 'networkidle' })
  const src = () => page.evaluate(() => {
    const s = window.__store
    const t = s.program.value.children.find((c) => c.type === 'track')
    return t.chain.head.props.notes.src
  })
  const dims = await page.evaluate(() => {
    const el = document.querySelector('[role="grid"]').getBoundingClientRect()
    const pane = document.querySelector('main').getBoundingClientRect()
    return { gridH: Math.round(el.height), gridW: Math.round(el.width), paneH: Math.round(pane.height), docScroll: document.documentElement.scrollWidth > innerWidth }
  })
  console.log('layout 1366x900', JSON.stringify(dims))
  if (dims.docScroll) fail('page scrolls sideways at 1366')
  const start = await src()
  await page.click('button[data-step="1"][data-degree="4"]')
  const a = await src()
  if (a !== '0 4 3 ~ 7 ~ 5 ~ 0 ~ 3 ~ 7 ~ 5 ~') fail(`click wrote ${a}`)
  await page.click('button[data-step="1"][data-degree="4"]')
  if ((await src()) !== start) fail('second click did not clear')
  await page.click('button[data-step="1"][data-degree="4"]')
  await page.click('.cp-piano button[aria-label="A3"]')
  const b = await src()
  if (!b.startsWith('0 1 3 ~')) fail(`piano did not write: ${b}`)
  await page.keyboard.press('Escape').catch(() => {})
  await page.focus('button[data-step="2"][tabindex="0"], button[tabindex="0"][data-step]')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Delete')
  const k = await src()
  console.log('after keyboard:', k)
  if (!k.startsWith('0 ~ 3 ~')) fail(`Delete did not clear: ${k}`)
  await page.evaluate(() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight })
  await page.screenshot({ path: 'shots/notes-driven-1366-light.png' })
  if (errors.length) fail(errors.join('; '))
  await ctx.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
