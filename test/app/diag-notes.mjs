// Diagnosis of the Notes editing path in the real app (before the piano-roll rework). Run in the Playwright pod:
//   npm run build && cp -r <samples> dist/samples && scripts/check-pod.sh test/app/diag-notes.mjs narsil-roll-ci dist
// Reproduces each complaint on the trance template: select the acid track, open its notes, try to type. It targets the app
// as it was before the piano roll (main at 8d715a6) and is kept as the record of the diagnosis in docs/NOTES-UX.md.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.BASE
mkdirSync('shots', { recursive: true })
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: 'light' })
const page = await ctx.newPage()
const log = (...a) => console.log(...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const code = () => page.evaluate(() => document.querySelector('.ns-code__pre')?.textContent ?? '')
const acidLine = async () => (await code()).split('\n').find((l) => l.startsWith('acid:'))
let clicks = 0
const click = async (loc, what) => { clicks++; await loc.click(); log(`click ${clicks}: ${what}`) }

await page.goto(`${base}/app/`, { waitUntil: 'networkidle' })
await page.waitForSelector('.ns-code__pre')
log('acid line:', await acidLine())

// 1. click the acid strip name: is anything selected?
const acid = page.locator('section.ns-strip', { has: page.locator('h3', { hasText: /^acid$/ }) })
await acid.locator('h3').click()
await sleep(300)
log('after clicking the strip name, selection =', await page.evaluate(() => window.__narsil.store.state.selection.nodeId))
log('inspector title:', await page.evaluate(() => document.querySelector('.ns-inspector h2')?.textContent ?? '(none)'))

// 2. click the Notes tile
await click(acid.locator('button[data-node]', { hasText: 'Notes' }), 'Notes tile')
await sleep(400)
log('inspector title:', await page.evaluate(() => document.querySelector('.ns-inspector h2')?.textContent))
const notesProp = page.locator('.ns-prop-notes')
log('notes prop text:', JSON.stringify((await notesProp.textContent()).replace(/\s+/g, ' ').slice(0, 400)))
log('locked?', await page.locator('[data-testid="locked"]').count(), 'grid?', await page.locator('[data-testid="grid"]').count())
const box = await notesProp.boundingBox()
const insp = await page.locator('.ns-inspector').boundingBox()
log('notes prop box', JSON.stringify(box), 'inspector box', JSON.stringify(insp))
await page.screenshot({ path: 'shots/diag-1-notes-tile.png' })

// 3. type on the keyboard right away
const before = await acidLine()
await page.keyboard.type('asdf')
await sleep(300)
log('typing asdf after Notes tile -> changed?', (await acidLine()) !== before, 'focus:', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)))

// 4. Edit as text
await click(page.locator('[data-testid="switch-view"]').first(), 'Edit as text')
await sleep(300)
const input = page.locator('.ns-prop-pattern input')
log('text field value:', JSON.stringify(await input.inputValue()), 'readonly:', await input.getAttribute('readonly'))
await page.screenshot({ path: 'shots/diag-2-edit-as-text.png' })
// 4a. piano with the computer keys: the piano plays, does the field change?
const pianoKey = page.locator('.ns-prop-pattern .cp-piano__keys button').first()
await pianoKey.focus()
const fieldBefore = await input.inputValue()
await page.keyboard.press('a')
await page.keyboard.press('s')
await sleep(400)
log('computer keys on the piano -> field', JSON.stringify(fieldBefore), '->', JSON.stringify(await input.inputValue()), 'status:', await page.locator('.ns-prop-pattern [data-testid="status"]').textContent())
// 4b. click into the field and type note names
await click(input, 'the text field')
await page.keyboard.press('End')
await page.keyboard.type(' g3 a')
await sleep(300)
log('typed " g3 a" into the field ->', JSON.stringify(await input.inputValue()))
await page.keyboard.press('Enter')
await sleep(300)
log('after Enter: code', await acidLine(), 'error:', await page.evaluate(() => document.querySelector('.ns-prop-pattern .cp-text-field__error, .ns-prop-pattern [role=alert]')?.textContent ?? ''))

// 5. the Convert path
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.ns-code__pre')
clicks = 0
await click(acid.locator('button[data-node]', { hasText: 'Notes' }), 'Notes tile')
const conv = page.locator('[data-testid="convert"]')
log('convert button?', await conv.count())
if (await conv.count()) {
  await click(conv, 'Convert to steps')
  await sleep(300)
  log('after convert: grid?', await page.locator('[data-testid="grid"]').count(), 'code:', await acidLine())
  const gbox = await page.locator('[data-testid="grid"]').boundingBox()
  log('grid box', JSON.stringify(gbox))
  await page.keyboard.type('asdf')
  await sleep(300)
  log('typed asdf after convert -> code:', await acidLine())
  await click(page.locator('[data-testid="grid"] button').first(), 'first grid cell')
  await page.keyboard.type('asdf')
  await sleep(300)
  log('typed asdf after a cell -> code:', await acidLine())
  await page.screenshot({ path: 'shots/diag-3-converted.png' })
}
log('clicks to the first written note:', clicks)

// 6. a plain pattern ("0 2 4 7", what a new Notes track has): the grid shows; can one type?
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.ns-code__pre')
await page.evaluate(() => {
  const s = window.__narsil.store
  const t = s.program.value.children.find((c) => c.type === 'track' && c.label === 'acid')
  const head = t.chain.head
  s.dispatch('setProp', { nodeId: head.id, prop: 'notes', value: { t: 'mini', src: '0 2 4 7' } })
})
await sleep(200)
await acid.locator('button[data-node]', { hasText: 'Notes' }).click()
await sleep(300)
log('plain: grid?', await page.locator('[data-testid="grid"]').count(), 'grid box', JSON.stringify(await page.locator('[data-testid="grid"]').boundingBox()))
await page.screenshot({ path: 'shots/diag-4-plain-grid.png' })
let b = await acidLine()
await page.keyboard.type('asdf')
await sleep(300)
log('plain: typed asdf right after the tile ->', (await acidLine()) === b ? 'unchanged' : await acidLine())
// the piano: focus a piano key and press computer keys
await page.locator('.ns-notes__piano .cp-piano__keys button').first().focus()
await page.keyboard.press('a'); await page.keyboard.press('d')
await sleep(300)
log('plain: computer keys with the piano focused ->', (await acidLine()) === b ? 'unchanged' : await acidLine(), '| status:', await page.locator('.ns-notes [data-testid="status"]').textContent())
// Edit as text: type a note name
await page.locator('[data-testid="switch-view"]').first().click()
const f2 = page.locator('.ns-prop-pattern input')
await f2.click()
await page.keyboard.press('End')
await page.keyboard.type(' g3 bb3')
await sleep(100)
log('plain: typed " g3 bb3" ->', JSON.stringify(await f2.inputValue()))
await page.keyboard.press('Enter')
await sleep(400)
log('plain: after Enter code ->', await acidLine())
log('plain: notes prop now:', JSON.stringify((await page.locator('.ns-prop-notes').textContent()).replace(/\s+/g, ' ').slice(0, 300)))
await page.screenshot({ path: 'shots/diag-5-plain-text.png' })
await browser.close()
