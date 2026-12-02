// Undoable commands over the node tree (PLAN 3.3, 3.5, 3.6). Each is a pure function
//   (program, manifest, request) -> { program, inverse, coalesceKey? } | { refused: 'plain-language reason' }
// `program` is a new object (the argument is never touched). `inverse` is the program as it was before: applying it
// undoes the command exactly (deep equal). Refusals say, in plain words, why the change does not fit.

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/tree').Value} Value */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */
/** @typedef {{ program: Program, inverse: Program, coalesceKey?: string }} Done */
/** @typedef {{ refused: string }} Refused */

import { lowestFreeOrbit, uniqueLabel } from './labels.js'
import { cloneWithNewIds, createPiece, createTrack, findNode, idsFor, mixerPiece, subtreeIds, tracksOf, walk } from './nodes.js'

const refuse = (/** @type {string} */ reason) => ({ refused: reason })
const done = (/** @type {Program} */ prev, /** @type {Program} */ next, /** @type {string} */ coalesceKey) =>
  /** @type {Done} */ (coalesceKey ? { program: next, inverse: prev, coalesceKey } : { program: next, inverse: prev })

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
  chains: ['chain', 'raw'],
  fn: ['raw']
}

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

/** Delete every duck (track reference) that points at one of the removed track ids, wherever it is stored. */
function clearTrackRefs(program, removed) {
  const gone = new Set(removed)
  const clean = (props) => {
    for (const [k, v] of Object.entries(props ?? {})) if (v && v.t === 'track' && gone.has(v.ref)) delete props[k]
  }
  for (const f of walk(program)) {
    if (f.node.type === 'piece' || f.node.type === 'master') clean(f.node.props)
  }
  clean(program.voice.props)
}

/** Forget display names, colours, tags and pinned controls of nodes that no longer exist. */
function cleanMeta(program, ids) {
  const m = program.meta
  const gone = new Set(ids)
  for (const key of ['displayNames', 'colors', 'tags']) for (const id of Object.keys(m[key])) if (gone.has(id)) delete m[key][id]
  m.pinned = m.pinned.filter((p) => !gone.has(p.nodeId))
}

// ---------------------------------------------------------------- addPiece

/**
 * Add a piece where its manifest placement says (PLAN 3.5):
 *  - 'new-track': a new track below `trackId` (or at the end, before Master), with an automatic Mixer;
 *  - 'on-track': a link on the track `trackId` (or on the nested chain `chainId`), at the end of its stage;
 *  - 'in-pattern': a link in the pattern chain `chainId`, or in the pattern property `patternOf = { nodeId, prop }`
 *    (a plain pattern value becomes a nested chain with the old value as its head).
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ pieceId: string, trackId?: string, chainId?: string, patternOf?: { nodeId: string, prop: string }, displayName?: string }} req
 * @returns {Done | Refused}
 */
