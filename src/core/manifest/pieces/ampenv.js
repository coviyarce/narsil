// Amp envelope module (PLAN 3.4, 0.1 catalogue): shapes how the volume of each note rises, falls and fades.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'ampenv',
    form: 'group',
    kind: 'module',
    stage: 3,
    group: 'Shape the sound',
    label: 'Amp envelope',
    icon: 'activity',
    props: [
      { name: 'attack', label: 'Attack', method: 'attack', type: 'number', min: 0, max: 4, step: 0.01, default: 0.01, unit: 's', primary: true },
      { name: 'decay', label: 'Decay', method: 'decay', type: 'number', min: 0, max: 4, step: 0.01, default: 0.2, unit: 's', primary: true },
      { name: 'sustain', label: 'Sustain', method: 'sustain', type: 'number', min: 0, max: 1, step: 0.01, default: 0.8, primary: true },
      { name: 'release', label: 'Release', method: 'release', type: 'number', min: 0, max: 4, step: 0.01, default: 0.01, unit: 's', primary: true }
    ],
    placement: 'on-track',
    glossary: 'Controls how the volume of each note changes over time. A slow attack fades a note in, and a long release lets it ring out after it ends. The four stages always print together, so changing one never leaves the others unset.',
    example: 'note("c3 e3 g3 c4").s("sawtooth").attack(0.05).decay(0.2).sustain(0.6).release(0.3)',
    macros: ['attack', 'decay', 'release'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
