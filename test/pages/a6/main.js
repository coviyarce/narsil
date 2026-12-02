// Self-test page for the printer (A6). window.__a6.run() boots the real engine and, for every golden program,
// prints it, evaluates the text without starting playback, queries two cycles so lazy errors surface, then checks the
// printer against what the transpiler reported (the engine snapshot, PLAN 3.7):
//   - no widget (slider) that no printed property span contains,
//   - every printed live (nodeId, prop) has a slider id,
//   - every mini-notation location starts inside a printed pattern span.
// Evaluation errors arrive through the repl's onEvalError.
import { boot } from '../../../src/engine/boot.js'
import { print } from '../../../src/core/print/index.js'
import { goldens as programs, manifest } from '../../golden/programs.js'
import { createSnapshot } from './snapshot.vendor.js' // swap for src/engine/snapshot.js once B1 is on main

const files = import.meta.glob('../../golden/*.strudel', { query: '?raw', import: 'default', eager: true })
const goldens = Object.fromEntries(Object.entries(files).map(([path, code]) => [path.replace(/^.*\//, '').replace(/\.strudel$/, ''), code]))

async function run() {
  const errors = []
  let meta
  const engine = await boot({
    hooks: {
      onEvalError: (e) => errors.push(String(e?.message ?? e)),
      afterEval: (e) => { meta = e.meta }
    }
  })
  const results = []
  for (const [name, g] of Object.entries(programs)) {
    errors.length = 0
    meta = undefined
    const printed = print(g.build(), manifest, g.mode)
    const r = { name, errors: [], evaluated: false, haps: 0, matchesFile: printed.code === goldens[name] }
    try {
      const pattern = await engine.evaluate(printed.code, false)
      r.evaluated = !!pattern
      if (pattern) r.haps = pattern.queryArc(0, 2).length
    } catch (e) {
      errors.push(String(e?.message ?? e))
    }
    r.errors = [...errors]
    const snap = createSnapshot(printed, 1).attach(meta)
    const live = printed.spans.filter((s) => s.kind === 'function' && s.prop && printed.code.slice(s.from, s.to) === 'slider')
    r.liveProps = live.length
    r.missingSliderIds = live.filter((s) => !snap.sliderId(s.nodeId, s.prop)).map((s) => `${s.nodeId}.${s.prop}`)
    r.unmatchedWidgets = snap.unmatchedWidgets
    r.sliders = snap.sliderCount
    r.miniLocations = snap.miniLocations.length
    r.unmappedMini = snap.miniLocations.filter(([start]) => !snap.patternAt(start)).map(([start]) => start)
    r.expectedSliders = (printed.code.match(/slider\(/g) ?? []).length
    results.push(r)
  }
  return results
}

window.__a6 = { goldens, run }
