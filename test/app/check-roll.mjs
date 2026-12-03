// Synthetic-user check of the Editor and its piano roll in the real app at /app/ (docs/NOTES-UX.md), in a Playwright pod:
//   npm run build && cp -r <samples mirror> dist/samples && scripts/check-pod.sh test/app/check-roll.mjs narsil-roll-ci dist
// At 1366x900 and 2560x1440, light and dark, as a first-time user (empty storage) on the Trance template:
//   (a) one click on the acid track, then A S D F G H J K: eight notes written and heard, the code on the screen changes,
//       the template's pattern is converted, an evaluation runs, and it is one undo step
//   (d) Ctrl+Z restores the template's pattern
//   (b) typing "g3 bb3 d4 ~ f4" + Enter in the text line: the grid and the code match
//   (c) clicking cells makes a pattern
//   (e) X shifts the octave
//   (f) a drum track shows its step rows in the Editor
//   (g) clicks and keys per task are counted and printed
//   (h) one click on the track's row in the Tree, then typing, writes a note
// Plus: 2 octaves x 16 steps visible without scrolling, axe zero, no console errors, screenshots of the Editor in use.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'

const base = process.env.BASE
try { createRequire(import.meta.url).resolve('axe-core') } catch { execSync('cd /w && npm i --no-save axe-core@4.10.2 >/dev/null 2>&1') }
const axeSrc = readFileSync(createRequire('/w/').resolve('axe-core/axe.min.js'), 'utf8')
mkdirSync('shots', { recursive: true })

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
let failed = false
const results = []
const counts = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  if (!ok) failed = true
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const SIZES = [
  { w: 1366, h: 900 },
  { w: 2560, h: 1440 }
]

