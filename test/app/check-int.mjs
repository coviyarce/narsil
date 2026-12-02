// Integration check for the real app at /app/ (Narsil integration + Perform), run in a Playwright pod:
//   npm run build && scripts/check-pod.sh test/app/check-int.mjs narsil-int-ci dist
// The samples mirror must be inside dist/samples (the pod has no /samples otherwise).
// Per colour scheme, at 1366x900: the template shows, Play makes sound and playing marks, selecting a piece fills the
// Inspector and outlines its code, a live knob does not evaluate, Add from the Palette evaluates once, Kill kick and DROP
// land, mute while stopped stays stopped, Ctrl+Z undoes, a reload keeps the project, axe is clean, console is clean.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'

const base = process.env.BASE
try { createRequire(import.meta.url).resolve('axe-core') } catch { execSync('cd /w && npm i --no-save axe-core@4.10.2 >/dev/null 2>&1') }
const axeSrc = readFileSync(createRequire('/w/').resolve('axe-core/axe.min.js'), 'utf8')
mkdirSync('shots', { recursive: true })

const browser = await chromium.launch({
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
})
let failed = false
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  if (!ok) failed = true
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

for (const scheme of ['light', 'dark']) {
  console.log(`\n=== ${scheme} ===`)
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))

  const code = () => page.evaluate(() => document.querySelector('.ns-code__pre')?.textContent ?? '')
  const lines = async () => (await code()).split('\n').map((l) => l.trim())
  const evals = () => page.evaluate(() => window.__narsil.engine.debug.evals)
  const level = () => page.evaluate(() => { const l = window.__narsil.engine.levels(); return Math.max(l.left, l.right) })
  const until = async (fn, ms = 8000, every = 100) => {
    const t = Date.now()
    while (Date.now() - t < ms) { if (await fn()) return true; await sleep(every) }
    return false
  }
  const axe = async (tag) => {
    await page.evaluate(axeSrc)
    const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
    for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
    check(`${scheme}: axe zero violations (${tag})`, res.violations.length === 0, `${res.violations.length} violations`)
  }

  await page.goto(`${base}/app/`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.ns-shell')
  await page.waitForSelector('.ns-code__pre')
  await sleep(500)

  // 1. the template
  const first = await lines()
  console.log('display:', JSON.stringify((await page.textContent('.ns-screen')).slice(0, 120)))
  check(`${scheme}: shows the trance template`, ['acid:', 'kick:', 'bass:', 'hats:', '_riser:'].every((p) => first.some((l) => l.startsWith(p))) && /140\s*BPM/.test(await page.textContent('.ns-screen')), first.filter((l) => /^_?\w+:/.test(l)).map((l) => l.split(/[( ]/)[0]).join(' '))
  check(`${scheme}: the key reads G min on the screen`, (await page.textContent('.ns-screen')).includes('G min'))
  // long lines wrap with a hanging indent, never cut off, and copy as the same text
  const wrap = await page.evaluate(() => {
    const scroll = document.querySelector('.ns-code__scroll')
    const pre = document.querySelector('.ns-code__pre')
    const line = pre.querySelector('.ns-code__line')
    const tok = line.querySelector('.ns-code__tok')
    const saved = tok.textContent
    const lh = parseFloat(getComputedStyle(line).lineHeight)
    const rows = (el) => Math.round(el.getBoundingClientRect().height / lh)
    tok.textContent = saved + ` .note("${'0 4 7 9 '.repeat(40)}").s("supersaw")`
    const rowsLong = rows(line)
    const r = document.createRange()
    r.selectNodeContents(tok)
    const xs = [...r.getClientRects()].map((q) => Math.round(q.left))
    const left = line.getBoundingClientRect().left
    const indent = Math.max(...xs) - left
    const ch = parseFloat(getComputedStyle(line).fontSize) * 0.6
    const noHScroll = scroll.scrollWidth <= scroll.clientWidth + 1
    const sel = getSelection()
    sel.selectAllChildren(pre)
    const copied = sel.toString()
    sel.removeAllRanges()
    const mark = getComputedStyle(line, '::before').content
    tok.textContent = saved
    return { rowsLong, indent, ch, noHScroll, doubled: /\n\n/.test(copied) && !/\n\n/.test(pre.textContent), mark }
  })
  check(`${scheme}: a long line wraps onto more rows`, wrap.rowsLong > 1, `${wrap.rowsLong} rows`)
  check(`${scheme}: continuation rows hang 4 ch in, no sideways scroll`, wrap.indent >= wrap.ch * 3 && wrap.noHScroll, `indent ${wrap.indent}px, ch ${wrap.ch.toFixed(1)}px`)
  check(`${scheme}: copying the code gives no extra blank lines, the continuation mark is not text`, !wrap.doubled && wrap.mark === '""', `mark content ${wrap.mark}`)
  await axe('stopped, nothing selected')

  // 2. Play
  const e0 = await evals()
  await page.click('.cp-transport__key--play')
  check(`${scheme}: Play starts the transport`, await until(() => page.evaluate(() => window.__narsil.store.state.playing && window.__narsil.engine.playing), 15000))
  check(`${scheme}: master is not silent`, await until(async () => (await level()) > -60, 15000), `peak ${(await level()).toFixed(1)} dBFS`)
  const marks = await page.evaluate(async () => {
    let best = 0
    for (let i = 0; i < 40; i++) {
      const n = (CSS.highlights?.get('ns-playing')?.size ?? 0) + document.querySelectorAll('.ns-code__tok.is-playing').length
      best = Math.max(best, n)
      await new Promise((r) => setTimeout(r, 100))
    }
    return best
  })
  check(`${scheme}: the screen shows playing marks`, marks > 0, `${marks} marks at best`)
  // gain staging: ~6 dB of headroom, the trance template must not clip the master
  const peakNow = await page.evaluate(async () => {
    const bus = window.__narsil.engine.debug.bus
    let peak = -Infinity
    const t0 = performance.now()
    while (performance.now() - t0 < 12000) {
      const m = bus.meters()
      peak = Math.max(peak, m.l.peak, m.r.peak)
      await new Promise((r) => setTimeout(r, 8))
    }
    return peak
  })
  check(`${scheme}: the trance template peaks at -3 dBFS or lower`, peakNow <= -3, `${peakNow.toFixed(2)} dBFS`)
  check(`${scheme}: Play evaluated once`, (await evals()) === e0 + 1, `${e0} -> ${await evals()}`)
  check(`${scheme}: the scope is drawn`, await page.evaluate(() => !!document.querySelector('canvas')))

  // 3. select the acid Filter tile
  const acid = page.locator('section.ns-strip', { has: page.locator('h3', { hasText: /^acid$/ }) })
  await acid.locator('button[data-node]', { hasText: 'Filter' }).click()
  check(`${scheme}: the Inspector shows Filter`, await until(() => page.evaluate(() => document.querySelector('.ns-inspector h2')?.textContent === 'Filter'), 3000))
  const outlined = await page.evaluate(() => [...document.querySelectorAll('.ns-code__tok.is-selected')].map((e) => e.textContent).join(''))
  check(`${scheme}: the screen outlines the Filter span`, /lpf|lpenv|cutoff/i.test(outlined), JSON.stringify(outlined.slice(0, 70)))

  // 4. a live knob: no evaluation, the code number changes
  const e1 = await evals()
  const before = await code()
  const knob = page.locator('.ns-inspector').getByRole('slider', { name: /envelope/i }).first()
  await knob.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('PageDown') // single arrow steps are finer than the property's step
  await sleep(400)
  const after = await code()
  check(`${scheme}: the envelope knob changes the code number`, after !== before, `${before.match(/lpenv\(([^)]*)\)/)?.[1]} -> ${after.match(/lpenv\(([^)]*)\)/)?.[1]}`)
  check(`${scheme}: the envelope knob does not evaluate`, (await evals()) === e1, `evals ${e1} -> ${await evals()}`)
  // one plain Arrow key must move a fine-step number (Envelope 0..9 step 0.1)
  const numOf = async () => Number((await code()).match(/lpenv\(slider\(([\d.]+)/)?.[1])
  const n0 = await numOf()
  await knob.focus()
  await page.keyboard.press('ArrowUp')
  await sleep(250)
  const n1 = await numOf()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await sleep(250)
  const n2 = await numOf()
  check(`${scheme}: one Arrow key steps the envelope by 0.1 or more`, n1 > n0 && n2 < n1, `${n0} -> ${n1} -> ${n2}`)
  // pointer drag on the Inspector knob
  const kb = await knob.boundingBox()
  await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2)
  await page.mouse.down()
  await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2 - 30, { steps: 6 })
  await page.mouse.up()
  await sleep(250)
  const n3 = await numOf()
  check(`${scheme}: dragging the Inspector knob up raises the envelope`, n3 > n2, `${n2} -> ${n3}`)
  check(`${scheme}: the knob drag does not evaluate`, (await evals()) === e1, `evals ${e1} -> ${await evals()}`)
  // the same through a pinned Perform knob
  const pinnedBefore = await code()
  const pinKnob = page.locator('.ns-perform').getByRole('slider', { name: /echo mix/i }).first()
  await pinKnob.focus()
  for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowUp')
  await sleep(400)
  check(`${scheme}: a pinned Perform knob changes the code, no evaluation`, (await code()) !== pinnedBefore && (await evals()) === e1, `evals ${await evals()}`)
  const dj = page.locator('.ns-perform').getByRole('slider', { name: 'DJ filter' })
  const djBefore = await code()
  await dj.focus()
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp')
  await sleep(300)
  check(`${scheme}: the DJ filter knob changes the code, no evaluation`, (await code()) !== djBefore && (await evals()) === e1)

  await axe('playing, Filter selected')
  await page.screenshot({ path: `shots/int-app-playing-${scheme}.png` })

  // 5. add Echo to the kick track from the Palette
  await page.getByRole('button', { name: 'Add to kick' }).click()
  const filterBox = page.locator('.ns-palette input[type="search"], .ns-palette input').first()
  check(`${scheme}: Add focuses the Palette filter`, await page.evaluate(() => document.activeElement?.closest('.ns-palette') !== null))
  await filterBox.fill('echo')
  const e2 = await evals()
  const kickBefore = (await lines()).find((l) => l.startsWith('kick:') || l.startsWith('_kick:'))
  await page.locator('.ns-palette .cp-key', { hasText: /^Echo$/ }).first().click() // audition
  await page.getByRole('button', { name: 'Add Echo' }).click()
  const added = await until(async () => (await evals()) > e2, 5000)
  await sleep(1200)
  const kickAfterLines = (await lines())
  check(`${scheme}: Add Echo evaluates once and changes the code`, added && (await evals()) === e2 + 1 && (await code()).includes('delay'), `evals ${e2} -> ${await evals()}`)
  check(`${scheme}: the kick strip has an Echo tile`, await page.locator('section.ns-strip', { has: page.locator('h3', { hasText: /^kick$/ }) }).locator('button[data-node]', { hasText: 'Echo' }).count() === 1)

  // 6. Kill kick, then DROP
  const e3 = await evals()
  await page.getByRole('button', { name: 'Kill kick' }).click()
  check(`${scheme}: Kill kick prints _kick:`, await until(async () => (await lines()).some((l) => l.startsWith('_kick:')), 3000))
  check(`${scheme}: Kill kick lands at the next bar (one evaluation)`, await until(async () => (await evals()) === e3 + 1, 5000), `evals ${e3} -> ${await evals()}`)
  const e4 = await evals()
  await page.getByRole('button', { name: 'DROP' }).click()
  check(`${scheme}: DROP prints kick: again`, await until(async () => (await lines()).some((l) => l.startsWith('kick:')) && !(await lines()).some((l) => l.startsWith('_kick:')), 3000))
  check(`${scheme}: DROP lands at the next bar (one evaluation)`, await until(async () => (await evals()) === e4 + 1, 5000), `evals ${e4} -> ${await evals()}`)
  // Riser
  await page.getByRole('button', { name: 'Riser', exact: true }).click()
  check(`${scheme}: Riser prints riser:`, await until(async () => (await lines()).some((l) => l.startsWith('riser:')), 3000))
  await page.getByRole('button', { name: 'DROP' }).click()
  check(`${scheme}: DROP takes the riser out again`, await until(async () => (await lines()).some((l) => l.startsWith('_riser:')), 3000))

  // 7. mute while stopped does not start playback
  await page.click('.cp-transport__key--stop')
  check(`${scheme}: Stop stops`, await until(() => page.evaluate(() => !window.__narsil.engine.playing), 3000))
  const e5 = await evals()
  await page.getByRole('button', { name: 'Mute hats' }).click()
  await sleep(1500)
  const stillStopped = await page.evaluate(() => !window.__narsil.engine.playing && !window.__narsil.store.state.playing)
  check(`${scheme}: mute while stopped does not start playback`, stillStopped && (await lines()).some((l) => l.startsWith('_hats:')), `evals ${e5} -> ${await evals()}`)

  // 8. Ctrl+Z
  await page.locator('main').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Control+z')
  check(`${scheme}: Ctrl+Z undoes the mute`, await until(async () => (await lines()).some((l) => l.startsWith('hats:')), 3000))
  await page.keyboard.press('Control+Shift+z')
  check(`${scheme}: Ctrl+Shift+Z redoes it`, await until(async () => (await lines()).some((l) => l.startsWith('_hats:')), 3000))

  // 9. the BPM encoder
  await page.locator('.ns-perform').getByRole('spinbutton', { name: 'BPM' }).focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await sleep(300)
  check(`${scheme}: the BPM encoder changes the tempo on the screen`, (await page.textContent('.ns-screen')).includes('142 BPM'))

  // 10. recording: take offered as a download
  await page.click('.cp-transport__key--play')
  await until(() => page.evaluate(() => window.__narsil.engine.playing), 10000)
  await page.click('.cp-transport__key--record')
  check(`${scheme}: Record shows the tape counter and Rec on the screen`, await until(() => page.evaluate(() => !!document.querySelector('.cp-tape-counter, .ns-perform__tape') && /Rec/.test(document.querySelector('.ns-screen')?.textContent ?? '')), 5000))
  await sleep(1500)
  await page.click('.cp-transport__key--record')
  check(`${scheme}: stopping the recording offers narsil-<date>.webm`, await until(() => page.evaluate(() => /^Download narsil-\d{4}-\d{2}-\d{2}-\d{4}\.(webm|ogg|mp4)$/.test(document.querySelector('.ns-perform__take')?.textContent?.trim() ?? '')), 8000))
  await page.click('.cp-transport__key--stop')

  // 11. autosave: reload keeps the project
  await sleep(900)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('.ns-code__pre')
  const kickReloaded = await page.locator('section.ns-strip', { has: page.locator('h3', { hasText: /^kick$/ }) }).locator('button[data-node]', { hasText: 'Echo' }).count()
  check(`${scheme}: a reload keeps the project (Echo on kick, 142 BPM, _hats:)`, kickReloaded === 1 && (await page.textContent('.ns-screen')).includes('142 BPM') && (await lines()).some((l) => l.startsWith('_hats:')), `echo tiles ${kickReloaded}`)
  await axe('after reload')

  check(`${scheme}: no console errors`, errors.length === 0, errors.join(' | ').slice(0, 400))
  await ctx.close()
}
await browser.close()
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
