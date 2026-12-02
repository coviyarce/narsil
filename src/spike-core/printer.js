// THROWAWAY (Phase 0 spike): print the spike tree to Strudel code. Each module is ONE contiguous span; every
// property has its own span; pattern strings and live numbers get their own spans too (PLAN.md 3.6).
// Returns { code, spans, sliders } where spans are { from, to, nodeId, prop?, kind } and sliders map
// (nodeId, prop) to the offset of the slider's first argument, which is also the id the transpiler gives it
// (slider_<offset>).
import seed from '../core/manifest/seed.json'

const docs = new Map(seed.entries.map((e) => [e.name, e]))

// Compact number: .12 not 0.12.
export const fmt = (v) => String(v).replace(/^(-?)0\./, '$1.')

export function printProgram(program) {
  let code = ''
  const spans = []
  const sliders = []
  const emit = (text) => { code += text }
  const mark = (from, nodeId, kind, prop) => spans.push({ from, to: code.length, nodeId, prop, kind })

  emit(`setcpm(${program.tempo}/4)\n`)

  for (const track of program.tracks) {
    const trackFrom = code.length
    emit(`${track.muted ? '_' : ''}${track.label}:`)
    mark(trackFrom, track.id, 'label')
    let first = true
    for (const mod of track.modules) {
      emit(first ? ' ' : '\n  ')
      const modFrom = code.length
      for (const p of mod.props) {
        const entry = docs.get(p.name)
        if (!entry || !entry.documented) throw new Error(`property ${p.name} is not a documented Strudel name`)
        const pFrom = code.length
        emit(`${p.head ? '' : '.'}${p.name}(`)
        const vFrom = code.length
        if (p.kind === 'pattern') emit(`"${p.value}"${p.inside || ''}`)
        else if (p.kind === 'name') emit(`'${p.value}'`)
        else if (p.live) {
          emit('slider(')
          const nFrom = code.length
          emit(fmt(p.value))
          mark(nFrom, mod.id, 'number', p.name)
          sliders.push({ nodeId: mod.id, prop: p.name, offset: nFrom })
          emit(`, ${fmt(p.live.min)}, ${fmt(p.live.max)})`)
        } else emit(fmt(p.value))
        if (p.kind === 'pattern') spans.push({ from: vFrom, to: code.length, nodeId: mod.id, prop: p.name, kind: 'pattern' })
        emit(')')
        spans.push({ from: pFrom, to: code.length, nodeId: mod.id, prop: p.name, kind: 'prop', docsUrl: entry.docsUrl })
      }
      mark(modFrom, mod.id, 'module')
      first = false
    }
    emit('\n')
    mark(trackFrom, track.id, 'track')
  }
  return { code, spans, sliders }
}

export const moduleSpan = (spans, nodeId) => spans.find((s) => s.kind === 'module' && s.nodeId === nodeId)
