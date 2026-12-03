// Snippets (PLAN 4.6): small subtrees the owner adds from the Palette. Each builder takes a program, adds its track
// through the tree commands, and returns { program, trackId }. A snippet is data plus its builder: `meta` holds the
// display name, the tags (kick, riser) and the macro hints (the properties the Rack shows as knobs).

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */

import {
  addInPattern, addOn, addTrack, live, mini, num, pieceOn, put, rhythm, setState, steps, tag, trackOf, word
} from './helpers.js'

const ALL = steps(...Array.from({ length: 16 }, (_, i) => i))
const FOUR_ON_FLOOR = steps(0, 4, 8, 12)
const OFFBEAT_EIGHTHS = steps(2, 6, 10, 14)
const BACKBEAT = steps(4, 12)

/**
 * A drum track: a Drum head with a rhythm and an optional kit, on its own track.
 * @returns {{ program: Program, trackId: string }}
 */
function drumTrack(manifest, program, { displayName, token, on, kit = '', tags = [] }) {
  let r = addTrack(program, manifest, 'drum', displayName)
  const head = trackOf(r.program, r.trackId).chain.head
  let p = put(r.program, manifest, head.id, 'rhythm', rhythm(token, on))
  if (kit) p = put(p, manifest, head.id, 'kit', word(kit))
  if (tags.length) p = tag(p, r.trackId, tags)
  return { program: p, trackId: r.trackId }
}

/**
 * House kick: Sonic Pi's `bd_haus` (CC0), a bass drum on every beat, tagged kick so Perform can kill it. It plays in
 * the public build too, which is why the trance template uses it.
 */
export function kickHaus(manifest, program, opts = {}) {
  return drumTrack(manifest, program, {
    displayName: opts.displayName ?? 'House kick', token: 'bd_haus', on: FOUR_ON_FLOOR, tags: ['kick']
  })
}

/** Kick on a Roland TR-909 (tidal-drum-machines, not in the public build): a bass drum on every beat, tagged kick. */
export function kick909(manifest, program, opts = {}) {
  return drumTrack(manifest, program, {
    displayName: opts.displayName ?? '909 kick', token: 'bd', on: FOUR_ON_FLOOR, kit: 'RolandTR909', tags: ['kick']
  })
}

/** Kick on a Roland TR-808, same grid as the 909 kick. */
export function kick808(manifest, program, opts = {}) {
  return drumTrack(manifest, program, {
    displayName: opts.displayName ?? '808 kick', token: 'bd', on: FOUR_ON_FLOOR, kit: 'RolandTR808', tags: ['kick']
  })
}

/** Closed hats on the offbeat eighths, the `hh` of uzu-drumkit (Unlicense). */
export function hats(manifest, program, opts = {}) {
  return drumTrack(manifest, program, { displayName: opts.displayName ?? 'Hats', token: 'hh', on: OFFBEAT_EIGHTHS })
}

/** Clap on beats 2 and 4, from the default bank. */
export function clap(manifest, program, opts = {}) {
  return drumTrack(manifest, program, { displayName: opts.displayName ?? 'Clap', token: 'cp', on: BACKBEAT })
}

/**
 * Acid line: a riff with a Subtract and an Add inside its pattern, a supersaw, a resonant filter with an envelope,
 * a delay and a diode drive. The Mixer comes with the track (PLAN 3.6).
 */
export function acidSaw(manifest, program, opts = {}) {
  let r = addTrack(program, manifest, 'notes', opts.displayName ?? 'Acid saw')
  const id = r.trackId
  const notes = trackOf(r.program, id).chain.head
  let p = put(r.program, manifest, notes.id, 'notes', mini('<0 4 0 9 7>*16'))
  p = put(p, manifest, notes.id, 'key', word('g:minor'))
  p = addInPattern(p, manifest, notes.id, 'notes', 'subtract')
  p = addInPattern(p, manifest, notes.id, 'notes', 'add')
  p = put(p, manifest, pieceOn(p, manifest, id, 'add').id, 'amount', mini('<7 [7 6] 5 [5 6]>'))
  p = addOn(p, manifest, id, 'synth')
  p = put(p, manifest, pieceOn(p, manifest, id, 'synth').id, 'wave', word('supersaw'))
  p = addOn(p, manifest, id, 'filter')
  const filter = pieceOn(p, manifest, id, 'filter').id
  p = put(p, manifest, filter, 'cutoff', num(100))
  p = put(p, manifest, filter, 'resonance', num(2))
  p = put(p, manifest, filter, 'envelope', live(7.4, 0, 9))
  p = put(p, manifest, filter, 'filterDecay', num(0.12))
  p = put(p, manifest, filter, 'filterSustain', num(0.2))
  p = addOn(p, manifest, id, 'echo')
  const echo = pieceOn(p, manifest, id, 'echo').id
  p = put(p, manifest, echo, 'mix', live(0.63, 0, 1))
  p = put(p, manifest, echo, 'feedback', num(0.6))
  p = addOn(p, manifest, id, 'drive')
  const drive = pieceOn(p, manifest, id, 'drive').id
  p = put(p, manifest, drive, 'level', num(0.7))
  p = put(p, manifest, drive, 'type', word('diode'))
  return { program: p, trackId: id }
}

