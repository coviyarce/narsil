// B1 headless acceptance check. Run in a throwaway Playwright pod:
//   npx vite build --config test/pages/b1/vite.config.mjs && scripts/check-pod.sh test/pages/b1/b1-check.mjs narsil-b1-ci
// Prints one JSON report; exit code 1 when a check fails.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://localhost:4180'
const report = { checks: {}, notes: {}, consoleErrors: [], pageErrors: [] }
const ok = (name, pass, evidence) => { report.checks[name] = { pass: !!pass, evidence } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
})
const context = await browser.newContext({ viewport: { width: 1000, height: 700 } })
await context.grantPermissions(['microphone'], { origin: BASE }).catch(() => {})
await context.addInitScript(() => {
  // count the streams the engine opens and the devicechange listeners it adds and removes
  window.__streams = []
  window.__dc = { add: 0, remove: 0 }
  const md = navigator.mediaDevices
  const gum = md.getUserMedia.bind(md)
  md.getUserMedia = async (c) => { const s = await gum(c); window.__streams.push(s); return s }
  const add = md.addEventListener.bind(md)
  const rem = md.removeEventListener.bind(md)
  md.addEventListener = (t, ...a) => { if (t === 'devicechange') window.__dc.add++; return add(t, ...a) }
  md.removeEventListener = (t, ...a) => { if (t === 'devicechange') window.__dc.remove++; return rem(t, ...a) }
})
const page = await context.newPage()
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text()) })
page.on('pageerror', (e) => report.pageErrors.push(String(e)))
await page.goto(`${BASE}/test/pages/b1/index.html`)
await page.waitForFunction(() => window.__b1)

const run = (fn, arg) => page.evaluate(fn, arg)
const rmsMax = async (ms, step = 50) => {
  let max = 0
  for (let t = 0; t < ms; t += step) { max = Math.max(max, await run(() => window.__b1.masterRms())); await sleep(step) }
  return max
}

