// Repeat each (PLAN 3.4, 0.1 catalogue): repeats every sound of the pattern a number of times, printed as .ply(count).

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'repeat-each',
    form: 'method',
    fn: 'ply',
    docs: '/learn/time-modifiers/#ply',
    kind: 'transform',
    stage: 1,
    group: 'Change the pattern',
    label: 'Repeat each',
    icon: 'repeat-2',
    props: [{ name: 'count', label: 'Times', type: 'number', min: 1, max: 16, step: 1, default: 2, primary: true }],
    placement: 'on-track',
    glossary: 'Repeats each sound in the pattern a set number of times in a row. A count of 2 turns every hit into a quick double.',
    example: 's("bd sd [~ bd] sd").ply(2)',
    macros: ['count'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