export function addPiece(program, manifest, req) {
  const piece = manifest.byId(req.pieceId)
  if (!piece) return refuse(`There is no piece called '${req.pieceId}'.`)
  const work = structuredClone(program)
  const ids = idsFor(work)

  if (piece.placement === 'new-track') {
    if (!mixerPiece(manifest)) return refuse('This palette has no Mixer, so a track cannot be made.')
    let at = work.children.findIndex((s) => s.type === 'master')
    if (at < 0) at = work.children.length
    if (req.trackId !== undefined) {
      const t = work.children.findIndex((s) => s.id === req.trackId && s.type === 'track')
      if (t < 0) return refuse('The track to add below is not in the project.')
      at = t + 1
    }
    const track = createTrack(manifest, { pieceId: piece.id, displayName: req.displayName, program: work, ids })
    work.children.splice(at, 0, track)
    work.meta.displayNames[track.id] = req.displayName || piece.label
    return done(program, work, '')
  }

  if (piece.stage === 4) return refuse('Every track already has a Mixer, and it cannot be added twice.')

  if (piece.placement === 'in-pattern') {
    if (piece.stage === 0) return refuse(`${piece.label} starts a pattern, so it cannot go inside one.`)
    let chain
    if (req.patternOf) {
      const host = findNode(work, req.patternOf.nodeId)
      const hostPiece = host && host.node.type === 'piece' ? manifest.byId(host.node.piece) : undefined
      const prop = hostPiece?.props.find((p) => p.name === req.patternOf.prop)
      if (!host || !prop || (prop.type !== 'pattern' && prop.type !== 'notes')) {
        return refuse(`${piece.label} goes inside a pattern. Select a Notes or Drum pattern first.`)
      }
      let value = host.node.props[prop.name]
      if (!value || value.t !== 'chain') {
        value = {
          t: 'chain',
          chain: {
            type: 'chain',
            id: ids.next(),
            head: { type: 'literal', id: ids.next(), value: value ?? { t: 'mini', src: '' } },
            links: []
          }
        }
        host.node.props[prop.name] = value
      }
      chain = value.chain
    } else {
      const f = req.chainId ? findNode(work, req.chainId) : undefined
      if (!f || f.node.type !== 'chain' || !f.owner) return refuse(`${piece.label} goes inside a pattern. Select a pattern first.`)
      const ownerType = manifest.byId(f.owner.piece.piece)?.props.find((p) => p.name === f.owner.prop)?.type
      if (ownerType !== 'pattern' && ownerType !== 'notes') return refuse(`${piece.label} goes inside a pattern, and the selected chain is not a pattern.`)
      chain = f.node
    }
    chain.links.splice(insertIndex(manifest, chain.links, piece.stage), 0, createPiece(manifest, piece.id, ids))
    return done(program, work, '')
  }

  // on-track
  if (piece.stage === 0) return refuse(`${piece.label} starts a track. Add it as a new track instead of onto this one.`)
  let chain
  if (req.chainId) {
    const f = findNode(work, req.chainId)
    if (!f || f.node.type !== 'chain') return refuse('The chain to add to is not in the project.')
    const ownerType = f.owner ? manifest.byId(f.owner.piece.piece)?.props.find((p) => p.name === f.owner.prop)?.type : undefined
    if (f.owner && ownerType !== 'chain' && ownerType !== 'chains') return refuse(`${piece.label} goes on a track, not inside a pattern.`)
    chain = f.node
  } else {
    if (!req.trackId) return refuse(`${piece.label} goes on a track. Select a track first.`)
    const t = tracksOf(work).find((x) => x.id === req.trackId)
    if (!t) return refuse('The track to add to is not in the project.')
    chain = t.chain
  }
  if (piece.stage === 2 && chain.links.some((l) => l.type === 'piece' && l.piece === piece.id)) {
    return refuse(`This track already has a ${piece.label}. Change that one instead.`)
  }
  chain.links.splice(insertIndex(manifest, chain.links, piece.stage), 0, createPiece(manifest, piece.id, ids))
  return done(program, work, '')
}

// ---------------------------------------------------------------- removePiece

/**
 * Remove a piece. A Mixer cannot be removed. Removing a track's head removes the whole track (so does passing the
 * track's id). Removing a track clears every duck that pointed at it.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ nodeId: string }} req
 * @returns {Done | Refused}
 */
export function removePiece(program, manifest, req) {
  const f = findNode(program, req.nodeId)
  if (!f) return refuse('That piece is not in the project.')
  const node = f.node
  if (isMixerNode(manifest, node)) return refuse('A track always has a Mixer, so it cannot be removed.')
  const work = structuredClone(program)
  const w = findNode(work, req.nodeId)

  if (f.role === 'track' || (f.role === 'head' && f.track && f.chain === f.track.chain)) {
    const track = f.role === 'track' ? w.node : work.children.find((s) => s.id === f.track.id)
    const removed = subtreeIds(track)
    work.children = work.children.filter((s) => s !== track)
    clearTrackRefs(work, [track.id])
    cleanMeta(work, removed)
    return done(program, work, '')
  }
  if (f.role === 'link') {
    const removed = subtreeIds(node)
    w.chain.links.splice(f.index, 1)
    cleanMeta(work, removed)
    return done(program, work, '')
  }
  if (f.role === 'statement' && node.type === 'master') {
    const removed = subtreeIds(node)
    work.children = work.children.filter((s) => s.id !== node.id)
    cleanMeta(work, removed)
    return done(program, work, '')
  }
  if (f.role === 'head') return refuse('A pattern needs its starting value. Remove the whole piece that holds it instead.')
  return refuse('That cannot be removed.')
}

// ---------------------------------------------------------------- movePiece

/**
 * Move a piece to another place among the pieces of its own stage. `toIndex` counts within that stage only.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ nodeId: string, toIndex: number }} req
 * @returns {Done | Refused}
 */
export function movePiece(program, manifest, req) {
  const f = findNode(program, req.nodeId)
  if (!f || f.role !== 'link') return refuse('Only a piece in a chain can be moved.')
  if (f.node.type !== 'piece') return refuse('Code you wrote by hand stays where it is.')
  const stage = stageOf(manifest, f.node)
  if (stage === 4) return refuse('The Mixer always stays last.')
  const slots = []
  f.chain.links.forEach((l, i) => {
    if (l.type === 'piece' && stageOf(manifest, l) === stage) slots.push(i)
  })
  const from = slots.indexOf(f.index)
  if (!Number.isInteger(req.toIndex) || req.toIndex < 0 || req.toIndex >= slots.length) {
    return refuse(`There is no place ${req.toIndex + 1} among the pieces of this stage (it has ${slots.length}).`)
  }
  if (req.toIndex === from) return refuse('The piece is already there.')
  const work = structuredClone(program)
  const w = findNode(work, req.nodeId)
  const group = slots.map((i) => w.chain.links[i])
  const [item] = group.splice(from, 1)
  group.splice(req.toIndex, 0, item)
  slots.forEach((slot, k) => (w.chain.links[slot] = group[k]))
  return done(program, work, '')
}

