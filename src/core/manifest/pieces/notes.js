// Notes head (PLAN 3.4, 0.1 catalogue): the first piece of a melodic track. Its notes print n("...") and the key
// prints .scale(...) after it. The pattern takes the scale degrees typed or picked on the piano.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'notes',
    form: 'group',
    kind: 'instrument',
    stage: 0,
    head: true,
    group: 'Instruments and kits',
    label: 'Notes',
    icon: 'music',
    props: [
      { name: 'notes', label: 'Notes', method: 'n', docs: '/reference/#n', type: 'pattern', primary: true, default: '0 2 4 7' },
      { name: 'key', label: 'Key', method: 'scale', docs: '/learn/tonal/#scalename', type: 'scale', primary: true, default: 'g:minor' }
    ],
    placement: 'new-track',
    glossary: 'A melody track made of notes. Type the notes as numbers, where 0 is the first note of the key, or pick them on the piano. The key decides which notes are allowed, so every note fits the scale.',
    example: 'n("0 2 4 7").scale("g:minor")',
    macros: ['key'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
