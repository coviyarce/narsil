// Layer (PLAN 3.4, 0.1 catalogue): plays several chains at the same time, printed as stack(a, b). A container.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'layer',
    form: 'call',
    fn: 'stack',
    docs: '/learn/factories/#stack',
    kind: 'container',
    stage: 0,
    group: 'Change the pattern',
    label: 'Layer',
    icon: 'layers',
    props: [{ name: 'children', label: 'Layers', type: 'chains', primary: true }],
    accepts: ['instrument', 'pattern', 'transform', 'module'],
    placement: 'on-track',
    glossary: 'Plays several parts at the same time, like stacking tracks on top of each other. Each layer keeps its own sound and steps, and they all start together.',
    example: 'stack(s("bd*4").bank("RolandTR909"), n("0 2 4 7").scale("g:minor").s("sawtooth"))',
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
