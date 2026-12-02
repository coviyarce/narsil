// Undoable commands over the node tree (PLAN 3.3, 3.5, 3.6). Each is a pure function
//   (program, manifest, request) -> { program, inverse, coalesceKey? } | { refused: 'plain-language reason' }
// A command never touches its argument: it copies the path from the root to the change and shares the rest.
// `inverse` is the program as it was before. Programs returned here are deep-frozen in development and tests.
// Ids come from meta.nextId and never repeat, even after a delete.

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/tree').Value} Value */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */
/** @typedef {{ program: Program, inverse: Program, coalesceKey?: string, noop?: boolean }} Done */
/** @typedef {{ refused: string }} Refused */

import { freezeInDev, mapNode, updateNode } from './immutable.js'
import { lowestFreeOrbit, uniqueLabel } from './labels.js'
import { cloneWithNewIds, createPiece, createTrack, findNode, idsFor, mixerPiece, subtreeIds, tracksOf, withIds } from './nodes.js'

const refuse = (/** @type {string} */ reason) => ({ refused: reason })

/** Close a command: write the id counter back, freeze in dev, pair the result with its inverse. */
function done(/** @type {Program} */ prev, /** @type {Program} */ next, ids = undefined, coalesceKey = '') {
  const program = freezeInDev(ids ? withIds(next, ids) : next)
  /** @type {Done} */
  const result = { program, inverse: prev }
  if (coalesceKey) result.coalesceKey = coalesceKey
  return result
}

/** Which Value shapes each property type accepts. */
const VALUE_SHAPES = {
  number: ['num', 'live', 'raw'],
  enum: ['name', 'raw'],
  sound: ['name', 'raw'],
  kit: ['name', 'raw'],
  scale: ['name', 'raw'],
  text: ['name', 'mini', 'raw'],
  rhythm: ['rhythm', 'raw'],
  notes: ['mini', 'chain', 'raw'],
  pattern: ['mini', 'chain', 'rhythm', 'raw'],
  trackref: ['track'],
  chain: ['chain', 'raw'],
  chains: ['chains', 'raw'],
  fn: ['raw']
}

/** Free-form Voice and Master properties are fixed by the engine contract (PLAN 5.3); numbers only. */
const VOICE_PROPS = ['level', 'echo', 'space', 'lowcut']
const MASTER_PROPS = ['djf']
const VOICE_MODES = ['off', 'wet', 'full']

/** The stage of a chain link: its piece's stage; a raw node takes no stage (null). */
const stageOf = (manifest, node) => (node.type === 'piece' ? manifest.byId(node.piece)?.stage ?? null : null)

const isMixerNode = (manifest, node) => node.type === 'piece' && manifest.byId(node.piece)?.stage === 4

/** Index at which a piece of this stage lands: the end of its stage, before every later stage. */
function insertIndex(manifest, links, stage) {
  let at = 0
  links.forEach((l, i) => {
    const s = stageOf(manifest, l)
    if (s !== null && s <= stage) at = i + 1
  })
  return at
}

const insertAt = (arr, i, item) => [...arr.slice(0, i), item, ...arr.slice(i)]

/** Delete every duck (track reference) that points at one of the removed track ids, wherever it is stored. */
function clearTrackRefs(program, removed) {
  const gone = new Set(removed)
  return mapNode(program, (n) => {
    if (!n.props || (n.type !== 'piece' && n.type !== 'master' && n.type !== 'voice')) return n
    const keys = Object.keys(n.props).filter((k) => n.props[k]?.t === 'track' && gone.has(n.props[k].ref))
    if (!keys.length) return n
    const props = { ...n.props }
    for (const k of keys) delete props[k]
    return { ...n, props }
  })
}

/** Forget display names, colours, tags and pinned controls of nodes that no longer exist. */
function cleanMeta(program, ids) {
  const gone = new Set(ids)
  const m = program.meta
  const drop = (rec) => (Object.keys(rec).some((k) => gone.has(k)) ? Object.fromEntries(Object.entries(rec).filter(([k]) => !gone.has(k))) : rec)
  const pinned = m.pinned.some((p) => gone.has(p.nodeId)) ? m.pinned.filter((p) => !gone.has(p.nodeId)) : m.pinned
  const meta = { ...m, displayNames: drop(m.displayNames), colors: drop(m.colors), tags: drop(m.tags), pinned }
  return { ...program, meta }
}

// ---------------------------------------------------------------- addPiece

