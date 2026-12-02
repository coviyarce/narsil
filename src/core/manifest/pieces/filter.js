// Filter module (PLAN 3.4, 0.1 catalogue): one component whose properties print the lowpass and highpass filter methods.

/** @type {import('../../../contracts/manifest').Piece[]} */
export default [
  {
    id: 'filter',
    form: 'group',
    kind: 'module',
    stage: 3,
    group: 'Shape the sound',
    label: 'Filter',
    icon: 'audio-lines',
    props: [
      { name: 'cutoff', label: 'Cutoff', method: 'lpf', type: 'number', min: 20, max: 20000, step: 1, default: 800, curve: 'log', unit: 'Hz', live: true, primary: true, xy: 'x' },
      { name: 'resonance', label: 'Resonance', method: 'lpq', type: 'number', min: 0, max: 50, step: 0.1, default: 1, xy: 'y' },
      { name: 'envelope', label: 'Envelope', method: 'lpenv', type: 'number', min: -9, max: 9, step: 0.1, default: 0, live: true },
      { name: 'filterAttack', label: 'Attack', method: 'lpattack', type: 'number', min: 0, max: 4, step: 0.01, default: 0, unit: 's' },
      { name: 'filterDecay', label: 'Decay', method: 'lpdecay', type: 'number', min: 0, max: 4, step: 0.01, default: 0.2, unit: 's' },
      { name: 'filterSustain', label: 'Sustain', method: 'lpsustain', type: 'number', min: 0, max: 1, step: 0.01, default: 0 },
      { name: 'lowCut', label: 'Low cut', method: 'hpf', type: 'number', min: 20, max: 20000, step: 1, default: 20, curve: 'log', unit: 'Hz' }
    ],
    placement: 'on-track',
    glossary: 'Removes part of the sound. Lower the cutoff to make the sound darker and softer, and raise the resonance to add a ringing peak at the cutoff. The filter envelope (attack, decay, sustain) is heard only when Envelope is not 0.',
    example: 's("sawtooth").lpf(800).lpq(1)',
    macros: ['cutoff', 'resonance', 'envelope'],
    phase: '0.1',
    lifecycle: 'narsil'
  }
]
