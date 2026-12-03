// Check of the PUBLIC build at /app/ (VITE_NARSIL_PUBLIC=1), run in a Playwright pod:
//   npm run build:public && (copy only the public packs into dist-public/samples) &&
//   scripts/check-pod.sh test/app/check-public.mjs narsil-public-ci dist-public
// Per colour scheme at 1366x900: the trance template shows and plays, every request under /samples/ goes to a public
// pack and none of them fails, nothing under /samples/ for a non-public pack is ever asked for, the kick sample
// (bd_haus) and the hat sample (hh) were fetched, the Palette hides the 909 and 808 kicks, About offers the source,
// axe is clean, the console is clean.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'

const base = process.env.BASE
try { createRequire(import.meta.url).resolve('axe-core') } catch { execSync('cd /w && npm i --no-save axe-core@4.10.2 >/dev/null 2>&1') }
const axeSrc = readFileSync(createRequire('/w/').resolve('axe-core/axe.min.js'), 'utf8')
mkdirSync('shots', { recursive: true })

const PUBLIC = ['uzu-drumkit', 'pad', 'breaks', 'piano', 'sonic-pi', 'meadowlark']
const browser = await chromium.launch({
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
})
let failed = false
const check = (name, ok, detail = '') => {
  if (!ok) failed = true
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

for (const scheme of ['light', 'dark']) {
  console.log(`\n=== ${scheme} ===`)
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme })
  const page = await ctx.newPage()
  const errors = []
  const sampleReqs = []
  const failedReqs = []
  const external = []
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(`${m.type()}: ${m.text()}`))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.origin !== new URL(base).origin && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url())
    if (u.pathname.startsWith('/samples/')) sampleReqs.push(u.pathname)
  })
  page.on('response', (r) => { if (r.status() >= 400) failedReqs.push(`${r.status()} ${r.url()}`) })
  page.on('requestfailed', (r) => failedReqs.push(`failed ${r.url()}`))

  const until = async (fn, ms = 8000, every = 100) => {
    const t = Date.now()
    while (Date.now() - t < ms) { if (await fn()) return true; await sleep(every) }
    return false
  }
  const level = () => page.evaluate(() => { const l = window.__narsil.engine.levels(); return Math.max(l.left, l.right) })
  // `scope` limits axe to one element: the dialog of the design system renders a <header> that axe counts as a second
  // banner landmark next to the app's top bar, so the open dialog is checked on its own subtree.
  const axe = async (tag, scope = null) => {
    await page.evaluate(axeSrc)
    const res = await page.evaluate((sel) => axe.run(sel ? document.querySelector(sel) : document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }), scope)
    for (const v of res.violations) console.log(' -', v.id, v.impact, v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | '), '::', v.help)
    check(`${scheme}: axe zero violations (${tag})`, res.violations.length === 0, `${res.violations.length} violations`)
  }

  await page.goto(`${base}/app/`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.ns-shell')
  await page.waitForSelector('.ns-code__pre')
  await sleep(500)

  const code = await page.evaluate(() => document.querySelector('.ns-code__pre')?.textContent ?? '')
  check(`${scheme}: shows the trance template with licensed sounds`, code.includes('s("bd_haus bd_haus bd_haus bd_haus")') && code.includes('hh') && !/Roland|bank\(/.test(code), code.split('\n').filter((l) => /^\s*(kick|hats):/.test(l)).join(' | '))
  await axe('stopped')

  // Palette: no 909 / 808 kick
  const keys = await page.locator('.ns-palette .cp-key').allTextContents()
  check(`${scheme}: Palette has the House kick and no 909 or 808 kick`, keys.some((k) => k.trim() === 'House kick') && !keys.some((k) => /909|808/.test(k)), keys.slice(0, 6).join(', '))

  // Play the template
  await page.click('.cp-transport__key--play')
  check(`${scheme}: Play starts the transport`, await until(() => page.evaluate(() => window.__narsil.store.state.playing && window.__narsil.engine.playing), 15000))
  check(`${scheme}: master is not silent`, await until(async () => (await level()) > -60, 15000), `peak ${(await level()).toFixed(1)} dBFS`)
  await sleep(4000) // a few bars: the kick and hats samples are fetched on first use

  // Samples: only public packs, none failed, the kick and hat samples were fetched
  const packsAsked = [...new Set(sampleReqs.map((p) => p.split('/')[2]))]
  const bad = packsAsked.filter((id) => !PUBLIC.includes(id))
  console.log('packs requested:', packsAsked.join(', '), '| requests under /samples/:', sampleReqs.length)
  check(`${scheme}: ZERO requests to non-public packs`, bad.length === 0, bad.join(', ') || 'none')
  check(`${scheme}: no 404 or failed request`, failedReqs.length === 0, failedReqs.slice(0, 5).join(' | ') || 'none')
  check(`${scheme}: the kick sample bd_haus (sonic-pi) was fetched`, sampleReqs.some((p) => p.startsWith('/samples/sonic-pi/bd_haus')), sampleReqs.filter((p) => p.includes('bd_haus')).join(','))
  check(`${scheme}: a hat sample (uzu-drumkit hh) was fetched`, sampleReqs.some((p) => p.startsWith('/samples/uzu-drumkit/hh')), sampleReqs.filter((p) => p.includes('/hh')).slice(0, 2).join(','))
  check(`${scheme}: only the public strudel.json maps were loaded`, PUBLIC.every((id) => sampleReqs.includes(`/samples/${id}/strudel.json`)) && !sampleReqs.some((p) => /tidal-drum-machines|dirt|garden|wavetables/i.test(p)))
  check(`${scheme}: no request leaves the origin`, external.length === 0, external.slice(0, 3).join(' | ') || 'none')
  await axe('playing')

  // About: the source offer and the credits
  await page.keyboard.press('Escape')
  const aboutBtn = page.getByRole('button', { name: /about/i }).first()
  if (await aboutBtn.count()) {
    await aboutBtn.click()
    await page.waitForSelector('[data-source-policy]', { timeout: 5000 }).catch(() => {})
    const src = await page.evaluate(() => document.querySelector('[data-source-policy] a')?.getAttribute('href') ?? '')
    const credits = await page.evaluate(() => document.querySelector('[data-credits]')?.textContent ?? '')
    const record = await page.evaluate(() => document.querySelector('[data-licences]')?.innerHTML ?? '')
    check(`${scheme}: About links the source`, src === 'https://github.com/coviyarce/narsil', src)
    check(`${scheme}: About credits Salamander and lists no unlicensed pack`, credits.includes('Alexander Holm') && !/tidal-drum-machines|Dirt-Samples/.test(record), '')
    await axe('About open', '[aria-modal="true"]')
  } else {
    check(`${scheme}: About button exists`, false)
  }

  const real = errors.filter((e) => !/favicon|AudioContext/.test(e))
  check(`${scheme}: console is clean`, real.length === 0, real.slice(0, 3).join(' | ') || 'none')
  await page.screenshot({ path: `shots/public-${scheme}.png` })
  await ctx.close()
}
await browser.close()
console.log(failed ? '\nFAILED' : '\nALL PASS')
process.exit(failed ? 1 : 0)
