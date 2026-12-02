// Browser check for NsTree, run in a Playwright pod: scripts/check-pod.sh test/pages/c4/check-tree.mjs narsil-c4-ci
// 1366x900 in light and dark: axe (WCAG 2.2 AA + best practice), a keyboard walk, no console errors, screenshots.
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
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) failed = true
}
const axe = async (page, label) => {
  await page.evaluate(axeSrc)
  const res = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
  console.log(`${label}: ${res.violations.length} axe violations`)
  for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
  if (res.violations.length) failed = true
}
const name = (page) => page.evaluate(() => document.activeElement?.querySelector?.('.ns-tree__name')?.textContent ?? document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName)
const status = (page) => page.evaluate(() => document.querySelector('[role=status]').textContent.replace(/​/g, ''))
const attr = (page, sel, a) => page.evaluate(([s, n]) => document.querySelector(s)?.getAttribute(n), [sel, a])

for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`${base}/index.html`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[role=tree]')
  await page.waitForTimeout(400)
  console.log(`--- ${scheme}`)
  await axe(page, `${scheme} initial`)
  await page.screenshot({ path: `shots/c4-tree-1366-${scheme}.png` })

  // Keyboard walk: Tab into the toolbar, Tab into the tree (one stop), arrows, select, move, delete, undo.
  await page.keyboard.press('Tab')
  check(await page.evaluate(() => document.activeElement.closest('[role=toolbar]') !== null), `${scheme}: first Tab lands in the toolbar`)
  await page.keyboard.press('Tab')
  check((await page.evaluate(() => document.activeElement.getAttribute('role'))) === 'treeitem', `${scheme}: second Tab lands on a tree row`)
  await page.keyboard.press('Tab')
  check(!(await page.evaluate(() => document.activeElement.closest('[role=tree]') !== null)), `${scheme}: third Tab leaves the tree (one focus stop)`)
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('End')
  check((await name(page)) === 'Voice', `${scheme}: End goes to the last row`)
  await page.keyboard.press('Home')
  // Untitled, Tempo, Kick, Drum, Mixer, Acid, Notes, Synth, Filter, Echo
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowDown')
  check((await name(page)) === 'Echo', `${scheme}: arrows reach Echo (${await name(page)})`)
  await page.keyboard.press('Enter')
  check((await page.evaluate(() => document.activeElement.getAttribute('aria-selected'))) === 'true', `${scheme}: Enter selects`)
  await page.screenshot({ path: `shots/c4-tree-selected-1366-${scheme}.png` })
  await page.keyboard.press('Alt+ArrowUp')
  await page.waitForTimeout(100)
  check((await status(page)) === 'Echo moved above Filter', `${scheme}: Alt+Up announces "${await status(page)}"`)
  await page.keyboard.press('Alt+ArrowUp')
  await page.keyboard.press('Alt+ArrowUp')
  await page.waitForTimeout(100)
  check((await status(page)).startsWith('Echo cannot go above'), `${scheme}: a refused move says why: "${await status(page)}"`)
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(100)
  check((await status(page)).startsWith('Undone'), `${scheme}: Ctrl+Z undoes`)
  await page.keyboard.press('Delete')
  await page.waitForTimeout(100)
  check((await status(page)).endsWith('deleted'), `${scheme}: Delete removes ("${await status(page)}")`)
  await page.keyboard.press('Control+z')

  // The Mixer cannot be deleted; a track asks first.
  await page.keyboard.press('Home')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  check((await name(page)) === 'Mixer', `${scheme}: on the Mixer (${await name(page)})`)
  await page.keyboard.press('Enter')
  check((await attr(page, '[data-action=delete]', 'aria-disabled')) === 'true', `${scheme}: Delete is disabled on the Mixer`)
  await page.keyboard.press('Delete')
  await page.waitForTimeout(100)
  check((await status(page)).startsWith('A track always has a Mixer'), `${scheme}: Delete on the Mixer says why`)
  await page.screenshot({ path: `shots/c4-tree-mixer-1366-${scheme}.png` })
  await page.keyboard.press('Home')
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Delete')
  await page.waitForSelector('dialog[open]')
  await axe(page, `${scheme} confirm dialog`)
  await page.screenshot({ path: `shots/c4-tree-confirm-1366-${scheme}.png` })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  check((await page.evaluate(() => document.activeElement.getAttribute('role'))) === 'treeitem', `${scheme}: focus returns to the row after Cancel`)

  // The context menu from the keyboard.
  await page.keyboard.press('Shift+F10')
  await page.waitForSelector('[role=menu]')
  await page.waitForTimeout(500) // the menu fades in; axe must not read it half transparent
  await axe(page, `${scheme} context menu`)
  await page.screenshot({ path: `shots/c4-tree-menu-1366-${scheme}.png` })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  check((await page.evaluate(() => document.activeElement.getAttribute('role'))) === 'treeitem', `${scheme}: focus is back on a tree row after Escape from the menu`)

  check(errors.length === 0, `${scheme}: no console errors ${errors.join(' | ')}`)
  await ctx.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