/**
 * Sub bass: a low note with an Add, resampled to 16 slices, a supersaw and a resonant filter with a live envelope.
 * The trance template's bass is this snippet.
 */
export function subBass(manifest, program, opts = {}) {
  let r = addTrack(program, manifest, 'notes', opts.displayName ?? 'Sub bass')
  const id = r.trackId
  const notes = trackOf(r.program, id).chain.head
  let p = put(r.program, manifest, notes.id, 'notes', mini('-14'))
  p = addInPattern(p, manifest, notes.id, 'notes', 'add')
  p = put(p, manifest, pieceOn(p, manifest, id, 'add').id, 'amount', mini('<7 [7 6] 5 [<5 -2> 6]>'))
  p = addOn(p, manifest, id, 'resample')
  p = addOn(p, manifest, id, 'synth')
  p = put(p, manifest, pieceOn(p, manifest, id, 'synth').id, 'wave', word('supersaw'))
  p = addOn(p, manifest, id, 'filter')
  const filter = pieceOn(p, manifest, id, 'filter').id
  p = put(p, manifest, filter, 'cutoff', num(100))
  p = put(p, manifest, filter, 'resonance', num(2))
  p = put(p, manifest, filter, 'envelope', live(5, 0, 9))
  p = put(p, manifest, filter, 'filterDecay', num(0.12))
  p = put(p, manifest, filter, 'filterSustain', num(0.2))
  return { program: p, trackId: id }
}

/** Pad: a soft supersaw chord with a slow amp envelope and some space. */
export function pad(manifest, program, opts = {}) {
  let r = addTrack(program, manifest, 'notes', opts.displayName ?? 'Pad')
  const id = r.trackId
  const notes = trackOf(r.program, id).chain.head
  let p = put(r.program, manifest, notes.id, 'notes', mini('<[0,2,4] [-3,0,2]>'))
  p = addOn(p, manifest, id, 'synth')
  p = put(p, manifest, pieceOn(p, manifest, id, 'synth').id, 'wave', word('supersaw'))
  p = addOn(p, manifest, id, 'ampenv')
  const env = pieceOn(p, manifest, id, 'ampenv').id
  p = put(p, manifest, env, 'attack', num(0.8))
  p = put(p, manifest, env, 'decay', num(0.3))
  p = put(p, manifest, env, 'sustain', num(0.7))
  p = put(p, manifest, env, 'release', num(1.5))
  p = addOn(p, manifest, id, 'space')
  p = put(p, manifest, pieceOn(p, manifest, id, 'space').id, 'mix', num(0.4))
  return { program: p, trackId: id }
}

/**
 * Riser: white noise on all sixteen steps, through a low, resonant filter with an envelope. Created muted, tagged
 * riser, so Perform's Riser toggle can bring it in on the bar. The filter is static: a rising sweep needs a
 * modulator, which is v1 (PLAN 3.4).
 */
export function riser(manifest, program, opts = {}) {
  let r = drumTrack(manifest, program, { displayName: opts.displayName ?? 'Riser', token: 'white', on: ALL, tags: ['riser'] })
  let p = addOn(r.program, manifest, r.trackId, 'filter')
  const filter = pieceOn(p, manifest, r.trackId, 'filter').id
  p = put(p, manifest, filter, 'cutoff', num(200))
  p = put(p, manifest, filter, 'resonance', num(6))
  p = put(p, manifest, filter, 'envelope', live(4, 0, 9))
  p = setState(p, manifest, r.trackId, 'mute')
  return { program: p, trackId: r.trackId }
}

/**
 * The snippet list (PLAN 4.6). `meta.macros` are hints for the Rack: the properties a snippet's track shows as knobs.
 * `build(manifest, program, { displayName? })` returns { program, trackId }.
 */
export const snippets = [
  { id: 'kick-haus', meta: { name: 'House kick', tags: ['kick'], macros: [] }, build: kickHaus },
  // The 909 and 808 come from tidal-drum-machines, which has no clear licence: `public: false` hides them in the public build.
  { id: 'kick-909', meta: { name: '909 kick', tags: ['kick'], macros: [], public: false }, build: kick909 },
  { id: 'kick-808', meta: { name: '808 kick', tags: ['kick'], macros: [], public: false }, build: kick808 },
  { id: 'hats', meta: { name: 'Hats', tags: [], macros: [] }, build: hats },
  { id: 'clap', meta: { name: 'Clap', tags: [], macros: [] }, build: clap },
  {
    id: 'acid-saw',
    meta: { name: 'Acid saw', tags: [], macros: [{ piece: 'filter', prop: 'envelope' }, { piece: 'echo', prop: 'mix' }] },
    build: acidSaw
  },
  {
    id: 'sub-bass',
    meta: { name: 'Sub bass', tags: [], macros: [{ piece: 'filter', prop: 'envelope' }] },
    build: subBass
  },
  { id: 'pad', meta: { name: 'Pad', tags: [], macros: [{ piece: 'space', prop: 'mix' }] }, build: pad },
  {
    id: 'riser',
    meta: { name: 'Riser', tags: ['riser'], macros: [{ piece: 'filter', prop: 'envelope' }] },
    build: riser
  }
]

/** The snippet with this id, or undefined. */
export const findSnippet = (id) => snippets.find((s) => s.id === id)
