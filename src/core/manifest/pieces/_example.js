// A single tiny example piece, for tests only. Files starting with "_" are not collected into the live manifest.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'example-faster',
    form: 'method',
    fn: 'fast',
    kind: 'transform',
    stage: 1,
    group: 'Change the pattern',
    label: 'Example faster',
    icon: 'fast-forward',
    props: [{ name: 'factor', label: 'Factor', type: 'number', min: 0.25, max: 16, step: 0.25, default: 2, curve: 'log', live: true }],
    placement: 'on-track',
    glossary: 'Plays the pattern faster. A factor of 2 fits it in half the time.',
    example: 's("bd sd").fast(2)',
    phase: 'v1',
    lifecycle: 'narsil'
  }
]
