// Headless acceptance check for the P4 spike page. Runs inside the throwaway Playwright pod (see run-pod.sh).
// Env: BASE (default http://localhost:4180). Writes screenshots to ./shots and prints one JSON report.
import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.env.BASE || 'http://localhost:4180'
const report = { checks: {}, notes: {}, consoleErrors: [], pageErrors: [], foreignRequests: [] }
const ok = (name, pass, evidence) => { report.checks[name] = { pass: !!pass, evidence } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync('shots', { recursive: true })

const browser = await chromium.launch({
  args: [
    '--autoplay-policy=no-user-gesture-required',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream'
  ]
})
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: 'light' })
await ctx.grantPermissions(['microphone'], { origin: BASE }).catch(() => {})
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text()) })
page.on('pageerror', (e) => report.pageErrors.push(String(e)))
page.on('request', (r) => { const u = r.url(); if (!u.startsWith(BASE) && !u.startsWith('blob:') && !u.startsWith('data:')) report.foreignRequests.push(u) })

const ev = (fn, arg) => page.evaluate(fn, arg)
const S = (expr) => page.evaluate(`(() => { const s = window.__spike; return ${expr} })()`)
// Samples the master analyser (music only, no voice feed) by tapping destinationGain directly.
await page.goto(`${BASE}/spike/index.html`)
await page.waitForSelector('[data-testid=code]')

// ---- 2. selecting Filter outlines exactly its span
await page.click('[data-testid="mod-acid.filter"]')
const sel = await ev(() => {
  const s = window.__spike
  const span = s.printed.spans.find((x) => x.kind === 'module' && x.nodeId === 'acid.filter')
  return { expected: s.printed.code.slice(span.from, span.to), got: document.querySelector('[data-testid=sel]')?.textContent }
})
ok('2 Filter span outline', sel.expected === sel.got && sel.expected.startsWith('.lpf(300)') && sel.expected.endsWith('.lpdecay(.12)'), sel)
const modules = await ev(() => {
  const s = window.__spike
  const mods = s.printed.spans.filter((x) => x.kind === 'module')
  // each module is one contiguous, non-overlapping run
  const sorted = [...mods].sort((a, b) => a.from - b.from)
  return { count: mods.length, overlap: sorted.some((m, i) => i && m.from < sorted[i - 1].to) }
})
report.notes.modules = modules
const codeText = await ev(() => window.__spike.printed.code)
report.notes.code = codeText

// ---- 1/6. Play
await page.getByRole('button', { name: /^play/i }).first().click()
await page.waitForFunction(() => window.__spike.evals >= 1 && window.__spike.playing, null, { timeout: 30000 })
await sleep(3000)
const analyserProbe = `(() => {
  const s = window.__spike
  if (!window.__probe) { const ctx = s.bus.analyser.context; window.__probe = ctx.createAnalyser(); window.__probe.fftSize = 2048; s.controller().output.destinationGain.connect(window.__probe) }
  const b = new Float32Array(2048); window.__probe.getFloatTimeDomainData(b)
  return Math.sqrt(b.reduce((a, x) => a + x * x, 0) / b.length)
})()`
const rmsMusic = () => page.evaluate(analyserProbe)
let maxRms = 0
for (let i = 0; i < 40; i++) { maxRms = Math.max(maxRms, await rmsMusic()); await sleep(50) }
ok('1 audio non-silent (master)', maxRms > 0.005, { maxRms })

