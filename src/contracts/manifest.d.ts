// Narsil contract: the piece manifest (PLAN.md 3.4). Frozen at the end of Phase 0; owned by the lead.
// Every package that adds a piece writes one file in src/core/manifest/pieces/ that default-exports Piece[].

export type PieceForm = 'group' | 'method' | 'call' | 'value' // module | .fast(2) | stack(a, b) | sine
export type PieceKind = 'instrument' | 'pattern' | 'transform' | 'module' | 'container' | 'modulator' | 'global'
export type Stage = 0 | 1 | 2 | 3 | 4 // 0 head, 1 transforms, 2 synth, 3 modules, 4 mixer
export type Placement = 'new-track' | 'on-track' | 'in-pattern'
export type Phase = '0.1' | '0.2' | 'v1'
export type Lifecycle = 'narsil' | 'validated' | 'researched' | 'varda' | 'covi-pi-1'

export type PropType =
  | 'number' | 'enum' | 'sound' | 'kit' | 'scale' | 'rhythm' | 'notes' | 'pattern' | 'trackref' | 'text'
  | 'chain' | 'chains' | 'fn'

export interface Prop {
  name: string // property id inside the piece: 'cutoff'
  label: string // plain words shown first: 'Cutoff'
  method?: string // modules: the documented Strudel method this property prints: 'lpf'
  docs?: string // strudel.cc path + anchor: '/learn/effects/#lpf'
  primary?: boolean // printed even at its default, so the module always appears in the code
  type: PropType
  min?: number
  max?: number
  step?: number
  default?: unknown
  curve?: 'lin' | 'log' // the knob's mapping; the code always holds the real value
  unit?: 'Hz' | 's' | 'dB' | '%' | ''
  options?: (string | { value: string | number; label: string; public?: boolean })[]
  live?: boolean // may print as slider(v, min, max) and change without evaluation
  xy?: 'x' | 'y' // pairs with another property on an XY pad
  hidden?: boolean // printed but not shown (the automatic orbit)
}

export interface Piece {
  id: string // 'filter'
  form: PieceForm
  fn?: string // function pieces: the documented name ('segment', never 'seg')
  aliases?: string[] // accepted by the v1 parser and by search, never printed
  kind: PieceKind
  stage: Stage
  head?: boolean // a group whose first property prints the head call (Drum: s("..."))
  group: string // palette group in plain words: 'Shape the sound'
  label: string // 'Filter'
  icon: string // lucide icon name
  props: Prop[]
  accepts?: PieceKind[] // containers and nested chains
  placement: Placement
  glossary: string // one or two plain sentences
  example: string // runnable Strudel, checked by the self-test
  docs?: string // function pieces: documentation page + anchor
  macros?: string[] // property names shown as knobs on the Rack strip
  phase: Phase
  lifecycle: Lifecycle
}

export interface Manifest {
  pieces: Piece[]
  byId(id: string): Piece | undefined
  byMethod(method: string): { piece: Piece; prop?: Prop } | undefined // documented name or alias
  byKind(kind: PieceKind): Piece[]
  byStage(stage: Stage): Piece[]
}

// Documentation links open Varda's copy of the Strudel site when reachable, strudel.cc otherwise.
export type DocsBase = 'https://varda.covilabs.com' | 'https://strudel.cc'
