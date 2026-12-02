// Narsil contract: the node tree and the printer output (PLAN.md 3.5, 3.6). Frozen at the end of Phase 0.

export type Value =
  | { t: 'num'; v: number }
  | { t: 'live'; v: number; min: number; max: number } // prints slider(v, min, max)
  | { t: 'name'; v: string } // prints 'single quoted' (never highlighted)
  | { t: 'rhythm'; bars: 1 | 2 | 4; token: string; steps: boolean[] } // 16 steps per bar in the model
  | { t: 'mini'; src: string } // mini-notation as typed (double quoted, highlighted)
  | { t: 'track'; ref: string } // another track's node id (duck target)
  | { t: 'chain'; chain: Chain } // a nested expression; a pattern with Add/Subtract is a chain whose head is a LiteralNode
  | { t: 'chains'; chains: Chain[] } // the children of a container (stack(a, b, ...)), in order
  | { t: 'raw'; src: string }

// Conventions settled with A5 (2026-12-02):
// - The orbit lives only on TrackNode.orbit; the Mixer's hidden `orbit` prop is never stored, the printer emits
//   .orbit(n) from the track.
// - An unset track reference (duck target) is an absent key in props, not a null value; the printer prints nothing.
// - Master and Voice props are free-form (no manifest piece); their names are fixed by the engine contract.

export interface PieceNode { type: 'piece'; id: string; piece: string; props: Record<string, Value> }
export interface LiteralNode { type: 'literal'; id: string; value: Value }
export interface RawNode { type: 'raw'; id: string; src: string; error?: string }

/** A chain is one expression: a head, then links in order (stages ascending). */
export interface Chain { type: 'chain'; id: string; head: PieceNode | LiteralNode | RawNode; links: (PieceNode | RawNode)[] }

export type TrackState = 'on' | 'mute' | 'solo'

export interface TrackNode {
  type: 'track'
  id: string
  label: string // unique, lower case, [a-z][a-z0-9]*, never ends in '_', derived from the display name
  state: TrackState // prints '' | '_' | 'S' before the label
  orbit: number // lowest free orbit at creation, kept for life; the Mixer prints .orbit(n) last
  chain: Chain
  leading: string // comment or blank lines kept above the statement
}

export interface TempoNode { type: 'tempo'; id: string; bpm: number } // setcpm(bpm/4)
export interface MasterNode { type: 'master'; id: string; props: Record<string, Value> } // all(x => x.djf(...))

export type VoiceMode = 'off' | 'wet' | 'full'
/** The voice is shown as a track but drives Web Audio nodes, never code (PLAN.md 5.3). */
export interface VoiceNode { type: 'voice'; id: string; mode: VoiceMode; props: Record<string, Value> }

export interface ProjectMeta {
  name: string
  nextId: number // monotonic id counter: node ids are never reused, even after a delete and an undo
  displayNames: Record<string, string> // node id -> name shown in the UI
  colors: Record<string, string>
  tags: Record<string, string[]> // node id -> ['kick'] etc., used by Perform (Kill kick)
  pinned: { nodeId: string; prop: string }[] // Perform knobs
  inputDeviceId?: string
  outputDeviceId?: string
}

export type Statement = TempoNode | TrackNode | MasterNode | RawNode
export interface Program { type: 'program'; id: string; children: Statement[]; voice: VoiceNode; meta: ProjectMeta }

export type SpanKind = 'label' | 'function' | 'pattern' | 'number' | 'name' | 'punctuation' | 'comment'

/** One printed range. Every node has one span for its whole text and one per printed property. */
export interface Span { from: number; to: number; nodeId: string; prop?: string; kind: SpanKind }

export type PrintMode = 'display' | 'export'
export interface Printed { code: string; spans: Span[] }
export type Print = (program: Program, mode?: PrintMode) => Printed
