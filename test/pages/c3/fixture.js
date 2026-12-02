// A hand-made printer output for the C3 tests and check page: { code, spans } in the shape of PLAN 3.6.
// `T(text, kind, nodeId, prop)` is one printed token; `N(nodeId, ...items)` wraps items in a node's whole span.

export const T = (text, kind, nodeId, prop) => ({ text, kind, nodeId, prop })
export const N = (nodeId, ...items) => ({ nodeId, items })

export function build(items) {
  let code = ''
  const spans = []
  const walk = (list) => {
    for (const it of list) {
      if (typeof it === 'string') code += it
      else if (it.items) {
        const from = code.length
        walk(it.items)
        spans.push({ from, to: code.length, nodeId: it.nodeId, kind: 'name' })
      } else {
        const from = code.length
        code += it.text
        const span = { from, to: code.length, nodeId: it.nodeId, kind: it.kind }
        if (it.prop) span.prop = it.prop
        spans.push(span)
      }
    }
  }
  walk(items)
  return { code, spans }
}

export function fixture() {
  return build([
    N('t1', T('setcpm', 'function', 't1'), '(', T('140', 'number', 't1', 'bpm'), '/4)\n'),
    N('tr1', T('acid', 'label', 'tr1'), ': ',
      N('p1', T('n', 'function', 'p1'), '(', T('"<0 4 0 9 7>*16"', 'pattern', 'p1', 'notes'), ')\n  ',
        '.', T('scale', 'function', 'p1'), '(', T('"g:minor"', 'pattern', 'p1', 'scale'), ')'),
      '\n  ',
      N('p2', '.', T('s', 'function', 'p2'), '(', T("'supersaw'", 'pattern', 'p2', 'sound'), ')'),
      '\n  ',
      N('p3', '.', T('lpf', 'function', 'p3'), '(slider(', T('1200', 'number', 'p3', 'cutoff'), ', 100, 4000))')),
    '\n',
    N('tr2', T('kick', 'label', 'tr2'), ': ',
      N('p4', T('s', 'function', 'p4'), '(', T('"bd*4"', 'pattern', 'p4', 'rhythm'), ')'),
      N('p5', '.', T('gain', 'function', 'p5'), '(', T('.8', 'number', 'p5', 'gain'), ')')),
    '\n// the end'
  ])
}
