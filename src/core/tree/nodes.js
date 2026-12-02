// Node factories, id allocation and tree traversal (PLAN 3.5). Pure JavaScript, no DOM.

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/tree').TrackNode} TrackNode */
/** @typedef {import('../../contracts/tree').PieceNode} PieceNode */
/** @typedef {import('../../contracts/tree').Chain} Chain */
/** @typedef {import('../../contracts/tree').Value} Value */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */
/** @typedef {import('../../contracts/manifest').Prop} Prop */

import { lowestFreeOrbit, uniqueLabel } from './labels.js'
import { freezeInDev } from './immutable.js'

/** The Mixer sits at this stage. A track always has exactly one, last in its chain. */
export const MIXER_STAGE = 4

/** An id allocator is `{ next(): string }`; ids are `n1`, `n2`... */
export function idAllocator(start = 1) {
  let n = start
  return { next: () => `n${n++}`, get counter() { return n } }
}

/**
 * An allocator that never repeats an id: it starts at max(meta.nextId, highest `n<k>` in the program + 1). Ids are
 * never reused after a delete. A command writes `ids.counter` back to `meta.nextId` (see withIds).
 */
export function idsFor(/** @type {Program} */ program) {
  let max = 0
  for (const f of walk(program, undefined)) {
    const m = /^n(\d+)$/.exec(f.node.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return idAllocator(Math.max(program.meta?.nextId ?? 1, max + 1))
}

/** The program with meta.nextId moved up to the allocator's counter. */
export function withIds(/** @type {Program} */ program, /** @type {{ counter: number }} */ ids) {
  return program.meta.nextId === ids.counter ? program : { ...program, meta: { ...program.meta, nextId: ids.counter } }
}

/** @param {any} ctx a program, an allocator, or nothing (ids from n1) */
function allocatorOf(ctx) {
  if (!ctx) return idAllocator()
  if (typeof ctx.next === 'function') return ctx
  return idsFor(ctx)
}

/** A new, empty program: a Tempo and the Voice. Tracks are added with addPiece. */
export function createProgram() {
  const ids = idAllocator()
  const program = {
    type: 'program',
    id: ids.next(),
    children: [{ type: 'tempo', id: ids.next(), bpm: 120 }],
    voice: { type: 'voice', id: ids.next(), mode: 'off', props: {} },
    meta: { name: 'Untitled', nextId: 0, displayNames: {}, colors: {}, tags: {}, pinned: [] }
  }
  program.meta.nextId = ids.counter
  return /** @type {Program} */ (freezeInDev(program))
}

/** The Value a property holds at its manifest default (types that need a shape get one; the rest stay unset). */
/** @returns {any} */
export function defaultValue(/** @type {Prop} */ prop) {
  const d = /** @type {any} */ (prop.default)
  if (d && typeof d === 'object' && typeof d.t === 'string') return /** @type {Value} */ (structuredClone(d))
  switch (prop.type) {
    case 'number':
      return typeof d === 'number' ? { t: 'num', v: d } : undefined
    case 'rhythm':
      return { t: 'rhythm', bars: 1, token: typeof d === 'string' ? d : 'bd', steps: new Array(16).fill(false) }
    case 'enum':
    case 'sound':
    case 'kit':
    case 'scale':
      return d === undefined ? undefined : { t: 'name', v: String(d) }
    case 'text':
    case 'pattern':
    case 'notes':
      return d === undefined ? undefined : { t: 'mini', src: String(d) }
    default:
      return undefined
  }
}

/**
 * A piece node with its defaults from the manifest. A property with no default (and no required shape) is left
 * out. A hidden property (the automatic `orbit`) is never stored on a node: the orbit belongs to the track.
 * @param {Manifest} manifest
 * @param {string} pieceId
 * @param {any} [ctx] a program (ids continue after its largest) or an id allocator
 * @returns {PieceNode}
 */
export function createPiece(manifest, pieceId, ctx) {
  const piece = manifest.byId(pieceId)
  if (!piece) throw new Error(`Unknown piece '${pieceId}'`)
  const ids = allocatorOf(ctx)
  /** @type {Record<string, Value>} */
  const props = {}
  for (const prop of piece.props) {
    if (prop.hidden) continue
    const v = /** @type {Value | undefined} */ (defaultValue(prop))
    if (v !== undefined) props[prop.name] = v
  }
  return { type: 'piece', id: ids.next(), piece: piece.id, props }
}

/** The piece that is every track's Mixer: id 'mixer' when present, else the first stage-4 piece. */
export function mixerPiece(/** @type {Manifest} */ manifest) {
  return manifest.byId('mixer') ?? manifest.byStage(MIXER_STAGE)[0]
}

/** The tracks of a program, in order. */
export const tracksOf = (/** @type {Program} */ program) => /** @type {TrackNode[]} */ (program.children.filter((s) => s.type === 'track'))

/**
 * A track from a head piece: its chain is the head plus the Mixer (added automatically). With `program`, the label
 * is de-duplicated against its tracks, the orbit is the lowest free one and ids continue after the program's.
 * Without it, the label is the plain derived one, the orbit is 1 and ids start at n1.
 * @param {Manifest} manifest
 * @param {{ pieceId: string, displayName?: string, program?: Program, ids?: { next(): string } }} opts
 * @returns {TrackNode}
 */
export function createTrack(manifest, { pieceId, displayName, program, ids }) {
  const piece = manifest.byId(pieceId)
  if (!piece) throw new Error(`Unknown piece '${pieceId}'`)
  if (piece.stage !== 0) throw new Error(`'${piece.label}' cannot start a track (it is not a stage 0 piece)`)
  const mixer = mixerPiece(manifest)
  if (!mixer) throw new Error('The manifest has no Mixer piece')
  const alloc = ids ?? allocatorOf(program)
  const tracks = program ? tracksOf(program) : []
  const id = alloc.next()
  return {
    type: 'track',
    id,
    label: uniqueLabel(displayName || piece.label, tracks.map((t) => t.label)),
    state: 'on',
    orbit: lowestFreeOrbit(tracks.map((t) => t.orbit)),
    chain: {
      type: 'chain',
      id: alloc.next(),
      head: createPiece(manifest, pieceId, alloc),
      links: [createPiece(manifest, mixer.id, alloc)]
    },
    leading: ''
  }
}

// ---------------------------------------------------------------- traversal

/**
 * Where a node sits. `track` is the track it belongs to (nested nodes too), `chain` the chain that holds it,
 * `owner` the piece property a nested chain hangs from (null for a track's own chain), and `kind` tells the three
 * kinds of chain apart: 'track' (a track's own chain), 'layer' (a child of a container such as Layer) and
 * 'pattern' (the expression inside a pattern property, e.g. Notes with Add and Subtract).
 * For a chain, `kind` is its own kind; for a head or link, the kind of the chain that holds it.
 * @typedef {{ node: any, role: string, kind: 'track' | 'layer' | 'pattern' | null, track: TrackNode | null, chain: Chain | null, owner: { piece: PieceNode, prop: string } | null, index: number }} Found
 */

function* walkChain(chain, track, owner, kind, manifest) {
  yield { node: chain, role: 'chain', kind, track, chain: null, owner, index: -1 }
  yield { node: chain.head, role: 'head', kind, track, chain, owner, index: -1 }
  yield* walkNested(chain.head, track, owner, manifest)
  for (let i = 0; i < chain.links.length; i++) {
    yield { node: chain.links[i], role: 'link', kind, track, chain, owner, index: i }
    yield* walkNested(chain.links[i], track, owner, manifest)
  }
}

function* walkNested(node, track, outerOwner, manifest) {
  if (node.type === 'piece') {
    for (const [prop, v] of Object.entries(node.props)) {
      const owner = { piece: node, prop }
      if (v && v.t === 'chains') for (const c of v.chains) yield* walkChain(c, track, owner, 'layer', manifest)
      else if (v && v.t === 'chain') {
        const type = manifest?.byId(node.piece)?.props.find((p) => p.name === prop)?.type
        yield* walkChain(v.chain, track, owner, type === 'chain' ? 'layer' : 'pattern', manifest)
      }
    }
  } else if (node.type === 'literal' && node.value && node.value.t === 'chain') {
    yield* walkChain(node.value.chain, track, outerOwner, 'pattern', manifest)
  }
}

/**
 * Every node of the program with its position, in tree order (the program itself first). Pass the manifest so a
 * nested chain in a `chain` property is told apart from a pattern chain.
 * @returns {Generator<Found>}
 */
export function* walk(/** @type {Program} */ program, /** @type {Manifest} */ manifest = undefined) {
  yield { node: program, role: 'program', kind: null, track: null, chain: null, owner: null, index: -1 }
  for (let i = 0; i < program.children.length; i++) {
    const s = /** @type {any} */ (program.children[i])
    const isTrack = s.type === 'track'
    yield { node: s, role: isTrack ? 'track' : 'statement', kind: null, track: isTrack ? s : null, chain: null, owner: null, index: i }
    if (isTrack) yield* walkChain(s.chain, s, null, 'track', manifest)
  }
  yield { node: program.voice, role: 'voice', kind: null, track: null, chain: null, owner: null, index: -1 }
}

/** @returns {Found | undefined} */
export function findNode(/** @type {Program} */ program, /** @type {string} */ id, /** @type {Manifest} */ manifest = undefined) {
  for (const f of walk(program, manifest)) if (f.node.id === id) return f
  return undefined
}

const chainsOf = (/** @type {any} */ v) => (v && v.t === 'chain' ? [v.chain] : v && v.t === 'chains' ? v.chains : [])

/** Every id inside a node (including itself), nested chains too. */
export function subtreeIds(/** @type {any} */ node) {
  /** @type {string[]} */
  const out = []
  const visit = (/** @type {any} */ n) => {
    if (!n || typeof n !== 'object') return
    if (typeof n.id === 'string') out.push(n.id)
    if (n.type === 'track') visit(n.chain)
    else if (n.type === 'chain') {
      visit(n.head)
      n.links.forEach(visit)
    } else if (n.type === 'piece') for (const v of Object.values(n.props)) chainsOf(v).forEach(visit)
    else if (n.type === 'literal') chainsOf(n.value).forEach(visit)
  }
  visit(node)
  return out
}

/** A deep copy of a node (or a chain Value) with every id replaced by a fresh one. */
export function cloneWithNewIds(/** @type {any} */ node, /** @type {{ next(): string }} */ ids) {
  const copy = structuredClone(node)
  const visit = (/** @type {any} */ n) => {
    if (!n || typeof n !== 'object') return
    if (typeof n.id === 'string') n.id = ids.next()
    if (n.t === 'chain' || n.t === 'chains') chainsOf(n).forEach(visit)
    else if (n.type === 'track') visit(n.chain)
    else if (n.type === 'chain') {
      visit(n.head)
      n.links.forEach(visit)
    } else if (n.type === 'piece') for (const v of Object.values(n.props)) chainsOf(v).forEach(visit)
    else if (n.type === 'literal') chainsOf(n.value).forEach(visit)
  }
  visit(copy)
  return copy
}