/**
 * Add a piece where its manifest placement says (PLAN 3.5):
 *  - 'new-track': a new track below `trackId` (or at the end, before Master), with an automatic Mixer;
 *  - 'on-track': a link on the track `trackId` (or on a layer chain `chainId`), at the end of its stage; never
 *    inside a pattern;
 *  - 'in-pattern': a link in the pattern chain `chainId`, or in the pattern property `patternOf = { nodeId, prop }`
 *    (a plain pattern value becomes a nested chain with the old value as its head); never on a track.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ pieceId: string, trackId?: string, chainId?: string, patternOf?: { nodeId: string, prop: string }, displayName?: string }} req
 * @returns {Done | Refused}
 */
export function addPiece(program, manifest, req) {
  const piece = manifest.byId(req.pieceId)
  if (!piece) return refuse(`There is no piece called '${req.pieceId}'.`)
  const ids = idsFor(program)

  if (piece.placement === 'new-track') {
    if (!mixerPiece(manifest)) return refuse('This palette has no Mixer, so a track cannot be made.')
    let at = program.children.findIndex((s) => s.type === 'master')
    if (at < 0) at = program.children.length
    if (req.trackId !== undefined) {
      const t = program.children.findIndex((s) => s.id === req.trackId && s.type === 'track')
      if (t < 0) return refuse('The track to add below is not in the project.')
      at = t + 1
    }
    const track = createTrack(manifest, { pieceId: piece.id, displayName: req.displayName, program, ids })
    const next = {
      ...program,
      children: insertAt(program.children, at, track),
      meta: { ...program.meta, displayNames: { ...program.meta.displayNames, [track.id]: req.displayName || piece.label } }
    }
    return done(program, next, ids)
  }

  if (piece.stage === 4) return refuse('Every track already has a Mixer, and it cannot be added twice.')

  if (piece.placement === 'in-pattern') {
    if (piece.stage === 0) return refuse(`${piece.label} starts a pattern, so it cannot go inside one.`)
    const link = createPiece(manifest, piece.id, ids)
    if (req.patternOf) {
      const host = findNode(program, req.patternOf.nodeId, manifest)
      const hostPiece = host && host.node.type === 'piece' ? manifest.byId(host.node.piece) : undefined
      const prop = hostPiece?.props.find((p) => p.name === req.patternOf.prop)
      if (!host || !prop || (prop.type !== 'pattern' && prop.type !== 'notes')) {
        return refuse(`${piece.label} goes inside a pattern. Select a Notes pattern first.`)
      }
      const value = host.node.props[prop.name]
      if (value && value.t === 'chain') {
        const chain = value.chain
        const next = updateNode(program, chain.id, (c) => ({ ...c, links: insertAt(c.links, insertIndex(manifest, c.links, piece.stage), link) }))
        return done(program, next, ids)
      }
      const chain = {
        type: 'chain',
        id: ids.next(),
        head: { type: 'literal', id: ids.next(), value: value ?? { t: 'mini', src: '' } },
        links: [link]
      }
      const next = updateNode(program, host.node.id, (n) => ({ ...n, props: { ...n.props, [prop.name]: { t: 'chain', chain } } }))
      return done(program, next, ids)
    }
    const f = req.chainId ? findNode(program, req.chainId, manifest) : undefined
    if (!f || f.node.type !== 'chain') return refuse(`${piece.label} goes inside a pattern. Select a pattern first.`)
    if (f.kind !== 'pattern') return refuse(`${piece.label} goes inside a pattern, and the selected chain is not a pattern.`)
    const next = updateNode(program, f.node.id, (c) => ({ ...c, links: insertAt(c.links, insertIndex(manifest, c.links, piece.stage), link) }))
    return done(program, next, ids)
  }

  // on-track
  if (piece.stage === 0) return refuse(`${piece.label} starts a track. Add it as a new track instead of onto this one.`)
  let chain
  if (req.chainId) {
    const f = findNode(program, req.chainId, manifest)
    if (!f || f.node.type !== 'chain') return refuse('The chain to add to is not in the project.')
    if (f.kind === 'pattern') return refuse(`${piece.label} goes on a track, not inside a pattern.`)
    chain = f.node
  } else {
    if (!req.trackId) return refuse(`${piece.label} goes on a track. Select a track first.`)
    const t = tracksOf(program).find((x) => x.id === req.trackId)
    if (!t) return refuse('The track to add to is not in the project.')
    chain = t.chain
  }
  if (piece.stage === 2 && chain.links.some((l) => l.type === 'piece' && l.piece === piece.id)) {
    return refuse(`This track already has a ${piece.label}. Change that one instead.`)
  }
  const link = createPiece(manifest, piece.id, ids)
  const next = updateNode(program, chain.id, (c) => ({ ...c, links: insertAt(c.links, insertIndex(manifest, c.links, piece.stage), link) }))
  return done(program, next, ids)
}

