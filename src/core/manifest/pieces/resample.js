// Resample (PLAN 3.4, 0.1 catalogue): cuts the pattern into equal slices of time, printed as .segment(n).
// The documented name is `segment`; the seed's `seg` is an alias that is never printed.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'resample',
    form: 'method',
    fn: 'segment',
    docs: '/learn/time-modifiers/#segment',
    kind: 'transform',
    stage: 1,
    group: 'Change the pattern',
    label: 'Resample',
    icon: 'scissors',
    props: [{ name: 'segments', label: 'Slices', type: 'number', min: 1, max: 64, step: 1, default: 16, primary: true }],
    placement: 'on-track',
    glossary: 'Chops the pattern into equal slices of time and plays the sound of each slice. Use it to sample the pattern at a steady rate, for example 16 slices per cycle for a sixteenth-note grid.',
    example: 's("bd sd [~ bd] sd").segment(4)',
    macros: ['segments'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
