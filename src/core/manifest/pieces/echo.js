// Echo module (PLAN 3.4, 0.1 catalogue): repeats the sound after a delay.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'echo',
    form: 'group',
    kind: 'module',
    stage: 3,
    group: 'Space',
    label: 'Echo',
    icon: 'repeat',
    props: [
      { name: 'mix', label: 'Mix', method: 'delay', type: 'number', min: 0, max: 1, step: 0.01, default: 0.5, live: true, primary: true },
      { name: 'time', label: 'Time', method: 'delaytime', type: 'number', min: 0, max: 2, step: 0.01, default: 0.25, unit: 's' },
      { name: 'feedback', label: 'Feedback', method: 'delayfeedback', type: 'number', min: 0, max: 0.95, step: 0.01, default: 0.5 }
    ],
    placement: 'on-track',
    glossary: 'Repeats the sound after a short wait, like an echo in a hall. Feedback sends each repeat back in, so the echoes fade slowly.',
    example: 's("bd sd").delay(0.4).delaytime(0.25).delayfeedback(0.5)',
    macros: ['mix', 'time', 'feedback'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
