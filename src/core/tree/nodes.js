// Node factories, id allocation and tree traversal (PLAN 3.5). Pure JavaScript, no DOM.

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/tree').TrackNode} TrackNode */
/** @typedef {import('../../contracts/tree').PieceNode} PieceNode */
/** @typedef {import('../../contracts/tree').Chain} Chain */
/** @typedef {import('../../contracts/tree').Value} Value */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */
/** @typedef {import('../../contracts/manifest').Prop} Prop */

import { lowestFreeOrbit, uniqueLabel } from './labels.js'

/** The Mixer sits at this stage. A track always has exactly one, last in its chain. */
export const MIXER_STAGE = 4

/** An id allocator is `{ next(): string }`; ids are `n1`, `n2`... */
export function idAllocator(start = 1) {
  let n = start
  return { next: () => `n${n++}` }
}

/** An allocator that never repeats an id already in the program (`n<k>` with k above every existing k). */
export function idsFor(/** @type {Program} */ program) {
  let max = 0
  for (const f of walk(program)) {
    const m = /^n(\d+)$/.exec(f.node.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return idAllocator(max + 1)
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
  return /** @type {Program} */ ({
    type: 'program',
    id: ids.next(),
    children: [{ type: 'tempo', id: ids.next(), bpm: 120 }],
    voice: { type: 'voice', id: ids.next(), mode: 'off', props: {} },
    meta: { name: 'Untitled', displayNames: {}, colors: {}, tags: {}, pinned: [] }
  })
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
 * out. The hidden automatic `orbit` property is never stored on a node: the orbit belongs to the track.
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
    if (prop.name === 'orbit') continue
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
 * `owner` the piece property a nested chain hangs from (null for a track's own chain).
 * @typedef {{ node: any, role: string, track: TrackNode | null, chain: Chain | null, owner: { piece: PieceNode, prop: string } | null, index: number }} Found
 */

function* walkChain(chain, track, owner) {
  yield { node: chain, role: 'chain', track, chain: null, owner, index: -1 }
  yield { node: chain.head, role: 'head', track, chain, owner, index: -1 }
  yield* walkNested(chain.head, track)
  for (let i = 0; i < chain.links.length; i++) {
    yield { node: chain.links[i], role: 'link', track, chain, owner, index: i }
    yield* walkNested(chain.links[i], track)
  }
}

function* walkNested(node, track) {
  if (node.type === 'piece') {
    for (const [prop, v] of Object.entries(node.props)) {
      if (v && v.t === 'chain') yield* walkChain(v.chain, track, { piece: node, prop })
    }
  } else if (node.type === 'literal' && node.value && node.value.t === 'chain') {
    yield* walkChain(node.value.chain, track, null)
  }
}

/** Every node of the program with its position, in tree order (the program itself first). @returns {Generator<Found>} */
export function* walk(/** @type {Program} */ program) {
  yield { node: program, role: 'program', track: null, chain: null, owner: null, index: -1 }
  for (let i = 0; i < program.children.length; i++) {
    const s = /** @type {any} */ (program.children[i])
    const isTrack = s.type === 'track'
    yield { node: s, role: isTrack ? 'track' : 'statement', track: isTrack ? s : null, chain: null, owner: null, index: i }
    if (isTrack) yield* walkChain(s.chain, s, null)
  }
  yield { node: program.voice, role: 'voice', track: null, chain: null, owner: null, index: -1 }
}

/** @returns {Found | undefined} */
export function findNode(/** @type {Program} */ program, /** @type {string} */ id) {
  for (const f of walk(program)) if (f.node.id === id) return f
  return undefined
}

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
    } else if (n.type === 'piece') {
      for (const v of Object.values(n.props)) if (v && /** @type {any} */ (v).t === 'chain') visit(/** @type {any} */ (v).chain)
    } else if (n.type === 'literal' && n.value && n.value.t === 'chain') visit(n.value.chain)
  }
  visit(node)
  return out
}

/** A deep copy of a node with every id replaced by a fresh one. */
export function cloneWithNewIds(/** @type {any} */ node, /** @type {{ next(): string }} */ ids) {
  const copy = structuredClone(node)
  const visit = (/** @type {any} */ n) => {
    if (!n || typeof n !== 'object') return
    if (typeof n.id === 'string') n.id = ids.next()
    if (n.type === 'track') visit(n.chain)
    else if (n.type === 'chain') {
      visit(n.head)
      n.links.forEach(visit)
    } else if (n.type === 'piece') {
      for (const v of Object.values(n.props)) if (v && /** @type {any} */ (v).t === 'chain') visit(/** @type {any} */ (v).chain)
    } else if (n.type === 'literal' && n.value && n.value.t === 'chain') visit(n.value.chain)
  }
  visit(copy)
  return copy
}