// tokens flash + scope moves + meters move
let maxHits = 0
let hitTexts = new Set()
for (let i = 0; i < 80; i++) {
  const hits = await ev(() => [...document.querySelectorAll('[data-testid=code] .is-hit')].map((e) => e.textContent))
  maxHits = Math.max(maxHits, hits.length)
  hits.forEach((h) => hitTexts.add(h))
  await sleep(25)
}
const scopePx = await ev(() => {
  const c = document.querySelector('canvas.oled__scope'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++
  return n
})
const meterSeen = await ev(async () => {
  let max = -Infinity
  for (let i = 0; i < 40; i++) { const m = window.__spike.bus.meters(); max = Math.max(max, m.l.peak, m.r.peak); await new Promise((r) => setTimeout(r, 25)) }
  return max
})
const meterDom = await ev(() => document.querySelector('.cp-stereo')?.textContent.slice(0, 120))
ok('6 tokens flash', maxHits > 0, { maxSimultaneous: maxHits, tokens: [...hitTexts].slice(0, 10) })
ok('6 scope draws', scopePx > 200, { litPixels: scopePx })
ok('6 meter moves', meterSeen > -60, { peakDb: meterSeen, dom: meterDom })

// ---- 3. live slider: no evaluation
const live = {}
live.evalsBefore = await S('s.evals')
live.id = await S('s.liveId')
live.lpenvBefore = await S('s.peekLpenv().slice(0,4)')
const knob = page.getByRole('slider', { name: /filter depth/i })
await knob.focus()
await page.keyboard.press('End')
await sleep(300)
live.lpenvAfter = await S('s.peekLpenv().slice(0,4)')
live.evalsAfter = await S('s.evals')
live.codeHasNine = (await S('s.printed.code')).includes('slider(9')
live.widgetsMatched = await S('s.snapshot.widgetsMatched')
await page.keyboard.press('Home')
await sleep(200)
live.lpenvAtMin = await S('s.peekLpenv().slice(0,4)')
live.evalsEnd = await S('s.evals')
ok('3 live knob, zero evals', live.evalsBefore === live.evalsAfter && live.evalsEnd === live.evalsBefore && live.lpenvBefore.every((v) => v === 4) && live.lpenvAfter.every((v) => v === 9) && live.lpenvAtMin.every((v) => v === 0) && live.codeHasNine && live.widgetsMatched, live)
await page.keyboard.press('PageUp') // leave it somewhere audible
await sleep(100)
// back to 4 through the page helper (still no eval)
await S('s.onDepth(4)')

// ---- 5. two tracks, own echo (one orbit each)
const echo1 = await S(`(() => { const n = s.controller().nodes; return { acid: { orbit1: n[1]?.delayNode?.delayTime.value, fb: n[1]?.delayNode?.feedback.value }, hats: { orbit3: n[3]?.delayNode?.delayTime.value, fb: n[3]?.delayNode?.feedback.value }, kickHasDelay: !!n[2]?.delayNode } })()`)
ok('5 two tracks keep their own echo', Math.abs(echo1.acid.orbit1 - 0.1875) < 1e-3 && Math.abs(echo1.hats.orbit3 - 0.25) < 1e-3 && !echo1.kickHasDelay, echo1)
await sleep(200)
// stays correct after many events (settings are reset every event on a shared orbit)
await sleep(2500)
const echo2 = await S(`(() => { const n = s.controller().nodes; return [n[1].delayNode.delayTime.value, n[3].delayNode.delayTime.value] })()`)
report.notes.echoAfter3s = echo2

// ---- 4. remove / add Echo while playing; no gap; evals +1 each
let gap = { maxSilentMs: 0 }
async function silentRun(ms) {
  let run = 0; let max = 0; const t0 = Date.now()
  while (Date.now() - t0 < ms) { const r = await rmsMusic(); if (r < 1e-4) run += 20; else { max = Math.max(max, run); run = 0 } await sleep(20) }
  return Math.max(max, run)
}
gap.baselineSilentMs = await silentRun(2500)
const e0 = await S('s.evals')
await page.click('[data-testid=echo-acid]')
const afterRemove = await S('({ evals: s.evals, hasDelay: s.printed.code.includes("delaytime(.1875)"), playing: s.playing })')
gap.duringRemoveMs = await silentRun(1500)
await page.click('[data-testid=echo-acid]')
const afterAdd = await S('({ evals: s.evals, hasDelay: s.printed.code.includes("delaytime(.1875)"), playing: s.playing })')
gap.duringAddMs = await silentRun(1500)
ok('4a remove/add Echo: code + eval + no gap', afterRemove.evals === e0 + 1 && !afterRemove.hasDelay && afterAdd.evals === e0 + 2 && afterAdd.hasDelay && afterAdd.playing && gap.duringRemoveMs <= gap.baselineSilentMs + 100 && gap.duringAddMs <= gap.baselineSilentMs + 100, { e0, afterRemove, afterAdd, gap })

// screenshots while playing + mic later; first the playing one (light + dark) is taken after mic is on, below.

// ---- 4b. stop, then edit while stopped must not start
await page.getByRole('button', { name: /^stop/i }).first().click()
await sleep(1500)
const stopped = { playing: await S('s.playing'), started: await S('s.engine.repl.scheduler.started') }
await page.click('[data-testid=steps]')
await page.click('[data-testid=echo-hats]')
await page.click('[data-testid=echo-hats]')
await sleep(2500)
let quiet = 0
for (let i = 0; i < 40; i++) { quiet = Math.max(quiet, await rmsMusic()); await sleep(25) }
const afterEdit = { playing: await S('s.playing'), started: await S('s.engine.repl.scheduler.started'), evals: await S('s.evals'), stepsInCode: (await S('s.printed.code')).includes('*8'), maxRms: quiet }
ok('4b edit while stopped does not start', !stopped.started && !afterEdit.started && !afterEdit.playing && afterEdit.stepsInCode && quiet < 1e-4, { stopped, afterEdit })
await page.click('[data-testid=steps]') // back to *16

// ---- 7. microphone, transport STOPPED
await page.click('[data-testid=mic-on]')
await page.waitForFunction(() => window.__spike.voice.state.status === 'on', null, { timeout: 15000 })
await page.click('[data-testid=headphones]')
await sleep(300)
const devices = await S('({ inputs: s.voice.state.inputs, outputs: s.voice.state.outputs, canSetSink: s.voice.state.canSetSink, label: s.voice.state.trackLabel, settings: null })')
const trackSettings = await ev(() => { const st = window.__spike.voice.state; return { echoCancellation: false } })
let dbMin = Infinity; let dbMax = -Infinity; let busMax = 0; let transportStopped = true
for (let i = 0; i < 160; i++) {
  const d = await S('s.voice.inputDb()')
  const dd = isFinite(d) ? d : -120 // silence between the fake device's beeps
  dbMin = Math.min(dbMin, dd); dbMax = Math.max(dbMax, dd)
  busMax = Math.max(busMax, await S('s.bus.rms()'))
  transportStopped &&= !(await S('s.engine.repl.scheduler.started'))
  await sleep(25)
}
const micMeterDom = await ev(() => [...document.querySelectorAll('.cp-stereo')].map((e) => e.textContent.slice(0, 60)))
const audioSettings = await ev(() => 'n/a')
ok('7a mic prompt + pickers by name', devices.inputs.length >= 1 && devices.inputs.every((d) => d.label.length > 0 && d.label !== 'Microphone'), devices)
ok('7b mic level moves while stopped', transportStopped && dbMax - dbMin > 30 && dbMax > -20, { dbMin, dbMax, transportStopped, busRms: busMax })
ok('7c voice in the waveform/bus while stopped', busMax > 0.002, { busRms: busMax })
report.notes.micMeterDom = micMeterDom
// voice shows in scope when stopped: lit pixel spread
// monitor path: wet/dry gains
report.notes.monitor = await S('({ mode: s.voice.state.monitor })')

// ---- screenshots (mic on, music playing, Filter selected)
await page.getByRole('button', { name: /^play/i }).first().click()
await page.waitForFunction(() => window.__spike.playing)
await sleep(2500)
await page.click('[data-testid="mod-acid.filter"]')
await page.screenshot({ path: 'shots/spike-1366x900-light.png' })
await page.screenshot({ path: 'shots/spike-1366-full-light.png', fullPage: true })
await page.emulateMedia({ colorScheme: 'dark' })
await sleep(500)
await page.screenshot({ path: 'shots/spike-1366x900-dark.png' })
await page.screenshot({ path: 'shots/spike-1366-full-dark.png', fullPage: true })
await page.emulateMedia({ colorScheme: 'light' })

// ---- 8. recordings
async function decodeRms() {
  return ev(async () => {
    const r = window.__spike.recording
    const buf = await (await fetch(r.url)).arrayBuffer()
    const c = new AudioContext()
    const a = await c.decodeAudioData(buf.slice(0))
    let sum = 0; let n = 0
    for (let ch = 0; ch < a.numberOfChannels; ch++) { const d = a.getChannelData(ch); for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; n++ } }
    c.close()
    return { bytes: buf.byteLength, seconds: a.duration, rms: Math.sqrt(sum / n), mime: r.blob.type }
  })
}
async function record(ms) {
  await S('s.onRecording(true)')
  await sleep(ms)
  await S('s.onRecording(false)')
  await page.waitForFunction(() => window.__spike.recording, null, { timeout: 10000 })
  return decodeRms()
}
// music stopped, voice only
await S('s.setPlaying(false)'); await sleep(800)
const recVoice = await record(4000)
// music only: mic off
await S('s.voice.disable()')
await S('s.setPlaying(true)'); await sleep(1500)
const recMusic = await record(4000)
// both, ten seconds
await S('s.micOn()'); await page.waitForFunction(() => window.__spike.voice.state.status === 'on')
await S('s.confirmHeadphones()'); await sleep(500)
const recBoth = await record(10000)
ok('8 recording non-empty, voice + tracks', recVoice.bytes > 2000 && recVoice.rms > 0.002 && recMusic.rms > 0.002 && recBoth.bytes > 20000 && recBoth.seconds > 9 && recBoth.rms > 0.002, { voiceOnly: recVoice, musicOnly: recMusic, both: recBoth })
const dl = await ev(() => document.querySelector('[data-testid=download]')?.getAttribute('download'))
report.notes.downloadName = dl

