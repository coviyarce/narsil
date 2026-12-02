// Manifest schema: the allowed values and the structural rules of PLAN.md 3.4, as plain data.
// The TypeScript contract is src/contracts/manifest.d.ts (frozen); this file mirrors it for run-time checks.

export const FORMS = ['group', 'method', 'call', 'value']
export const KINDS = ['instrument', 'pattern', 'transform', 'module', 'container', 'modulator', 'global']
export const STAGES = [0, 1, 2, 3, 4]
export const PLACEMENTS = ['new-track', 'on-track', 'in-pattern']
export const PHASES = ['0.1', '0.2', 'v1']
export const LIFECYCLES = ['narsil', 'validated', 'researched', 'varda', 'covi-pi-1']
export const PROP_TYPES = [
  'number', 'enum', 'sound', 'kit', 'scale', 'rhythm', 'notes', 'pattern', 'trackref', 'text', 'chain', 'chains', 'fn'
]
export const CURVES = ['lin', 'log']
export const UNITS = ['Hz', 's', 'dB', '%', '']
export const XY = ['x', 'y']

/** Which stages (3.5) each kind may sit in. Globals are not part of a chain, so any stage is accepted. */
export const KIND_STAGES = {
  instrument: [0, 2],
  pattern: [0, 1],
  transform: [1],
  module: [2, 3, 4],
  container: [0, 1],
  modulator: [1],
  global: [0, 1, 2, 3, 4]
}

/** Which placements each kind may use. */
export const KIND_PLACEMENTS = {
  instrument: ['new-track', 'on-track'],
  pattern: ['new-track', 'on-track', 'in-pattern'],
  transform: ['on-track', 'in-pattern'],
  module: ['on-track'],
  container: ['new-track', 'on-track', 'in-pattern'],
  modulator: ['in-pattern'],
  global: ['new-track', 'on-track', 'in-pattern']
}

const isStr = (v) => typeof v === 'string' && v.trim() !== ''
const oneOf = (list) => (v) =>
  list.includes(v) ? null : `must be one of ${list.map((x) => JSON.stringify(x)).join(', ')}; got ${JSON.stringify(v)}`
const isBool = (v) => (typeof v === 'boolean' ? null : 'must be a boolean')
const isText = (what) => (v) => (isStr(v) ? null : `must be ${what}`)
const isDocsPath = (v) => (isStr(v) && v.startsWith('/') ? null : 'must be a path such as "/learn/effects/#lpf"')
const isStrArray = (what) => (v) => (Array.isArray(v) && v.every(isStr) ? null : `must be ${what}`)

/** Piece fields: name -> [required, check]. `check` returns an error message or null. */
export const PIECE_FIELDS = {
  id: [true, (v) => (isStr(v) && /^[a-z][a-z0-9-]*$/.test(v) ? null : 'must be a lower-case id such as "filter"')],
  form: [true, oneOf(FORMS)],
  fn: [false, isText('a non-empty string')],
  aliases: [false, isStrArray('an array of non-empty strings')],
  kind: [true, oneOf(KINDS)],
  stage: [true, oneOf(STAGES)],
  head: [false, isBool],
  group: [true, isText('a non-empty string')],
  label: [true, isText('a non-empty string')],
  icon: [true, isText('a lucide icon name')],
  props: [true, (v) => (Array.isArray(v) ? null : 'must be an array')],
  accepts: [false, (v) => (Array.isArray(v) && v.every((k) => KINDS.includes(k)) ? null : 'must be an array of piece kinds')],
  placement: [true, oneOf(PLACEMENTS)],
  glossary: [true, isText('one or two plain sentences')],
  example: [true, isText('a non-empty runnable Strudel string')],
  docs: [false, isDocsPath],
  macros: [false, isStrArray('an array of property names')],
  phase: [true, oneOf(PHASES)],
  lifecycle: [true, oneOf(LIFECYCLES)]
}

export const PROP_FIELDS = {
  name: [true, (v) => (isStr(v) && /^[A-Za-z][A-Za-z0-9]*$/.test(v) ? null : 'must be an identifier such as "cutoff"')],
  label: [true, isText('plain words such as "Cutoff"')],
  method: [false, isText('a non-empty string')],
  docs: [false, isDocsPath],
  primary: [false, isBool],
  type: [true, oneOf(PROP_TYPES)],
  min: [false, (v) => (Number.isFinite(v) ? null : 'must be a finite number')],
  max: [false, (v) => (Number.isFinite(v) ? null : 'must be a finite number')],
  step: [false, (v) => (Number.isFinite(v) && v > 0 ? null : 'must be a number above 0')],
  default: [false, () => null],
  curve: [false, oneOf(CURVES)],
  unit: [false, oneOf(UNITS)],
  options: [false, (v) => (Array.isArray(v) && v.length > 0 ? null : 'must be a non-empty array')],
  live: [false, isBool],
  xy: [false, oneOf(XY)],
  hidden: [false, isBool]
}

/** Property fields that only make sense on a number. */
export const NUMERIC_ONLY_PROP_FIELDS = ['min', 'max', 'step', 'curve', 'unit', 'live']
