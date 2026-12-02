// Helpers for building snippets and templates through the tree API only (PLAN 3.5, 3.6). Every change goes through
// a command (addPiece, setProp, setTrackState); ids come from the commands and the tree's allocator, never typed by
// hand. Meta writes (tags, pins) have no command in the tree API yet, so they are the two small functions at the
// bottom, and the report lists them as a gap.

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/tree').Value} Value */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */

import { addPiece, idsFor, setProp, setTrackState, tracksOf, walk } from '../tree/index.js'
import { withIds } from '../tree/nodes.js'

const NO_CHANGE = 'Nothing changed.'

/** A command result that must succeed. A refusal here is a bug in a snippet, so it throws with the reason. */
/** @param {any} result */
function must(result, what) {
  if (result.refused) throw new Error(`${what}: ${result.refused}`)
  return result.program
}

// ---------------------------------------------------------------- values

/** A plain number value. */
export const num = (v) => ({ t: 'num', v })
/** A live value: printed as slider(v, min, max) and turned in the Perform bar. */
export const live = (v, min, max) => ({ t: 'live', v, min, max })
/** A word: a sound, a kit, a scale or an enum option. Printed in single quotes. */
export const word = (v) => ({ t: 'name', v })
/** A pattern as typed (mini-notation, double quotes, highlighted when it plays). */
export const mini = (src) => ({ t: 'mini', src })
/** A drum rhythm: 16 steps per bar, each step on or off, with the token that sounds on it. */
export const rhythm = (token, steps) => ({ t: 'rhythm', bars: 1, token, steps })

/** Sixteen steps (one bar) with the given step indexes on. */
export const steps = (...on) => Array.from({ length: 16 }, (_, i) => on.includes(i))

// ---------------------------------------------------------------- commands

/**
 * Set one property. A value the property already holds is a no-op, not an error: templates may restate defaults.
 * @returns {Program}
 */
export function put(program, manifest, nodeId, prop, value) {
  const r = /** @type {any} */ (setProp(program, manifest, { nodeId, prop, value }))
  if (r.refused === NO_CHANGE) return program
  return must(r, `set ${prop}`)
}

/** Add a stage 0 piece as a new track, below the last track and above Master. Returns the program and the track. */
export function addTrack(program, manifest, pieceId, displayName) {
  const before = new Set(tracksOf(program).map((t) => t.id))
  const next = must(addPiece(program, manifest, { pieceId, displayName }), `add ${pieceId}`)
  const track = tracksOf(next).find((t) => !before.has(t.id))
  if (!track) throw new Error(`add ${pieceId}: the new track was not found`)
  return { program: next, trackId: track.id }
}

/** Add a piece onto a track, at the end of its stage. */
export function addOn(program, manifest, trackId, pieceId) {
  return must(addPiece(program, manifest, { pieceId, trackId }), `add ${pieceId}`)
}

/** Add a transform (Add, Subtract) inside a pattern property of a piece (Notes). */
export function addInPattern(program, manifest, nodeId, prop, pieceId) {
  return must(addPiece(program, manifest, { pieceId, patternOf: { nodeId, prop } }), `add ${pieceId} to pattern`)
}

/** Mute, solo or release a track. */
export function setState(program, manifest, trackId, state) {
  return must(setTrackState(program, manifest, { trackId, state }), `track state ${state}`)
}

/** The Master statement, last in the program. The tree API has no command for it (and createProgram takes no options), so it is built here from the allocator: one node, as the contract describes (PLAN 3.5). */
export function addMaster(program, props) {
  const ids = idsFor(program)
  const master = { type: 'master', id: ids.next(), props }
  const next = { ...program, children: [...program.children, master] }
  return withIds(next, ids)
}

// ---------------------------------------------------------------- lookups

/** The track with this id. */
export const trackOf = (program, trackId) => tracksOf(program).find((t) => t.id === trackId)

/** The first piece with this piece id on a track, at any depth (head, links, pattern chains). */
export function pieceOn(program, manifest, trackId, pieceId) {
  for (const f of walk(program, manifest)) {
    if (f.track && f.track.id === trackId && f.node.type === 'piece' && f.node.piece === pieceId) return f.node
  }
  throw new Error(`track ${trackId} has no ${pieceId}`)
}

/** The Master statement, or undefined. */
export const masterOf = (program) => program.children.find((s) => s.type === 'master')

// ---------------------------------------------------------------- meta (no command yet)

/** Replace a track's tags (kick, riser ...). Tags are project meta, never code (PLAN 3.5). */
export function tag(program, trackId, tags) {
  return { ...program, meta: { ...program.meta, tags: { ...program.meta.tags, [trackId]: [...tags] } } }
}

/** Pin a node's property to the Perform bar (PLAN 4.5). */
export function pin(program, nodeId, prop) {
  const pinned = program.meta.pinned.some((p) => p.nodeId === nodeId && p.prop === prop)
    ? program.meta.pinned
    : [...program.meta.pinned, { nodeId, prop }]
  return { ...program, meta: { ...program.meta, pinned } }
}

/** Set the project name. */
export function setName(program, name) {
  return { ...program, meta: { ...program.meta, name } }
}

