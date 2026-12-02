// Faster (PLAN 3.4, 0.1 catalogue): plays the pattern faster, printed as .fast(factor) on the selected track.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'faster',
    form: 'method',
    fn: 'fast',
    docs: '/learn/time-modifiers/#fast',
    kind: 'transform',
    stage: 1,
    group: 'Change the pattern',
    label: 'Faster',
    icon: 'fast-forward',
    props: [{ name: 'factor', label: 'Factor', type: 'number', min: 0.25, max: 16, step: 0.25, default: 2, curve: 'log', live: true, primary: true }],
    placement: 'on-track',
    glossary: 'Plays the pattern faster. A factor of 2 fits the whole pattern into half the time, so everything sounds twice as quick.',
    example: 's("bd sd [~ bd] sd").fast(2)',
    macros: ['factor'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