// ---------------------------------------------------------------- addLayer

/**
 * Add a layer to a container (Layer): a new chain headed by `pieceId` (a stage 0 piece the container accepts).
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ containerId: string, pieceId: string }} req
 * @returns {Done | Refused}
 */
export function addLayer(program, manifest, req) {
  const host = findNode(program, req.containerId, manifest)
  const hostPiece = host && host.node.type === 'piece' ? manifest.byId(host.node.piece) : undefined
  const slot = hostPiece?.props.find((p) => p.type === 'chains')
  if (!host || !hostPiece || !slot) return refuse('That piece does not hold layers.')
  const piece = manifest.byId(req.pieceId)
  if (!piece) return refuse(`There is no piece called '${req.pieceId}'.`)
  if (piece.stage !== 0) return refuse(`${piece.label} cannot start a layer.`)
  if (hostPiece.accepts && !hostPiece.accepts.includes(piece.kind)) return refuse(`${hostPiece.label} does not take ${piece.label}.`)
  const ids = idsFor(program)
  const chain = { type: 'chain', id: ids.next(), head: createPiece(manifest, piece.id, ids), links: [] }
  const next = updateNode(program, host.node.id, (n) => {
    const cur = n.props[slot.name]
    const chains = cur && cur.t === 'chains' ? [...cur.chains, chain] : [chain]
    return { ...n, props: { ...n.props, [slot.name]: { t: 'chains', chains } } }
  })
  return done(program, next, ids)
}

// ---------------------------------------------------------------- removePiece

/**
 * Remove a piece. A Mixer cannot be removed. Removing a track's head removes the whole track (so does passing the
 * track's id). Removing a track clears every duck that pointed at it. A top-level raw statement can be removed.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ nodeId: string }} req
 * @returns {Done | Refused}
 */
export function removePiece(program, manifest, req) {
  const f = findNode(program, req.nodeId, manifest)
  if (!f) return refuse('That piece is not in the project.')
  const node = f.node
  if (isMixerNode(manifest, node)) return refuse('A track always has a Mixer, so it cannot be removed.')

  if (f.role === 'track' || (f.role === 'head' && f.kind === 'track')) {
    const track = f.track
    const removed = subtreeIds(track)
    const kept = { ...program, children: program.children.filter((s) => s !== track) }
    return done(program, cleanMeta(clearTrackRefs(kept, [track.id]), removed))
  }
  if (f.role === 'link') {
    const removed = subtreeIds(node)
    const next = updateNode(program, f.chain.id, (c) => ({ ...c, links: c.links.filter((l) => l !== node) }))
    return done(program, cleanMeta(next, removed))
  }
  if (f.role === 'statement' && (node.type === 'master' || node.type === 'raw')) {
    const next = { ...program, children: program.children.filter((s) => s !== node) }
    return done(program, cleanMeta(next, subtreeIds(node)))
  }
  if (f.role === 'head') return refuse('A pattern needs its starting value. Remove the whole piece that holds it instead.')
  return refuse('That cannot be removed.')
}

// ---------------------------------------------------------------- movePiece

/**
 * Move a piece to another place among the pieces of its own stage. `toIndex` counts within that stage only,
 * from 0. Moving a piece to where it already is returns `{ program, inverse: program, noop: true }`.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ nodeId: string, toIndex: number }} req
 * @returns {Done | Refused}
 */
export function movePiece(program, manifest, req) {
  const f = findNode(program, req.nodeId, manifest)
  if (!f || f.role !== 'link') return refuse('Only a piece in a chain can be moved.')
  if (f.node.type !== 'piece') return refuse('Code you wrote by hand stays where it is.')
  const stage = stageOf(manifest, f.node)
  if (stage === 4) return refuse('The Mixer always stays last.')
  const slots = []
  f.chain.links.forEach((l, i) => {
    if (l.type === 'piece' && stageOf(manifest, l) === stage) slots.push(i)
  })
  if (!Number.isInteger(req.toIndex) || req.toIndex < 0 || req.toIndex >= slots.length) {
    return refuse(`Pick a place from 1 to ${slots.length} among the pieces of this stage.`)
  }
  const from = slots.indexOf(f.index)
  if (req.toIndex === from) return { program, inverse: program, noop: true }
  const next = updateNode(program, f.chain.id, (c) => {
    const group = slots.map((i) => c.links[i])
    const [item] = group.splice(from, 1)
    group.splice(req.toIndex, 0, item)
    const links = [...c.links]
    slots.forEach((slot, k) => (links[slot] = group[k]))
    return { ...c, links }
  })
  return done(program, next)
}

