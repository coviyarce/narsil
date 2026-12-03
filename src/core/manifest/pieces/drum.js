// Drum head (PLAN 3.4, 0.1 catalogue): the first piece of a drum track. Its rhythm prints s("...") and the kit,
// variation and sample index print as methods after it. Kits come from the local mirror (samples/manifest.json).

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'drum',
    form: 'group',
    kind: 'instrument',
    stage: 0,
    head: true,
    group: 'Instruments and kits',
    label: 'Drum',
    icon: 'drum',
    props: [
      {
        name: 'rhythm',
        label: 'Rhythm',
        method: 's',
        docs: '/reference/#s',
        type: 'rhythm',
        primary: true,
        default: { t: 'rhythm', bars: 1, token: 'bd', steps: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false] }
      },
      {
        name: 'kit',
        label: 'Kit',
        method: 'bank',
        docs: '/reference/#bank',
        type: 'kit',
        default: '',
        options: [
          { value: '', label: 'None' },
          { value: 'RolandTR909', label: 'Roland TR-909', public: false },
          { value: 'RolandTR808', label: 'Roland TR-808', public: false }
        ]
      },
      { name: 'variation', label: 'Variation', method: 'n', docs: '/reference/#n', type: 'number', min: 0, max: 15, step: 1, default: 0 }
    ],
    placement: 'new-track',
    glossary: 'A drum track that plays sounds on a grid of steps. Tap a step to turn it on or off, pick a drum kit for its sounds, and change the variation to pick another sample from the kit.',
    example: 's("bd*4 [~ sd]").bank("RolandTR909")',
    macros: ['kit', 'variation'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