// ---- 9. gated voice experiment: only vox plays (others muted), monitor Off, measure music-only master
await S('s.onMonitor("off")')
for (const id of ['acid', 'kick', 'hats']) await page.click(`[data-testid=mute-${id}]`)
await page.click('[data-testid=vox]')
await sleep(3500)
let gateMax = 0
for (let i = 0; i < 120; i++) { gateMax = Math.max(gateMax, await rmsMusic()); await sleep(25) }
const stats = await S('({ ...s.micStats, evals: s.evals, errors: s.errors })')
// mic off: the sound should be silently skipped
await S('s.voice.disable()'); await sleep(1500)
let gateOffMax = 0
for (let i = 0; i < 60; i++) { gateOffMax = Math.max(gateOffMax, await rmsMusic()); await sleep(25) }
const stats2 = await S('({ ...s.micStats })')
report.notes.gated = { gateMax, gateOffMax, statsOn: stats, statsOff: stats2, codeVox: (await S('s.printed.code')).split('\n').filter((l) => l.startsWith('vox')) }
ok('9 gated voice s("mic") through Strudel', stats.events > 0 && gateMax > 0.001 && gateOffMax < gateMax / 5 && stats.errors.length === 0, report.notes.gated)

report.notes.latency = await S('s.engine.audioContext ? ({ base: s.engine.audioContext.baseLatency, out: s.engine.audioContext.outputLatency, sampleRate: s.engine.audioContext.sampleRate }) : null')
ok('console clean', report.consoleErrors.length === 0 && report.pageErrors.length === 0 && report.foreignRequests.length === 0, { console: report.consoleErrors, page: report.pageErrors, foreign: report.foreignRequests })

console.log(JSON.stringify(report, null, 1))
await browser.close()
process.exit(Object.values(report.checks).every((c) => c.pass) ? 0 : 1)