// ---------------------------------------------------------------- setProp

const BPM = { min: 20, max: 300 }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Set one property. `value: null` clears it (back to the default). Numbers are held inside the property's range.
 * Repeated calls on the same property carry one `coalesceKey`, so the history can fold a knob drag into one step.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ nodeId: string, prop: string, value: Value | null }} req
 * @returns {Done | Refused}
 */
export function setProp(program, manifest, req) {
  const f = findNode(program, req.nodeId)
  if (!f) return refuse('That piece is not in the project.')
  const work = structuredClone(program)
  const w = findNode(work, req.nodeId)
  const key = `setProp:${req.nodeId}:${req.prop}`
  /** @type {any} */
  let value = req.value

  if (w.node.type === 'tempo') {
    if (req.prop !== 'bpm' || !value || value.t !== 'num' || !Number.isFinite(value.v)) return refuse('Tempo is a number of beats per minute.')
    const bpm = Math.min(BPM.max, Math.max(BPM.min, value.v))
    if (bpm === w.node.bpm) return refuse('Nothing changed.')
    w.node.bpm = bpm
    return done(program, work, key)
  }
  if (w.node.type !== 'piece' && w.node.type !== 'master' && w.node.type !== 'voice') return refuse('That has no properties to set.')

  const piece = w.node.type === 'piece' ? manifest.byId(w.node.piece) : undefined
  const def = piece?.props.find((p) => p.name === req.prop)
  if (w.node.type === 'piece' && !def) return refuse(`${piece?.label ?? 'That piece'} has no property called '${req.prop}'.`)

  if (value === null) {
    if (!(req.prop in w.node.props)) return refuse('Nothing changed.')
    delete w.node.props[req.prop]
    return done(program, work, key)
  }
  if (!value || typeof value !== 'object' || typeof value.t !== 'string') return refuse('That is not a value a property can hold.')
  if (def && !(VALUE_SHAPES[def.type] ?? []).includes(value.t)) return refuse(`${def.label} does not take a value of that kind.`)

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
    const target = tracksOf(work).find((t) => t.id === value.ref)
    if (!target) return refuse('That track is not in the project.')
    if (w.track && target.id === w.track.id) return refuse('A track cannot duck itself.')
  } else if (value.t === 'rhythm' && (!Array.isArray(value.steps) || value.steps.length !== value.bars * 16)) {
    return refuse('A rhythm has 16 steps for each bar.')
  }

  if (same(w.node.props[req.prop], value)) return refuse('Nothing changed.')
  w.node.props[req.prop] = value
  return done(program, work, key)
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
  const work = structuredClone(program)
  tracksOf(work).find((x) => x.id === req.trackId).state = req.state
  return done(program, work, '')
}

// ---------------------------------------------------------------- duplicate

/**
 * Copy a track just below itself: new label (`kick2`), the lowest free orbit and all-new ids. A duck on the copy
 * still points at the same target.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {{ trackId: string }} req
 * @returns {Done | Refused}
 */
export function duplicate(program, manifest, req) {
  const at = program.children.findIndex((s) => s.id === req.trackId && s.type === 'track')
  if (at < 0) return refuse('That track is not in the project.')
  const work = structuredClone(program)
  const ids = idsFor(work)
  const src = /** @type {any} */ (work.children[at])
  const copy = cloneWithNewIds(src, ids)
  const tracks = tracksOf(work)
  copy.label = uniqueLabel(src.label, tracks.map((t) => t.label))
  copy.orbit = lowestFreeOrbit(tracks.map((t) => t.orbit))
  work.children.splice(at + 1, 0, copy)
  work.meta.displayNames[copy.id] = `${work.meta.displayNames[src.id] ?? src.label} copy`
  if (work.meta.colors[src.id]) work.meta.colors[copy.id] = work.meta.colors[src.id]
  if (work.meta.tags[src.id]) work.meta.tags[copy.id] = [...work.meta.tags[src.id]]
  return done(program, work, '')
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
  const work = structuredClone(program)
  const track = tracksOf(work).find((x) => x.id === req.trackId)
  const ids = idsFor(work)
  const inner = track.chain.links.filter((l) => {
    const s = stageOf(manifest, l)
    return s !== null && s < 3
  })
  const outer = track.chain.links.filter((l) => !inner.includes(l))
  const head = createPiece(manifest, stack.id, ids)
  head.props[slot.name] = { t: 'chain', chain: { type: 'chain', id: ids.next(), head: track.chain.head, links: inner } }
  track.chain.head = head
  track.chain.links = outer
  return done(program, work, '')
}
