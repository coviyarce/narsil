// Turns the page's sequencer and knob state into Strudel code, as a list of lines made of segments.
// Each step of a mini-notation string is its own segment (with its step index), so the OLED can box the
// token that is playing, like Strudel's live highlighting. Knob values print as slider() widgets.
//
// This is a preview of Narsil's code generator: the real one prints a piece tree (see PLAN.md).

export const TRACKS = [
  { id: 'kick', label: 'Kick', color: 'orange', sound: 'bd' },
  { id: 'hat', label: 'Hat', color: 'green', sound: 'hh' },
  { id: 'clap', label: 'Clap', color: 'blue', sound: 'cp' },
  { id: 'acid', label: 'Acid', color: 'red', sound: null }
]

const seg = (text, kind = 'plain', extra = {}) => ({ text, kind, ...extra })

function prefix(id, state) {
  if (state.solo.includes(id)) return seg('S$: ', 'solo', { track: id })
  if (state.mute.includes(id)) return seg('_$: ', 'mute', { track: id })
  return seg('$: ', 'label', { track: id })
}

function steps(row, word) {
  const out = []
  row.forEach((on, i) => {
    if (i) out.push(seg(' '))
    out.push(seg(on ? (typeof word === 'function' ? word(i) : word) : '~', on ? 'tok' : 'rest', { step: i }))
  })
  return out
}

export function generate(state) {
  const lines = []
  lines.push([seg('setcpm', 'fn'), seg('('), seg(String(state.bpm), 'num'), seg('/4)'), seg('  // ' + state.bpm + ' bpm', 'comment')])
  lines.push([seg('setScale', 'fn'), seg('('), seg('"g:minor"', 'str'), seg(')')])
  lines.push([])

  for (const t of TRACKS.slice(0, 3)) {
    lines.push([prefix(t.id, state), seg('s', 'fn'), seg('("'), ...steps(state.pattern[t.id], t.sound), seg('")'), t.id === 'clap' ? seg('.room(.3)', 'fx') : seg('')])
  }
  lines.push([])
  lines.push([
    prefix('acid', state), seg('n', 'fn'), seg('("'),
    ...steps(state.pattern.acid, (i) => String(state.notes[i])),
    seg('")')
  ])
  lines.push([seg('  .scale', 'fn'), seg('('), seg('"g2:minor"', 'str'), seg(').s('), seg('"sawtooth"', 'str'), seg(')')])
  lines.push([seg('  .lpf', 'fn'), seg('('), seg('slider', 'fn'), seg('('), seg('', 'slider', { value: state.cutoff / 100 }), seg(String(Math.round(200 + state.cutoff * state.cutoff * 0.9)), 'num'), seg(', 200, 9200))'), seg('.lpq', 'fn'), seg('(' + Math.round(state.resonance / 5) + ')')])
  lines.push([seg('  .delay', 'fn'), seg('('), seg('slider', 'fn'), seg('('), seg('', 'slider', { value: state.delay / 100 }), seg((state.delay / 100).toFixed(2), 'num'), seg('))')])
  return lines
}

// Plain text version, for copy and for screen readers.
export const toText = (lines) => lines.map((l) => l.map((s) => s.kind === 'slider' ? '' : s.text).join('')).join('\n')
