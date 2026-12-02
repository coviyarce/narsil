// Fixture manifest for the tree tests: a handful of pieces shaped like the real ones (A2 to A4), built through
// createManifest so they are validated against the seed. Not a test file (no .test. in the name).
import { createManifest } from '../../src/core/manifest/index.js'
import filter from '../../src/core/manifest/pieces/filter.js'
import echo from '../../src/core/manifest/pieces/echo.js'
import mixer from '../../src/core/manifest/pieces/mixer.js'

const base = { icon: 'box', phase: '0.1', lifecycle: 'narsil', glossary: 'A fixture piece.', example: 's("bd")' }

const num = (name, method, extra = {}) => ({ name, label: name, method, type: 'number', ...extra })

/** @type {any[]} */
export const fixturePieces = [
  {
    ...base, id: 'drum', form: 'group', head: true, kind: 'instrument', stage: 0, group: 'Sounds', label: 'Drum', placement: 'new-track',
    props: [
      { name: 'steps', label: 'Steps', method: 's', type: 'rhythm', default: 'bd', primary: true },
      { name: 'kit', label: 'Kit', method: 'bank', type: 'kit', default: 'RolandTR909' }
    ]
  },
  {
    ...base, id: 'notes', form: 'call', fn: 'n', kind: 'pattern', stage: 0, group: 'Sounds', label: 'Notes', placement: 'new-track', docs: '/learn/mini-notation/',
    props: [{ name: 'pattern', label: 'Pattern', type: 'pattern', default: '0 2 4' }, { name: 'scale', label: 'Scale', type: 'scale', default: 'g:minor' }]
  },
  {
    ...base, id: 'layer', form: 'call', fn: 'stack', kind: 'container', stage: 0, group: 'Structure', label: 'Layer', placement: 'new-track',
    accepts: ['pattern', 'instrument'], docs: '/learn/factories/#stack',
    props: [{ name: 'chains', label: 'Layers', type: 'chains' }]
  },
  {
    ...base, id: 'synth', form: 'group', kind: 'instrument', stage: 2, group: 'Sounds', label: 'Synth', placement: 'on-track',
    props: [{ name: 'sound', label: 'Sound', method: 's', type: 'sound', default: 'supersaw' }]
  },
  {
    ...base, id: 'fast', form: 'method', fn: 'fast', kind: 'transform', stage: 1, group: 'Change the pattern', label: 'Faster', placement: 'on-track', docs: '/learn/time-modifiers/#fast',
    props: [num('factor', undefined, { label: 'Factor', min: 0.25, max: 16, default: 2, live: true })].map(({ method, ...p }) => p)
  },
  {
    ...base, id: 'slow', form: 'method', fn: 'slow', kind: 'transform', stage: 1, group: 'Change the pattern', label: 'Slower', placement: 'on-track', docs: '/learn/time-modifiers/#slow',
    props: [{ name: 'factor', label: 'Factor', type: 'number', min: 0.25, max: 16, default: 2 }]
  },
  {
    ...base, id: 'add', form: 'method', fn: 'add', kind: 'modulator', stage: 1, group: 'Notes', label: 'Add', placement: 'in-pattern', docs: '/learn/pattern-effects/#add',
    props: [{ name: 'amount', label: 'Amount', type: 'number', min: -24, max: 24, default: 0 }]
  }
]

export const fixtureManifest = createManifest([
  { source: 'fixture', pieces: fixturePieces },
  { source: 'pieces/filter.js', pieces: filter },
  { source: 'pieces/echo.js', pieces: echo },
  { source: 'pieces/mixer.js', pieces: mixer }
])

/** The Mixer's track-reference property (the duck target), looked up so no test hard-codes its name. */
export const DUCK = fixtureManifest.byId('mixer').props.find((p) => p.type === 'trackref').name
