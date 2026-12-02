// P1 spike: boot real Strudel, play a trance program as a string, tap the master for a level, and move a live
// slider without re-evaluating. Exposes window.__narsil for the headless check.
import { boot } from '../src/engine/boot.js'
import { setLive } from '../src/engine/live.js'

const PROGRAM = `setcpm(140/4)
kick: s("sine*4").note("g1").decay(.22).sustain(0).gain(1.2).orbit(1)
acid: n("<0 4 0 9 7>*16".sub(7)).scale("g2:minor").s("supersaw")
  .lpf(300).lpenv(slider(4, 0, 9)).lpdecay(.12).lpq(8)
  .delay(.4).delaytime(.1875).delayfeedback(.4).gain(.5).orbit(2)
hats: s("white*8").hpf(8000).decay(.04).sustain(0).gain(.35).orbit(3)`

const log = (m) => { document.getElementById('log').textContent += m + '\n' }
let engine = null
let sliderId = null
let analyser = null
const state = { evals: 0, errors: [] }

async function play() {
  if (!engine) {
    engine = await boot({
      hooks: {
        afterEval: ({ meta }) => {
          state.evals++
          const s = (meta?.widgets || []).find((w) => w.type === 'slider')
          sliderId = s ? `slider_${s.from}` : null
        },
        onEvalError: (e) => state.errors.push(String(e))
      }
    })
    analyser = engine.audioContext.createAnalyser()
    analyser.fftSize = 2048
    engine.master().connect(analyser)
    log('booted, sample rate ' + engine.audioContext.sampleRate)
  }
  await engine.evaluate(PROGRAM, true)
  log(`playing; evals=${state.evals}; slider=${sliderId}`)
}

function rms() {
  if (!analyser) return 0
  const b = new Float32Array(analyser.fftSize)
  analyser.getFloatTimeDomainData(b)
  return Math.sqrt(b.reduce((s, x) => s + x * x, 0) / b.length)
}

// Share of spectral energy above 2 kHz: the filter envelope depth should move it.
function bright() {
  if (!analyser) return 0
  const f = new Float32Array(analyser.frequencyBinCount)
  analyser.getFloatFrequencyData(f)
  const hz = engine.audioContext.sampleRate / 2 / f.length
  let hi = 0, all = 0
  // 600 Hz to 5 kHz: where the acid filter opens; below is the kick, above are the hats.
  f.forEach((db, i) => { const e = 10 ** (db / 10); if (i * hz < 7000) all += e; if (i * hz > 600 && i * hz < 5000) hi += e })
  return all ? hi / all : 0
}

document.getElementById('play').addEventListener('click', play)
document.getElementById('stop').addEventListener('click', () => engine?.stop())
document.getElementById('depth').addEventListener('input', (e) => {
  if (sliderId) setLive(sliderId, Number(e.target.value))
})

// lpenv values of the acid events in the next cycle, read straight from the running pattern.
const peek = () => engine.repl.state.pattern.queryArc(0, 1).map((h) => h.value.lpenv).filter((v) => v !== undefined).slice(0, 3)

window.__narsil = { state, rms, bright, peek, get sliderId() { return sliderId }, setLive: (v) => setLive(sliderId, v), play }
