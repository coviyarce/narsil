// Mixer module (PLAN 3.4, 0.1 catalogue): the level, stereo position and ducking of a track. Every track has one.
// The orbit is hidden: it is printed so that the ducking and the effects find their track, and never shown.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'mixer',
    form: 'group',
    kind: 'module',
    stage: 4,
    group: 'Mix',
    label: 'Mixer',
    icon: 'sliders-vertical',
    props: [
      { name: 'level', label: 'Level', method: 'gain', type: 'number', min: 0, max: 2, step: 0.01, default: 1, live: true, primary: true },
      { name: 'pan', label: 'Pan', method: 'pan', type: 'number', min: 0, max: 1, step: 0.01, default: 0.5 },
      { name: 'postGain', label: 'Post gain', method: 'postgain', type: 'number', min: 0, max: 2, step: 0.01, default: 1 },
      { name: 'duckTarget', label: 'Duck target', method: 'duckorbit', type: 'trackref' },
      { name: 'duckDepth', label: 'Duck depth', method: 'duckdepth', type: 'number', min: 0, max: 1, step: 0.01, default: 0.5 },
      { name: 'duckAttack', label: 'Duck attack', method: 'duckattack', type: 'number', min: 0, max: 1, step: 0.01, default: 0.2, unit: 's' },
      { name: 'orbit', label: 'Orbit', method: 'orbit', type: 'number', hidden: true }
    ],
    placement: 'on-track',
    glossary: 'Sets how loud the track is and where it sits between left and right. Ducking lowers another track each time this one plays, so the two do not fight.',
    example: 's("bd sd").gain(0.9).pan(0.3).postgain(1)',
    macros: ['level', 'pan', 'duckTarget'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
