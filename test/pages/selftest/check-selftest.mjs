// Browser driver for the manifest self-test (B12). Run by scripts/selftest.sh in a Playwright pod:
//   BASE=http://localhost:PORT [VARDA=https://varda.covilabs.com] node check-selftest.mjs
// Loads the self-test page, prints a human table, writes shots/selftest-report.json and exits non-zero on any failure.
// With VARDA set it also fetches each distinct docs page from Varda and checks that the anchor id exists.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const base = process.env.BASE
// check-pod.sh does not forward env vars into the pod, so selftest.sh ships the Varda base as varda.txt next to the page.
const vardaFile = await fetch(`${base}/varda.txt`).then((r) => (r.ok ? r.text() : '')).catch(() => '')
const varda = (process.env.VARDA || vardaFile.trim()).replace(/\/$/, '')
const browser = await chromium.launch({
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
})
const page = await (await browser.newContext()).newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))
// 404s of the sample mirror show up as console errors; they are recorded as "sample not loaded", not failures.
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && pageErrors.push(m.text()))
await page.goto(`${base}/test/pages/selftest/index.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__selftest, null, { timeout: 30000 })
const report = await page.evaluate(() => window.__selftest.run())
await browser.close()

// Varda anchors (optional, needs network from the pod)
const vardaProblems = []
if (varda) {
  const pages = new Map()
  for (const d of report.docsChecked) {
    if (!d.anchor) continue
    if (!pages.has(d.page)) {
      try {
        const r = await fetch(varda + d.page)
        pages.set(d.page, r.ok ? await r.text() : `HTTP ${r.status}`)
        if (!r.ok) vardaProblems.push({ where: d.where, path: d.path, problem: `Varda page ${d.page} answered HTTP ${r.status}` })
      } catch (e) {
        pages.set(d.page, null)
        vardaProblems.push({ where: d.where, path: d.path, problem: `Varda page ${d.page} unreachable: ${e.message}` })
      }
    }
    const html = pages.get(d.page)
    if (html && !html.startsWith('HTTP') && !new RegExp(`id=["']${d.anchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`).test(html)) {
      vardaProblems.push({ where: d.where, path: d.path, problem: `anchor #${d.anchor} not found on Varda ${d.page}` })
    }
  }
}

const failures = report.items.filter((i) => !i.ok)
const out = { ...report, varda: varda ? { base: varda, problems: vardaProblems } : 'skipped (VARDA not set)', pageErrors }
mkdirSync('shots', { recursive: true })
writeFileSync('shots/selftest-report.json', JSON.stringify(out, null, 2))

// Human table
const pad = (s, n) => String(s).padEnd(n)
console.log(`samples: ${report.samples.loaded ? 'loaded' : 'not loaded (sample-based items must still evaluate)'}`)
for (const group of ['names', 'examples', 'builds', 'docs']) {
  const rows = report.items.filter((i) => i.group === group)
  const bad = rows.filter((r) => !r.ok).length
  console.log(`\n== ${group}: ${rows.length - bad}/${rows.length} ok`)
  for (const r of rows) {
    const extra =
      group === 'examples' ? `${r.haps} haps${r.samples === 'not loaded' ? ', sample not loaded' : ''}` :
      group === 'builds' ? `${r.status !== 'ok' ? r.status + ', ' : ''}${r.haps} haps${r.samples === 'not loaded' ? ', sample not loaded' : ''}` :
      group === 'docs' ? `${r.status} ${r.path}` : `${r.checked} names`
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${pad(r.name, 28)} ${extra}${r.problems.length ? ' :: ' + r.problems.join(' | ') : ''}`)
  }
}
if (varda) console.log(`\n== Varda anchors (${varda}): ${vardaProblems.length} problem(s)`)
for (const v of vardaProblems) console.log(`FAIL ${v.where} ${v.path} :: ${v.problem}`)
if (pageErrors.length) console.log(`\npage errors: ${pageErrors.length}`)
for (const e of pageErrors) console.log(' ! page:', e)
const unverified = report.items.filter((i) => i.group === 'docs' && i.status !== 'verified' && i.ok).length
const notLoaded = report.items.filter((i) => i.samples === 'not loaded').length
console.log(`\nTOTAL ${report.items.length} checks, ${failures.length} failed, ${vardaProblems.length} Varda problems, ${pageErrors.length} page errors; ${unverified} docs listed unverified, ${notLoaded} items with sample not loaded`)
console.log('report: shots/selftest-report.json')
const failed = failures.length || vardaProblems.length || pageErrors.length || report.items.length === 0
process.exit(failed ? 1 : 0)
