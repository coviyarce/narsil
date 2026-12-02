// Space module (PLAN 3.4, 0.1 catalogue): reverb, the sense of the sound living in a room.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'space',
    form: 'group',
    kind: 'module',
    stage: 3,
    group: 'Space',
    label: 'Space',
    icon: 'waves',
    props: [
      { name: 'mix', label: 'Mix', method: 'room', type: 'number', min: 0, max: 1, step: 0.01, default: 0.3, live: true, primary: true },
      { name: 'size', label: 'Size', method: 'roomsize', type: 'number', min: 0, max: 10, step: 0.1, default: 2 }
    ],
    placement: 'on-track',
    glossary: 'Adds reverb, so the sound seems to fill a room. Mix sets how much of the room you hear, and size sets how big the room sounds.',
    example: 's("bd sd [~ bd] sd").room(0.4).roomsize(3)',
    macros: ['mix', 'size'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
