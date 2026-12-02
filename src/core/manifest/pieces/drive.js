// Drive module (PLAN 3.4, 0.1 catalogue): waveshaping distortion with its output level and shape.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'drive',
    form: 'group',
    kind: 'module',
    stage: 3,
    group: 'Shape the sound',
    label: 'Drive',
    icon: 'flame',
    props: [
      { name: 'amount', label: 'Amount', method: 'distort', type: 'number', min: 0, max: 10, step: 0.1, default: 1, live: true, primary: true },
      { name: 'level', label: 'Level', method: 'distortvol', type: 'number', min: 0, max: 2, step: 0.01, default: 1 },
      {
        name: 'type',
        label: 'Type',
        method: 'distorttype',
        type: 'enum',
        default: 'scurve',
        options: [
          { value: 'scurve', label: 'S-curve' },
          { value: 'soft', label: 'Soft' },
          { value: 'hard', label: 'Hard' },
          { value: 'cubic', label: 'Cubic' },
          { value: 'diode', label: 'Diode' },
          { value: 'asym', label: 'Asymmetric' },
          { value: 'fold', label: 'Fold' },
          { value: 'sinefold', label: 'Sine fold' },
          { value: 'chebyshev', label: 'Chebyshev' }
        ]
      }
    ],
    placement: 'on-track',
    glossary: 'Pushes the sound into crunch and grit. Higher amounts make it harsher, and the type changes how that crunch sounds.',
    example: 's("bd sd [~ bd] sd").distort(2).distortvol(0.8).distorttype("diode")',
    macros: ['amount', 'type'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
