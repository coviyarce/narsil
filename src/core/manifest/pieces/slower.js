// Slower (PLAN 3.4, 0.1 catalogue): stretches the pattern over more time, printed as .slow(factor) on the selected track.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'slower',
    form: 'method',
    fn: 'slow',
    docs: '/learn/time-modifiers/#slow',
    kind: 'transform',
    stage: 1,
    group: 'Change the pattern',
    label: 'Slower',
    icon: 'rewind',
    props: [{ name: 'factor', label: 'Factor', type: 'number', min: 0.25, max: 16, step: 0.25, default: 2, curve: 'log', live: true, primary: true }],
    placement: 'on-track',
    glossary: 'Plays the pattern slower. A factor of 2 stretches the whole pattern over twice the time, so everything sounds half as quick.',
    example: 's("bd sd [~ bd] sd").slow(2)',
    macros: ['factor'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