// ---------------------------------------------------------------- setProp

const BPM = { min: 20, max: 300 }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const isNumberValue = (v) => v && (v.t === 'num' || v.t === 'live') && Number.isFinite(v.v)

/**
 * Set one property. `value: null` clears it (back to the default). Numbers are held inside the property's range.
 * A hidden property (the automatic orbit) cannot be set. Chain values arrive with fresh ids. Repeated calls on
 * the same property carry one `coalesceKey`, so the history can fold a knob drag into one step.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ nodeId: string, prop: string, value: Value | null }} req
 * @returns {Done | Refused}
 */
export function setProp(program, manifest, req) {
  const f = findNode(program, req.nodeId, manifest)
  if (!f) return refuse('That piece is not in the project.')
  const node = f.node
  const key = `setProp:${req.nodeId}:${req.prop}`
  /** @type {any} */
  let value = req.value

  if (node.type === 'tempo') {
    if (req.prop !== 'bpm' || !isNumberValue(value) || value.t !== 'num') return refuse('Tempo is a number of beats per minute.')
    const bpm = Math.min(BPM.max, Math.max(BPM.min, value.v))
    if (bpm === node.bpm) return refuse('Nothing changed.')
    return done(program, updateNode(program, node.id, (n) => ({ ...n, bpm })), undefined, key)
  }
  if (node.type !== 'piece' && node.type !== 'master' && node.type !== 'voice') return refuse('That has no properties to set.')

  if (node.type === 'voice' && req.prop === 'mode') {
    if (!value || value.t !== 'name' || !VOICE_MODES.includes(value.v)) return refuse('The voice is off, wet or full.')
    if (node.mode === value.v) return refuse('Nothing changed.')
    return done(program, updateNode(program, node.id, (n) => ({ ...n, mode: value.v })), undefined, key)
  }

  const piece = node.type === 'piece' ? manifest.byId(node.piece) : undefined
  const def = piece?.props.find((p) => p.name === req.prop)
  if (node.type === 'piece' && !def) return refuse(`${piece?.label ?? 'That piece'} has no property called '${req.prop}'.`)
  if (def?.hidden) return refuse(`${def.label} is set automatically and cannot be changed.`)
  if (node.type === 'voice' && !VOICE_PROPS.includes(req.prop)) return refuse(`The voice has no property called '${req.prop}'.`)
  if (node.type === 'master' && !MASTER_PROPS.includes(req.prop)) return refuse(`Master has no property called '${req.prop}'.`)

  const write = (props) => done(program, updateNode(program, node.id, (n) => ({ ...n, props })), ids, key)
  const ids = idsFor(program)

  if (value === null) {
    if (!(req.prop in node.props)) return refuse('Nothing changed.')
    const props = { ...node.props }
    delete props[req.prop]
    return write(props)
  }
  if (!value || typeof value !== 'object' || typeof value.t !== 'string') return refuse('That is not a value a property can hold.')
  if (def && !(VALUE_SHAPES[def.type] ?? []).includes(value.t)) return refuse(`${def.label} does not take a value of that kind.`)
  if (!def && !isNumberValue(value)) return refuse('That property takes a number.')

  if (value.t === 'mini' && (typeof value.src !== 'string' || /["\\\n\r]/.test(value.src))) {
    return refuse('A pattern cannot contain a double quote, a backslash or a line break.')
  }
  if (value.t === 'name' && (typeof value.v !== 'string' || /[\n\r]/.test(value.v))) return refuse('A name cannot contain a line break.')

  if (value.t === 'num') {
    if (!Number.isFinite(value.v)) return refuse(`${def?.label ?? 'That property'} needs a number.`)
    let v = value.v
    if (def?.min !== undefined) v = Math.max(def.min, v)
    if (def?.max !== undefined) v = Math.min(def.max, v)
    value = { t: 'num', v }
  } else if (value.t === 'live') {
    if (![value.v, value.min, value.max].every(Number.isFinite) || value.min >= value.max) return refuse('A live value needs a number inside a range.')
    value = { ...value, v: Math.min(value.max, Math.max(value.min, value.v)) }
  } else if (value.t === 'track') {
    const target = tracksOf(program).find((t) => t.id === value.ref)
    if (!target) return refuse('That track is not in the project.')
    if (f.track && target.id === f.track.id) return refuse('A track cannot duck itself.')
  } else if (value.t === 'rhythm') {
    if (!Array.isArray(value.steps) || value.steps.length !== value.bars * 16) return refuse('A rhythm has 16 steps for each bar.')
  } else if (value.t === 'chain' || value.t === 'chains') {
    if (value.t === 'chain' ? value.chain?.type !== 'chain' : !Array.isArray(value.chains)) return refuse('That is not a chain.')
    value = cloneWithNewIds(value, ids) // a pasted or restored chain must not share ids with the tree
  }

  if (same(node.props[req.prop], value)) return refuse('Nothing changed.')
  return write({ ...node.props, [req.prop]: value })
}

// ---------------------------------------------------------------- setTrackState

/**
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ trackId: string, state: 'on' | 'mute' | 'solo' }} req
 * @returns {Done | Refused}
 */
export function setTrackState(program, manifest, req) {
  if (!['on', 'mute', 'solo'].includes(req.state)) return refuse('A track is on, muted or solo.')
  const t = tracksOf(program).find((x) => x.id === req.trackId)
  if (!t) return refuse('That track is not in the project.')
  if (t.state === req.state) return refuse('Nothing changed.')
  return done(program, updateNode(program, t.id, (n) => ({ ...n, state: req.state })))
}

// ---------------------------------------------------------------- duplicate

/**
 * Copy a track just below itself: new label (`kick2`, `kick3`), the lowest free orbit and all-new ids. A duck on
 * the copy still points at the same target.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ trackId: string }} req
 * @returns {Done | Refused}
 */
export function duplicate(program, manifest, req) {
  const at = program.children.findIndex((s) => s.id === req.trackId && s.type === 'track')
  if (at < 0) return refuse('That track is not in the project.')
  const ids = idsFor(program)
  const src = /** @type {any} */ (program.children[at])
  const copy = cloneWithNewIds(src, ids)
  const tracks = tracksOf(program)
  copy.label = uniqueLabel(src.label, tracks.map((t) => t.label))
  copy.orbit = lowestFreeOrbit(tracks.map((t) => t.orbit))
  const m = program.meta
  const meta = { ...m, displayNames: { ...m.displayNames, [copy.id]: `${m.displayNames[src.id] ?? src.label} copy` } }
  if (m.colors[src.id]) meta.colors = { ...m.colors, [copy.id]: m.colors[src.id] }
  if (m.tags[src.id]) meta.tags = { ...m.tags, [copy.id]: [...m.tags[src.id]] }
  return done(program, { ...program, children: insertAt(program.children, at + 1, copy), meta }, ids)
}

// ---------------------------------------------------------------- wrap

/** The manifest's stack: a container piece whose function is `stack` (Layer in the palette), id 'layer' or 'stack'. */
function stackPiece(manifest) {
  return manifest.byMethod('stack')?.piece ?? manifest.byId('layer') ?? manifest.byId('stack')
}

/**
 * Wrap a track's sound in a stack (Layer). The head, the transforms and the Synth move into the stack's first
 * layer; the modules and the Mixer stay outside, so every layer shares the track's orbit and its Mixer.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ trackId: string }} req
 * @returns {Done | Refused}
 */
export function wrap(program, manifest, req) {
  const t = tracksOf(program).find((x) => x.id === req.trackId)
  if (!t) return refuse('That track is not in the project.')
  const stack = stackPiece(manifest)
  const slot = stack?.props.find((p) => p.type === 'chains' || p.type === 'chain')
  if (!stack || stack.kind !== 'container' || !slot) return refuse('This palette has no Layer piece to wrap with.')
  if (t.chain.head.type === 'piece' && t.chain.head.piece === stack.id) return refuse('This track is already layered.')
  const ids = idsFor(program)
  const inner = t.chain.links.filter((l) => {
    const s = stageOf(manifest, l)
    return s !== null && s < 3
  })
  const outer = t.chain.links.filter((l) => !inner.includes(l))
  const head = createPiece(manifest, stack.id, ids)
  /** @type {any} */
  const child = { type: 'chain', id: ids.next(), head: t.chain.head, links: inner }
  head.props[slot.name] = slot.type === 'chains' ? { t: 'chains', chains: [child] } : { t: 'chain', chain: child }
  const next = updateNode(program, t.id, (n) => ({ ...n, chain: { ...n.chain, head, links: outer } }))
  return done(program, next, ids)
}
