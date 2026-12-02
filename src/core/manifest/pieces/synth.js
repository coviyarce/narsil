// Synth (PLAN 3.4, 0.1 catalogue): a tone generator that sits on a melodic or pattern track and sets its waveform.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'synth',
    form: 'group',
    kind: 'instrument',
    stage: 2,
    group: 'Instruments and kits',
    label: 'Synth',
    icon: 'keyboard',
    props: [
      {
        name: 'wave',
        label: 'Wave',
        method: 's',
        docs: '/reference/#s',
        type: 'sound',
        primary: true,
        default: 'sawtooth',
        options: ['sawtooth', 'square', 'triangle', 'sine', 'supersaw']
      }
    ],
    placement: 'on-track',
    glossary: 'Gives a Notes track its tone: sine is pure and soft, square is hollow, sawtooth is bright and buzzy, and supersaw stacks many saw waves for a big trance sound. Put it on a Notes track; on a Drum track it replaces the drum sound.',
    example: 'note("c3 e3 g3 c4").s("sawtooth")',
    macros: ['wave'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
