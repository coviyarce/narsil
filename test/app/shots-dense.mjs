// Density and large-screen checks and screenshots for the app at 1366x900, 1920x1080 and 2560x1440, light and dark,
// playing with the acid Filter selected (scripts/check-pod.sh test/app/shots-dense.mjs narsil-dense-ci dist).
// Checks: the page never scrolls, no Inspector number field clips its figures (issue #44), every pointer target is at
// least 24 px (WCAG 2.5.8) in Compact, the density toggle persists in localStorage and reaches <html>, axe is clean.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'

const base = process.env.BASE
try { createRequire(import.meta.url).resolve('axe-core') } catch { execSync('cd /w && npm i --no-save axe-core@4.10.2 >/dev/null 2>&1') }
const axeSrc = readFileSync(createRequire('/w/').resolve('axe-core/axe.min.js'), 'utf8')
mkdirSync('shots', { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
let failed = false
const check = (name, ok, detail = '') => {
  if (!ok) failed = true
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`)
}

async function open(page) {
  await page.goto(`${base}/app/`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.ns-code__pre')
  await page.click('.cp-transport__key--play')
  await page.waitForFunction(() => window.__narsil.engine.playing, null, { timeout: 15000 })
  const acid = page.locator('section.ns-strip', { has: page.locator('h3', { hasText: /^acid$/ }) })
  await acid.locator('button[data-node]', { hasText: 'Filter' }).click()
  await sleep(1500)
}

for (const [width, height] of [[1366, 900], [1920, 1080], [2560, 1440]]) {
  for (const scheme of ['light', 'dark']) {
    const tag = `${width}x${height} ${scheme}`
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme })
    const page = await ctx.newPage()
    await open(page)
    const m = await page.evaluate(() => {
      const de = document.documentElement
      const inputs = [...document.querySelectorAll('.ns-inspector .cp-number-field input')]
      const clipped = inputs.filter((i) => i.scrollWidth > i.clientWidth + 1).map((i) => `${i.getAttribute('aria-valuetext')}:${i.scrollWidth}>${i.clientWidth}`)
      const cutoff = document.querySelector('.ns-prop-number[data-prop="cutoff"] input')
      const small = [...document.querySelectorAll('button, input, [role="slider"], [role="spinbutton"], [role="combobox"], select')]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' })
        .filter((e) => { const r = e.getBoundingClientRect(); return (r.width < 24 || r.height < 24) && !(r.width <= 1 && r.height <= 1) })
        .map((e) => `${e.tagName}.${String(e.className).split(' ')[0]}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`)
      const props = [...document.querySelectorAll('.ns-inspector__props > .ns-prop-number')].map((e) => Math.round(e.getBoundingClientRect().top))
      const rack = [...document.querySelectorAll('.ns-rack__item')].map((e) => Math.round(e.getBoundingClientRect().left))
      const pane = document.querySelector('.ns-inspector')?.closest('.cp-splitter__pane')
      const perform = document.querySelector('.ns-perform')?.getBoundingClientRect()
      return {
        density: de.getAttribute('data-density'),
        pageScrolls: de.scrollHeight > innerHeight + 1 || de.scrollWidth > innerWidth + 1 || document.body.scrollHeight > innerHeight + 1,
        clipped, cutoff: cutoff?.value, cutoffClipped: cutoff ? cutoff.scrollWidth > cutoff.clientWidth + 1 : null,
        small, inspectorRows: new Set(props).size, rackCols: new Set(rack).size,
        inspectorScrolls: pane ? pane.scrollHeight > pane.clientHeight + 1 : null,
        performH: Math.round(perform?.height ?? 0), performBottom: Math.round(perform?.bottom ?? 0), vh: innerHeight,
        oledLines: document.querySelectorAll('.ns-code__line').length,
        codeFont: getComputedStyle(document.querySelector('.ns-code__scroll')).fontSize,
        codeBox: Math.round(document.querySelector('.ns-code__scroll').getBoundingClientRect().height)
      }
    })
    console.log(tag, JSON.stringify(m))
    check(`${tag}: Compact is the default`, m.density === 'compact')
    check(`${tag}: the page does not scroll`, !m.pageScrolls)
    check(`${tag}: the Perform bar is fully on screen`, m.performBottom <= m.vh, `bottom ${m.performBottom} of ${m.vh}`)
    check(`${tag}: Cutoff reads 100 and no number field clips`, m.cutoff === '100' && m.clipped.length === 0 && m.cutoffClipped === false, JSON.stringify(m.clipped))
    check(`${tag}: no pointer target under 24 px`, m.small.length === 0, m.small.slice(0, 6).join(' '))
    if (width >= 1920) {
      check(`${tag}: the Rack shows 2 or more strip columns`, m.rackCols >= 2, `${m.rackCols} columns`)
      check(`${tag}: the Inspector shows its knobs in one row`, m.inspectorRows === 1, `${m.inspectorRows} rows`)
    }
    await page.evaluate(axeSrc)
    const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
    for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
    check(`${tag}: axe zero violations`, res.violations.length === 0, `${res.violations.length}`)
    await page.screenshot({ path: `shots/dense-${width}x${height}-${scheme}.png` })
    await ctx.close()
  }
}

// The density toggle: Comfortable reaches <html>, is saved, and survives a reload; Compact comes back the same way.
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(`${base}/app/`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.ns-code__pre')
  const dens = () => page.evaluate(() => [document.documentElement.getAttribute('data-density'), localStorage.getItem('narsil.density')])
  check('toggle: first visit is Compact, nothing saved yet or saved as compact', (await dens())[0] === 'compact')
  await page.getByRole('radio', { name: 'Comfortable' }).check({ force: true })
  check('toggle: Comfortable reaches <html> and localStorage', JSON.stringify(await dens()) === '["comfortable","comfortable"]', JSON.stringify(await dens()))
  await page.screenshot({ path: 'shots/dense-1366x900-comfortable.png' })
  await page.reload({ waitUntil: 'networkidle' })
  check('toggle: Comfortable survives a reload', (await dens())[0] === 'comfortable')
  check('toggle: the radio shows Comfortable', await page.getByRole('radio', { name: 'Comfortable' }).isChecked())
  await page.getByRole('radio', { name: 'Compact' }).check({ force: true })
  check('toggle: back to Compact', JSON.stringify(await dens()) === '["compact","compact"]')
  await ctx.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