for (const size of SIZES) {
  for (const scheme of ['light', 'dark']) {
    const tag = `${size.w}x${size.h} ${scheme}`
    console.log(`\n=== ${tag} ===`)
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, colorScheme: scheme })
    const page = await ctx.newPage()
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(String(e)))
    const code = () => page.evaluate(() => document.querySelector('.ns-code__pre')?.textContent ?? '')
    const acidLine = async () => (await code()).split('\n').find((l) => /^_?S?acid:/.test(l)) ?? ''
    const evals = () => page.evaluate(() => window.__narsil.engine.debug?.evals ?? 0)
    const until = async (fn, ms = 8000, every = 100) => {
      const t = Date.now()
      while (Date.now() - t < ms) { if (await fn()) return true; await sleep(every) }
      return false
    }
    const axe = async (what) => {
      await page.evaluate(axeSrc)
      const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
      for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
      check(`${tag}: axe zero violations (${what})`, res.violations.length === 0, `${res.violations.length} violations`)
    }
    let clicks = 0
    let keys = 0
    const click = async (loc) => { clicks++; await loc.click() }
    const key = async (k, pause = 0) => { keys++; await page.keyboard.press(k); if (pause) await sleep(pause) }
    const task = (name, ok, extra = '') => {
      counts.push({ tag, name, clicks, keys, ok })
      console.log(`  [count] ${name}: ${clicks} click${clicks === 1 ? '' : 's'}, ${keys} key${keys === 1 ? '' : 's'}${extra ? ` (${extra})` : ''}`)
      clicks = 0
      keys = 0
    }

    await page.goto(`${base}/app/`, { waitUntil: 'networkidle' })
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.ns-code__pre')
    await sleep(400)
    const original = await acidLine()
    check(`${tag}: starts on the template's acid pattern`, original.includes('"<0 4 0 9 7>*16".sub("7").add("<7 [7 6] 5 [5 6]>")'), original)
    const acid = page.locator('section.ns-strip', { has: page.locator('h3', { hasText: /^acid$/ }) })

    // (a) one click on the track, then type eight notes
    await click(acid.locator('.ns-strip__select'))
    check(`${tag}: one click on the track opens the piano roll`, await until(() => page.locator('[data-testid="piano-roll"]').isVisible(), 3000))
    check(`${tag}: the roll shows the template's notes before any edit`, (await page.locator('.ns-roll__cell[data-on]').count()) > 0, `${await page.locator('.ns-roll__cell[data-on]').count()} notes`)
    if (size.w < 1600) check(`${tag}: Tree and Palette fold away when the Editor opens`, await page.locator('.ns-work.is-left-collapsed').count() === 1)
    // room: at least 2 octaves x 16 steps without scrolling
    const room = await page.evaluate(() => {
      const sc = document.querySelector('[data-testid="roll-scroll"]')
      const row = document.querySelector('.ns-roll__row')
      const cell = document.querySelector('.ns-roll__cell')
      const keysW = document.querySelector('.ns-roll__keys').getBoundingClientRect().width
      const rulerH = document.querySelector('.ns-roll__ruler').getBoundingClientRect().height
      return {
        rows: Math.floor((sc.clientHeight - rulerH) / row.getBoundingClientRect().height),
        steps: Math.floor((sc.clientWidth - keysW) / cell.getBoundingClientRect().width),
        h: sc.clientHeight,
        w: sc.clientWidth
      }
    })
    check(`${tag}: the roll shows at least 25 notes (2 octaves) x 16 steps without scrolling`, room.rows >= 25 && room.steps >= 16, JSON.stringify(room))
    const e0 = await evals()
    let peak = -Infinity
    const watchPeak = setInterval(async () => {
      try { const l = await page.evaluate(() => { const x = window.__narsil.engine.levels(); return Math.max(x.left, x.right) }); peak = Math.max(peak, l) } catch { /* page closing */ }
    }, 60)
    for (const k of ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k']) await key(k, 220)
    await sleep(900)
    clearInterval(watchPeak)
    const typed = await acidLine()
    check(`${tag}: (a) A S D F G H J K wrote C3 D3 E3 F3 G3 A3 B3 C4 into the code`, /^acid: note\("<\[c3 d3 e3 f3 g3 a3 b3 c4 /.test(typed), typed.slice(0, 90))
    check(`${tag}: (a) the conversion is announced`, (await page.locator('[data-testid="roll-status"]').textContent()).includes('Converted to steps — Undo to restore the original pattern.'), await page.locator('[data-testid="roll-status"]').textContent())
    check(`${tag}: (a) the notes were heard`, peak > -60, `peak ${peak.toFixed(1)} dBFS`)
    check(`${tag}: (a) an evaluation ran`, (await evals()) > e0, `evals ${e0} -> ${await evals()}`)
    check(`${tag}: (a) the Add and Subtract pieces are gone from the code`, !typed.includes('.add(') && !typed.includes('.sub('))
    task('(a) select the acid track and type 8 notes', typed.startsWith('acid: note("<[c3 d3'), 'keys typed straight after the click, no other step')
    await page.screenshot({ path: `shots/roll-${size.w}-${scheme}-typed.png` })
    await axe('Editor open, notes typed')

    // (d) one undo restores the template
    await key('Control+z')
    check(`${tag}: (d) one Ctrl+Z restores the template's pattern`, await until(async () => (await acidLine()) === original, 3000), (await acidLine()).slice(0, 90))
    task('(d) undo the typing', (await acidLine()) === original)

    // (b) the text line
    const line = page.locator('[data-testid="roll-line"]')
    await click(line)
    await page.keyboard.press('Control+a')
    keys++
    await page.keyboard.type('g3 bb3 d4 ~ f4')
    keys += 'g3 bb3 d4 ~ f4'.length
    await key('Enter')
    await sleep(300)
    const fromText = await acidLine()
    check(`${tag}: (b) the text line wrote the code`, fromText === `acid: n("0 2 4 ~ 6 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~").scale('g:minor')`, fromText)
    const gridNotes = await page.evaluate(() => [...document.querySelectorAll('.ns-roll__cell[data-on]')].map((c) => `${c.closest('.ns-roll__row').dataset.midi}@${c.dataset.step}`).join(' '))
    check(`${tag}: (b) the grid matches: G3 Bb3 D4 on steps 1 2 3, F4 on step 5`, gridNotes.split(' ').sort().join(' ') === ['55@0', '58@1', '62@2', '65@4'].sort().join(' '), gridNotes)
    check(`${tag}: (b) the text line reads back as names`, (await line.inputValue()).startsWith('G3 Bb3 D4 ~ F4 ~'), await line.inputValue())
    task('(b) type g3 bb3 d4 ~ f4 in the text line', fromText.includes('"0 2 4 ~ 6'))
    // a bad word is marked with its reason
    await line.fill('g3 x9 ~')
    await page.keyboard.press('Enter')
    check(`${tag}: (b) a bad word is marked with the reason`, (await page.locator('[data-testid="roll-problems"]').textContent()).includes('x9'))
    await page.keyboard.press('Escape')

    // (c) click cells: C4 on step 9, Eb4 on step 13, and click G3 on step 1 again to clear it
    const cell = (midi, step) => page.locator(`.ns-roll__row[data-midi="${midi}"] .ns-roll__cell[data-step="${step}"]`)
    await cell(60, 8).scrollIntoViewIfNeeded()
    await click(cell(60, 8))
    await click(cell(63, 12))
    await click(cell(55, 0))
    await sleep(300)
    const clicked = await acidLine()
    check(`${tag}: (c) clicking cells made ~ 2 4 ~ 6 ~ ~ ~ 3 ~ ~ ~ 5`, clicked === `acid: n("~ 2 4 ~ 6 ~ ~ ~ 3 ~ ~ ~ 5 ~ ~ ~").scale('g:minor')`, clicked)
    task('(c) click three cells', clicked.includes('"~ 2 4 ~ 6 ~ ~ ~ 3'))

    // (e) X shifts the octave: the cursor is on step 1 after the click; X then A writes C4 there
    await key('x')
    await key('a')
    await sleep(300)
    const oct = await acidLine()
    check(`${tag}: (e) X then A writes C4 (degree 3) on step 1`, oct.startsWith('acid: n("3 2 4'), oct)
    check(`${tag}: (e) the hints say the keys now play from C4`, (await page.locator('[data-testid="roll-hints"]').textContent()).includes('C4'))
    task('(e) octave up and write', oct.startsWith('acid: n("3'))

    // an out-of-key note prints note() and drops the key
    await key('ArrowRight')
    await key('w') // C#4, spelled Db4 in G minor
    await sleep(300)
    const out = await acidLine()
    check(`${tag}: an out-of-key note prints note("…") without .scale`, out.startsWith('acid: note("c4 bb3 db4 ~ f4') && !out.includes('.scale('), out)
    await page.screenshot({ path: `shots/roll-${size.w}-${scheme}-edited.png` })

    // play: the playhead moves in the roll
    await page.click('.cp-transport__key--play')
    check(`${tag}: the playhead shows in the roll while playing`, await until(() => page.evaluate(() => !!document.querySelector('.ns-roll__tick[data-playing]')), 10000))
    await page.screenshot({ path: `shots/roll-${size.w}-${scheme}-playing.png` })
    await page.click('.cp-transport__key--stop')

    // (f) the kick shows its step rows
    clicks = 0
    keys = 0
    const kick = page.locator('section.ns-strip', { has: page.locator('h3', { hasText: /^kick$/ }) })
    await kick.locator('.ns-strip__select').scrollIntoViewIfNeeded()
    await click(kick.locator('.ns-strip__select'))
    check(`${tag}: (f) the kick's step rows are in the Editor`, await until(() => page.locator('[data-testid="editor-drum"] .cp-seq').isVisible(), 3000))
    task('(f) open the kick steps', true)
    await page.screenshot({ path: `shots/roll-${size.w}-${scheme}-drum.png` })
    await axe('Editor on a drum track')

    // Ctrl+B unfolds and folds the left column
    const wasFolded = await page.locator('.ns-work.is-left-collapsed').count()
    await page.keyboard.press('Control+b')
    check(`${tag}: Ctrl+B toggles the Tree and Palette`, (await page.locator('.ns-work.is-left-collapsed').count()) !== wasFolded)
    await page.keyboard.press('Control+b')

    // a module tile shows the Inspector with its knobs
    await click(acid.locator('button[data-node]', { hasText: 'Filter' }))
    check(`${tag}: a module tile shows the Inspector`, await until(() => page.evaluate(() => document.querySelector('.ns-inspector h2')?.textContent === 'Filter'), 3000))
    clicks = 0

    // (h) a first-time user who clicks the track's row in the Tree and types
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.ns-code__pre')
    clicks = 0
    keys = 0
    await click(page.locator('[role="treeitem"]', { has: page.locator('.ns-tree__name', { hasText: /^acid$/ }) }).first())
    check(`${tag}: (h) clicking the acid row in the Tree opens the piano roll`, await until(() => page.locator('[data-testid="piano-roll"]').isVisible(), 3000))
    await key('h')
    await sleep(300)
    const fromTree = await acidLine()
    check(`${tag}: (h) H right after the Tree click writes A3 (degree 1) on step 1`, fromTree.startsWith('acid: n("<[1 '), fromTree.slice(0, 60))
    task('(h) select acid in the Tree and type a note', fromTree.startsWith('acid: n("<[1 '))

    check(`${tag}: no console errors`, errors.length === 0, errors.join(' | ').slice(0, 400))
    await ctx.close()
  }
}
await browser.close()
console.log('\n=== clicks and keys per task ===')
for (const c of counts) console.log(`${c.tag} | ${c.name} | ${c.clicks} clicks | ${c.keys} keys | ${c.ok ? 'ok' : 'FAILED'}`)
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
