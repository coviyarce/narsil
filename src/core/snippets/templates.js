// Whole projects (PLAN 3.6, 4.2, 4.6). Each returns a Program built through the tree commands. `trance()` is the
// video's structure with published core functions only: 140 BPM, the acid line, a kick that ducks it, a bass, hats,
// a muted riser, and a Master with the DJ filter. Its pins and tags are the Perform bar's defaults (PLAN 4.5).

/** @typedef {import('../../contracts/tree').Program} Program */

import { createProgram } from '../tree/index.js'
import { manifest as defaultManifest } from '../manifest/index.js'
import { acidSaw, hats, kickHaus, riser, subBass } from './snippets.js'
import { addMaster, live, num, pieceOn, pin, put, setName } from './helpers.js'

/**
 * The trance sketch (PLAN 3.6): Tempo 140; tracks acid, kick, bass, hats, riser (muted); Voice echo .3 and space .4;
 * Master with a live DJ filter at 0.5. Pins: acid Filter envelope, acid Echo mix, Master djf. The kick's Mixer ducks
 * the acid track.
 * @param {import('../../contracts/manifest').Manifest} [manifest]
 * @returns {Program}
 */
export function trance(manifest = defaultManifest) {
  let p = createProgram()
  p = put(p, manifest, p.children[0].id, 'bpm', num(140))

  const acid = acidSaw(manifest, p, { displayName: 'acid' })
  p = acid.program
  const kick = kickHaus(manifest, p, { displayName: 'kick' })
  p = kick.program
  const kickMixer = pieceOn(p, manifest, kick.trackId, 'mixer').id
  p = put(p, manifest, kickMixer, 'duckTarget', { t: 'track', ref: acid.trackId })
  p = put(p, manifest, kickMixer, 'duckDepth', num(0.8))

  p = subBass(manifest, p, { displayName: 'bass' }).program
  p = hats(manifest, p, { displayName: 'hats' }).program
  p = riser(manifest, p, { displayName: 'riser' }).program

  p = addMaster(p, { djf: live(0.5, 0, 1) })
  p = put(p, manifest, p.voice.id, 'echo', num(0.3))
  p = put(p, manifest, p.voice.id, 'space', num(0.4))

  const filter = pieceOn(p, manifest, acid.trackId, 'filter').id
  const echo = pieceOn(p, manifest, acid.trackId, 'echo').id
  const master = p.children[p.children.length - 1].id
  p = pin(p, filter, 'envelope')
  p = pin(p, echo, 'mix')
  p = pin(p, master, 'djf')

  return setName(p, 'Trance sketch')
}

/**
 * The empty project: Tempo 120 (the default), the Voice, and a Master with the DJ filter at its neutral 0.5.
 * @param {import('../../contracts/manifest').Manifest} [manifest]
 * @returns {Program}
 */
export function empty(manifest = defaultManifest) {
  let p = createProgram()
  p = addMaster(p, { djf: live(0.5, 0, 1) })
  return setName(p, 'Untitled')
}

/** Every whole-project template by id, for the file menu. */
export const templates = [
  { id: 'trance', name: 'Trance sketch', build: trance },
  { id: 'empty', name: 'Empty', build: empty }
]