try {
  // ---- boot, structure ----
  await run(() => window.__b1.engine.boot())
  const topo = await run(() => {
    const d = window.__b1.engine.debug
    return {
      booted: window.__b1.engine.booted,
      maxChannelCount: d.ctx.destination.maxChannelCount,
      mixBus: { n: d.bus.mixBus.channelCount, mode: d.bus.mixBus.channelCountMode, interp: d.bus.mixBus.channelInterpretation },
      monitorOut: { n: d.bus.monitorOutput.channelCount, mode: d.bus.monitorOutput.channelCountMode },
      hasMicSound: window.__b1.hasMicSound()
    }
  })
  report.notes.topology = topo
  ok('item1 mixBus stereo/explicit/discrete, monitor stage explicit stereo',
    topo.booted && topo.mixBus.n === 2 && topo.mixBus.mode === 'explicit' && topo.mixBus.interp === 'discrete' && topo.monitorOut.n === 2 && topo.monitorOut.mode === 'explicit' && topo.hasMicSound, topo)

  // ---- 1. play, non-silent ----
  const r0 = await run(async () => {
    const e = window.__b1.engine
    const r = await e.evaluate(window.__b1.programs.music(), false)
    return { r, playingAfterEval: e.playing, evals: e.debug.evals }
  })
  ok('evaluate(printed,false) while stopped does not start', r0.r.ok && !r0.playingAfterEval, r0)
  await run(() => window.__b1.engine.play())
  const peak = await rmsMax(2500)
  ok('1 non-silent after play', peak > 0.02, { masterRmsMax: peak })

  // ---- marks and playheads ----
  let marks = []
  let heads = null
  for (let i = 0; i < 40; i++) {
    const m = await run(() => ({ marks: window.__b1.engine.playingMarks(), heads: window.__b1.engine.playheads() }))
    if (m.marks.length > marks.length) marks = m.marks
    heads = m.heads
    await sleep(25)
  }
  const seenSteps = new Set()
  for (let i = 0; i < 60; i++) { const h = await run(() => window.__b1.engine.playheads()); seenSteps.add(h.kick); await sleep(40) }
  report.notes.marks = marks.slice(0, 4)
  ok('playingMarks map to node ids', marks.length > 0 && marks.every((m) => ['kick.src', 'acid.src'].includes(m.nodeId) && m.span.to > m.span.from), { n: marks.length, ids: [...new Set(marks.map((m) => m.nodeId))] })
  ok('playheads 0..15 per track while playing', heads && 'kick' in heads && 'acid' in heads && [...seenSteps].every((s) => s >= 0 && s <= 15) && seenSteps.size > 4, { heads, distinctSteps: seenSteps.size })

  // ---- 2. setLive: zero evaluations, value read from the running pattern ----
  const live = await run(async () => {
    const e = window.__b1.engine
    const peek = () => e.debug.repl.state.pattern.queryArc(0, 1).map((h) => h.value.lpenv).filter((v) => v !== undefined)[0]
    const evals0 = e.debug.evals
    const before = peek()
    const r9 = e.setLive('acid.filter', 'lpenv', 9)
    const after9 = peek()
    const r0 = e.setLive('acid.filter', 'lpenv', 0)
    const after0 = peek()
    const unknown = e.setLive('nope', 'lpenv', 1)
    return { evals0, evals1: e.debug.evals, before, r9, after9, r0, after0, unknown, sliderCount: e.debug.snapshot.sliderCount }
  })
  ok('2 setLive: zero evals, queryArc value follows', live.evals0 === live.evals1 && live.before === 4 && live.after9 === 9 && live.after0 === 0 && live.r9 && !live.unknown, live)

  // ---- tempo without evaluation ----
  const tempo = await run(() => {
    const e = window.__b1.engine
    const evals0 = e.debug.evals
    e.setTempo(120)
    const cps120 = e.debug.repl.scheduler.cps
    return { evals0, evals1: e.debug.evals, cps120 }
  })
  await sleep(400)
  const echoDelay = await run(() => window.__b1.engine.debug.voice.graph.echo.delayTime.value)
  ok('setTempo: setCps, no evaluation, voice echo follows (3/16 cycle)', tempo.evals0 === tempo.evals1 && Math.abs(tempo.cps120 - 0.5) < 1e-9 && Math.abs(echoDelay - 0.375) < 0.01, { ...tempo, echoDelay })
  await run(() => window.__b1.engine.setTempo(140))

  // ---- 5. atNextCycle: visual callbacks, in HEARD time ----
  const trials = []
  for (let i = 0; i < 10; i++) {
    await sleep(120 + Math.floor(Math.random() * 300))
    trials.push(await run(() => new Promise((resolve) => {
      const e = window.__b1.engine
      e.atNextCycle(() => {
        const d = e.debug
        resolve({ leadMs: (d.lastBoundary.heard - d.ctx.currentTime) * 1000 })
      }, { visual: true })
    })))
  }
  const leads = trials.map((t) => t.leadMs)
  report.notes.visualLeadsMs = leads.map((x) => +x.toFixed(1))
  ok('5a atNextCycle(visual) fires within 60 ms of 50 ms before the HEARD boundary', leads.every((l) => Math.abs(l - 50) <= 60 && l > 0), { minMs: +Math.min(...leads).toFixed(1), maxMs: +Math.max(...leads).toFixed(1), trials: leads.length })

  // ---- 5b. atNextCycle swap: the new pattern is HEARD on the boundary (AudioWorklet onset, graph time) ----
  await run(() => window.__b1.startOnset())
  await run(async () => { await window.__b1.engine.evaluate(window.__b1.programs.quiet(), true) })
  await sleep(600)
  const swaps = []
  for (let i = 0; i < 6; i++) {
    await sleep(100 + Math.floor(Math.random() * 700))
    swaps.push(await run(async () => {
      const b = window.__b1
      const e = b.engine
      const wait = b.waitOnset(4000)
      e.atNextCycle(() => { e.evaluate(b.programs.click(), true) })
      const t = await wait
      const lb = e.debug.lastBoundary
      const out = e.debug.ctx.outputLatency || 0
      const expected = lb.heard - out // graph time at which the boundary's events are rendered
      const firedLeadMs = (lb.heard - lb.firedAt) * 1000
      // back to the silent program, immediately, and let the tail die
      await e.evaluate(b.programs.quiet(), true)
      await new Promise((r) => setTimeout(r, 400))
      return { onsetErrMs: t === null ? null : (t - expected) * 1000, firedLeadMs }
    }))
  }
  const errsMs = swaps.map((x) => x.onsetErrMs)
  report.notes.swapOnsetErrorMs = errsMs.map((x) => (x === null ? null : +x.toFixed(2)))
  report.notes.swapFiredLeadMs = swaps.map((x) => +x.firedLeadMs.toFixed(0))
  ok('5b atNextCycle swap: new pattern onset within 20 ms of the heard boundary (and never before it)', errsMs.every((x) => x !== null && x > -5 && x < 20), { errsMs: report.notes.swapOnsetErrorMs, firedLeadMs: report.notes.swapFiredLeadMs })
  await run(async () => { await window.__b1.engine.evaluate(window.__b1.programs.music(), true) })
  await sleep(500)

  // ---- 4. error keeps the old pattern ----
  const errs = {}
  for (const name of ['syntaxError', 'runtimeError', 'miniError', 'lazyError']) {
    errs[name] = await run(async (n) => {
      const e = window.__b1.engine
      const evals0 = e.debug.evals
      const r = await e.evaluate(window.__b1.programs[n](), true)
      const haps = e.debug.repl.state.pattern.queryArc(0, 1).filter((h) => h.hasOnset()).length
      return { r, playing: e.playing, evalsDelta: e.debug.evals - evals0, haps, cps: e.debug.repl.scheduler.cps }
    }, name)
  }
  const stillRms = await rmsMax(1200)
  report.notes.errors = errs
  ok('4 error keeps the old pattern playing, returns ok:false', Object.values(errs).every((x) => !x.r.ok && x.playing && x.evalsDelta === 0 && x.haps > 0 && Math.abs(x.cps - 140 / 240) < 1e-9) && stillRms > 0.02, { stillRms, errs })
  ok('4 error mapped to a node id (syntax, runtime, mini, error that only throws when queried)', errs.syntaxError.r.error.nodeId === 'acid.chain' && errs.runtimeError.r.error.nodeId === 'acid.bad' && errs.miniError.r.error.nodeId === 'acid.src' && errs.lazyError.r.error.nodeId === 'lazy.bad', {
    syntax: errs.syntaxError.r.error, runtime: errs.runtimeError.r.error, mini: errs.miniError.r.error, lazy: errs.lazyError.r.error
  })

  // ---- 3. stop + evaluate must not start ----
  const stopped = await run(async () => {
    const e = window.__b1.engine
    e.stop()
    const heads = e.playheads()
    const evals0 = e.debug.evals
    const r1 = await e.evaluate(window.__b1.programs.pad(1), false)
    const r2 = await e.evaluate(window.__b1.programs.pad(2), false)
    return { r1, r2, playing: e.playing, started: e.debug.repl.scheduler.started, evals: e.debug.evals - evals0, heads }
  })
  await sleep(1500)
  const quiet = await rmsMax(600)
  ok('3 stop then evaluate(printed,false) does not start', stopped.r1.ok && stopped.r2.ok && !stopped.playing && !stopped.started && stopped.evals === 2 && quiet < 1e-3 && Object.values(stopped.heads).every((h) => h === -1), { ...stopped, masterRmsAfter: quiet })

  // ---- 6. mic while stopped ----
  const mic = await run(async () => {
    const e = window.__b1.engine
    const r = await e.enableMic()
    return { r, playing: e.playing, state: e.voiceState(), inputs: await e.inputs(), outputs: await e.outputs() }
  })
  const levels = []
  for (let i = 0; i < 60; i++) { levels.push(await run(() => window.__b1.engine.voiceLevel())); await sleep(50) }
  const fin = levels.filter(Number.isFinite)
  report.notes.mic = { status: mic.state.status, inputs: mic.inputs.map((d) => d.label), outputs: mic.outputs.map((d) => d.label) }
  ok('6 mic level moves while stopped', mic.r.ok && !mic.playing && fin.length > 2 && Math.max(...fin) > -30 && levels.some((l) => l === -Infinity || l < -60), // the fake device beeps: silence between full-scale beeps
    { maxDb: +Math.max(...fin).toFixed(1), silentReadings: levels.length - fin.length, beepReadings: fin.length, of: levels.length })
  ok('inputs/outputs listed as {id,label}', mic.inputs.length > 0 && mic.inputs.every((d) => 'id' in d && d.label) && mic.outputs.length > 0, { inputs: mic.inputs.length, outputs: mic.outputs.length })

  // ---- monitor Full only after the headphone acknowledgement (item 6), measured on the gain nodes ----
  const mon = await run(async () => {
    const e = window.__b1.engine
    e.setVoiceMode('full')
    await new Promise((r) => setTimeout(r, 250))
    const before = { state: e.voiceState(), gains: window.__b1.monitorGains() }
    e.acknowledgeHeadphones()
    await new Promise((r) => setTimeout(r, 250))
    const after = { state: e.voiceState(), gains: window.__b1.monitorGains() }
    e.setVoiceMode('wet')
    await new Promise((r) => setTimeout(r, 250))
    const wet = window.__b1.monitorGains()
    e.setVoiceMode('full')
    await new Promise((r) => setTimeout(r, 250))
    return { before: { mode: before.state.mode, acked: before.state.headphonesAcknowledged, gains: before.gains }, after: { mode: after.state.mode, acked: after.state.headphonesAcknowledged, gains: after.gains }, wet }
  })
  ok('item6 Full is Off (gain 0) until acknowledgeHeadphones(), then dry+wet gain 1; Wet = wet only', mon.before.mode === 'off' && !mon.before.acked && mon.before.gains.dry < 0.01 && mon.before.gains.wet < 0.01 && mon.after.mode === 'full' && mon.after.acked && Math.abs(mon.after.gains.dry - 1) < 0.02 && Math.abs(mon.after.gains.wet - 1) < 0.02 && mon.wet.dry < 0.01 && Math.abs(mon.wet.wet - 1) < 0.02, mon)

  // ---- item 2/4: stale streams and ended tracks ----
  const stale = await run(async () => {
    const e = window.__b1.engine
    const ins = await e.inputs()
    // three input changes in flight at once: only the last may stay open
    const ids = [ins[0]?.id, ins[1]?.id, ins[2]?.id ?? ins[0]?.id]
    await Promise.all(ids.map((id) => e.setInput(id)))
    return { requested: ids.length, live: window.__b1.liveTracks(), opened: window.__streams.length }
  })
  ok('item2 racing setInput leaves exactly one live track', stale.live === 1, stale)
  const ended = await run(async () => {
    const e = window.__b1.engine
    const live = window.__streams.flatMap((s) => s.getAudioTracks()).filter((t) => t.readyState === 'live')
    live[0].stop()
    live[0].dispatchEvent(new Event('ended'))
    await new Promise((r) => setTimeout(r, 800))
    return { live: window.__b1.liveTracks(), status: e.voiceState().status, message: e.voiceState().message, level: e.voiceLevel() }
  })
  ok('item4 ended track falls back to the default input', ended.live === 1 && ended.status === 'on', ended)

  // ---- item 5: time-based guard (loud, then narrow-band tone) ----
  const guard1 = await run(async () => {
    const e = window.__b1.engine
    e.setVoiceMode('full')
    const m0 = e.voiceState().mode
    const stopInject = window.__b1.inject(1000, 1.0)
    const t0 = performance.now()
    let tripped = -1
    while (performance.now() - t0 < 2500) { if (e.voiceState().mode === 'off') { tripped = performance.now() - t0; break }; await new Promise((r) => setTimeout(r, 20)) }
    stopInject()
    return { m0, tripped, message: e.voiceState().message }
  })
  ok('item5 loud guard drops the monitor to Off in about 500 ms', guard1.m0 === 'full' && guard1.tripped > 400 && guard1.tripped < 1500, guard1)
  const guard2 = await run(async () => {
    const e = window.__b1.engine
    e.setVoiceMode('full')
    const m0 = e.voiceState().mode
    // feedback: one pitch, level rising 20 dB over 3 s (the fake mic's beeps interrupt it now and then)
    const stopInject = window.__b1.ramp(1500, 0.03, 0.3, 3)
    const t0 = performance.now()
    let tripped = -1
    while (performance.now() - t0 < 6000) { if (e.voiceState().mode === 'off') { tripped = performance.now() - t0; break }; await new Promise((r) => setTimeout(r, 20)) }
    stopInject()
    return { m0, tripped, message: e.voiceState().message }
  })
  ok('item5 a pure tone at a fixed pitch with rising level trips the guard', guard2.m0 === 'full' && guard2.tripped > 1000 && guard2.tripped < 5500 && /tone/.test(guard2.message), guard2)
  const guard3 = await run(async () => {
    const e = window.__b1.engine
    e.setVoiceMode('full')
    const m0 = e.voiceState().mode
    const stopInject = window.__b1.sung(440, 0.2) // harmonics with vibrato, steady level
    const t0 = performance.now()
    let tripped = -1
    while (performance.now() - t0 < 8000) { if (e.voiceState().mode === 'off') { tripped = performance.now() - t0; break }; await new Promise((r) => setTimeout(r, 20)) }
    stopInject()
    return { m0, tripped, modeAfter: e.voiceState().mode }
  })
  ok('item5 a sustained sung note (harmonics, vibrato) does NOT trip the guard in 8 s', guard3.m0 === 'full' && guard3.tripped === -1 && guard3.modeAfter === 'full', guard3)
  const guard4 = await run(async () => {
    const e = window.__b1.engine
    e.setVoiceMode('full')
    const stopInject = window.__b1.inject(1500, 0.3) // a held steady tone: level does not rise
    const t0 = performance.now()
    let tripped = -1
    while (performance.now() - t0 < 5000) { if (e.voiceState().mode === 'off') { tripped = performance.now() - t0; break }; await new Promise((r) => setTimeout(r, 20)) }
    stopInject()
    return { tripped, modeAfter: e.voiceState().mode }
  })
  ok('item5 a steady held tone (level not rising) does not trip the tone path', guard4.tripped === -1, guard4)

  // ---- 8. recording ----
  // voice only: music stopped, mic on, monitor off
  const rec = {}
  const take = async (label, secs) => {
    await run(() => window.__b1.engine.startRecording())
    await sleep(secs * 1000)
    const info = await run(async () => {
      const b = await window.__b1.engine.stopRecording()
      const a = await window.__b1.blobRms(b)
      return { size: b.size, type: b.type, ext: window.__b1.engine.recordingExtension(), ...a }
    })
    rec[label] = info
  }
  await run(() => { window.__b1.engine.setVoiceMode('off') })
  await take('voiceOnly', 4)
  await run(() => window.__b1.engine.disableMic())
  await run(async () => { await window.__b1.engine.evaluate(window.__b1.programs.music(), false); await window.__b1.engine.play() })
  await sleep(800)
  await take('musicOnly', 4)
  await run(async () => { await window.__b1.engine.enableMic() })
  await sleep(300)
  await take('mix', 6)
  report.notes.recordings = rec
  const need = Math.max(rec.voiceOnly.rms, rec.musicOnly.rms) * 0.8
  ok('8 recording Blob non-empty (webm/opus)', Object.values(rec).every((r) => r.size > 2000 && r.seconds > 3) && rec.mix.ext === 'webm', rec)
  ok('8 mix RMS > 0.8 * max(voice-only, music-only)', rec.mix.rms > need, { mix: rec.mix.rms, voiceOnly: rec.voiceOnly.rms, musicOnly: rec.musicOnly.rms, need })
  await run(() => window.__b1.engine.stop())

  // ---- 7: echo and space tails (mic off so only the injected burst is heard) ----
  await run(() => window.__b1.engine.disableMic())
  const tails = await run(async () => {
    const e = window.__b1.engine
    e.setVoice('echo', 0.6)
    e.setVoice('space', 0.5)
    e.setTempo(120)
    await new Promise((r) => setTimeout(r, 300))
    const rig = window.__b1.tailRig()
    const base = Math.max(rig.echo(), rig.space())
    rig.burst()
    const t0 = rig.now()
    let echoTail = 0
    let spaceTail = 0
    let echoRepeat = 0
    while (rig.now() - t0 < 2.4) {
      const dt = rig.now() - t0
      if (dt > 0.12) { echoTail = Math.max(echoTail, rig.echo()); spaceTail = Math.max(spaceTail, rig.space()) }
      if (dt > 0.3 && dt < 0.5) echoRepeat = Math.max(echoRepeat, rig.echo())
      await new Promise((r) => setTimeout(r, 8))
    }
    return { base, echoTail, spaceTail, echoRepeat }
  })
  ok('7 echoWet and spaceWet carry a tail after the dry burst ends', tails.echoTail > 0.01 && tails.spaceTail > 0.003 && tails.base < 1e-4, tails)

  // ---- 9. gap probe on re-evaluation ----
  await run(async () => {
    const e = window.__b1.engine
    e.setTempo(140)
    await e.evaluate(window.__b1.programs.pad(0), false)
    await e.play()
    await window.__b1.startProbe()
  })
  await sleep(2500)
  await run(() => window.__b1.probe('reset'))
  await sleep(3000)
  const baseline = await run(() => window.__b1.probe('read'))
  await run(() => window.__b1.probe('reset'))
  const edits = []
  for (let n = 1; n <= 8; n++) {
    edits.push(await run((i) => window.__b1.engine.evaluate(window.__b1.programs.pad(i), true), n))
    await sleep(700)
  }
  await sleep(500)
  const afterEdits = await run(() => window.__b1.probe('read'))
  const ms = (f, sr) => (f / sr) * 1000
  report.notes.gap = { baselineLongestMs: ms(baseline.max, baseline.sr), editsLongestMs: ms(afterEdits.max, afterEdits.sr), runsOver5ms: afterEdits.over, seconds: afterEdits.frames / afterEdits.sr, editsOk: edits.every((x) => x.ok) }
  ok('9 no gap > 5 ms across 8 re-evaluations while playing', edits.every((x) => x.ok) && ms(baseline.max, baseline.sr) < 5 && afterEdits.over === 0 && ms(afterEdits.max, afterEdits.sr) < 5, report.notes.gap)
  await run(() => window.__b1.engine.stop())

  // ---- audition cleans up after itself ----
  const aud = await run(async () => {
    const b = window.__b1
    const e = b.engine
    const keysBefore = b.sliderKeys().length
    await e.audition(b.programs.audition(), 1)
    await new Promise((r) => setTimeout(r, 600))
    const rms = b.masterRms()
    const during = b.sliderKeys().length
    await new Promise((r) => setTimeout(r, 1800)) // the bar ends (about 1.7 s at 140 bpm)
    return { rms, playing: e.playing, keysBefore, during, after: b.sliderKeys().length }
  })
  ok('audition plays on its own, main transport untouched, slider ids removed afterwards', aud.rms > 0.005 && !aud.playing && aud.during > aud.keysBefore && aud.after === aud.keysBefore, aud)
  const timeBack = await run(async () => {
    const b = window.__b1
    const e = b.engine
    await e.evaluate(b.programs.music(), false)
    await e.play()
    await new Promise((r) => setTimeout(r, 700))
    await e.audition(b.programs.audition(), 1)
    await new Promise((r) => setTimeout(r, 300))
    const d = Math.abs(b.strudelTime() - e.debug.repl.scheduler.now())
    e.stop()
    return { timeDiffCycles: d }
  })
  ok('audition gives the time source back to the main repl', timeBack.timeDiffCycles < 0.05, timeBack)

  // ---- marks across a re-evaluation, in DISPLAY coordinates ----
  const across = await run(async () => {
    const b = window.__b1
    const e = b.engine
    const music = b.programs.music()
    await e.evaluate(music, false)
    await e.play()
    await new Promise((r) => setTimeout(r, 600))
    let display = music.code
    const bad = []
    let sampled = 0
    const sample = () => {
      for (const m of e.playingMarks()) {
        sampled++
        const text = display.slice(m.span.from, m.span.to)
        const okText = m.nodeId === 'kick.src' ? /^(sine|4)$/.test(text) : /^\d+$/.test(text)
        if (!okText) bad.push({ nodeId: m.nodeId, text })
      }
    }
    const run = async (ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { sample(); await new Promise((r) => setTimeout(r, 15)) } }
    await run(800)
    // 1. the screen text is reprinted with a comment in front (as after a live number grew): setDisplay
    const shifted = b.programs.shift(music, '// reprinted, longer text\n')
    display = shifted.code
    e.setDisplay(shifted)
    await run(800)
    // 2. a real re-evaluation to that text while playing
    const r = await e.evaluate(shifted, true)
    await run(1500)
    // 3. the evaluated pattern text changes behind the screen's back: marks of that pattern are dropped
    const changed = { code: shifted.code.replace('"sine*4"', '"sine*8"'), spans: shifted.spans.map((x) => ({ ...x, to: x.nodeId === 'kick.src' ? x.to + 0 : x.to })) }
    e.setDisplay(changed)
    const dropped = e.playingMarks().filter((m) => m.nodeId === 'kick.src').length
    e.stop()
    return { ok: r.ok, sampled, bad: bad.slice(0, 5), badCount: bad.length, droppedWhenTextChanged: dropped }
  })
  ok('marks stay on the right tokens (display coordinates) across setDisplay and a re-evaluation; dropped when the text changed', across.ok && across.sampled > 20 && across.badCount === 0 && across.droppedWhenTextChanged === 0, across)

  // ---- gated voice: s("mic") plays and its gates are torn down ----
  const gate = await run(async () => {
    const b = window.__b1
    const e = b.engine
    await e.enableMic()
    e.setVoiceMode('off')
    await e.evaluate(b.programs.gate(), false)
    await e.play()
    let peak = 0
    for (let i = 0; i < 60; i++) { peak = Math.max(peak, b.masterRms()); await new Promise((r) => setTimeout(r, 50)) }
    const during = { events: e.debug.micStats.events, open: e.debug.micStats.open }
    e.stop()
    await new Promise((r) => setTimeout(r, 1200))
    return { peak, during, after: { events: e.debug.micStats.events, open: e.debug.micStats.open, errors: e.debug.micStats.errors.length, skipped: e.debug.micStats.skipped } }
  })
  ok('s("mic") gate: events played, 0 gates left open after stop, 0 errors', gate.after.events >= 4 && gate.after.open === 0 && gate.after.errors === 0 && gate.peak > 0.005, gate)

  // ---- dispose ----
  const disp = await run(async () => {
    const e = window.__b1.engine
    await e.enableMic()
    const liveBefore = window.__b1.liveTracks()
    e.dispose()
    return { liveBefore, liveAfter: window.__b1.liveTracks(), dc: window.__dc, mic: window.__b1.hasMicSound(), recording: e.recording }
  })
  ok('dispose: tracks stopped, devicechange listeners balanced, mic sound unregistered', disp.liveBefore === 1 && disp.liveAfter === 0 && disp.dc.add === disp.dc.remove && !disp.mic, disp)
} catch (e) {
  report.fatal = String(e?.stack || e)
}

// Strudel logs every failed evaluation with console.error: the three deliberate bad programs above are expected.
const expected = report.consoleErrors.filter((m) => /^(SyntaxError: Unexpected token|TypeError: s\(\.\.\.\)\.nosuchfn|Error: \[mini\] parse error|Error: boom lazily)/.test(m))
const unexpected = report.consoleErrors.filter((m) => !expected.includes(m))
ok('console clean (only the 4 deliberate evaluation errors)', expected.length === 4 && unexpected.length === 0 && report.pageErrors.length === 0, { expected: expected.length, unexpected, pageErrors: report.pageErrors })
await browser.close()
const failed = Object.entries(report.checks).filter(([, v]) => !v.pass).map(([k]) => k)
report.summary = { total: Object.keys(report.checks).length, failed }
console.log(JSON.stringify(report, null, 1))
process.exit(failed.length || report.fatal ? 1 : 0)
