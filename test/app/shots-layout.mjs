// Layout screenshots and the no-page-scroll check for the app at 1366x900 and 1280x800, light and dark, playing with
// the acid Filter selected. Run in the pod (scripts/check-pod.sh test/app/shots-layout.mjs narsil-polish-ci dist).
// Exits 1 when the page itself scrolls, a pane overflows without scrolling internally, or an Inspector knob is cut off.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.BASE
mkdirSync('shots', { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
let failed = false
const check = (name, ok, detail = '') => {
  if (!ok) failed = true
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`)
}

for (const [width, height] of [[1366, 900], [1280, 800]]) {
  for (const scheme of ['light', 'dark']) {
    const tag = `${width}x${height} ${scheme}`
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme })
    const page = await ctx.newPage()
    await page.goto(`${base}/app/`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.ns-code__pre')
    await page.click('.cp-transport__key--play')
    await page.waitForFunction(() => window.__narsil.engine.playing, null, { timeout: 15000 })
    const acid = page.locator('section.ns-strip', { has: page.locator('h3', { hasText: /^acid$/ }) })
    await acid.locator('button[data-node]', { hasText: 'Filter' }).click()
    await sleep(1500)

    const m = await page.evaluate(() => {
      const de = document.documentElement
      const knobs = [...document.querySelectorAll('.ns-inspector [role="slider"]')]
      const pane = document.querySelector('.ns-inspector')?.closest('.cp-splitter__pane')
      const pr = pane?.getBoundingClientRect()
      const cut = knobs.filter((k) => {
        const r = k.getBoundingClientRect()
        const out = document.querySelector('.ns-inspector__props, .ns-inspector')
        return pr && (r.bottom > pr.bottom + 1 || r.right > pr.right + 1)
      }).length
      const perform = document.querySelector('.ns-perform')?.getBoundingClientRect()
      return {
        pageScrolls: de.scrollHeight > innerHeight + 1 || de.scrollWidth > innerWidth + 1 || document.body.scrollHeight > innerHeight + 1,
        knobs: knobs.length,
        cutKnobs: cut,
        paneScrolls: pane ? pane.scrollHeight > pane.clientHeight + 1 : null,
        performH: Math.round(perform?.height ?? 0),
        performBottom: Math.round(perform?.bottom ?? 0),
        vh: innerHeight
      }
    })
    console.log(tag, JSON.stringify(m))
    check(`${tag}: the page does not scroll`, !m.pageScrolls)
    check(`${tag}: the Perform bar is one row, at most ${height <= 900 ? 125 : 160}px`, m.performH <= (height <= 900 ? 125 : 160), `${m.performH}px`)
    check(`${tag}: the Perform bar is fully on screen`, m.performBottom <= m.vh, `bottom ${m.performBottom} of ${m.vh}`)
    check(`${tag}: the Inspector shows its knobs inside the pane or scrolls them internally`, m.cutKnobs === 0 || m.paneScrolls === true, `${m.knobs} knobs, ${m.cutKnobs} cut, pane scrolls ${m.paneScrolls}`)
    await page.screenshot({ path: `shots/layout-${width}x${height}-${scheme}.png` })
    await page.locator('.ns-inspector').evaluate((el) => { const p = el.closest('.cp-splitter__pane'); if (p) p.scrollTop = 9999 })
    await page.screenshot({ path: `shots/layout-${width}x${height}-${scheme}-inspector-scrolled.png` })
    await ctx.close()
  }
}
await browser.close()
process.exit(failed ? 1 : 0)
