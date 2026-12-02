// Self-test page for the printer (A6). window.__a6.run() boots the real engine and evaluates every golden file
// (test/golden/*.strudel) without starting playback, then queries two cycles of each pattern so lazy errors (an
// unknown control, a bad mini-notation string) surface too. Evaluation errors arrive through the repl's onEvalError.
import { boot } from '../../../src/engine/boot.js'

const files = import.meta.glob('../../golden/*.strudel', { query: '?raw', import: 'default', eager: true })
const goldens = Object.fromEntries(Object.entries(files).map(([path, code]) => [path.replace(/^.*\//, '').replace(/\.strudel$/, ''), code]))

async function run() {
  const errors = []
  const engine = await boot({ hooks: { onEvalError: (e) => errors.push(String(e?.message ?? e)) } })
  const results = []
  for (const [name, code] of Object.entries(goldens)) {
    errors.length = 0
    let pattern
    let haps = 0
    try {
      pattern = await engine.evaluate(code, false)
      if (pattern) haps = pattern.queryArc(0, 2).length
    } catch (e) {
      errors.push(String(e?.message ?? e))
    }
    const state = engine.repl.state
    const sliders = (state.widgets ?? []).filter((w) => w.type === 'slider').length
    results.push({
      name,
      errors: [...errors],
      evaluated: !!pattern,
      haps,
      sliders,
      expectedSliders: (code.match(/slider\(/g) ?? []).length
    })
  }
  return results
}

window.__a6 = { goldens, run }
